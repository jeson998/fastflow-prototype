#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension};
use std::{
  fs,
  path::PathBuf,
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

struct AppState {
  database_path: PathBuf,
}

/// Session state of the desktop shell: which dock token is active, the last
/// real view (for the global shortcut) and the flag that lets a summon cancel
/// a pending blur-hide.
struct ShellState {
  active: Mutex<Option<String>>,
  last_view: Mutex<String>,
  summon_pending: Arc<AtomicBool>,
}

fn open_database(path: &PathBuf) -> Result<Connection, String> {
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

#[tauri::command]
fn get_dock_active(shell: State<'_, ShellState>) -> Option<String> {
  shell.active.lock().unwrap().clone()
}

#[tauri::command]
fn summon_workspace(app: AppHandle, view: String) -> Result<(), String> {
  summon(&app, view);
  Ok(())
}

#[tauri::command]
fn hide_workspace(app: AppHandle) -> Result<(), String> {
  hide_workspace_inner(&app);
  Ok(())
}

#[tauri::command]
fn set_workspace_size(app: AppHandle, kind: String) -> Result<(), String> {
  let workspace = app.get_webview_window("main").ok_or("workspace window missing")?;
  let (width, height) = match kind.as_str() {
    "wide" => (1180.0, 680.0),
    "large" => {
      let monitor = workspace
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| workspace.primary_monitor().ok().flatten())
        .ok_or("no monitor")?;
      let area = monitor.work_area();
      let scale = monitor.scale_factor();
      let max_width = area.size.width as f64 / scale - 120.0;
      let max_height = area.size.height as f64 / scale - 120.0;
      (1240.0_f64.min(max_width), 800.0_f64.min(max_height))
    }
    _ => (940.0, 640.0),
  };
  workspace
    .set_size(LogicalSize::new(width, height))
    .map_err(|error| error.to_string())?;
  if let Some(dock) = app.get_webview_window("dock") {
    position_workspace(&workspace, &dock)?;
  }
  Ok(())
}

/// Show the workspace for a dock token; clicking the active token again hides it.
fn summon(app: &AppHandle, view: String) {
  let Some(workspace) = app.get_webview_window("main") else {
    return;
  };
  let shell = app.state::<ShellState>();
  let visible = workspace.is_visible().unwrap_or(false);
  let current = shell.active.lock().unwrap().clone();
  if visible && current.as_deref() == Some(view.as_str()) {
    hide_workspace_inner(app);
    return;
  }
  shell.summon_pending.store(true, Ordering::SeqCst);
  if matches!(
    view.as_str(),
    "notes" | "tasks" | "board" | "ledger" | "calendar" | "settings" | "report" | "activity" | "tags"
  ) {
    *shell.last_view.lock().unwrap() = view.clone();
  }
  *shell.active.lock().unwrap() = Some(view.clone());
  if let Some(dock) = app.get_webview_window("dock") {
    let _ = position_workspace(&workspace, &dock);
  }
  let _ = workspace.show();
  let _ = workspace.set_focus();
  // Clear the summon flag shortly after; a blur that arrives first consumes it.
  let pending = shell.summon_pending.clone();
  thread::spawn(move || {
    thread::sleep(Duration::from_millis(400));
    pending.store(false, Ordering::SeqCst);
  });
  let _ = app.emit_to("main", "fastflow://navigate", serde_json::json!({ "view": view.clone() }));
  let _ = app.emit_to("dock", "fastflow://dock-state", serde_json::json!({ "active": view }));
}

fn hide_workspace_inner(app: &AppHandle) {
  if let Some(workspace) = app.get_webview_window("main") {
    let _ = workspace.hide();
  }
  let shell = app.state::<ShellState>();
  *shell.active.lock().unwrap() = None;
  let _ = app.emit_to("dock", "fastflow://dock-state", serde_json::json!({ "active": null }));
}

fn toggle_workspace(app: &AppHandle) {
  let Some(workspace) = app.get_webview_window("main") else {
    return;
  };
  if workspace.is_visible().unwrap_or(false) {
    hide_workspace_inner(app);
  } else {
    let view = app.state::<ShellState>().last_view.lock().unwrap().clone();
    summon(app, view);
  }
}

/// Grow/shrink the dock window with the font-scale preference, keeping its
/// on-screen centre fixed so the rail appears to expand in place.
#[tauri::command]
fn set_dock_scale(app: AppHandle, scale: f64) -> Result<(), String> {
  let dock = app.get_webview_window("dock").ok_or("dock window missing")?;
  let s = scale.clamp(0.8, 1.6);
  let old = dock.outer_size().map_err(|error| error.to_string())?;
  dock
    .set_size(LogicalSize::new((84.0 * s).round(), (480.0 * s).round()))
    .map_err(|error| error.to_string())?;
  let new_size = dock.outer_size().map_err(|error| error.to_string())?;
  let position = dock.outer_position().map_err(|error| error.to_string())?;
  let dx = (old.width as i32 - new_size.width as i32) / 2;
  let dy = (old.height as i32 - new_size.height as i32) / 2;
  if dx != 0 || dy != 0 {
    let _ = dock.set_position(PhysicalPosition::new(position.x + dx, position.y + dy));
  }
  clamp_dock(&dock);
  Ok(())
}

/// Place the workspace next to the dock (flipping to its left when the screen
/// edge is close), vertically centred on the dock and clamped to the work area.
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
  let gap = (6.0 * scale).round() as i32;
  let left = area.position.x;
  let top = area.position.y;
  let right = area.position.x + area.size.width as i32;
  let bottom = area.position.y + area.size.height as i32;
  let mut x = dock_position.x + dock_size.width as i32 + gap;
  if x + size.width as i32 > right - 8 {
    x = dock_position.x - size.width as i32 - gap;
  }
  x = x.clamp(left + 8, (right - size.width as i32 - 8).max(left + 8));
  let y = (dock_position.y + dock_size.height as i32 / 2 - size.height as i32 / 2)
    .clamp(top + 8, (bottom - size.height as i32 - 8).max(top + 8));
  workspace
    .set_position(PhysicalPosition::new(x, y))
    .map_err(|error| error.to_string())
}

/// Restore the dock to its last position, or park it at the left edge of the
/// primary work area on first run; always keep it fully on screen.
fn restore_dock_position(dock: &WebviewWindow, data_dir: &std::path::Path) {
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
        let x = area.position.x + (16.0 * scale).round() as i32;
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
  let toggle = MenuItem::with_id(app, "toggle", "显示 / 隐藏工作区", true, None::<&str>)?;
  let quit = MenuItem::with_id(app, "quit", "退出 FastFlow", true, None::<&str>)?;
  let menu = Menu::with_items(app, &[&toggle, &quit])?;
  TrayIconBuilder::with_id("fastflow-tray")
    .icon(app.default_window_icon().expect("default window icon").clone())
    .menu(&menu)
    .show_menu_on_left_click(false)
    .tooltip("FastFlow · 常驻工具条")
    .on_menu_event(|app, event| match event.id.as_ref() {
      "toggle" => toggle_workspace(app),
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
        toggle_workspace(tray.app_handle());
      }
    })
    .build(app)?;
  Ok(())
}

fn main() {
  let shell = ShellState {
    active: Mutex::new(None),
    last_view: Mutex::new("tasks".to_string()),
    summon_pending: Arc::new(AtomicBool::new(false)),
  };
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

      // Dock: restore position, remember it while the user drags the rail.
      if let Some(dock) = app.get_webview_window("dock") {
        restore_dock_position(&dock, &app_data_dir);
        let handle = app.handle().clone();
        let dir = app_data_dir.clone();
        let saving = Arc::new(AtomicBool::new(false));
        let saving_handler = saving.clone();
        dock.on_window_event(move |event| {
          let WindowEvent::Moved(_) = event else {
            return;
          };
          if saving_handler.swap(true, Ordering::SeqCst) {
            return;
          }
          let handle = handle.clone();
          let dir = dir.clone();
          let saving = saving_handler.clone();
          thread::spawn(move || {
            thread::sleep(Duration::from_millis(350));
            if let Some(dock) = handle.get_webview_window("dock") {
              if let Ok(position) = dock.outer_position() {
                let _ = fs::write(
                  dir.join("dock-window.json"),
                  format!("{{\"x\":{},\"y\":{}}}", position.x, position.y),
                );
              }
            }
            saving.store(false, Ordering::SeqCst);
          });
        });
      }

      // The workspace starts hidden: it is created visible so WebView2 attaches
      // its compositor (windows created hidden stay blank on Windows), then hidden
      // immediately — the boot page is fully transparent, so nothing flashes.
      if let Some(workspace) = app.get_webview_window("main") {
        let _ = workspace.hide();
        let handle = app.handle().clone();
        let pending = app.state::<ShellState>().summon_pending.clone();
        workspace.on_window_event(move |event| {
          if !matches!(event, WindowEvent::Focused(false)) {
            return;
          }
          let handle = handle.clone();
          let pending = pending.clone();
          thread::spawn(move || {
            thread::sleep(Duration::from_millis(260));
            if pending.swap(false, Ordering::SeqCst) {
              return;
            }
            if let Some(workspace) = handle.get_webview_window("main") {
              if workspace.is_visible().unwrap_or(false) {
                let _ = workspace.hide();
                let _ = handle.emit_to(
                  "dock",
                  "fastflow://dock-state",
                  serde_json::json!({ "active": null }),
                );
              }
            }
          });
        });
      }

      app
        .handle()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;
      // The global toggle is a convenience, not a requirement: if another app
      // already owns the shortcut we fall back and keep running.
      for shortcut in ["CommandOrControl+Shift+Space", "CommandOrControl+Alt+Space"] {
        match app.global_shortcut().on_shortcut(shortcut, move |app, _shortcut, event| {
          if event.state != ShortcutState::Pressed {
            return;
          }
          toggle_workspace(app);
        }) {
          Ok(()) => break,
          Err(error) => eprintln!("global shortcut {shortcut} unavailable: {error}"),
        }
      }

      // UI acceptance runs can auto-open a token: FASTFLOW_AUTOSHOW=tasks
      if let Ok(token) = std::env::var("FASTFLOW_AUTOSHOW") {
        let handle = app.handle().clone();
        let token = if token.is_empty() { "tasks".to_string() } else { token };
        thread::spawn(move || {
          thread::sleep(Duration::from_millis(1200));
          summon(&handle, token);
        });
      }

      setup_tray(app)?;
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      load_workspace_state,
      save_workspace_state,
      get_dock_active,
      summon_workspace,
      hide_workspace,
      set_workspace_size,
      set_dock_scale
    ])
    .run(tauri::generate_context!())
    .expect("error while running FastFlow");
}
