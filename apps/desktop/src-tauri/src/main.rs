#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const WORKSPACE_DEFAULT_SIZE: (f64, f64) = (940.0, 640.0);
const KANBAN_DEFAULT_SIZE: (f64, f64) = (1180.0, 680.0);

struct AppState {
    database_path: PathBuf,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PanelStatePayload {
    view: String,
    theme: String,
    panel_visible: bool,
    pinned: bool,
}

struct ShellState {
    view: Mutex<String>,
    theme: Mutex<String>,
    panel_visible: AtomicBool,
    pinned: AtomicBool,
    dock_visible: AtomicBool,
    size_group: Mutex<String>,
    group_sizes: Mutex<HashMap<String, (f64, f64)>>,
    programmatic_resize: Arc<AtomicBool>,
    summon_guard: Arc<AtomicBool>,
    dock_focused: Arc<AtomicBool>,
}

impl ShellState {
    fn new() -> Self {
        let mut group_sizes = HashMap::new();
        group_sizes.insert("workspace".to_string(), WORKSPACE_DEFAULT_SIZE);
        group_sizes.insert("kanban".to_string(), KANBAN_DEFAULT_SIZE);
        Self {
            view: Mutex::new("tasks".to_string()),
            theme: Mutex::new("light".to_string()),
            panel_visible: AtomicBool::new(true),
            pinned: AtomicBool::new(false),
            dock_visible: AtomicBool::new(true),
            size_group: Mutex::new("workspace".to_string()),
            group_sizes: Mutex::new(group_sizes),
            programmatic_resize: Arc::new(AtomicBool::new(false)),
            summon_guard: Arc::new(AtomicBool::new(false)),
            dock_focused: Arc::new(AtomicBool::new(false)),
        }
    }

    fn snapshot(&self) -> PanelStatePayload {
        PanelStatePayload {
            view: self.view.lock().unwrap().clone(),
            theme: self.theme.lock().unwrap().clone(),
            panel_visible: self.panel_visible.load(Ordering::SeqCst),
            pinned: self.pinned.load(Ordering::SeqCst),
        }
    }
}

fn open_database(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open(path).map_err(|error| error.to_string())?;
    connection
        .execute(
            "CREATE TABLE IF NOT EXISTS workspace_state (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            [],
        )
        .map_err(|error| error.to_string())?;
    Ok(connection)
}

#[tauri::command]
fn load_workspace_state(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let connection = open_database(&state.database_path)?;
    connection
        .query_row(
            "SELECT payload FROM workspace_state WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn save_workspace_state(payload: String, state: State<'_, AppState>) -> Result<(), String> {
    let connection = open_database(&state.database_path)?;
    connection
        .execute(
            "INSERT INTO workspace_state (id, payload, updated_at) VALUES (1, ?1, CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = CURRENT_TIMESTAMP",
            params![payload],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn broadcast_state(app: &AppHandle) {
    let payload = app.state::<ShellState>().snapshot();
    let _ = app.emit_to("dock", "panel-state-changed", payload.clone());
    let _ = app.emit_to("main", "panel-state-changed", payload);
}

fn arm_summon_guard(shell: &ShellState, duration_ms: u64) {
    shell.summon_guard.store(true, Ordering::SeqCst);
    let guard = shell.summon_guard.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(duration_ms));
        guard.store(false, Ordering::SeqCst);
    });
}

fn apply_size_group_inner(app: &AppHandle, group: &str) -> Result<(), String> {
    let normalized = if group == "kanban" || group == "board" {
        "kanban"
    } else {
        "workspace"
    };
    let shell = app.state::<ShellState>();
    *shell.size_group.lock().unwrap() = normalized.to_string();

    let (target_w, target_h) = {
        let sizes = shell.group_sizes.lock().unwrap();
        sizes.get(normalized).copied().unwrap_or(if normalized == "kanban" {
            KANBAN_DEFAULT_SIZE
        } else {
            WORKSPACE_DEFAULT_SIZE
        })
    };

    let Some(main_win) = app.get_webview_window("main") else {
        return Ok(());
    };

    let (clamped_w, clamped_h) = if let Ok(Some(monitor)) = main_win
        .current_monitor()
        .or_else(|_| main_win.primary_monitor())
    {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let max_w = (area.size.width as f64 / scale - 96.0).max(720.0);
        let max_h = (area.size.height as f64 / scale - 24.0).max(500.0);
        (target_w.min(max_w), target_h.min(max_h))
    } else {
        (target_w, target_h)
    };

    shell.programmatic_resize.store(true, Ordering::SeqCst);
    main_win
        .set_size(LogicalSize::new(clamped_w, clamped_h))
        .map_err(|error| error.to_string())?;
    if let Some(dock) = app.get_webview_window("dock") {
        let _ = position_workspace(&main_win, &dock);
    }

    let flag = shell.programmatic_resize.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(220));
        flag.store(false, Ordering::SeqCst);
    });
    Ok(())
}

fn show_main_panel(app: &AppHandle) {
    let Some(main_win) = app.get_webview_window("main") else {
        return;
    };
    let shell = app.state::<ShellState>();
    arm_summon_guard(&shell, 360);
    if let Some(dock) = app.get_webview_window("dock") {
        let _ = position_workspace(&main_win, &dock);
    }
    let _ = main_win.show();
    let _ = main_win.unminimize();
    let _ = main_win.set_focus();
    shell.panel_visible.store(true, Ordering::SeqCst);
    broadcast_state(app);
}

fn hide_main_panel(app: &AppHandle) {
    let shell = app.state::<ShellState>();
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.hide();
    }
    shell.panel_visible.store(false, Ordering::SeqCst);
    broadcast_state(app);
}

fn toggle_main_panel(app: &AppHandle) {
    let Some(main_win) = app.get_webview_window("main") else {
        return;
    };
    if main_win.is_visible().unwrap_or(false) {
        hide_main_panel(app);
    } else {
        show_main_panel(app);
    }
}

fn toggle_dock_window(app: &AppHandle) {
    let Some(dock) = app.get_webview_window("dock") else {
        return;
    };
    let shell = app.state::<ShellState>();
    if dock.is_visible().unwrap_or(true) {
        let _ = dock.hide();
        shell.dock_visible.store(false, Ordering::SeqCst);
    } else {
        let _ = dock.show();
        shell.dock_visible.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
fn get_panel_state(shell: State<'_, ShellState>) -> PanelStatePayload {
    shell.snapshot()
}

#[tauri::command]
fn dock_select_view(app: AppHandle, view: String) -> Result<(), String> {
    let shell = app.state::<ShellState>();
    let current_view = shell.view.lock().unwrap().clone();
    let visible = app
        .get_webview_window("main")
        .and_then(|win| win.is_visible().ok())
        .unwrap_or(false);

    if visible && current_view == view {
        hide_main_panel(&app);
        return Ok(());
    }

    *shell.view.lock().unwrap() = view.clone();
    let target_group = if view == "board" { "kanban" } else { "workspace" };
    let _ = apply_size_group_inner(&app, target_group);
    show_main_panel(&app);
    let _ = app.emit_to(
        "main",
        "fastflow://panel-command",
        serde_json::json!({ "kind": "select-view", "view": view }),
    );
    Ok(())
}

#[tauri::command]
fn dock_trigger_capture(app: AppHandle) -> Result<(), String> {
    show_main_panel(&app);
    let _ = app.emit_to(
        "main",
        "fastflow://panel-command",
        serde_json::json!({ "kind": "capture" }),
    );
    Ok(())
}

#[tauri::command]
fn dock_open_search(app: AppHandle) -> Result<(), String> {
    show_main_panel(&app);
    let _ = app.emit_to(
        "main",
        "fastflow://panel-command",
        serde_json::json!({ "kind": "search" }),
    );
    Ok(())
}

#[tauri::command]
fn dock_toggle_theme(app: AppHandle) -> Result<String, String> {
    let shell = app.state::<ShellState>();
    let next_theme = {
        let mut guard = shell.theme.lock().unwrap();
        let next = if guard.as_str() == "dark" {
            "light".to_string()
        } else {
            "dark".to_string()
        };
        *guard = next.clone();
        next
    };
    let _ = app.emit_to(
        "main",
        "fastflow://panel-command",
        serde_json::json!({ "kind": "set-theme", "theme": next_theme }),
    );
    broadcast_state(&app);
    Ok(next_theme)
}

#[tauri::command]
fn dock_toggle_sync(app: AppHandle) -> Result<(), String> {
    show_main_panel(&app);
    let _ = app.emit_to(
        "main",
        "fastflow://panel-command",
        serde_json::json!({ "kind": "toggle-sync" }),
    );
    Ok(())
}

#[tauri::command]
fn panel_hide(app: AppHandle) -> Result<(), String> {
    hide_main_panel(&app);
    Ok(())
}

#[tauri::command]
fn panel_toggle_pin(app: AppHandle) -> Result<bool, String> {
    let shell = app.state::<ShellState>();
    let next = !shell.pinned.load(Ordering::SeqCst);
    shell.pinned.store(next, Ordering::SeqCst);
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.set_always_on_top(next);
    }
    broadcast_state(&app);
    Ok(next)
}

#[tauri::command]
fn panel_set_size_group(app: AppHandle, group: String) -> Result<(), String> {
    apply_size_group_inner(&app, &group)
}

#[tauri::command]
fn panel_sync_state(
    app: AppHandle,
    view: String,
    theme: String,
    panel_visible: bool,
    pinned: bool,
) -> Result<(), String> {
    let shell = app.state::<ShellState>();
    *shell.view.lock().unwrap() = view;
    *shell.theme.lock().unwrap() = theme;
    shell.panel_visible.store(panel_visible, Ordering::SeqCst);
    shell.pinned.store(pinned, Ordering::SeqCst);
    let payload = shell.snapshot();
    let _ = app.emit_to("dock", "panel-state-changed", payload);
    Ok(())
}

/// Position the main work panel 8px to the right of the floating Dock (flipping
/// to the left when close to the right edge), clamped within the active work area.
fn position_workspace(workspace: &WebviewWindow, dock: &WebviewWindow) -> Result<(), String> {
    let dock_position = dock.outer_position().map_err(|error| error.to_string())?;
    let dock_size = dock.outer_size().map_err(|error| error.to_string())?;
    let size = workspace.outer_size().map_err(|error| error.to_string())?;
    let scale = dock.scale_factor().unwrap_or(1.0);
    let monitor = dock
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| workspace.primary_monitor().ok().flatten())
        .ok_or_else(|| "no monitor".to_string())?;
    let area = monitor.work_area();
    // Dock window is 72px wide with 10px transparent padding around the 52px capsule,
    // so adding a 2px physical gap yields ~8-10px optical separation.
    let gap = (2.0 * scale).round() as i32;
    let margin = (8.0 * scale).round() as i32;
    let left = area.position.x;
    let top = area.position.y;
    let right = area.position.x + area.size.width as i32;
    let bottom = area.position.y + area.size.height as i32;

    let mut x = dock_position.x + dock_size.width as i32 + gap;
    if x + size.width as i32 > right - margin {
        x = dock_position.x - size.width as i32 - gap;
    }
    x = x.clamp(left + margin, (right - size.width as i32 - margin).max(left + margin));

    let y = (dock_position.y + dock_size.height as i32 / 2 - size.height as i32 / 2)
        .clamp(top + margin, (bottom - size.height as i32 - margin).max(top + margin));

    workspace
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|error| error.to_string())
}

fn restore_dock_position(dock: &WebviewWindow, data_dir: &Path) {
    let saved = fs::read_to_string(data_dir.join("dock-window.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|value| {
            let x = value.get("x")?.as_i64()? as i32;
            let y = value.get("y")?.as_i64()? as i32;
            Some((x, y))
        });

    match saved {
        Some((x, y)) => {
            let _ = dock.set_position(PhysicalPosition::new(x, y));
        }
        None => {
            if let (Ok(Some(monitor)), Ok(size)) = (dock.primary_monitor(), dock.outer_size()) {
                let scale = monitor.scale_factor();
                let area = monitor.work_area();
                let x = area.position.x + (8.0 * scale).round() as i32;
                let y = area.position.y + ((area.size.height as i32 - size.height as i32) / 2).max(0);
                let _ = dock.set_position(PhysicalPosition::new(x, y));
            }
        }
    }
    clamp_dock(dock);
}

fn clamp_dock(dock: &WebviewWindow) {
    let Ok(position) = dock.outer_position() else {
        return;
    };
    let Ok(size) = dock.outer_size() else {
        return;
    };
    let monitors = dock.available_monitors().unwrap_or_default();
    let fully_visible = monitors.iter().any(|monitor| {
        let area = monitor.work_area();
        position.x >= area.position.x
            && position.y >= area.position.y
            && position.x + size.width as i32 <= area.position.x + area.size.width as i32
            && position.y + size.height as i32 <= area.position.y + area.size.height as i32
    });
    if fully_visible {
        return;
    }
    if let Ok(Some(monitor)) = dock.primary_monitor() {
        let area = monitor.work_area();
        let x = position.x.clamp(
            area.position.x,
            area.position.x + (area.size.width as i32 - size.width as i32).max(0),
        );
        let y = position.y.clamp(
            area.position.y,
            area.position.y + (area.size.height as i32 - size.height as i32).max(0),
        );
        let _ = dock.set_position(PhysicalPosition::new(x, y));
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show_panel", "呼出工作面板", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(app, "hide_panel", "隐藏工作面板", true, None::<&str>)?;
    let dock_item = MenuItem::with_id(app, "toggle_dock", "显示 / 隐藏侧边 Dock", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出快流", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &hide_item, &dock_item, &quit_item])?;

    TrayIconBuilder::with_id("fastflow-tray")
        .icon(app.default_window_icon().expect("default window icon").clone())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("快流 FastFlow · 随呼随隐桌面工作台")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show_panel" => show_main_panel(app),
            "hide_panel" => hide_main_panel(app),
            "toggle_dock" => toggle_dock_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_panel(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    let shell = ShellState::new();
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .manage(shell)
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&app_data_dir)?;
            let database_path = app_data_dir.join("fastflow.sqlite3");
            open_database(&database_path).map_err(std::io::Error::other)?;
            app.manage(AppState { database_path });

            if let Some(dock) = app.get_webview_window("dock") {
                restore_dock_position(&dock, &app_data_dir);
                let handle = app.handle().clone();
                let dir = app_data_dir.clone();
                let saving = Arc::new(AtomicBool::new(false));
                let dock_focused = app.state::<ShellState>().dock_focused.clone();
                dock.on_window_event(move |event| match event {
                    WindowEvent::Focused(focused) => {
                        dock_focused.store(*focused, Ordering::SeqCst);
                    }
                    WindowEvent::Moved(_) => {
                        if saving.swap(true, Ordering::SeqCst) {
                            return;
                        }
                        let handle = handle.clone();
                        let dir = dir.clone();
                        let saving_flag = saving.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(320));
                            if let Some(dock_win) = handle.get_webview_window("dock") {
                                if let Ok(pos) = dock_win.outer_position() {
                                    let _ = fs::write(
                                        dir.join("dock-window.json"),
                                        format!("{{\"x\":{},\"y\":{}}}", pos.x, pos.y),
                                    );
                                }
                            }
                            saving_flag.store(false, Ordering::SeqCst);
                        });
                    }
                    _ => {}
                });
            }

            // Show both Dock and Main Panel on startup so the user immediately sees the native app
            if let Some(workspace) = app.get_webview_window("main") {
                if let Some(dock) = app.get_webview_window("dock") {
                    let _ = position_workspace(&workspace, &dock);
                }
                let shell_state = app.state::<ShellState>();
                arm_summon_guard(&shell_state, 900);
                let _ = workspace.show();
                let _ = workspace.set_focus();

                let handle = app.handle().clone();
                let guard = shell_state.summon_guard.clone();
                let dock_focused = shell_state.dock_focused.clone();
                let programmatic_resize = shell_state.programmatic_resize.clone();

                workspace.on_window_event(move |event| match event {
                    WindowEvent::Focused(false) => {
                        let handle = handle.clone();
                        let guard = guard.clone();
                        let dock_focused = dock_focused.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(140));
                            if guard.load(Ordering::SeqCst) || dock_focused.load(Ordering::SeqCst) {
                                return;
                            }
                            let shell = handle.state::<ShellState>();
                            if shell.pinned.load(Ordering::SeqCst) {
                                return;
                            }
                            let dock_has_focus = handle
                                .get_webview_window("dock")
                                .and_then(|win| win.is_focused().ok())
                                .unwrap_or(false);
                            let main_has_focus = handle
                                .get_webview_window("main")
                                .and_then(|win| win.is_focused().ok())
                                .unwrap_or(false);
                            if dock_has_focus || main_has_focus {
                                return;
                            }
                            if let Some(main_win) = handle.get_webview_window("main") {
                                if main_win.is_visible().unwrap_or(false) {
                                    hide_main_panel(&handle);
                                }
                            }
                        });
                    }
                    WindowEvent::Resized(physical) => {
                        if programmatic_resize.load(Ordering::SeqCst) {
                            return;
                        }
                        if let Some(main_win) = handle.get_webview_window("main") {
                            if !main_win.is_visible().unwrap_or(false) {
                                return;
                            }
                            let scale = main_win.scale_factor().unwrap_or(1.0);
                            let w = (physical.width as f64 / scale).round();
                            let h = (physical.height as f64 / scale).round();
                            if w >= 720.0 && h >= 500.0 {
                                let shell = handle.state::<ShellState>();
                                let group = shell.size_group.lock().unwrap().clone();
                                shell.group_sizes.lock().unwrap().insert(group, (w, h));
                            }
                        }
                    }
                    WindowEvent::CloseRequested { api, .. } => {
                        // Closing hides to tray/dock instead of killing the resident app
                        api.prevent_close();
                        hide_main_panel(&handle);
                    }
                    _ => {}
                });
            }

            app.handle()
                .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;
            for shortcut in ["CommandOrControl+Shift+Space", "CommandOrControl+Alt+Space"] {
                match app.global_shortcut().on_shortcut(shortcut, move |app, _shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    toggle_main_panel(app);
                }) {
                    Ok(()) => break,
                    Err(error) => eprintln!("global shortcut {shortcut} unavailable: {error}"),
                }
            }

            setup_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_workspace_state,
            save_workspace_state,
            get_panel_state,
            dock_select_view,
            dock_trigger_capture,
            dock_open_search,
            dock_toggle_theme,
            dock_toggle_sync,
            panel_hide,
            panel_toggle_pin,
            panel_set_size_group,
            panel_sync_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running FastFlow");
}
