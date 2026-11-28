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
// Dock window is 92px wide wrapping the centered 52px capsule (20px transparent buffer on each side).
// Pulling the panel 12px closer to the Dock window outer edge produces an exact 8px optical gap.
const DOCK_OPTICAL_OVERLAP_PX: f64 = -12.0;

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
    sync_connected: bool,
}

struct ShellState {
    view: Mutex<String>,
    theme: Mutex<String>,
    panel_visible: AtomicBool,
    pinned: AtomicBool,
    sync_connected: AtomicBool,
    dock_visible: AtomicBool,
    user_positioned: AtomicBool,
    size_group: Mutex<String>,
    group_sizes: Mutex<HashMap<String, (f64, f64)>>,
    programmatic_resize: Arc<AtomicBool>,
    programmatic_move: Arc<AtomicBool>,
    summon_guard: Arc<AtomicBool>,
    blur_lock: Arc<AtomicBool>,
    dock_focused: Arc<AtomicBool>,
}

impl ShellState {
    fn new() -> Self {
        let mut group_sizes = HashMap::new();
        group_sizes.insert("workspace".to_string(), WORKSPACE_DEFAULT_SIZE);
        group_sizes.insert("kanban".to_string(), KANBAN_DEFAULT_SIZE);
        Self {
            view: Mutex::new("tasks".to_string()),
            theme: Mutex::new("system".to_string()),
            panel_visible: AtomicBool::new(true),
            pinned: AtomicBool::new(false),
            sync_connected: AtomicBool::new(false),
            dock_visible: AtomicBool::new(true),
            user_positioned: AtomicBool::new(false),
            size_group: Mutex::new("workspace".to_string()),
            group_sizes: Mutex::new(group_sizes),
            programmatic_resize: Arc::new(AtomicBool::new(false)),
            programmatic_move: Arc::new(AtomicBool::new(false)),
            summon_guard: Arc::new(AtomicBool::new(false)),
            blur_lock: Arc::new(AtomicBool::new(false)),
            dock_focused: Arc::new(AtomicBool::new(false)),
        }
    }

    fn snapshot(&self) -> PanelStatePayload {
        PanelStatePayload {
            view: self.view.lock().unwrap().clone(),
            theme: self.theme.lock().unwrap().clone(),
            panel_visible: self.panel_visible.load(Ordering::SeqCst),
            pinned: self.pinned.load(Ordering::SeqCst),
            sync_connected: self.sync_connected.load(Ordering::SeqCst),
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

#[cfg(target_os = "windows")]
fn disable_window_rounding(window: &WebviewWindow) {
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: isize,
            dw_attribute: u32,
            pv_attribute: *const std::ffi::c_void,
            cb_attribute: u32,
        ) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_DONOTROUND: u32 = 1;
    if let Ok(hwnd) = window.hwnd() {
        let preference = DWMWCP_DONOTROUND;
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd.0 as isize,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                (&preference as *const u32).cast::<std::ffi::c_void>(),
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn disable_window_rounding(_window: &WebviewWindow) {}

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

fn mark_programmatic_move(shell: &ShellState) {
    shell.programmatic_move.store(true, Ordering::SeqCst);
    let flag = shell.programmatic_move.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(240));
        flag.store(false, Ordering::SeqCst);
    });
}

fn cursor_inside_window(win: &WebviewWindow) -> bool {
    let Ok(cursor) = win.cursor_position() else {
        return false;
    };
    let Ok(pos) = win.outer_position() else {
        return false;
    };
    let Ok(size) = win.outer_size() else {
        return false;
    };
    cursor.x >= pos.x as f64
        && cursor.y >= pos.y as f64
        && cursor.x <= (pos.x + size.width as i32) as f64
        && cursor.y <= (pos.y + size.height as i32) as f64
}

fn target_monitor_for(workspace: &WebviewWindow, dock: Option<&WebviewWindow>) -> Option<tauri::Monitor> {
    dock.and_then(|d| d.current_monitor().ok().flatten())
        .or_else(|| workspace.current_monitor().ok().flatten())
        .or_else(|| workspace.primary_monitor().ok().flatten())
}

fn clamp_workspace_to_monitor(workspace: &WebviewWindow, target_phys: (u32, u32), shell: &ShellState) {
    let Some(monitor) = target_monitor_for(workspace, None) else {
        return;
    };
    let Ok(pos) = workspace.outer_position() else {
        return;
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let margin = (8.0 * scale).round() as i32;
    let left = area.position.x + margin;
    let top = area.position.y + margin;
    let max_x = (area.position.x + area.size.width as i32 - target_phys.0 as i32 - margin).max(left);
    let max_y = (area.position.y + area.size.height as i32 - target_phys.1 as i32 - margin).max(top);
    let clamped_x = pos.x.clamp(left, max_x);
    let clamped_y = pos.y.clamp(top, max_y);
    if clamped_x != pos.x || clamped_y != pos.y {
        mark_programmatic_move(shell);
        let _ = workspace.set_position(PhysicalPosition::new(clamped_x, clamped_y));
    }
}

/// Position the main panel beside the floating Dock using explicit target physical dimensions
/// and the target monitor's scale factor (never reading stale async outer_size).
fn position_workspace(
    workspace: &WebviewWindow,
    dock: &WebviewWindow,
    target_phys: (u32, u32),
    shell: &ShellState,
) -> Result<(), String> {
    let dock_position = dock.outer_position().map_err(|error| error.to_string())?;
    let dock_size = dock.outer_size().map_err(|error| error.to_string())?;
    let monitor = target_monitor_for(workspace, Some(dock)).ok_or_else(|| "no monitor".to_string())?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let gap = (DOCK_OPTICAL_OVERLAP_PX * scale).round() as i32;
    let margin = (8.0 * scale).round() as i32;
    let left = area.position.x;
    let top = area.position.y;
    let right = area.position.x + area.size.width as i32;
    let bottom = area.position.y + area.size.height as i32;

    let panel_w = target_phys.0 as i32;
    let panel_h = target_phys.1 as i32;

    let mut x = dock_position.x + dock_size.width as i32 + gap;
    if x + panel_w > right - margin {
        x = dock_position.x - panel_w - gap;
    }
    x = x.clamp(left + margin, (right - panel_w - margin).max(left + margin));

    let y = (dock_position.y + dock_size.height as i32 / 2 - panel_h / 2)
        .clamp(top + margin, (bottom - panel_h - margin).max(top + margin));

    mark_programmatic_move(shell);
    workspace
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|error| error.to_string())
}

fn current_target_logical_size(shell: &ShellState, group: &str) -> (f64, f64) {
    let sizes = shell.group_sizes.lock().unwrap();
    sizes.get(group).copied().unwrap_or(if group == "kanban" {
        KANBAN_DEFAULT_SIZE
    } else {
        WORKSPACE_DEFAULT_SIZE
    })
}

fn apply_size_group_inner(app: &AppHandle, group: &str, force: bool) -> Result<(), String> {
    let normalized = if group == "kanban" || group == "board" {
        "kanban"
    } else {
        "workspace"
    };
    let shell = app.state::<ShellState>();
    {
        let mut current = shell.size_group.lock().unwrap();
        if !force && current.as_str() == normalized {
            return Ok(());
        }
        *current = normalized.to_string();
    }

    let (target_w, target_h) = current_target_logical_size(&shell, normalized);

    let Some(main_win) = app.get_webview_window("main") else {
        return Ok(());
    };
    let dock_win = app.get_webview_window("dock");
    let monitor = target_monitor_for(&main_win, dock_win.as_ref());

    let (clamped_w, clamped_h, scale) = if let Some(ref mon) = monitor {
        let area = mon.work_area();
        let scale = mon.scale_factor();
        let max_w = (area.size.width as f64 / scale - 92.0).max(720.0);
        let max_h = (area.size.height as f64 / scale - 24.0).max(500.0);
        (target_w.min(max_w), target_h.min(max_h), scale)
    } else {
        (target_w, target_h, main_win.scale_factor().unwrap_or(1.0))
    };

    let target_phys = ((clamped_w * scale).round() as u32, (clamped_h * scale).round() as u32);

    shell.programmatic_resize.store(true, Ordering::SeqCst);
    main_win
        .set_size(LogicalSize::new(clamped_w, clamped_h))
        .map_err(|error| error.to_string())?;

    if shell.user_positioned.load(Ordering::SeqCst) {
        clamp_workspace_to_monitor(&main_win, target_phys, &shell);
    } else if let Some(ref dock) = dock_win {
        let _ = position_workspace(&main_win, dock, target_phys, &shell);
    }

    let flag = shell.programmatic_resize.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(240));
        flag.store(false, Ordering::SeqCst);
    });
    Ok(())
}

fn show_main_panel(app: &AppHandle) {
    let Some(main_win) = app.get_webview_window("main") else {
        return;
    };
    let shell = app.state::<ShellState>();
    arm_summon_guard(&shell, 420);

    let dock_win = app.get_webview_window("dock");
    let group = shell.size_group.lock().unwrap().clone();
    let (target_w, target_h) = current_target_logical_size(&shell, &group);
    let scale = target_monitor_for(&main_win, dock_win.as_ref())
        .map(|m| m.scale_factor())
        .unwrap_or_else(|| main_win.scale_factor().unwrap_or(1.0));
    let target_phys = ((target_w * scale).round() as u32, (target_h * scale).round() as u32);

    if shell.user_positioned.load(Ordering::SeqCst) {
        clamp_workspace_to_monitor(&main_win, target_phys, &shell);
    } else if let Some(ref dock) = dock_win {
        let _ = position_workspace(&main_win, dock, target_phys, &shell);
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

fn reset_window_positions(app: &AppHandle) {
    let shell = app.state::<ShellState>();
    shell.user_positioned.store(false, Ordering::SeqCst);
    if let Some(dock) = app.get_webview_window("dock") {
        if let (Ok(Some(monitor)), Ok(size)) = (dock.primary_monitor(), dock.outer_size()) {
            let area = monitor.work_area();
            let x = area.position.x;
            let y = area.position.y + ((area.size.height as i32 - size.height as i32) / 2).max(0);
            let _ = dock.set_position(PhysicalPosition::new(x, y));
        }
        let _ = dock.show();
        shell.dock_visible.store(true, Ordering::SeqCst);
    }
    let group = shell.size_group.lock().unwrap().clone();
    let _ = apply_size_group_inner(app, &group, true);
    show_main_panel(app);
}

#[tauri::command]
fn get_panel_state(shell: State<'_, ShellState>) -> PanelStatePayload {
    shell.snapshot()
}

#[tauri::command]
fn dock_hold_blur_guard(shell: State<'_, ShellState>) {
    arm_summon_guard(&shell, 480);
}

#[tauri::command]
fn panel_set_blur_lock(shell: State<'_, ShellState>, locked: bool) {
    shell.blur_lock.store(locked, Ordering::SeqCst);
    if !locked {
        arm_summon_guard(&shell, 260);
    }
}

#[tauri::command]
fn dock_select_view(app: AppHandle, view: String) -> Result<(), String> {
    let normalized_view = if view == "kanban" { "board".to_string() } else { view };
    let shell = app.state::<ShellState>();
    arm_summon_guard(&shell, 420);
    let current_view = shell.view.lock().unwrap().clone();
    let visible = shell.panel_visible.load(Ordering::SeqCst)
        && app
            .get_webview_window("main")
            .and_then(|win| win.is_visible().ok())
            .unwrap_or(false);

    if visible && current_view == normalized_view {
        hide_main_panel(&app);
        return Ok(());
    }

    *shell.view.lock().unwrap() = normalized_view.clone();
    let target_group = if normalized_view == "board" { "kanban" } else { "workspace" };
    let _ = apply_size_group_inner(&app, target_group, false);
    show_main_panel(&app);
    let _ = app.emit_to(
        "main",
        "fastflow://panel-command",
        serde_json::json!({ "kind": "select-view", "view": normalized_view }),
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
fn dock_toggle_theme(app: AppHandle, current_resolved: Option<String>) -> Result<String, String> {
    let shell = app.state::<ShellState>();
    arm_summon_guard(&shell, 320);
    let next_theme = {
        let mut guard = shell.theme.lock().unwrap();
        let active = current_resolved.as_deref().unwrap_or(guard.as_str());
        let next = if active == "dark" {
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
    apply_size_group_inner(&app, &group, false)
}

/// Sync view, resolved theme, pin, and cloud sync indicator from panel to Dock.
/// Rust retains sole authority over `panel_visible` so hidden panels never mis-highlight the Dock.
#[tauri::command]
fn panel_sync_state(
    app: AppHandle,
    view: String,
    theme: String,
    pinned: bool,
    sync_connected: Option<bool>,
) -> Result<(), String> {
    let shell = app.state::<ShellState>();
    *shell.view.lock().unwrap() = view;
    *shell.theme.lock().unwrap() = theme;
    shell.pinned.store(pinned, Ordering::SeqCst);
    if let Some(connected) = sync_connected {
        shell.sync_connected.store(connected, Ordering::SeqCst);
    }
    let payload = shell.snapshot();
    let _ = app.emit_to("dock", "panel-state-changed", payload);
    Ok(())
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
                let area = monitor.work_area();
                // Dock window already has 20px left transparent buffer, so x = area.x parks the capsule cleanly at ~20px from screen edge.
                let x = area.position.x;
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
    let reset_item = MenuItem::with_id(app, "reset_position", "重置窗口位置", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出快流", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &hide_item, &dock_item, &reset_item, &quit_item])?;

    TrayIconBuilder::with_id("fastflow-tray")
        .icon(app.default_window_icon().expect("default window icon").clone())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("快流 FastFlow · 随呼随隐桌面工作台")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show_panel" => show_main_panel(app),
            "hide_panel" => hide_main_panel(app),
            "toggle_dock" => toggle_dock_window(app),
            "reset_position" => reset_window_positions(app),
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
                disable_window_rounding(&dock);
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
                disable_window_rounding(&workspace);
                let shell_state = app.state::<ShellState>();
                if let Some(dock) = app.get_webview_window("dock") {
                    let scale = target_monitor_for(&workspace, Some(&dock))
                        .map(|m| m.scale_factor())
                        .unwrap_or(1.0);
                    let target_phys = (
                        (WORKSPACE_DEFAULT_SIZE.0 * scale).round() as u32,
                        (WORKSPACE_DEFAULT_SIZE.1 * scale).round() as u32,
                    );
                    let _ = position_workspace(&workspace, &dock, target_phys, &shell_state);
                }
                arm_summon_guard(&shell_state, 900);
                let _ = workspace.show();
                let _ = workspace.set_focus();

                let handle = app.handle().clone();
                let guard = shell_state.summon_guard.clone();
                let blur_lock = shell_state.blur_lock.clone();
                let dock_focused = shell_state.dock_focused.clone();
                let programmatic_resize = shell_state.programmatic_resize.clone();
                let programmatic_move = shell_state.programmatic_move.clone();

                workspace.on_window_event(move |event| match event {
                    WindowEvent::Focused(false) => {
                        let handle = handle.clone();
                        let guard = guard.clone();
                        let blur_lock = blur_lock.clone();
                        let dock_focused = dock_focused.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(160));
                            if guard.load(Ordering::SeqCst)
                                || blur_lock.load(Ordering::SeqCst)
                                || dock_focused.load(Ordering::SeqCst)
                            {
                                return;
                            }
                            let shell = handle.state::<ShellState>();
                            if shell.pinned.load(Ordering::SeqCst) {
                                return;
                            }
                            let dock_win = handle.get_webview_window("dock");
                            let dock_has_focus = dock_win
                                .as_ref()
                                .and_then(|win| win.is_focused().ok())
                                .unwrap_or(false);
                            let pointer_on_dock = dock_win.as_ref().is_some_and(cursor_inside_window);
                            let main_has_focus = handle
                                .get_webview_window("main")
                                .and_then(|win| win.is_focused().ok())
                                .unwrap_or(false);
                            if dock_has_focus || pointer_on_dock || main_has_focus {
                                return;
                            }
                            if let Some(main_win) = handle.get_webview_window("main") {
                                if main_win.is_visible().unwrap_or(false) {
                                    hide_main_panel(&handle);
                                }
                            }
                        });
                    }
                    WindowEvent::Moved(_) => {
                        if programmatic_move.load(Ordering::SeqCst) {
                            return;
                        }
                        if let Some(main_win) = handle.get_webview_window("main") {
                            if main_win.is_visible().unwrap_or(false) {
                                handle.state::<ShellState>().user_positioned.store(true, Ordering::SeqCst);
                            }
                        }
                    }
                    WindowEvent::Resized(physical) => {
                        if programmatic_resize.load(Ordering::SeqCst) {
                            return;
                        }
                        if let Some(main_win) = handle.get_webview_window("main") {
                            if !main_win.is_visible().unwrap_or(false) {
                                return;
                            }
                            let scale = target_monitor_for(&main_win, None)
                                .map(|m| m.scale_factor())
                                .unwrap_or_else(|| main_win.scale_factor().unwrap_or(1.0));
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
            dock_hold_blur_guard,
            dock_select_view,
            dock_trigger_capture,
            dock_open_search,
            dock_toggle_theme,
            dock_toggle_sync,
            panel_hide,
            panel_toggle_pin,
            panel_set_blur_lock,
            panel_set_size_group,
            panel_sync_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running FastFlow");
}
