#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension};
use std::{fs, path::PathBuf};
use tauri::{Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

struct AppState {
    database_path: PathBuf,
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
fn hide_window(window: tauri::Window) -> Result<(), String> {
    window.hide().map_err(|error| error.to_string())
}

#[tauri::command]
fn close_window(window: tauri::Window) -> Result<(), String> {
    window.close().map_err(|error| error.to_string())
}

#[tauri::command]
fn resize_window(window: tauri::Window, width: f64, height: f64) -> Result<(), String> {
    window
        .set_size(tauri::Size::Logical(tauri::LogicalSize::new(width, height)))
        .map_err(|error| error.to_string())?;
    window.center().map_err(|error| error.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&app_data_dir)?;
            let database_path = app_data_dir.join("fastflow.sqlite3");
            open_database(&database_path).map_err(std::io::Error::other)?;
            app.manage(AppState { database_path });
            let handle = app.handle().clone();
            app.handle()
                .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;
            app.global_shortcut().on_shortcut(
                "CommandOrControl+Shift+Space",
                move |_app, _shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    if let Some(window) = handle.get_webview_window("main") {
                        if window.is_visible().unwrap_or(false) {
                            let _ = window.hide();
                        } else {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                },
            )?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_workspace_state,
            save_workspace_state,
            hide_window,
            close_window,
            resize_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running FastFlow");
}
