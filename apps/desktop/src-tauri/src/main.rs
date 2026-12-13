#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent_server;

use agent_server::{
    create_agent_token_in_db, list_agent_tokens_in_db, revoke_agent_token_in_db, start_loopback_server,
    AgentServerInfo, AgentTokenInfo, CreatedAgentToken,
};
use rusqlite::{params, params_from_iter, types::{Value as SqlValue, ValueRef}, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const WORKSPACE_DEFAULT_SIZE: (f64, f64) = (940.0, 640.0);
const KANBAN_DEFAULT_SIZE: (f64, f64) = (1180.0, 680.0);
// Dock window is 84px wide wrapping the centered 52px rounded capsule (16px transparent shadow buffer on each side).
// Pulling the panel 8px closer to the Dock window outer edge produces an exact 8px optical gap.
const DOCK_OPTICAL_OVERLAP_PX: f64 = -8.0;

struct AppState {
    #[allow(dead_code)]
    app_data_dir: PathBuf,
    #[allow(dead_code)]
    database_path: PathBuf,
    db: Mutex<Connection>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DroppedImagePayload {
    name: String,
    mime: String,
    bytes: Vec<u8>,
}

#[derive(Deserialize)]
struct SqlStatement {
    sql: String,
    #[serde(default)]
    params: Vec<serde_json::Value>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PanelStatePayload {
    view: String,
    theme: String,
    panel_visible: bool,
    pinned: bool,
    auto_hide_on_blur: bool,
    sync_connected: bool,
    sync_state: String,
    pending_ledger_count: usize,
    pending_board_count: usize,
}

struct ShellState {
    view: Mutex<String>,
    theme: Mutex<String>,
    panel_visible: AtomicBool,
    pinned: AtomicBool,
    auto_hide_on_blur: AtomicBool,
    sync_connected: AtomicBool,
    sync_state: Mutex<String>,
    pending_ledger_count: AtomicUsize,
    pending_board_count: AtomicUsize,
    dock_visible: AtomicBool,
    user_positioned: AtomicBool,
    size_group: Mutex<String>,
    group_sizes: Mutex<HashMap<String, (f64, f64)>>,
    programmatic_resize: Arc<AtomicBool>,
    programmatic_move: Arc<AtomicBool>,
    summon_guard: Arc<AtomicBool>,
    capture_summon_guard: Arc<AtomicBool>,
    capture_dirty: Arc<AtomicBool>,
    blur_lock: Arc<AtomicBool>,
    dock_focused: Arc<AtomicBool>,
    main_focused: Arc<AtomicBool>,
    main_last_blur: Arc<Mutex<Option<Instant>>>,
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
            auto_hide_on_blur: AtomicBool::new(false),
            sync_connected: AtomicBool::new(false),
            sync_state: Mutex::new("offline".to_string()),
            pending_ledger_count: AtomicUsize::new(0),
            pending_board_count: AtomicUsize::new(0),
            dock_visible: AtomicBool::new(true),
            user_positioned: AtomicBool::new(false),
            size_group: Mutex::new("workspace".to_string()),
            group_sizes: Mutex::new(group_sizes),
            programmatic_resize: Arc::new(AtomicBool::new(false)),
            programmatic_move: Arc::new(AtomicBool::new(false)),
            summon_guard: Arc::new(AtomicBool::new(false)),
            capture_summon_guard: Arc::new(AtomicBool::new(false)),
            capture_dirty: Arc::new(AtomicBool::new(false)),
            blur_lock: Arc::new(AtomicBool::new(false)),
            dock_focused: Arc::new(AtomicBool::new(false)),
            main_focused: Arc::new(AtomicBool::new(true)),
            main_last_blur: Arc::new(Mutex::new(None)),
        }
    }

    fn snapshot(&self) -> PanelStatePayload {
        PanelStatePayload {
            view: self.view.lock().unwrap().clone(),
            theme: self.theme.lock().unwrap().clone(),
            panel_visible: self.panel_visible.load(Ordering::SeqCst),
            pinned: self.pinned.load(Ordering::SeqCst),
            auto_hide_on_blur: self.auto_hide_on_blur.load(Ordering::SeqCst),
            sync_connected: self.sync_connected.load(Ordering::SeqCst),
            sync_state: self.sync_state.lock().unwrap().clone(),
            pending_ledger_count: self.pending_ledger_count.load(Ordering::SeqCst),
            pending_board_count: self.pending_board_count.load(Ordering::SeqCst),
        }
    }
}

fn open_database(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open(path).map_err(|error| error.to_string())?;
    connection
        .execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             CREATE TABLE IF NOT EXISTS workspace_state (
                 id INTEGER PRIMARY KEY CHECK (id = 1),
                 payload TEXT NOT NULL,
                 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
             );
             CREATE TABLE IF NOT EXISTS fastflow_entities (
                 entity_type TEXT NOT NULL,
                 id TEXT NOT NULL,
                 payload TEXT NOT NULL,
                 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                 PRIMARY KEY (entity_type, id)
             );
             CREATE TABLE IF NOT EXISTS fastflow_outbox (
                 id TEXT PRIMARY KEY,
                 payload TEXT NOT NULL,
                 status TEXT NOT NULL DEFAULT 'pending',
                 occurred_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_fastflow_outbox_status_occurred
                 ON fastflow_outbox (status, occurred_at);
             CREATE TABLE IF NOT EXISTS fastflow_meta (
                 id TEXT PRIMARY KEY,
                 payload TEXT NOT NULL,
                 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
             );
             CREATE TABLE IF NOT EXISTS fastflow_receipts (
                 id TEXT PRIMARY KEY,
                 bill_id TEXT,
                 sha256 TEXT NOT NULL,
                 mime TEXT NOT NULL,
                 size_bytes INTEGER NOT NULL,
                 thumb_data_url TEXT NOT NULL,
                 local_path TEXT,
                 remote_url TEXT,
                 created_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_fastflow_receipts_sha256
                 ON fastflow_receipts (sha256);",
        )
        .map_err(|error| error.to_string())?;
    agent_server::ensure_v030_tables(&connection)?;
    Ok(connection)
}

fn json_to_sql_value(value: serde_json::Value) -> SqlValue {
    match value {
        serde_json::Value::Null => SqlValue::Null,
        serde_json::Value::Bool(flag) => SqlValue::Integer(if flag { 1 } else { 0 }),
        serde_json::Value::Number(num) => {
            if let Some(int_val) = num.as_i64() {
                SqlValue::Integer(int_val)
            } else if let Some(float_val) = num.as_f64() {
                SqlValue::Real(float_val)
            } else {
                SqlValue::Text(num.to_string())
            }
        }
        serde_json::Value::String(text) => SqlValue::Text(text),
        other => SqlValue::Text(other.to_string()),
    }
}

fn sql_value_to_json(value: ValueRef<'_>) -> serde_json::Value {
    match value {
        ValueRef::Null => serde_json::Value::Null,
        ValueRef::Integer(i) => serde_json::Value::Number(i.into()),
        ValueRef::Real(f) => serde_json::Number::from_f64(f)
            .map(serde_json::Value::Number)
            .unwrap_or(serde_json::Value::Null),
        ValueRef::Text(bytes) => serde_json::Value::String(String::from_utf8_lossy(bytes).into_owned()),
        ValueRef::Blob(bytes) => {
            serde_json::Value::Array(bytes.iter().map(|b| serde_json::Value::from(*b)).collect())
        }
    }
}

fn sqlite_execute_inner(
    connection: &Connection,
    sql: &str,
    params: Vec<serde_json::Value>,
) -> Result<(), String> {
    let bound: Vec<SqlValue> = params.into_iter().map(json_to_sql_value).collect();
    connection
        .execute(sql, params_from_iter(bound))
        .map(|_| ())
        .map_err(|error| error.to_string())
}

fn sqlite_query_inner(
    connection: &Connection,
    sql: &str,
    params: Vec<serde_json::Value>,
) -> Result<Vec<serde_json::Value>, String> {
    let bound: Vec<SqlValue> = params.into_iter().map(json_to_sql_value).collect();
    let mut stmt = connection.prepare(sql).map_err(|error| error.to_string())?;
    let column_names: Vec<String> = stmt
        .column_names()
        .into_iter()
        .map(|name| name.to_string())
        .collect();
    let rows = stmt
        .query_map(params_from_iter(bound), |row| {
            let mut obj = serde_json::Map::with_capacity(column_names.len());
            for (index, name) in column_names.iter().enumerate() {
                let raw = row.get_ref(index)?;
                obj.insert(name.clone(), sql_value_to_json(raw));
            }
            Ok(serde_json::Value::Object(obj))
        })
        .map_err(|error| error.to_string())?;

    let mut result = Vec::new();
    for row in rows {
        result.push(row.map_err(|error| error.to_string())?);
    }
    Ok(result)
}

fn sqlite_execute_batch_inner(
    connection: &mut Connection,
    statements: Vec<SqlStatement>,
) -> Result<(), String> {
    let tx = connection.transaction().map_err(|error| error.to_string())?;
    for statement in statements {
        let bound: Vec<SqlValue> = statement.params.into_iter().map(json_to_sql_value).collect();
        tx.execute(&statement.sql, params_from_iter(bound))
            .map_err(|error| error.to_string())?;
    }
    tx.commit().map_err(|error| error.to_string())
}

#[tauri::command]
fn sqlite_execute(
    sql: String,
    params: Option<Vec<serde_json::Value>>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let connection = state.db.lock().map_err(|error| error.to_string())?;
    sqlite_execute_inner(&connection, &sql, params.unwrap_or_default())
}

#[tauri::command]
fn sqlite_query(
    sql: String,
    params: Option<Vec<serde_json::Value>>,
    state: State<'_, AppState>,
) -> Result<Vec<serde_json::Value>, String> {
    let connection = state.db.lock().map_err(|error| error.to_string())?;
    sqlite_query_inner(&connection, &sql, params.unwrap_or_default())
}

#[tauri::command]
fn sqlite_execute_batch(
    statements: Vec<SqlStatement>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut connection = state.db.lock().map_err(|error| error.to_string())?;
    sqlite_execute_batch_inner(&mut connection, statements)
}

#[tauri::command]
fn agent_server_info(state: State<'_, AgentServerInfo>) -> AgentServerInfo {
    state.inner().clone()
}

#[tauri::command]
fn agent_token_create(
    agent_id: String,
    label: String,
    allowed_project_ids: Option<Vec<String>>,
    state: State<'_, AppState>,
) -> Result<CreatedAgentToken, String> {
    let connection = state.db.lock().map_err(|error| error.to_string())?;
    create_agent_token_in_db(&connection, &agent_id, &label, allowed_project_ids)
}

#[tauri::command]
fn agent_token_list(state: State<'_, AppState>) -> Result<Vec<AgentTokenInfo>, String> {
    let connection = state.db.lock().map_err(|error| error.to_string())?;
    list_agent_tokens_in_db(&connection)
}

#[tauri::command]
fn agent_token_revoke(token_id: String, state: State<'_, AppState>) -> Result<bool, String> {
    let connection = state.db.lock().map_err(|error| error.to_string())?;
    revoke_agent_token_in_db(&connection, &token_id)
}

#[tauri::command]
fn load_workspace_state(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let connection = state.db.lock().map_err(|error| error.to_string())?;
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
    let connection = state.db.lock().map_err(|error| error.to_string())?;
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
    let _ = app.emit_to("main", "panel-state-changed", payload.clone());
    let _ = app.emit_to("capture", "panel-state-changed", payload);
}

fn arm_capture_summon_guard(shell: &ShellState, duration_ms: u64) {
    shell.capture_summon_guard.store(true, Ordering::SeqCst);
    let guard = shell.capture_summon_guard.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(duration_ms));
        guard.store(false, Ordering::SeqCst);
    });
}

fn position_capture_window(capture: &WebviewWindow, dock: Option<&WebviewWindow>, main_win: Option<&WebviewWindow>) {
    let monitor = dock
        .and_then(|d| d.current_monitor().ok().flatten())
        .or_else(|| main_win.and_then(|m| m.current_monitor().ok().flatten()))
        .or_else(|| capture.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        return;
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let cap_w = (580.0 * scale).round() as i32;
    let x = area.position.x + ((area.size.width as i32 - cap_w) / 2).max(0);
    let y = area.position.y + (84.0 * scale).round() as i32;
    let _ = capture.set_position(PhysicalPosition::new(x, y));
}

fn show_capture_window(app: &AppHandle) {
    let Some(capture) = app.get_webview_window("capture") else {
        // Fallback: focus main panel capture if capture window missing
        show_main_panel(app);
        let _ = app.emit_to("main", "fastflow://panel-command", serde_json::json!({ "kind": "capture" }));
        return;
    };
    let shell = app.state::<ShellState>();
    arm_capture_summon_guard(&shell, 420);
    let dock = app.get_webview_window("dock");
    let main_win = app.get_webview_window("main");
    position_capture_window(&capture, dock.as_ref(), main_win.as_ref());
    let _ = capture.show();
    let _ = capture.unminimize();
    let _ = capture.set_focus();
    let _ = app.emit_to("capture", "fastflow://capture-opened", serde_json::json!({}));
}

fn hide_capture_window(app: &AppHandle) {
    let shell = app.state::<ShellState>();
    shell.capture_dirty.store(false, Ordering::SeqCst);
    if let Some(capture) = app.get_webview_window("capture") {
        let _ = capture.hide();
    }
}

fn toggle_capture_window(app: &AppHandle) {
    let Some(capture) = app.get_webview_window("capture") else {
        show_capture_window(app);
        return;
    };
    let visible = capture.is_visible().unwrap_or(false);
    let focused = capture.is_focused().unwrap_or(false);
    if visible && focused {
        hide_capture_window(app);
    } else {
        show_capture_window(app);
    }
}

fn main_is_effectively_focused(shell: &ShellState, main_win: Option<&WebviewWindow>) -> bool {
    if main_win.and_then(|win| win.is_focused().ok()).unwrap_or(false) {
        return true;
    }
    if shell.main_focused.load(Ordering::SeqCst) {
        return true;
    }
    // When clicking a Dock button while main was active, Windows briefly transfers focus from main to dock.
    let blurred_recently = shell
        .main_last_blur
        .lock()
        .unwrap()
        .is_some_and(|at| at.elapsed() <= Duration::from_millis(420));
    blurred_recently && shell.dock_focused.load(Ordering::SeqCst)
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
    let normalized = if group == "kanban" || group == "board" || group == "schedule" {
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
    let main_win = app.get_webview_window("main");
    let visible = shell.panel_visible.load(Ordering::SeqCst)
        && main_win
            .as_ref()
            .and_then(|win| win.is_visible().ok())
            .unwrap_or(false);
    let effectively_focused = main_is_effectively_focused(&shell, main_win.as_ref());

    // Intuitive Desktop Toggle:
    // - If visible AND currently focused on the same view -> hide immediately.
    // - If visible but covered by another app (!focused) -> bring to front & focus, NEVER hide!
    if visible && effectively_focused && current_view == normalized_view {
        hide_main_panel(&app);
        return Ok(());
    }

    *shell.view.lock().unwrap() = normalized_view.clone();
    let target_group = if normalized_view == "board" {
        "kanban"
    } else {
        "workspace"
    };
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
    toggle_capture_window(&app);
    Ok(())
}

#[tauri::command]
fn capture_set_dirty(shell: State<'_, ShellState>, dirty: bool) {
    shell.capture_dirty.store(dirty, Ordering::SeqCst);
}

#[tauri::command]
fn capture_show(app: AppHandle) -> Result<(), String> {
    show_capture_window(&app);
    Ok(())
}

#[tauri::command]
fn capture_hide(app: AppHandle) -> Result<(), String> {
    hide_capture_window(&app);
    Ok(())
}

#[tauri::command]
fn capture_dispatch_to_panel(
    app: AppHandle,
    payload: serde_json::Value,
    show_panel: Option<bool>,
) -> Result<(), String> {
    if show_panel.unwrap_or(false) {
        show_main_panel(&app);
    }
    let _ = app.emit_to("main", "fastflow://capture-dispatch", payload);
    Ok(())
}

#[tauri::command]
fn panel_set_auto_hide_on_blur(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let shell = app.state::<ShellState>();
    shell.auto_hide_on_blur.store(enabled, Ordering::SeqCst);
    broadcast_state(&app);
    Ok(enabled)
}

fn validate_receipt_sha256(sha256: &str) -> Result<(), String> {
    if sha256.len() != 64 || !sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("无效的凭证 SHA-256 摘要".to_string());
    }
    Ok(())
}

fn save_receipt_blob_inner(app_data_dir: &Path, sha256: &str, bytes: &[u8]) -> Result<String, String> {
    validate_receipt_sha256(sha256)?;
    if bytes.is_empty() || bytes.len() > 15 * 1024 * 1024 {
        return Err("凭证文件大小不合法（需在 1B ~ 15MB 之间）".to_string());
    }
    let dir = app_data_dir.join("receipts");
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let path = dir.join(format!("{}.webp", sha256.to_ascii_lowercase()));
    if !path.exists() {
        fs::write(&path, bytes).map_err(|error| error.to_string())?;
    }
    Ok(path.to_string_lossy().into_owned())
}

fn read_receipt_blob_inner(app_data_dir: &Path, sha256: &str) -> Result<Option<Vec<u8>>, String> {
    validate_receipt_sha256(sha256)?;
    let path = app_data_dir
        .join("receipts")
        .join(format!("{}.webp", sha256.to_ascii_lowercase()));
    if !path.exists() {
        return Ok(None);
    }
    fs::read(&path).map(Some).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_receipt_blob(sha256: String, bytes: Vec<u8>, state: State<'_, AppState>) -> Result<String, String> {
    save_receipt_blob_inner(&state.app_data_dir, &sha256, &bytes)
}

#[tauri::command]
fn read_receipt_blob(sha256: String, state: State<'_, AppState>) -> Result<Option<Vec<u8>>, String> {
    read_receipt_blob_inner(&state.app_data_dir, &sha256)
}

#[tauri::command]
fn read_dropped_image_file(path: String) -> Result<DroppedImagePayload, String> {
    let file_path = Path::new(&path);
    let ext = file_path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => return Err("仅支持拖入 PNG / JPG / WebP / GIF / BMP 图片凭证".to_string()),
    };
    let metadata = fs::metadata(file_path).map_err(|error| error.to_string())?;
    if metadata.len() > 15 * 1024 * 1024 {
        return Err("图片超过 15MB 上限".to_string());
    }
    let bytes = fs::read(file_path).map_err(|error| error.to_string())?;
    let name = file_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("receipt.png")
        .to_string();
    Ok(DroppedImagePayload {
        name,
        mime: mime.to_string(),
        bytes,
    })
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
    sync_state: Option<String>,
    pending_ledger_count: Option<usize>,
    pending_board_count: Option<usize>,
) -> Result<(), String> {
    let shell = app.state::<ShellState>();
    *shell.view.lock().unwrap() = view;
    *shell.theme.lock().unwrap() = theme;
    shell.pinned.store(pinned, Ordering::SeqCst);
    if let Some(connected) = sync_connected {
        shell.sync_connected.store(connected, Ordering::SeqCst);
    }
    if let Some(state_name) = sync_state {
        *shell.sync_state.lock().unwrap() = state_name;
    }
    if let Some(count) = pending_ledger_count {
        shell.pending_ledger_count.store(count, Ordering::SeqCst);
    }
    if let Some(count) = pending_board_count {
        shell.pending_board_count.store(count, Ordering::SeqCst);
    }
    let payload = shell.snapshot();
    let _ = app.emit_to("dock", "panel-state-changed", payload.clone());
    let _ = app.emit_to("capture", "panel-state-changed", payload);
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
    let capture_item = MenuItem::with_id(app, "show_capture", "极速捕捉浮条 (Ctrl+Shift+Space)", true, None::<&str>)?;
    let show_item = MenuItem::with_id(app, "show_panel", "呼出工作面板", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(app, "hide_panel", "隐藏工作面板", true, None::<&str>)?;
    let dock_item = MenuItem::with_id(app, "toggle_dock", "显示 / 隐藏侧边 Dock", true, None::<&str>)?;
    let reset_item = MenuItem::with_id(app, "reset_position", "重置窗口位置", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出快流", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&capture_item, &show_item, &hide_item, &dock_item, &reset_item, &quit_item])?;

    TrayIconBuilder::with_id("fastflow-tray")
        .icon(app.default_window_icon().expect("default window icon").clone())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("快流 FastFlow v0.3.0 · 人机协同研发控制台")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show_capture" => show_capture_window(app),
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
        .manage(shell)
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&app_data_dir)?;
            let database_path = app_data_dir.join("fastflow.sqlite3");
            let db = open_database(&database_path).map_err(std::io::Error::other)?;
            let emit_handle = app.handle().clone();
            let agent_info = start_loopback_server(database_path.clone(), app_data_dir.clone(), move |event| {
                let _ = emit_handle.emit("fastflow://agent-mutated", event);
            })
            .unwrap_or_else(|_| AgentServerInfo {
                port: 0,
                bind_addr: String::new(),
                base_url: String::new(),
                running: false,
            });
            app.manage(agent_info);
            app.manage(AppState {
                app_data_dir: app_data_dir.clone(),
                database_path,
                db: Mutex::new(db),
            });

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
                let main_focused = shell_state.main_focused.clone();
                let main_last_blur = shell_state.main_last_blur.clone();
                let programmatic_resize = shell_state.programmatic_resize.clone();
                let programmatic_move = shell_state.programmatic_move.clone();

                workspace.on_window_event(move |event| match event {
                    WindowEvent::Focused(true) => {
                        main_focused.store(true, Ordering::SeqCst);
                    }
                    WindowEvent::Focused(false) => {
                        main_focused.store(false, Ordering::SeqCst);
                        *main_last_blur.lock().unwrap() = Some(Instant::now());
                        let handle = handle.clone();
                        let guard = guard.clone();
                        let blur_lock = blur_lock.clone();
                        let dock_focused = dock_focused.clone();
                        thread::spawn(move || {
                            // Main panel defaults to steady-state (auto_hide_on_blur = false).
                            // Only hide on blur if the user explicitly enabled opt-in geek auto-hide.
                            if !handle.state::<ShellState>().auto_hide_on_blur.load(Ordering::SeqCst) {
                                return;
                            }
                            thread::sleep(Duration::from_millis(160));
                            if guard.load(Ordering::SeqCst)
                                || blur_lock.load(Ordering::SeqCst)
                                || dock_focused.load(Ordering::SeqCst)
                            {
                                return;
                            }
                            let shell = handle.state::<ShellState>();
                            if !shell.auto_hide_on_blur.load(Ordering::SeqCst)
                                || shell.pinned.load(Ordering::SeqCst)
                            {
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

            if let Some(capture) = app.get_webview_window("capture") {
                disable_window_rounding(&capture);
                let shell_state = app.state::<ShellState>();
                let handle = app.handle().clone();
                let cap_guard = shell_state.capture_summon_guard.clone();
                let cap_dirty = shell_state.capture_dirty.clone();
                capture.on_window_event(move |event| match event {
                    WindowEvent::Focused(false) => {
                        let handle = handle.clone();
                        let cap_guard = cap_guard.clone();
                        let cap_dirty = cap_dirty.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(140));
                            // Smart dirty protection: never auto-hide Spotlight while user has draft text or pasted receipt
                            if cap_guard.load(Ordering::SeqCst) || cap_dirty.load(Ordering::SeqCst) {
                                return;
                            }
                            if let Some(cap_win) = handle.get_webview_window("capture") {
                                if cap_win.is_focused().unwrap_or(false) {
                                    return;
                                }
                                if cap_win.is_visible().unwrap_or(false) {
                                    hide_capture_window(&handle);
                                }
                            }
                        });
                    }
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        hide_capture_window(&handle);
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
                    toggle_capture_window(app);
                }) {
                    Ok(()) => break,
                    Err(error) => eprintln!("global shortcut {shortcut} unavailable: {error}"),
                }
            }

            setup_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sqlite_execute,
            sqlite_query,
            sqlite_execute_batch,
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
            panel_set_auto_hide_on_blur,
            panel_set_size_group,
            panel_sync_state,
            capture_set_dirty,
            capture_show,
            capture_hide,
            capture_dispatch_to_panel,
            read_dropped_image_file,
            save_receipt_blob,
            read_receipt_blob,
            agent_server_info,
            agent_token_create,
            agent_token_list,
            agent_token_revoke
        ])
        .run(tauri::generate_context!())
        .expect("error while running FastFlow");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_tmp_root() -> PathBuf {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("test-tmp");
        let _ = fs::create_dir_all(&dir);
        dir
    }

    fn temp_db_path(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        test_tmp_root().join(format!("fastflow-{label}-{nanos}.sqlite3"))
    }

    #[test]
    fn opens_wal_database_and_persists_entities_across_reopen() {
        let path = temp_db_path("persist");
        {
            let conn = open_database(&path).expect("open db");
            let mode: String = conn
                .query_row("PRAGMA journal_mode", [], |row| row.get(0))
                .expect("read journal_mode");
            assert_eq!(mode.to_lowercase(), "wal");
            let fk: i64 = conn
                .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
                .expect("read foreign_keys");
            assert_eq!(fk, 1);

            sqlite_execute_inner(
                &conn,
                "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES (?, ?, ?)",
                vec![
                    serde_json::json!("task"),
                    serde_json::json!("task-1"),
                    serde_json::json!("{\"id\":\"task-1\",\"title\":\"原生 SQLite 持久化\"}"),
                ],
            )
            .expect("insert entity");
        }

        // Reopen database to simulate app restart
        {
            let conn = open_database(&path).expect("reopen db");
            let rows = sqlite_query_inner(
                &conn,
                "SELECT id, payload FROM fastflow_entities WHERE entity_type = ?",
                vec![serde_json::json!("task")],
            )
            .expect("query entity");
            assert_eq!(rows.len(), 1);
            assert_eq!(rows[0]["id"], "task-1");
            assert!(rows[0]["payload"]
                .as_str()
                .unwrap()
                .contains("原生 SQLite 持久化"));
        }

        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(path.with_extension("sqlite3-wal"));
        let _ = fs::remove_file(path.with_extension("sqlite3-shm"));
    }

    #[test]
    fn batch_transaction_rolls_back_on_error_and_preserves_legacy_snapshot() {
        let path = temp_db_path("batch");
        let mut conn = open_database(&path).expect("open db");
        conn.execute(
            "INSERT INTO workspace_state (id, payload) VALUES (1, ?1)",
            params!["{\"tasks\":[]}"],
        )
        .expect("insert legacy snapshot");

        let failed = sqlite_execute_batch_inner(
            &mut conn,
            vec![
                SqlStatement {
                    sql: "INSERT INTO fastflow_meta (id, payload) VALUES (?, ?)".into(),
                    params: vec![serde_json::json!("k1"), serde_json::json!("v1")],
                },
                SqlStatement {
                    sql: "INSERT INTO nonexistent_table (id) VALUES (?)".into(),
                    params: vec![serde_json::json!("boom")],
                },
            ],
        );
        assert!(failed.is_err());

        let rows = sqlite_query_inner(
            &conn,
            "SELECT id FROM fastflow_meta WHERE id = ?",
            vec![serde_json::json!("k1")],
        )
        .expect("query meta");
        assert!(rows.is_empty());

        let legacy: Option<String> = conn
            .query_row("SELECT payload FROM workspace_state WHERE id = 1", [], |row| {
                row.get(0)
            })
            .optional()
            .expect("read legacy");
        assert_eq!(legacy.as_deref(), Some("{\"tasks\":[]}"));

        drop(conn);
        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(path.with_extension("sqlite3-wal"));
        let _ = fs::remove_file(path.with_extension("sqlite3-shm"));
    }

    #[test]
    fn saves_deduplicates_reads_receipt_blobs_and_rejects_invalid_sha256() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let temp_dir = test_tmp_root().join(format!("fastflow-receipts-{nanos}"));
        let sha = "a".repeat(64);
        let payload = b"RIFFWEBP-test-receipt-bytes".to_vec();

        // Reject invalid / path-traversal sha256
        assert!(save_receipt_blob_inner(&temp_dir, "../escape", &payload).is_err());
        assert!(read_receipt_blob_inner(&temp_dir, "short").is_err());

        // Missing blob returns None
        assert_eq!(read_receipt_blob_inner(&temp_dir, &sha).unwrap(), None);

        // Save and read roundtrip
        let saved_path = save_receipt_blob_inner(&temp_dir, &sha, &payload).expect("save receipt");
        assert!(Path::new(&saved_path).exists());
        let loaded = read_receipt_blob_inner(&temp_dir, &sha).expect("read receipt");
        assert_eq!(loaded, Some(payload.clone()));

        // Deduplication: second save with same sha256 keeps existing file without error
        let second_path = save_receipt_blob_inner(&temp_dir, &sha, b"different-ignored").expect("dedup save");
        assert_eq!(second_path, saved_path);
        assert_eq!(read_receipt_blob_inner(&temp_dir, &sha).unwrap(), Some(payload));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn agent_loopback_handles_finance_isolation_claim_steer_and_outbox() {
        let path = temp_db_path("agent-loopback");
        let conn = open_database(&path).expect("open db with v0.3.0 tables");

        // Seed auth-session so outbox writes are verified, plus project (with secret monthlyBudget) & task
        conn.execute(
            "INSERT INTO fastflow_meta (id, payload) VALUES ('auth-session-v1', ?1)",
            params!["{\"workspaceId\":\"ws-1\",\"deviceId\":\"dev-1\"}"],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES ('project', 'p-1', ?1)",
            params!["{\"id\":\"p-1\",\"name\":\"核心\",\"maxConcurrency\":1,\"monthlyBudget\":99999}"],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES ('task', 't-1', ?1)",
            params!["{\"id\":\"t-1\",\"title\":\"桌面回环单\",\"projectId\":\"p-1\",\"column\":\"week\",\"completed\":false,\"version\":1,\"pendingHumanSteer\":{\"id\":\"st-1\",\"instruction\":\"保留圆角胶囊\",\"createdAt\":\"2026-12-13T10:00:00Z\",\"authorName\":\"老板\",\"deliveredAt\":null}}"],
        )
        .unwrap();

        let created = create_agent_token_in_db(&conn, "ag-1", "本地Agent", None).expect("create token");
        assert!(created.token.starts_with("ff_ag_"));
        assert_eq!(list_agent_tokens_in_db(&conn).unwrap().len(), 1);

        let mut headers = HashMap::new();
        headers.insert("host".into(), "127.0.0.1:18787".into());
        headers.insert("authorization".into(), format!("Bearer {}", created.token));

        // 1. Finance / sync endpoints must return 403 AGENT_FINANCE_FORBIDDEN
        let (status, _, body, _) =
            agent_server::handle_http_request(&conn, "GET", "/sync/pull", &headers, &[]);
        assert_eq!(status, 403);
        assert_eq!(body["code"], "AGENT_FINANCE_FORBIDDEN");

        // 2. Origin header must be blocked with 403 ORIGIN_FORBIDDEN (anti-CSRF)
        let mut csrf_headers = headers.clone();
        csrf_headers.insert("origin".into(), "https://evil.example".into());
        let (csrf_status, _, csrf_body, _) =
            agent_server::handle_http_request(&conn, "GET", "/agent/v1/health", &csrf_headers, &[]);
        assert_eq!(csrf_status, 403);
        assert_eq!(csrf_body["code"], "ORIGIN_FORBIDDEN");

        // 3. Claim task -> succeeds, strips monthlyBudget, writes fastflow_outbox
        let (claim_status, _, claim_body, mutated) =
            agent_server::handle_http_request(&conn, "POST", "/agent/v1/tasks/t-1/claim", &headers, b"{}");
        assert_eq!(claim_status, 200);
        assert!(mutated.is_some());
        assert!(!claim_body.to_string().contains("99999"));
        let lease_token = claim_body["leaseToken"].as_str().unwrap().to_string();

        let outbox_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM fastflow_outbox WHERE status = 'pending'", [], |r| r.get(0))
            .unwrap();
        assert!(outbox_count >= 1);

        // 4. Progress/heartbeat piggybacks pendingHumanSteer
        let progress_payload = serde_json::json!({ "leaseToken": lease_token, "stage": 2 }).to_string();
        let (prog_status, _, prog_body, _) = agent_server::handle_http_request(
            &conn,
            "POST",
            "/agent/v1/tasks/t-1/progress",
            &headers,
            progress_payload.as_bytes(),
        );
        assert_eq!(prog_status, 200);
        assert_eq!(prog_body["humanSteer"]["instruction"], "保留圆角胶囊");

        // 5. Deliver moves task to review
        let deliver_payload = serde_json::json!({
            "leaseToken": lease_token,
            "summary": "回环联调通过",
            "verifyExitCode": 0
        })
        .to_string();
        let (del_status, _, del_body, _) = agent_server::handle_http_request(
            &conn,
            "POST",
            "/agent/v1/tasks/t-1/deliver",
            &headers,
            deliver_payload.as_bytes(),
        );
        assert_eq!(del_status, 200);
        assert_eq!(del_body["nextColumn"], "review");

        // 6. Revoking token invalidates future calls
        assert!(revoke_agent_token_in_db(&conn, &created.id).unwrap());
        let (revoked_status, _, _, _) =
            agent_server::handle_http_request(&conn, "GET", "/agent/v1/health", &headers, &[]);
        assert_eq!(revoked_status, 401);

        drop(conn);
        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(path.with_extension("sqlite3-wal"));
        let _ = fs::remove_file(path.with_extension("sqlite3-shm"));
    }

    #[test]
    fn agent_loopback_v031_multi_round_ask_checkpoint_reaper_immunity_and_delivery_history() {
        let path = temp_db_path("agent-loopback-v031");
        let conn = open_database(&path).expect("open db");

        conn.execute(
            "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES ('project', 'p-1', ?1)",
            params!["{\"id\":\"p-1\",\"name\":\"快流核心\",\"maxConcurrency\":2,\"monthlyBudget\":55555}"],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES ('task', 't-multi', ?1)",
            params!["{\"id\":\"t-multi\",\"title\":\"多轮追问与增量交付\",\"projectId\":\"p-1\",\"column\":\"week\",\"completed\":false,\"version\":1,\"retryCount\":0}"],
        )
        .unwrap();

        let created = create_agent_token_in_db(&conn, "ag-core", "全栈Agent", None).expect("token");
        let mut headers = HashMap::new();
        headers.insert("host".into(), "127.0.0.1:18787".into());
        headers.insert("authorization".into(), format!("Bearer {}", created.token));

        // Claim 1 -> Round 1 preflight ask_human
        let (c1_st, _, c1_body, _) =
            agent_server::handle_http_request(&conn, "POST", "/agent/v1/tasks/t-multi/claim", &headers, b"{}");
        assert_eq!(c1_st, 200);
        let lease1 = c1_body["leaseToken"].as_str().unwrap().to_string();

        let ask1_payload = serde_json::json!({
            "leaseToken": lease1,
            "mode": "ask_human",
            "question": "是否保留旧表结构？",
            "options": ["平滑兼容", "重建表"]
        })
        .to_string();
        let (a1_st, _, a1_body, _) = agent_server::handle_http_request(
            &conn,
            "POST",
            "/agent/v1/tasks/t-multi/preflight",
            &headers,
            ask1_payload.as_bytes(),
        );
        assert_eq!(a1_st, 200);
        assert_eq!(a1_body["round"], 1);
        assert_eq!(a1_body["retryCount"], 0);

        // Simulate human replying to Round 1 in local SQLite (as Desktop UI does)
        let mut t_after_a1: serde_json::Value = serde_json::from_str(
            &conn
                .query_row(
                    "SELECT payload FROM fastflow_entities WHERE entity_type = 'task' AND id = 't-multi'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .unwrap(),
        )
        .unwrap();
        t_after_a1["column"] = serde_json::json!("week");
        t_after_a1["executionState"] = serde_json::json!("queued");
        t_after_a1["pendingDecision"] = serde_json::Value::Null;
        t_after_a1["clarificationThread"][0]["humanAnswer"] = serde_json::json!({
            "selectedOption": "平滑兼容",
            "freeText": "无损升级旧库",
            "combinedReply": "已选「平滑兼容」；补充说明：无损升级旧库",
            "answeredBy": "林致远",
            "answeredAt": "2026-12-13T10:05:00Z"
        });
        conn.execute(
            "UPDATE fastflow_entities SET payload = ?1 WHERE entity_type = 'task' AND id = 't-multi'",
            params![t_after_a1.to_string()],
        )
        .unwrap();

        // Claim 2 -> carries Round 1 answer -> mid_coding /ask with workBranch checkpoint
        let (c2_st, _, c2_body, _) =
            agent_server::handle_http_request(&conn, "POST", "/agent/v1/tasks/t-multi/claim", &headers, b"{}");
        assert_eq!(c2_st, 200);
        assert!(c2_body["dispatchBrief"]["renderedSystemPrompt"]
            .as_str()
            .unwrap()
            .contains("无损升级旧库"));
        let lease2 = c2_body["leaseToken"].as_str().unwrap().to_string();

        let ask2_payload = serde_json::json!({
            "leaseToken": lease2,
            "phase": "mid_coding",
            "question": "检查点分支名是否沿用 feat/v031？",
            "checkpoint": {
                "workBranch": "feat/v031-rust-cp",
                "completedSummary": "已完成 SQLite 升级",
                "progressStage": 2
            }
        })
        .to_string();
        let (a2_st, _, a2_body, _) = agent_server::handle_http_request(
            &conn,
            "POST",
            "/agent/v1/tasks/t-multi/ask",
            &headers,
            ask2_payload.as_bytes(),
        );
        assert_eq!(a2_st, 200);
        assert_eq!(a2_body["round"], 2);
        assert_eq!(a2_body["phase"], "mid_coding");
        assert_eq!(a2_body["retryCount"], 0);

        // Reaper running far in the future must NOT reap a waiting needs_decision task!
        let reaped = agent_server::reap_expired_leases_in_db(&conn, "2099-01-01T00:00:00Z");
        assert_eq!(reaped, 0);

        // Claim while waiting must return 423 AWAITING_DECISION
        let (wait_st, _, wait_body, _) =
            agent_server::handle_http_request(&conn, "POST", "/agent/v1/tasks/t-multi/claim", &headers, b"{}");
        assert_eq!(wait_st, 423);
        assert_eq!(wait_body["code"], "AWAITING_DECISION");

        // Human answers Round 2
        let mut t_after_a2: serde_json::Value = serde_json::from_str(
            &conn
                .query_row(
                    "SELECT payload FROM fastflow_entities WHERE entity_type = 'task' AND id = 't-multi'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .unwrap(),
        )
        .unwrap();
        t_after_a2["column"] = serde_json::json!("week");
        t_after_a2["executionState"] = serde_json::json!("queued");
        t_after_a2["pendingDecision"] = serde_json::Value::Null;
        t_after_a2["clarificationThread"][1]["humanAnswer"] = serde_json::json!({
            "freeText": "是的，继续在 feat/v031-rust-cp 推进",
            "combinedReply": "是的，继续在 feat/v031-rust-cp 推进",
            "answeredBy": "林致远",
            "answeredAt": "2026-12-13T10:15:00Z"
        });
        conn.execute(
            "UPDATE fastflow_entities SET payload = ?1 WHERE entity_type = 'task' AND id = 't-multi'",
            params![t_after_a2.to_string()],
        )
        .unwrap();

        // Claim 3 -> restores latestCheckpoint & delivers Round 1 + Round 2 with changesSinceLastReject
        let (c3_st, _, c3_body, _) =
            agent_server::handle_http_request(&conn, "POST", "/agent/v1/tasks/t-multi/claim", &headers, b"{}");
        assert_eq!(c3_st, 200);
        assert_eq!(c3_body["task"]["retryCount"], 0);
        assert_eq!(c3_body["dispatchBrief"]["latestCheckpoint"]["workBranch"], "feat/v031-rust-cp");
        assert!(c3_body["dispatchBrief"]["renderedSystemPrompt"]
            .as_str()
            .unwrap()
            .contains("feat/v031-rust-cp"));

        let lease3 = c3_body["leaseToken"].as_str().unwrap().to_string();
        let del1_payload = serde_json::json!({
            "leaseToken": lease3,
            "summary": "第1版交付",
            "branch": "feat/v031-rust-cp",
            "verifyExitCode": 0
        })
        .to_string();
        let (d1_st, _, d1_body, _) = agent_server::handle_http_request(
            &conn,
            "POST",
            "/agent/v1/tasks/t-multi/deliver",
            &headers,
            del1_payload.as_bytes(),
        );
        assert_eq!(d1_st, 200);
        assert_eq!(d1_body["round"], 1);

        // Simulate human reject -> Claim 4 -> Deliver Round 2 with changesSinceLastReject
        let mut t_rej: serde_json::Value = serde_json::from_str(
            &conn
                .query_row(
                    "SELECT payload FROM fastflow_entities WHERE entity_type = 'task' AND id = 't-multi'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .unwrap(),
        )
        .unwrap();
        t_rej["column"] = serde_json::json!("week");
        t_rej["executionState"] = serde_json::json!("queued");
        t_rej["retryCount"] = serde_json::json!(1);
        t_rej["lastFeedback"] = serde_json::json!({
            "round": 1,
            "reason": "请补充边界测试",
            "reviewerName": "林致远",
            "createdAt": "2026-12-13T10:30:00Z"
        });
        conn.execute(
            "UPDATE fastflow_entities SET payload = ?1 WHERE entity_type = 'task' AND id = 't-multi'",
            params![t_rej.to_string()],
        )
        .unwrap();

        let (c4_st, _, c4_body, _) =
            agent_server::handle_http_request(&conn, "POST", "/agent/v1/tasks/t-multi/claim", &headers, b"{}");
        assert_eq!(c4_st, 200);
        assert!(c4_body["dispatchBrief"]["renderedSystemPrompt"]
            .as_str()
            .unwrap()
            .contains("请补充边界测试"));

        let lease4 = c4_body["leaseToken"].as_str().unwrap().to_string();
        let del2_payload = serde_json::json!({
            "leaseToken": lease4,
            "summary": "第2版交付完成",
            "changesSinceLastReject": "已补充 Rust 回环多轮问答边界测试",
            "verifyExitCode": 0
        })
        .to_string();
        let (d2_st, _, d2_body, _) = agent_server::handle_http_request(
            &conn,
            "POST",
            "/agent/v1/tasks/t-multi/deliver",
            &headers,
            del2_payload.as_bytes(),
        );
        assert_eq!(d2_st, 200);
        assert_eq!(d2_body["round"], 2);
        assert_eq!(d2_body["receipt"]["changesSinceLastReject"], "已补充 Rust 回环多轮问答边界测试");
        assert_eq!(d2_body["receipt"]["previousRejectReason"], "请补充边界测试");

        drop(conn);
        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(path.with_extension("sqlite3-wal"));
        let _ = fs::remove_file(path.with_extension("sqlite3-shm"));
    }
}
