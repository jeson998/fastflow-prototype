use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{hash_map::RandomState, HashMap, HashSet},
    hash::{BuildHasher, Hasher},
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const DEFAULT_LEASE_SECS: i64 = 1200;
const DEFAULT_MAX_RETRIES: i64 = 3;
static NONCE_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentServerInfo {
    pub port: u16,
    pub bind_addr: String,
    pub base_url: String,
    pub running: bool,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTokenInfo {
    pub id: String,
    pub agent_id: String,
    pub label: String,
    pub token_prefix: String,
    pub scopes: Vec<String>,
    pub allowed_project_ids: Option<Vec<String>>,
    pub revoked_at: Option<String>,
    pub last_used_at: Option<String>,
    pub created_at: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedAgentToken {
    pub id: String,
    pub agent_id: String,
    pub label: String,
    pub token_prefix: String,
    pub token: String,
    pub created_at: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentMutatedEvent {
    pub task_id: String,
    pub event_type: String,
    pub occurred_at: String,
}

fn table_has_column(conn: &Connection, table: &str, column: &str) -> bool {
    let sql = format!("PRAGMA table_info({table})");
    let Ok(mut stmt) = conn.prepare(&sql) else {
        return false;
    };
    let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(1)) else {
        return false;
    };
    let found = rows
        .filter_map(|r| r.ok())
        .any(|name| name.eq_ignore_ascii_case(column));
    found
}

fn ensure_column_exists(conn: &Connection, table: &str, column: &str, alter_sql: &str) {
    if table_has_column(conn, table, column) {
        return;
    }
    if let Err(err) = conn.execute(alter_sql, []) {
        let msg = err.to_string().to_ascii_lowercase();
        if !msg.contains("duplicate column") {
            eprintln!("[fastflow] non-fatal column migration warning ({table}.{column}): {err}");
        }
    }
}

pub fn ensure_v030_tables(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS fastflow_task_events (
             seq INTEGER PRIMARY KEY AUTOINCREMENT,
             id TEXT NOT NULL UNIQUE,
             task_id TEXT NOT NULL,
             project_id TEXT,
             event_type TEXT NOT NULL,
             actor_id TEXT NOT NULL,
             actor_name TEXT NOT NULL,
             actor_type TEXT NOT NULL,
             summary TEXT NOT NULL,
             meta_json TEXT NOT NULL DEFAULT '{}',
             occurred_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS fastflow_task_leases (
             task_id TEXT PRIMARY KEY,
             project_id TEXT,
             holder_id TEXT NOT NULL,
             holder_name TEXT NOT NULL DEFAULT '',
             holder_type TEXT NOT NULL DEFAULT 'agent',
             lease_token TEXT NOT NULL UNIQUE,
             session_ref TEXT,
             assigned_model_id TEXT,
             assigned_provider TEXT,
             escalated_from_model_id TEXT,
             state TEXT NOT NULL DEFAULT 'active',
             claimed_at TEXT NOT NULL,
             last_heartbeat_at TEXT NOT NULL,
             expires_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS fastflow_agent_tokens (
             id TEXT PRIMARY KEY,
             agent_id TEXT NOT NULL,
             label TEXT NOT NULL,
             token_prefix TEXT NOT NULL,
             token_hash TEXT NOT NULL UNIQUE,
             scopes_json TEXT NOT NULL,
             allowed_project_ids_json TEXT,
             revoked_at TEXT,
             last_used_at TEXT,
             created_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS fastflow_project_rules (
             id TEXT PRIMARY KEY,
             project_id TEXT NOT NULL,
             content TEXT NOT NULL,
             source_task_id TEXT,
             created_by TEXT NOT NULL,
             status TEXT NOT NULL DEFAULT 'active',
             version INTEGER NOT NULL DEFAULT 1,
             created_at TEXT NOT NULL,
             updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS fastflow_orchestration_configs (
             stage_key TEXT PRIMARY KEY,
             payload TEXT NOT NULL,
             version INTEGER NOT NULL DEFAULT 1,
             updated_at TEXT NOT NULL
         );",
    )
    .map_err(|err| err.to_string())?;

    // Idempotent column upgrades for partial/older v0.3.x tables (never fails on existing columns)
    ensure_column_exists(
        conn,
        "fastflow_task_events",
        "meta_json",
        "ALTER TABLE fastflow_task_events ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "holder_name",
        "ALTER TABLE fastflow_task_leases ADD COLUMN holder_name TEXT NOT NULL DEFAULT ''",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "holder_type",
        "ALTER TABLE fastflow_task_leases ADD COLUMN holder_type TEXT NOT NULL DEFAULT 'agent'",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "session_ref",
        "ALTER TABLE fastflow_task_leases ADD COLUMN session_ref TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "assigned_model_id",
        "ALTER TABLE fastflow_task_leases ADD COLUMN assigned_model_id TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "assigned_provider",
        "ALTER TABLE fastflow_task_leases ADD COLUMN assigned_provider TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "escalated_from_model_id",
        "ALTER TABLE fastflow_task_leases ADD COLUMN escalated_from_model_id TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_task_leases",
        "state",
        "ALTER TABLE fastflow_task_leases ADD COLUMN state TEXT NOT NULL DEFAULT 'active'",
    );
    ensure_column_exists(
        conn,
        "fastflow_agent_tokens",
        "allowed_project_ids_json",
        "ALTER TABLE fastflow_agent_tokens ADD COLUMN allowed_project_ids_json TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_agent_tokens",
        "revoked_at",
        "ALTER TABLE fastflow_agent_tokens ADD COLUMN revoked_at TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_agent_tokens",
        "last_used_at",
        "ALTER TABLE fastflow_agent_tokens ADD COLUMN last_used_at TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_project_rules",
        "source_task_id",
        "ALTER TABLE fastflow_project_rules ADD COLUMN source_task_id TEXT",
    );
    ensure_column_exists(
        conn,
        "fastflow_project_rules",
        "status",
        "ALTER TABLE fastflow_project_rules ADD COLUMN status TEXT NOT NULL DEFAULT 'active'",
    );
    ensure_column_exists(
        conn,
        "fastflow_project_rules",
        "version",
        "ALTER TABLE fastflow_project_rules ADD COLUMN version INTEGER NOT NULL DEFAULT 1",
    );

    // Non-fatal index creation (guard against dirty/custom schemas without aborting startup)
    for idx_sql in [
        "CREATE INDEX IF NOT EXISTS idx_fastflow_task_events_task_seq ON fastflow_task_events (task_id, seq DESC)",
        "CREATE INDEX IF NOT EXISTS idx_fastflow_task_events_project_seq ON fastflow_task_events (project_id, seq ASC)",
        "CREATE INDEX IF NOT EXISTS idx_fastflow_task_leases_project_expires ON fastflow_task_leases (project_id, expires_at)",
        "CREATE INDEX IF NOT EXISTS idx_fastflow_agent_tokens_agent ON fastflow_agent_tokens (agent_id)",
        "CREATE INDEX IF NOT EXISTS idx_fastflow_project_rules_project ON fastflow_project_rules (project_id, status)",
    ] {
        if let Err(err) = conn.execute(idx_sql, []) {
            eprintln!("[fastflow] non-fatal index migration warning: {err}");
        }
    }

    Ok(())
}

// Pure-Rust SHA-256 (FIPS 180-4) — zero external crate dependencies.
pub fn sha256_hex(input: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (input.len() as u64) * 8;
    let mut msg = input.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{word:08x}"));
    }
    out
}

fn generate_random_hex(prefix: &str, bytes_hex_len: usize) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = NONCE_COUNTER.fetch_add(1, Ordering::SeqCst);
    let state = RandomState::new();
    let mut hasher = state.build_hasher();
    hasher.write_u128(nanos);
    hasher.write_u64(seq);
    let entropy = format!("{prefix}:{nanos}:{seq}:{:016x}:{:?}", hasher.finish(), std::process::id());
    let digest = sha256_hex(entropy.as_bytes());
    format!("{prefix}{}", &digest[..bytes_hex_len.min(digest.len())])
}

fn now_unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn format_iso_utc(unix_secs: i64) -> String {
    // Civil date from Unix days (Howard Hinnant algorithm) — exact ISO-8601 UTC without chrono crate.
    let days = unix_secs.div_euclid(86400);
    let secs_of_day = unix_secs.rem_euclid(86400);
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;

    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}.000Z")
}

pub fn create_agent_token_in_db(
    conn: &Connection,
    agent_id: &str,
    label: &str,
    allowed_project_ids: Option<Vec<String>>,
) -> Result<CreatedAgentToken, String> {
    let id = generate_random_hex("agtok_", 20);
    let token = generate_random_hex("ff_ag_", 40);
    let token_prefix = format!("{}...", &token[..12.min(token.len())]);
    let token_hash = sha256_hex(token.as_bytes());
    let created_at = format_iso_utc(now_unix_secs());
    let scopes_json = json!(["tasks:read", "tasks:work", "projects:dev_read", "rules:read", "orchestration:read_rendered"]).to_string();
    let allowed_json = allowed_project_ids
        .as_ref()
        .map(|list| serde_json::to_string(list).unwrap_or_else(|_| "[]".into()));

    conn.execute(
        "INSERT INTO fastflow_agent_tokens (id, agent_id, label, token_prefix, token_hash, scopes_json, allowed_project_ids_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![id, agent_id, label, token_prefix, token_hash, scopes_json, allowed_json, created_at],
    )
    .map_err(|e| e.to_string())?;

    Ok(CreatedAgentToken {
        id,
        agent_id: agent_id.to_string(),
        label: label.to_string(),
        token_prefix,
        token,
        created_at,
    })
}

pub fn list_agent_tokens_in_db(conn: &Connection) -> Result<Vec<AgentTokenInfo>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, agent_id, label, token_prefix, scopes_json, allowed_project_ids_json, revoked_at, last_used_at, created_at
             FROM fastflow_agent_tokens ORDER BY created_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let scopes_raw: String = row.get(4)?;
            let allowed_raw: Option<String> = row.get(5)?;
            Ok(AgentTokenInfo {
                id: row.get(0)?,
                agent_id: row.get(1)?,
                label: row.get(2)?,
                token_prefix: row.get(3)?,
                scopes: serde_json::from_str(&scopes_raw).unwrap_or_default(),
                allowed_project_ids: allowed_raw.and_then(|s| serde_json::from_str(&s).ok()),
                revoked_at: row.get(6)?,
                last_used_at: row.get(7)?,
                created_at: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn revoke_agent_token_in_db(conn: &Connection, token_id: &str) -> Result<bool, String> {
    let now = format_iso_utc(now_unix_secs());
    let changed = conn
        .execute(
            "UPDATE fastflow_agent_tokens SET revoked_at = ?2 WHERE id = ?1 AND revoked_at IS NULL",
            params![token_id, now],
        )
        .map_err(|e| e.to_string())?;
    Ok(changed > 0)
}

struct AuthenticatedAgent {
    token_id: String,
    agent_id: String,
    label: String,
    allowed_project_ids: Option<Vec<String>>,
}

fn verify_agent_token(conn: &Connection, bearer: &str) -> Result<Option<AuthenticatedAgent>, String> {
    if !bearer.starts_with("ff_ag_") {
        return Ok(None);
    }
    let hash = sha256_hex(bearer.as_bytes());
    let row: Option<(String, String, String, Option<String>)> = conn
        .query_row(
            "SELECT id, agent_id, label, allowed_project_ids_json FROM fastflow_agent_tokens WHERE token_hash = ?1 AND revoked_at IS NULL",
            params![hash],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((token_id, agent_id, label, allowed_raw)) = row {
        let now = format_iso_utc(now_unix_secs());
        let _ = conn.execute(
            "UPDATE fastflow_agent_tokens SET last_used_at = ?2 WHERE id = ?1",
            params![token_id, now],
        );
        return Ok(Some(AuthenticatedAgent {
            token_id,
            agent_id,
            label,
            allowed_project_ids: allowed_raw.and_then(|s| serde_json::from_str(&s).ok()),
        }));
    }
    Ok(None)
}

fn project_allowed(agent: &AuthenticatedAgent, project_id: Option<&str>) -> bool {
    let Some(allowed) = agent.allowed_project_ids.as_ref() else {
        return true;
    };
    if allowed.is_empty() {
        return true;
    }
    match project_id {
        Some(pid) => allowed.iter().any(|item| item == pid),
        None => false,
    }
}

fn sanitize_project_json(raw: &Value) -> Value {
    json!({
        "id": raw.get("id").cloned().unwrap_or(Value::Null),
        "name": raw.get("name").cloned().unwrap_or(json!("默认项目")),
        "color": raw.get("color").cloned().unwrap_or(json!("#C65338")),
        "isTeam": raw.get("isTeam").and_then(Value::as_bool).unwrap_or(true),
        "archived": raw.get("archived").and_then(Value::as_bool).unwrap_or(false),
        "repoPath": raw.get("repoPath").cloned().unwrap_or(Value::Null),
        "repoUrl": raw.get("repoUrl").cloned().unwrap_or(Value::Null),
        "defaultBranch": raw.get("defaultBranch").and_then(Value::as_str).unwrap_or("main"),
        "verifyCommand": raw.get("verifyCommand").cloned().unwrap_or(Value::Null),
        "dispatchPolicy": raw.get("dispatchPolicy").and_then(Value::as_str).unwrap_or("any"),
        "preferredAgentId": raw.get("preferredAgentId").cloned().unwrap_or(Value::Null),
        "maxConcurrency": raw.get("maxConcurrency").and_then(Value::as_i64).unwrap_or(1).clamp(1, 8),
        "autoApproveLowRisk": raw.get("autoApproveLowRisk").and_then(Value::as_bool).unwrap_or(false),
        "promptAddendum": raw.get("promptAddendum").cloned().unwrap_or(Value::Null),
        "stageModelOverrides": raw.get("stageModelOverrides").cloned().unwrap_or(Value::Null),
    })
}

fn load_entities(conn: &Connection, entity_type: &str) -> Vec<Value> {
    let mut stmt = match conn.prepare("SELECT payload FROM fastflow_entities WHERE entity_type = ?1") {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let rows = match stmt.query_map(params![entity_type], |r| r.get::<_, String>(0)) {
        Ok(r) => r,
        Err(_) => return Vec::new(),
    };
    rows.filter_map(|r| r.ok())
        .filter_map(|s| serde_json::from_str::<Value>(&s).ok())
        .collect()
}

fn load_entity_by_id(conn: &Connection, entity_type: &str, id: &str) -> Option<Value> {
    conn.query_row(
        "SELECT payload FROM fastflow_entities WHERE entity_type = ?1 AND id = ?2",
        params![entity_type, id],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .and_then(|s| serde_json::from_str::<Value>(&s).ok())
}

fn save_task_and_enqueue_outbox(conn: &Connection, task: &Value, now_iso: &str) -> Result<(), String> {
    let task_id = task
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "task missing id".to_string())?;
    let payload_str = serde_json::to_string(task).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO fastflow_entities (entity_type, id, payload, updated_at) VALUES ('task', ?1, ?2, ?3)
         ON CONFLICT(entity_type, id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at",
        params![task_id, payload_str, now_iso],
    )
    .map_err(|e| e.to_string())?;

    // If cloud auth-session exists, also enqueue into fastflow_outbox in the same DB for seamless team sync.
    let session_raw: Option<String> = conn
        .query_row(
            "SELECT payload FROM fastflow_meta WHERE id = 'auth-session-v1'",
            [],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if let Some(session_str) = session_raw {
        if let Ok(session) = serde_json::from_str::<Value>(&session_str) {
            if let (Some(ws_id), Some(dev_id)) = (
                session.get("workspaceId").and_then(Value::as_str),
                session.get("deviceId").and_then(Value::as_str),
            ) {
                let change_id = generate_random_hex("chg_", 24);
                let version = task.get("version").and_then(Value::as_i64).unwrap_or(1);
                let outbox_item = json!({
                    "id": change_id,
                    "workspaceId": ws_id,
                    "deviceId": dev_id,
                    "entityType": "task",
                    "entityId": task_id,
                    "operation": "upsert",
                    "version": version,
                    "payload": task,
                    "occurredAt": now_iso,
                    "attempts": 0,
                    "lastError": null,
                    "status": "pending"
                });
                let _ = conn.execute(
                    "INSERT INTO fastflow_outbox (id, payload, status, occurred_at) VALUES (?1, ?2, 'pending', ?3)",
                    params![change_id, outbox_item.to_string(), now_iso],
                );
            }
        }
    }
    Ok(())
}

fn append_audit_event(
    conn: &Connection,
    task_id: &str,
    project_id: Option<&str>,
    event_type: &str,
    actor_id: &str,
    actor_name: &str,
    actor_type: &str,
    summary: &str,
    meta: Value,
    occurred_at: &str,
) {
    let id = generate_random_hex("evt_", 24);
    let _ = conn.execute(
        "INSERT OR IGNORE INTO fastflow_task_events (id, task_id, project_id, event_type, actor_id, actor_name, actor_type, summary, meta_json, occurred_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            task_id,
            project_id,
            event_type,
            actor_id,
            actor_name,
            actor_type,
            summary,
            meta.to_string(),
            occurred_at
        ],
    );
}

fn is_task_blocked(task: &Value, all_tasks: &[Value]) -> bool {
    let Some(blockers) = task.get("blockedByIds").and_then(Value::as_array) else {
        return false;
    };
    if blockers.is_empty() {
        return false;
    }
    let completed: HashSet<&str> = all_tasks
        .iter()
        .filter(|t| t.get("completed").and_then(Value::as_bool).unwrap_or(false))
        .filter_map(|t| t.get("id").and_then(Value::as_str))
        .collect();
    blockers
        .iter()
        .filter_map(Value::as_str)
        .any(|dep| !completed.contains(dep))
}

fn get_latest_checkpoint(task: &Value) -> Value {
    if let Some(cp) = task.get("latestCheckpoint") {
        if cp.is_object()
            && (cp.get("workBranch").and_then(Value::as_str).is_some()
                || cp.get("worktreePath").and_then(Value::as_str).is_some()
                || cp.get("completedSummary").and_then(Value::as_str).is_some()
                || cp.get("progressStage").and_then(Value::as_i64).is_some())
        {
            return cp.clone();
        }
    }
    if let Some(thread) = task.get("clarificationThread").and_then(Value::as_array) {
        for item in thread.iter().rev() {
            if let Some(cp) = item.get("checkpoint") {
                if cp.is_object()
                    && (cp.get("workBranch").and_then(Value::as_str).is_some()
                        || cp.get("worktreePath").and_then(Value::as_str).is_some()
                        || cp.get("completedSummary").and_then(Value::as_str).is_some()
                        || cp.get("progressStage").and_then(Value::as_i64).is_some())
                {
                    return cp.clone();
                }
            }
        }
    }
    Value::Null
}

fn format_clarification_history(task: &Value, latest_checkpoint: &Value) -> String {
    let mut lines = Vec::new();
    if let Some(thread) = task.get("clarificationThread").and_then(Value::as_array) {
        for item in thread {
            let round = item.get("round").and_then(Value::as_i64).unwrap_or(1);
            let phase_label = if item.get("phase").and_then(Value::as_str) == Some("mid_coding") {
                "写码中途"
            } else {
                "探路阶段"
            };
            let actor = item.get("actorName").and_then(Value::as_str).unwrap_or("Agent");
            let question = item.get("question").and_then(Value::as_str).unwrap_or("");
            let mut cp_bits = Vec::new();
            if let Some(cp) = item.get("checkpoint").and_then(Value::as_object) {
                if let Some(branch) = cp.get("workBranch").and_then(Value::as_str) {
                    cp_bits.push(format!("分支 {branch}"));
                }
                if let Some(st) = cp.get("progressStage").and_then(Value::as_i64) {
                    cp_bits.push(format!("阶段{st}"));
                }
                if let Some(sum) = cp.get("completedSummary").and_then(Value::as_str) {
                    cp_bits.push(format!("已完成: {sum}"));
                }
            }
            let cp_note = if cp_bits.is_empty() {
                String::new()
            } else {
                format!("（检查点：{}）", cp_bits.join(" · "))
            };
            let answer_part = if let Some(ans) = item.get("humanAnswer").and_then(Value::as_object) {
                let by = ans.get("answeredBy").and_then(Value::as_str).unwrap_or("负责人");
                let reply = ans.get("combinedReply").and_then(Value::as_str).unwrap_or("");
                format!(" -> 人类拍板回复({by}): {reply}")
            } else {
                " -> [等待人类回复]".to_string()
            };
            lines.push(format!(
                "[第{round}轮 · {phase_label}] {actor}提问: {question}{cp_note}{answer_part}"
            ));
        }
    }
    if let Some(cp) = latest_checkpoint.as_object() {
        let mut details = Vec::new();
        if let Some(branch) = cp.get("workBranch").and_then(Value::as_str) {
            details.push(format!("分支={branch}"));
        }
        if let Some(wt) = cp.get("worktreePath").and_then(Value::as_str) {
            details.push(format!("工作树={wt}"));
        }
        if let Some(st) = cp.get("progressStage").and_then(Value::as_i64) {
            details.push(format!("阶段={st}({})", pulse_label(st)));
        }
        if let Some(sum) = cp.get("completedSummary").and_then(Value::as_str) {
            details.push(format!("已完成={sum}"));
        }
        if !details.is_empty() {
            lines.push(format!("[最新挂起检查点] {}", details.join(" | ")));
        }
    }
    lines.join("\n")
}

fn format_rejection_history(task: &Value) -> String {
    let mut lines = Vec::new();
    let receipts = task.get("deliveryHistory").and_then(Value::as_array);
    let feedbacks = task.get("reviewFeedbackHistory").and_then(Value::as_array);

    if let Some(recs) = receipts {
        if !recs.is_empty() {
            for (idx, r) in recs.iter().enumerate() {
                let round = r.get("round").and_then(Value::as_i64).unwrap_or((idx + 1) as i64);
                let summary = r.get("summary").and_then(Value::as_str).unwrap_or("");
                let delta_note = r
                    .get("changesSinceLastReject")
                    .and_then(Value::as_str)
                    .filter(|s| !s.trim().is_empty())
                    .map(|s| format!(" | 本轮增量修改: {s}"))
                    .unwrap_or_default();
                let fb = feedbacks
                    .and_then(|list| list.get(idx))
                    .or_else(|| if idx + 1 == recs.len() { task.get("lastFeedback") } else { None });
                let fb_note = fb
                    .and_then(Value::as_object)
                    .map(|f| {
                        let by = f.get("reviewerName").and_then(Value::as_str).unwrap_or("负责人");
                        let reason = f.get("reason").and_then(Value::as_str).unwrap_or("");
                        format!(" -> 人类打回({by}): {reason}")
                    })
                    .unwrap_or_default();
                lines.push(format!("[第{round}版交付] {summary}{delta_note}{fb_note}"));
            }
            return lines.join("\n");
        }
    }
    if let Some(fb) = task.get("lastFeedback").and_then(Value::as_object) {
        let round = fb.get("round").and_then(Value::as_i64).unwrap_or(1);
        let by = fb.get("reviewerName").and_then(Value::as_str).unwrap_or("负责人");
        let reason = fb.get("reason").and_then(Value::as_str).unwrap_or("");
        lines.push(format!("[第{round}轮打回] {by}: {reason}"));
    }
    lines.join("\n")
}

fn render_template(template: &str, vars: &HashMap<&str, String>, addendum: Option<&str>) -> String {
    let mut output = template.to_string();
    for (k, v) in vars {
        output = output.replace(&format!("{{{{{k}}}}}"), v);
    }
    if let Some(extra) = addendum {
        let trimmed = extra.trim();
        if !trimmed.is_empty() && !template.contains("{{project_prompt_addendum}}") {
            output.push_str("\n\n[项目补充提示词]\n");
            output.push_str(trimmed);
        }
    }
    if let Some(clr) = vars.get("clarification_history") {
        let trimmed = clr.trim();
        if !trimmed.is_empty() && !template.contains("{{clarification_history}}") {
            output.push_str("\n\n[多轮沟通问答与中途检查点]\n");
            output.push_str(trimmed);
        }
    }
    if let Some(rej) = vars.get("rejection_history") {
        let trimmed = rej.trim();
        if !trimmed.is_empty() && !template.contains("{{rejection_history}}") {
            output.push_str("\n\n[历史交付与打回批注]\n");
            output.push_str(trimmed);
        }
    }
    output
}

fn default_stage_model(stage_key: &str) -> (&'static str, &'static str, Option<&'static str>) {
    match stage_key {
        "triage_decompose" => ("anthropic", "claude-opus-4-6", None),
        "preflight_handshake" => ("gemini", "gemini-2.5-flash", Some("core_build")),
        "core_build" => ("anthropic", "claude-sonnet-4-6", Some("triage_decompose")),
        "ui_craft" => ("anthropic", "claude-sonnet-4-6", Some("triage_decompose")),
        "fast_sprint" => ("gemini", "gemini-2.5-flash", Some("core_build")),
        "cross_review" => ("openai", "gpt-5.4", None),
        _ => ("anthropic", "claude-sonnet-4-6", Some("triage_decompose")),
    }
}

fn load_stage_configs(conn: &Connection) -> HashMap<String, Value> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT stage_key, payload FROM fastflow_orchestration_configs") {
        if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for row in rows.flatten() {
                if let Ok(val) = serde_json::from_str::<Value>(&row.1) {
                    map.insert(row.0, val);
                }
            }
        }
    }
    map
}

fn resolve_assigned_model(
    stage_configs: &HashMap<String, Value>,
    requested_stage: &str,
    retry_count: i64,
    coding_model_id: Option<&str>,
) -> Value {
    let mut effective_stage = requested_stage.to_string();
    let mut escalated = false;
    let initial_model = stage_configs
        .get(requested_stage)
        .and_then(|v| v.get("modelId"))
        .and_then(Value::as_str)
        .unwrap_or_else(|| default_stage_model(requested_stage).1)
        .to_string();

    let mut steps = retry_count.max(0);
    let mut seen = HashSet::new();
    seen.insert(effective_stage.clone());
    while steps > 0 {
        let next = stage_configs
            .get(&effective_stage)
            .and_then(|v| v.get("escalateToStage"))
            .and_then(Value::as_str)
            .map(|s| s.to_string())
            .or_else(|| default_stage_model(&effective_stage).2.map(|s| s.to_string()));
        let Some(next_stage) = next else {
            break;
        };
        if seen.contains(&next_stage) {
            break;
        }
        seen.insert(next_stage.clone());
        effective_stage = next_stage;
        escalated = true;
        steps -= 1;
    }

    let cfg = stage_configs.get(&effective_stage);
    let (def_prov, def_model, _) = default_stage_model(&effective_stage);
    let mut provider = cfg
        .and_then(|v| v.get("provider"))
        .and_then(Value::as_str)
        .unwrap_or(def_prov)
        .to_string();
    let mut model_id = cfg
        .and_then(|v| v.get("modelId"))
        .and_then(Value::as_str)
        .unwrap_or(def_model)
        .to_string();
    let reasoning_effort = cfg
        .and_then(|v| v.get("reasoningEffort"))
        .and_then(Value::as_str)
        .unwrap_or("medium")
        .to_string();

    let mut hetero_switched = false;
    if requested_stage == "cross_review" {
        let enforce = cfg
            .and_then(|v| v.get("enforceHeterogeneous"))
            .and_then(Value::as_bool)
            .unwrap_or(true);
        if enforce {
            if let Some(coding_m) = coding_model_id {
                if coding_m.eq_ignore_ascii_case(&model_id) {
                    let fb_model = cfg
                        .and_then(|v| v.get("fallbackModelId"))
                        .and_then(Value::as_str)
                        .unwrap_or("gemini-2.5-pro");
                    let fb_prov = cfg
                        .and_then(|v| v.get("fallbackProvider"))
                        .and_then(Value::as_str)
                        .unwrap_or("gemini");
                    model_id = fb_model.to_string();
                    provider = fb_prov.to_string();
                    hetero_switched = true;
                }
            }
        }
    }

    // Never include apiKey in agent-facing response!
    json!({
        "requestedStageKey": requested_stage,
        "effectiveStageKey": effective_stage,
        "provider": provider,
        "modelId": model_id,
        "reasoningEffort": reasoning_effort,
        "escalated": escalated,
        "escalatedFromModelId": if escalated { Value::String(initial_model) } else { Value::Null },
        "heterogeneousSwitched": hetero_switched
    })
}

pub fn reap_expired_leases_in_db(conn: &Connection, now_iso: &str) -> usize {
    let mut stmt = match conn.prepare("SELECT task_id, holder_name FROM fastflow_task_leases WHERE expires_at <= ?1") {
        Ok(s) => s,
        Err(_) => return 0,
    };
    let expired: Vec<(String, String)> = match stmt.query_map(params![now_iso], |r| Ok((r.get(0)?, r.get(1)?))) {
        Ok(rows) => rows.flatten().collect(),
        Err(_) => return 0,
    };
    let mut reaped = 0;
    for (task_id, holder_name) in expired {
        let _ = conn.execute("DELETE FROM fastflow_task_leases WHERE task_id = ?1", params![task_id]);
        if let Some(mut task) = load_entity_by_id(conn, "task", &task_id) {
            if task.get("completed").and_then(Value::as_bool).unwrap_or(false)
                || task.get("executionState").and_then(Value::as_str) == Some("needs_decision")
            {
                continue;
            }
            let retry_count = task.get("retryCount").and_then(Value::as_i64).unwrap_or(0) + 1;
            let max_retries = task.get("maxRetries").and_then(Value::as_i64).unwrap_or(DEFAULT_MAX_RETRIES);
            let version = task.get("version").and_then(Value::as_i64).unwrap_or(1) + 1;
            let circuit_broken = retry_count >= max_retries;
            if let Some(obj) = task.as_object_mut() {
                obj.insert("column".into(), json!("week"));
                obj.insert(
                    "executionState".into(),
                    json!(if circuit_broken { "needs_decision" } else { "queued" }),
                );
                obj.insert("retryCount".into(), json!(retry_count));
                obj.insert("claimLease".into(), Value::Null);
                obj.insert("version".into(), json!(version));
                obj.insert("updatedAt".into(), json!(now_iso));
                if circuit_broken {
                    obj.insert(
                        "pendingDecision".into(),
                        json!({
                            "id": generate_random_hex("dec_", 16),
                            "kind": "circuit_breaker",
                            "question": format!("租约超时累计第 {retry_count} 轮已触发熔断，请拍板处理"),
                            "options": ["附提示解锁重试", "转交真人处理"],
                            "recommendedIndex": 0,
                            "createdAt": now_iso
                        }),
                    );
                }
            }
            let _ = save_task_and_enqueue_outbox(conn, &task, now_iso);
            let project_id = task.get("projectId").and_then(Value::as_str);
            append_audit_event(
                conn,
                &task_id,
                project_id,
                if circuit_broken { "circuit_broken" } else { "lease_expired" },
                "system",
                "快流调度器",
                "system",
                &format!("租约超时（原持有者：{holder_name}），自动回收"),
                json!({ "retryCount": retry_count }),
                now_iso,
            );
            reaped += 1;
        }
    }
    reaped
}

fn pulse_label(stage: i64) -> &'static str {
    match stage {
        1 => "探路确认",
        2 => "编码实现",
        3 => "门禁自测",
        4 => "异构审查",
        _ => "待复核",
    }
}

fn pulse_exec_state(stage: i64) -> &'static str {
    match stage {
        1 => "preflight",
        2 => "coding",
        3 => "verifying",
        4 => "cross_reviewing",
        _ => "awaiting_human_review",
    }
}

fn parse_query(raw_path: &str) -> (&str, HashMap<String, String>) {
    let mut parts = raw_path.splitn(2, '?');
    let path = parts.next().unwrap_or("/");
    let mut map = HashMap::new();
    if let Some(qs) = parts.next() {
        for pair in qs.split('&') {
            let mut kv = pair.splitn(2, '=');
            if let Some(k) = kv.next() {
                if !k.is_empty() {
                    map.insert(k.to_string(), kv.next().unwrap_or("").to_string());
                }
            }
        }
    }
    (path, map)
}

fn write_http_json(stream: &mut TcpStream, status: u16, reason: &str, body: &Value) {
    let payload = serde_json::to_string(body).unwrap_or_else(|_| "{}".to_string());
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
        payload.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

pub fn handle_http_request(
    conn: &Connection,
    method: &str,
    raw_target: &str,
    headers: &HashMap<String, String>,
    body_bytes: &[u8],
) -> (u16, &'static str, Value, Option<AgentMutatedEvent>) {
    // Anti-CSRF & DNS-rebinding guard for loopback service
    if let Some(origin) = headers.get("origin") {
        if !origin.trim().is_empty() {
            return (
                403,
                "Forbidden",
                json!({ "code": "ORIGIN_FORBIDDEN", "error": "本地回环接口拒绝浏览器跨域请求" }),
                None,
            );
        }
    }
    if let Some(host) = headers.get("host") {
        let lower = host.to_lowercase();
        if !lower.starts_with("127.0.0.1") && !lower.starts_with("localhost") && !lower.starts_with("[::1]") {
            return (
                403,
                "Forbidden",
                json!({ "code": "HOST_FORBIDDEN", "error": "非法 Host 头" }),
                None,
            );
        }
    }

    let (path, query) = parse_query(raw_target);

    // Layer 1 of 4-Layer Finance Isolation: reject any non-/agent/v1/* path
    if !path.starts_with("/agent/v1/") {
        return (
            403,
            "Forbidden",
            json!({
                "code": "AGENT_FINANCE_FORBIDDEN",
                "error": "Agent Token 严禁访问财务账本、票据或全量同步接口"
            }),
            None,
        );
    }

    let bearer = headers
        .get("authorization")
        .map(|v| v.trim())
        .and_then(|v| v.strip_prefix("Bearer ").or_else(|| v.strip_prefix("bearer ")))
        .unwrap_or("");

    let agent = match verify_agent_token(conn, bearer) {
        Ok(Some(a)) => a,
        _ => {
            return (
                401,
                "Unauthorized",
                json!({ "code": "INVALID_AGENT_TOKEN", "error": "缺少有效或未吊销的 ff_ag_ Token" }),
                None,
            );
        }
    };

    let now_secs = now_unix_secs();
    let now_iso = format_iso_utc(now_secs);
    let body_json: Value = if body_bytes.is_empty() {
        json!({})
    } else {
        serde_json::from_slice(body_bytes).unwrap_or_else(|_| json!({}))
    };

    if method == "GET" && path == "/agent/v1/health" {
        return (
            200,
            "OK",
            json!({
                "ok": true,
                "mode": "desktop",
                "agentId": agent.agent_id,
                "agentName": agent.label,
                "tokenId": agent.token_id,
                "serverTime": now_iso
            }),
            None,
        );
    }

    if method == "GET" && path == "/agent/v1/poll" {
        let reaped = reap_expired_leases_in_db(conn, &now_iso);
        let since_seq: i64 = query
            .get("cursor")
            .or_else(|| query.get("since_seq"))
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);
        let project_filter = query
            .get("projectId")
            .or_else(|| query.get("project_id"))
            .map(|s| s.as_str())
            .filter(|s| !s.is_empty());

        if let Some(pid) = project_filter {
            if !project_allowed(&agent, Some(pid)) {
                return (
                    403,
                    "Forbidden",
                    json!({ "code": "PROJECT_SCOPE_DENIED", "error": "无权访问该项目" }),
                    None,
                );
            }
        }

        let all_tasks = load_entities(conn, "task");
        let projects: HashMap<String, Value> = load_entities(conn, "project")
            .into_iter()
            .filter_map(|p| {
                let id = p.get("id").and_then(Value::as_str)?.to_string();
                Some((id, sanitize_project_json(&p)))
            })
            .collect();

        let mut throttled = HashSet::new();
        for (pid, proj) in &projects {
            let max_c = proj.get("maxConcurrency").and_then(Value::as_i64).unwrap_or(1);
            let active: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM fastflow_task_leases WHERE project_id = ?1 AND expires_at > ?2",
                    params![pid, now_iso],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if active >= max_c {
                throttled.insert(pid.clone());
            }
        }

        let mut claimable = Vec::new();
        for task in &all_tasks {
            if task.get("completed").and_then(Value::as_bool).unwrap_or(false) {
                continue;
            }
            if task.get("column").and_then(Value::as_str) != Some("week") {
                continue;
            }
            let pid = task.get("projectId").and_then(Value::as_str);
            if let Some(filter) = project_filter {
                if pid != Some(filter) {
                    continue;
                }
            }
            if !project_allowed(&agent, pid) {
                continue;
            }
            if task.get("targetActorType").and_then(Value::as_str) == Some("human") {
                continue;
            }
            let exec = task.get("executionState").and_then(Value::as_str).unwrap_or("queued");
            if exec == "needs_decision" || exec == "completed" || exec == "awaiting_human_review" {
                continue;
            }
            let retry_count = task.get("retryCount").and_then(Value::as_i64).unwrap_or(0);
            let max_retries = task.get("maxRetries").and_then(Value::as_i64).unwrap_or(DEFAULT_MAX_RETRIES);
            if retry_count >= max_retries {
                continue;
            }
            if is_task_blocked(task, &all_tasks) {
                continue;
            }
            if let Some(p) = pid.and_then(|id| projects.get(id)) {
                if p.get("dispatchPolicy").and_then(Value::as_str) == Some("human_only") {
                    continue;
                }
                if throttled.contains(pid.unwrap_or("")) {
                    continue;
                }
            }
            let tid = task.get("id").and_then(Value::as_str).unwrap_or("");
            let leased: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM fastflow_task_leases WHERE task_id = ?1 AND expires_at > ?2",
                    params![tid, now_iso],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if leased > 0 {
                continue;
            }
            claimable.push(json!({
                "taskId": tid,
                "projectId": pid,
                "title": task.get("title").cloned().unwrap_or(json!("")),
                "stageSlot": task.get("stageSlot").and_then(Value::as_str).unwrap_or("core_build"),
                "retryCount": retry_count,
                "version": task.get("version").and_then(Value::as_i64).unwrap_or(1)
            }));
        }

        let latest_seq: i64 = conn
            .query_row("SELECT COALESCE(MAX(seq), 0) FROM fastflow_task_events", [], |r| r.get(0))
            .unwrap_or(0);
        let mut wakeups = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT seq, event_type, task_id, project_id, summary, occurred_at FROM fastflow_task_events WHERE seq > ?1 ORDER BY seq ASC LIMIT 100",
        ) {
            if let Ok(rows) = stmt.query_map(params![since_seq], |r| {
                Ok(json!({
                    "seq": r.get::<_, i64>(0)?,
                    "eventType": r.get::<_, String>(1)?,
                    "taskId": r.get::<_, String>(2)?,
                    "projectId": r.get::<_, Option<String>>(3)?,
                    "summary": r.get::<_, String>(4)?,
                    "occurredAt": r.get::<_, String>(5)?
                }))
            }) {
                for row in rows.flatten() {
                    wakeups.push(row);
                }
            }
        }

        return (
            200,
            "OK",
            json!({
                "cursor": latest_seq,
                "nextSeq": latest_seq,
                "serverTime": now_iso,
                "reapedCount": reaped,
                "claimableTasks": claimable,
                "wakeups": wakeups,
                "throttledProjects": throttled.into_iter().collect::<Vec<_>>()
            }),
            None,
        );
    }

    // Parse /agent/v1/projects/:id/rules
    let segments: Vec<&str> = path.trim_start_matches('/').split('/').collect();
    if method == "GET" && segments.len() == 5 && segments[0] == "agent" && segments[1] == "v1" && segments[2] == "projects" && segments[4] == "rules" {
        let proj_id = segments[3];
        if !project_allowed(&agent, Some(proj_id)) {
            return (403, "Forbidden", json!({ "code": "PROJECT_SCOPE_DENIED", "error": "无权访问该项目规范" }), None);
        }
        let mut rules = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT id, content, created_by, status, version, created_at, updated_at FROM fastflow_project_rules WHERE project_id = ?1 AND status <> 'archived'",
        ) {
            if let Ok(rows) = stmt.query_map(params![proj_id], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "projectId": proj_id,
                    "content": r.get::<_, String>(1)?,
                    "createdBy": r.get::<_, String>(2)?,
                    "status": r.get::<_, String>(3)?,
                    "version": r.get::<_, i64>(4)?,
                    "createdAt": r.get::<_, String>(5)?,
                    "updatedAt": r.get::<_, String>(6)?
                }))
            }) {
                for row in rows.flatten() {
                    rules.push(row);
                }
            }
        }
        return (200, "OK", json!({ "projectId": proj_id, "rules": rules }), None);
    }

    // Parse /agent/v1/tasks/:id/<action>
    if segments.len() == 5 && segments[0] == "agent" && segments[1] == "v1" && segments[2] == "tasks" {
        let task_id = segments[3];
        let action = segments[4];

        let build_dispatch_brief = |task_val: &Value, pid_opt: Option<&str>, retry_cnt: i64| -> Value {
            let safe_project = pid_opt
                .and_then(|id| load_entity_by_id(conn, "project", id))
                .map(|p| sanitize_project_json(&p));
            let stage_configs = load_stage_configs(conn);
            let stage_slot = task_val
                .get("stageSlot")
                .and_then(Value::as_str)
                .unwrap_or("core_build")
                .to_string();
            let assigned_model = resolve_assigned_model(&stage_configs, &stage_slot, retry_cnt, None);
            let coding_model_id = assigned_model
                .get("modelId")
                .and_then(Value::as_str)
                .unwrap_or("claude-sonnet-4-6");
            let cross_review_model = resolve_assigned_model(&stage_configs, "cross_review", 0, Some(coding_model_id));

            let mut rules = Vec::new();
            if let Some(proj_id) = pid_opt {
                if let Ok(mut stmt) = conn.prepare(
                    "SELECT id, content, created_by FROM fastflow_project_rules WHERE project_id = ?1 AND status <> 'archived'",
                ) {
                    if let Ok(rows) = stmt.query_map(params![proj_id], |r| {
                        Ok(json!({
                            "id": r.get::<_, String>(0)?,
                            "content": r.get::<_, String>(1)?,
                            "createdBy": r.get::<_, String>(2)?
                        }))
                    }) {
                        for row in rows.flatten() {
                            rules.push(row);
                        }
                    }
                }
            }
            let rules_text = if rules.is_empty() {
                "（暂无历史项目规范）".to_string()
            } else {
                rules
                    .iter()
                    .filter_map(|r| r.get("content").and_then(Value::as_str))
                    .map(|c| format!("- {c}"))
                    .collect::<Vec<_>>()
                    .join("\n")
            };

            let latest_cp = get_latest_checkpoint(task_val);
            let clarification_history = format_clarification_history(task_val, &latest_cp);
            let rejection_history = format_rejection_history(task_val);
            let addendum = safe_project
                .as_ref()
                .and_then(|p| p.get("promptAddendum"))
                .and_then(Value::as_str);

            let mut vars = HashMap::new();
            vars.insert(
                "project_name",
                safe_project
                    .as_ref()
                    .and_then(|p| p.get("name"))
                    .and_then(Value::as_str)
                    .unwrap_or("默认项目")
                    .to_string(),
            );
            vars.insert(
                "repo_path",
                safe_project
                    .as_ref()
                    .and_then(|p| p.get("repoPath"))
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
            );
            vars.insert(
                "verify_command",
                task_val
                    .get("verifyCommandOverride")
                    .and_then(Value::as_str)
                    .or_else(|| safe_project.as_ref().and_then(|p| p.get("verifyCommand")).and_then(Value::as_str))
                    .unwrap_or("npm run typecheck && npm run test")
                    .to_string(),
            );
            vars.insert(
                "task_title",
                task_val.get("title").and_then(Value::as_str).unwrap_or("").to_string(),
            );
            vars.insert(
                "acceptance_criteria",
                task_val
                    .get("acceptanceCriteria")
                    .and_then(Value::as_str)
                    .unwrap_or("完成任务并通过门禁验证")
                    .to_string(),
            );
            vars.insert("project_rules", rules_text);
            vars.insert("project_prompt_addendum", addendum.unwrap_or("").to_string());
            vars.insert("clarification_history", clarification_history.clone());
            vars.insert("rejection_history", rejection_history.clone());

            let eff_stage = assigned_model
                .get("effectiveStageKey")
                .and_then(Value::as_str)
                .unwrap_or("core_build");
            let sys_tpl = stage_configs
                .get(eff_stage)
                .and_then(|v| v.get("systemPromptTemplate"))
                .and_then(Value::as_str)
                .unwrap_or("你是 FastFlow 研发 Agent，项目：{{project_name}}，任务：{{task_title}}，规范：{{project_rules}}");
            let brief_tpl = stage_configs
                .get(eff_stage)
                .and_then(|v| v.get("taskBriefTemplate"))
                .and_then(Value::as_str)
                .unwrap_or("任务：{{task_title}}\n验收标准：{{acceptance_criteria}}");
            let rendered_system_prompt = render_template(sys_tpl, &vars, addendum);
            let rendered_task_brief = render_template(brief_tpl, &vars, None);

            json!({
                "project": safe_project,
                "projectRules": rules,
                "clarificationThread": task_val.get("clarificationThread").cloned().unwrap_or_else(|| json!([])),
                "latestCheckpoint": latest_cp,
                "deliveryHistory": task_val.get("deliveryHistory").cloned().unwrap_or_else(|| json!([])),
                "lastFeedback": task_val.get("lastFeedback").cloned().unwrap_or(Value::Null),
                "clarificationHistory": clarification_history,
                "rejectionHistory": rejection_history,
                "renderedSystemPrompt": rendered_system_prompt,
                "renderedTaskBrief": rendered_task_brief,
                "assignedModel": assigned_model,
                "crossReviewModel": cross_review_model
            })
        };

        let apply_clarification_ask = |task_val: &mut Value,
                                       holder_name: &str,
                                       forced_phase: Option<&str>,
                                       payload: &Value|
         -> (String, i64, String, Value) {
            let _ = conn.execute("DELETE FROM fastflow_task_leases WHERE task_id = ?1", params![task_id]);
            let decision_id = generate_random_hex("dec_", 16);
            let question = payload
                .get("question")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("存在业务歧义请拍板")
                .trim()
                .to_string();
            let options = payload.get("options").cloned().unwrap_or_else(|| json!([]));
            let recommended = payload.get("recommendedIndex").cloned().unwrap_or(Value::Null);
            let context = payload.get("context").cloned().unwrap_or(Value::Null);
            let current_stage = task_val
                .get("progressPulse")
                .and_then(|p| p.get("stage"))
                .and_then(Value::as_i64)
                .unwrap_or(1);
            let exec_state = task_val.get("executionState").and_then(Value::as_str).unwrap_or("claimed");
            let phase = forced_phase
                .or_else(|| payload.get("phase").and_then(Value::as_str))
                .unwrap_or_else(|| {
                    if payload.get("checkpoint").map_or(false, Value::is_object)
                        || current_stage >= 2
                        || matches!(exec_state, "coding" | "verifying" | "cross_reviewing")
                    {
                        "mid_coding"
                    } else {
                        "preflight"
                    }
                })
                .to_string();

            let normalized_cp = if let Some(cp) = payload.get("checkpoint").and_then(Value::as_object) {
                let wb = cp
                    .get("workBranch")
                    .and_then(Value::as_str)
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .or_else(|| task_val.get("workBranch").and_then(Value::as_str).map(|s| s.to_string()));
                let wt = cp
                    .get("worktreePath")
                    .and_then(Value::as_str)
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                let sum = cp
                    .get("completedSummary")
                    .and_then(Value::as_str)
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                let st = cp.get("progressStage").and_then(Value::as_i64).or(Some(current_stage));
                if wb.is_some() || wt.is_some() || sum.is_some() || st.is_some() {
                    json!({
                        "workBranch": wb,
                        "worktreePath": wt,
                        "completedSummary": sum,
                        "progressStage": st,
                        "savedAt": now_iso
                    })
                } else {
                    Value::Null
                }
            } else {
                Value::Null
            };

            let mut thread = task_val
                .get("clarificationThread")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let round = (thread.len() as i64) + 1;
            let round_entry = json!({
                "id": decision_id,
                "round": round,
                "phase": phase,
                "actorId": agent.agent_id,
                "actorName": holder_name,
                "question": question,
                "options": options,
                "recommendedIndex": recommended,
                "context": context,
                "checkpoint": normalized_cp,
                "askedAt": now_iso,
                "humanAnswer": Value::Null
            });
            thread.push(round_entry);

            let next_ver = task_val.get("version").and_then(Value::as_i64).unwrap_or(1) + 1;
            let existing_retry = task_val.get("retryCount").and_then(Value::as_i64).unwrap_or(0);
            if let Some(obj) = task_val.as_object_mut() {
                obj.insert("executionState".into(), json!("needs_decision"));
                obj.insert("claimLease".into(), Value::Null);
                obj.insert("retryCount".into(), json!(existing_retry));
                obj.insert("clarificationThread".into(), Value::Array(thread));
                if !normalized_cp.is_null() {
                    obj.insert("latestCheckpoint".into(), normalized_cp.clone());
                    if let Some(wb) = normalized_cp.get("workBranch").and_then(Value::as_str) {
                        obj.insert("workBranch".into(), json!(wb));
                    }
                }
                obj.insert(
                    "pendingDecision".into(),
                    json!({
                        "id": decision_id,
                        "round": round,
                        "phase": phase,
                        "kind": "clarification",
                        "question": question,
                        "options": options,
                        "recommendedIndex": recommended,
                        "context": context,
                        "checkpoint": normalized_cp,
                        "createdAt": now_iso
                    }),
                );
                obj.insert("version".into(), json!(next_ver));
                obj.insert("updatedAt".into(), json!(now_iso));
            }
            let _ = save_task_and_enqueue_outbox(conn, task_val, &now_iso);
            let pid = task_val.get("projectId").and_then(Value::as_str);
            let branch_badge = normalized_cp
                .get("workBranch")
                .and_then(Value::as_str)
                .map(|b| format!(" · 分支 {b}"))
                .unwrap_or_default();
            let audit_summary = if phase == "mid_coding" {
                format!("第 {round} 轮追问（写码中途挂起{branch_badge}）：{question}")
            } else {
                format!("第 {round} 轮探路提问：{question}")
            };
            append_audit_event(
                conn,
                task_id,
                pid,
                "decision_requested",
                &agent.agent_id,
                holder_name,
                "agent",
                &audit_summary,
                json!({ "decisionId": decision_id, "round": round, "phase": phase, "checkpoint": normalized_cp }),
                &now_iso,
            );
            (decision_id, round, phase, normalized_cp)
        };

        if method == "GET" && action == "context" {
            let Some(task) = load_entity_by_id(conn, "task", task_id) else {
                return (404, "Not Found", json!({ "code": "TASK_NOT_FOUND", "error": "任务不存在" }), None);
            };
            let pid = task.get("projectId").and_then(Value::as_str);
            if !project_allowed(&agent, pid) {
                return (403, "Forbidden", json!({ "code": "PROJECT_SCOPE_DENIED", "error": "无权访问" }), None);
            }
            let retry_count = task.get("retryCount").and_then(Value::as_i64).unwrap_or(0);
            let brief = build_dispatch_brief(&task, pid, retry_count);
            return (200, "OK", json!({ "task": task, "dispatchBrief": brief }), None);
        }

        if method == "POST" && action == "claim" {
            reap_expired_leases_in_db(conn, &now_iso);
            let Some(mut task) = load_entity_by_id(conn, "task", task_id) else {
                return (404, "Not Found", json!({ "code": "TASK_NOT_FOUND", "error": "任务不存在" }), None);
            };
            let pid = task.get("projectId").and_then(Value::as_str).map(|s| s.to_string());
            if !project_allowed(&agent, pid.as_deref()) {
                return (403, "Forbidden", json!({ "code": "PROJECT_SCOPE_DENIED", "error": "无权认领" }), None);
            }
            if task.get("completed").and_then(Value::as_bool).unwrap_or(false) {
                return (409, "Conflict", json!({ "code": "TASK_ALREADY_COMPLETED", "error": "任务已完成" }), None);
            }
            let retry_count = task.get("retryCount").and_then(Value::as_i64).unwrap_or(0);
            let max_retries = task.get("maxRetries").and_then(Value::as_i64).unwrap_or(DEFAULT_MAX_RETRIES);
            if retry_count >= max_retries {
                return (
                    423,
                    "Locked",
                    json!({ "code": "CIRCUIT_BROKEN", "error": "任务已熔断，需人类拍板解锁" }),
                    None,
                );
            }
            if task.get("executionState").and_then(Value::as_str) == Some("needs_decision") {
                return (
                    423,
                    "Locked",
                    json!({ "code": "AWAITING_DECISION", "error": "任务正在等待人类拍板回复" }),
                    None,
                );
            }
            let all_tasks = load_entities(conn, "task");
            if is_task_blocked(&task, &all_tasks) {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "DEPENDENCY_BLOCKED", "error": "前置依赖尚未完成" }),
                    None,
                );
            }
            let existing: Option<String> = conn
                .query_row(
                    "SELECT holder_name FROM fastflow_task_leases WHERE task_id = ?1 AND expires_at > ?2",
                    params![task_id, now_iso],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            if let Some(holder) = existing {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "ALREADY_CLAIMED", "error": format!("任务已被 {holder} 认领") }),
                    None,
                );
            }

            let safe_project = pid
                .as_deref()
                .and_then(|id| load_entity_by_id(conn, "project", id))
                .map(|p| sanitize_project_json(&p));

            if let Some(ref proj_id) = pid {
                let max_c = safe_project
                    .as_ref()
                    .and_then(|p| p.get("maxConcurrency"))
                    .and_then(Value::as_i64)
                    .unwrap_or(1);
                let active: i64 = conn
                    .query_row(
                        "SELECT COUNT(*) FROM fastflow_task_leases WHERE project_id = ?1 AND expires_at > ?2",
                        params![proj_id, now_iso],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                if active >= max_c {
                    return (
                        429,
                        "Too Many Requests",
                        json!({
                            "code": "PROJECT_CONCURRENCY_LIMIT",
                            "error": format!("项目并发已达上限 ({max_c})"),
                            "retryAfterSeconds": 30
                        }),
                        None,
                    );
                }
            }

            let dispatch_brief = build_dispatch_brief(&task, pid.as_deref(), retry_count);
            let assigned_model = dispatch_brief.get("assignedModel").cloned().unwrap_or_else(|| json!({}));
            let coding_model_id = assigned_model
                .get("modelId")
                .and_then(Value::as_str)
                .unwrap_or("claude-sonnet-4-6")
                .to_string();

            let lease_secs = body_json
                .get("leaseSeconds")
                .and_then(Value::as_i64)
                .unwrap_or(DEFAULT_LEASE_SECS)
                .clamp(60, 3600);
            let expires_at = format_iso_utc(now_secs + lease_secs);
            let lease_token = generate_random_hex("ff_ls_", 32);
            let actor_name = body_json
                .get("actorName")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&agent.label)
                .to_string();

            let _ = conn.execute(
                "INSERT INTO fastflow_task_leases (task_id, project_id, holder_id, holder_name, holder_type, lease_token, assigned_model_id, assigned_provider, state, claimed_at, last_heartbeat_at, expires_at)
                 VALUES (?1, ?2, ?3, ?4, 'agent', ?5, ?6, ?7, 'active', ?8, ?8, ?9)
                 ON CONFLICT(task_id) DO UPDATE SET holder_id=excluded.holder_id, holder_name=excluded.holder_name, lease_token=excluded.lease_token, last_heartbeat_at=excluded.last_heartbeat_at, expires_at=excluded.expires_at",
                params![
                    task_id,
                    pid,
                    agent.agent_id,
                    actor_name,
                    lease_token,
                    coding_model_id,
                    assigned_model.get("provider").and_then(Value::as_str).unwrap_or("anthropic"),
                    now_iso,
                    expires_at
                ],
            );

            let next_ver = task.get("version").and_then(Value::as_i64).unwrap_or(1) + 1;
            if let Some(obj) = task.as_object_mut() {
                obj.insert("column".into(), json!("doing"));
                obj.insert("assigneeId".into(), json!(agent.agent_id));
                obj.insert("executionState".into(), json!("claimed"));
                obj.insert("version".into(), json!(next_ver));
                obj.insert("updatedAt".into(), json!(now_iso));
                obj.insert(
                    "claimLease".into(),
                    json!({
                        "actorId": agent.agent_id,
                        "actorName": actor_name,
                        "actorType": "agent",
                        "claimedAt": now_iso,
                        "leaseExpiresAt": expires_at,
                        "lastHeartbeatAt": now_iso,
                        "assignedModelId": coding_model_id,
                        "assignedProvider": assigned_model.get("provider").cloned().unwrap_or(Value::Null),
                        "escalatedFromModelId": assigned_model.get("escalatedFromModelId").cloned().unwrap_or(Value::Null)
                    }),
                );
                obj.insert(
                    "progressPulse".into(),
                    json!({ "stage": 1, "label": "探路确认", "detail": format!("已认领 ({coding_model_id})"), "updatedAt": now_iso }),
                );
            }
            let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
            append_audit_event(
                conn,
                task_id,
                pid.as_deref(),
                "claimed",
                &agent.agent_id,
                &actor_name,
                "agent",
                &format!("{actor_name} 认领任务（模型：{coding_model_id}）"),
                json!({ "modelId": coding_model_id }),
                &now_iso,
            );

            return (
                200,
                "OK",
                json!({
                    "leaseToken": lease_token,
                    "expiresAt": expires_at,
                    "task": task,
                    "dispatchBrief": dispatch_brief
                }),
                Some(AgentMutatedEvent {
                    task_id: task_id.to_string(),
                    event_type: "claimed".to_string(),
                    occurred_at: now_iso,
                }),
            );
        }

        if method == "POST" && action == "preflight" {
            let lease_token = body_json.get("leaseToken").and_then(Value::as_str).unwrap_or("");
            let valid: Option<String> = conn
                .query_row(
                    "SELECT holder_name FROM fastflow_task_leases WHERE task_id = ?1 AND lease_token = ?2 AND holder_id = ?3",
                    params![task_id, lease_token, agent.agent_id],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            let Some(holder_name) = valid else {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "LEASE_INVALID_OR_PREEMPTED", "error": "租约无效或已失效" }),
                    None,
                );
            };
            let Some(mut task) = load_entity_by_id(conn, "task", task_id) else {
                return (404, "Not Found", json!({ "code": "TASK_NOT_FOUND", "error": "任务不存在" }), None);
            };
            let mode = body_json.get("mode").and_then(Value::as_str).unwrap_or("ack_plan");
            let next_ver = task.get("version").and_then(Value::as_i64).unwrap_or(1) + 1;
            let pid = task.get("projectId").and_then(Value::as_str).map(|s| s.to_string());

            if mode == "ack_plan" {
                let summary = body_json.get("summary").and_then(Value::as_str).unwrap_or("探路确认完成");
                let planned = body_json.get("plannedFiles").cloned().unwrap_or_else(|| json!([]));
                if let Some(obj) = task.as_object_mut() {
                    obj.insert("executionState".into(), json!("preflight"));
                    obj.insert("preflightPlan".into(), json!({ "summary": summary, "plannedFiles": planned, "submittedAt": now_iso }));
                    obj.insert("progressPulse".into(), json!({ "stage": 1, "label": "探路确认", "detail": summary, "updatedAt": now_iso }));
                    obj.insert("version".into(), json!(next_ver));
                    obj.insert("updatedAt".into(), json!(now_iso));
                }
                let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
                append_audit_event(conn, task_id, pid.as_deref(), "preflight_ack", &agent.agent_id, &holder_name, "agent", &format!("30s 探路确认：{summary}"), json!({}), &now_iso);
                return (
                    200,
                    "OK",
                    json!({ "ok": true, "mode": mode, "task": task }),
                    Some(AgentMutatedEvent {
                        task_id: task_id.to_string(),
                        event_type: format!("preflight:{mode}"),
                        occurred_at: now_iso,
                    }),
                );
            } else if mode == "request_reassign" {
                let _ = conn.execute("DELETE FROM fastflow_task_leases WHERE task_id = ?1", params![task_id]);
                if let Some(obj) = task.as_object_mut() {
                    obj.insert("column".into(), json!("week"));
                    obj.insert("executionState".into(), json!("queued"));
                    obj.insert("claimLease".into(), Value::Null);
                    if let Some(slot) = body_json.get("suggestedStageSlot").and_then(Value::as_str) {
                        obj.insert("stageSlot".into(), json!(slot));
                    }
                    obj.insert("version".into(), json!(next_ver));
                    obj.insert("updatedAt".into(), json!(now_iso));
                }
                let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
                append_audit_event(conn, task_id, pid.as_deref(), "reassign_requested", &agent.agent_id, &holder_name, "agent", "探路协商改派", json!({}), &now_iso);
                return (
                    200,
                    "OK",
                    json!({ "ok": true, "mode": mode, "task": task }),
                    Some(AgentMutatedEvent {
                        task_id: task_id.to_string(),
                        event_type: format!("preflight:{mode}"),
                        occurred_at: now_iso,
                    }),
                );
            } else {
                let (decision_id, round, phase, cp) =
                    apply_clarification_ask(&mut task, &holder_name, Some("preflight"), &body_json);
                return (
                    200,
                    "OK",
                    json!({
                        "ok": true,
                        "mode": "ask_human",
                        "decisionId": decision_id,
                        "round": round,
                        "phase": phase,
                        "checkpoint": cp,
                        "retryCount": task.get("retryCount").and_then(Value::as_i64).unwrap_or(0),
                        "task": task
                    }),
                    Some(AgentMutatedEvent {
                        task_id: task_id.to_string(),
                        event_type: "preflight:ask_human".to_string(),
                        occurred_at: now_iso,
                    }),
                );
            }
        }

        if method == "POST" && action == "ask" {
            let lease_token = body_json.get("leaseToken").and_then(Value::as_str).unwrap_or("");
            let valid: Option<String> = conn
                .query_row(
                    "SELECT holder_name FROM fastflow_task_leases WHERE task_id = ?1 AND lease_token = ?2 AND holder_id = ?3",
                    params![task_id, lease_token, agent.agent_id],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            let Some(holder_name) = valid else {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "LEASE_INVALID_OR_PREEMPTED", "error": "租约无效或已失效" }),
                    None,
                );
            };
            let Some(mut task) = load_entity_by_id(conn, "task", task_id) else {
                return (404, "Not Found", json!({ "code": "TASK_NOT_FOUND", "error": "任务不存在" }), None);
            };
            let (decision_id, round, phase, cp) =
                apply_clarification_ask(&mut task, &holder_name, None, &body_json);
            return (
                200,
                "OK",
                json!({
                    "ok": true,
                    "executionState": "needs_decision",
                    "decisionId": decision_id,
                    "round": round,
                    "phase": phase,
                    "checkpoint": cp,
                    "retryCount": task.get("retryCount").and_then(Value::as_i64).unwrap_or(0),
                    "task": task
                }),
                Some(AgentMutatedEvent {
                    task_id: task_id.to_string(),
                    event_type: "ask".to_string(),
                    occurred_at: now_iso,
                }),
            );
        }

        if method == "POST" && action == "release" {
            let lease_token = body_json.get("leaseToken").and_then(Value::as_str).unwrap_or("");
            let valid: Option<String> = conn
                .query_row(
                    "SELECT holder_name FROM fastflow_task_leases WHERE task_id = ?1 AND lease_token = ?2 AND holder_id = ?3",
                    params![task_id, lease_token, agent.agent_id],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            if valid.is_none() {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "LEASE_INVALID_OR_PREEMPTED", "error": "租约无效或已释放" }),
                    None,
                );
            }
            let Some(mut task) = load_entity_by_id(conn, "task", task_id) else {
                return (404, "Not Found", json!({ "code": "TASK_NOT_FOUND", "error": "任务不存在" }), None);
            };
            let _ = conn.execute("DELETE FROM fastflow_task_leases WHERE task_id = ?1", params![task_id]);
            let next_ver = task.get("version").and_then(Value::as_i64).unwrap_or(1) + 1;
            if let Some(obj) = task.as_object_mut() {
                obj.insert("column".into(), json!("week"));
                obj.insert("executionState".into(), json!("queued"));
                obj.insert("claimLease".into(), Value::Null);
                obj.insert("version".into(), json!(next_ver));
                obj.insert("updatedAt".into(), json!(now_iso));
            }
            let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
            return (
                200,
                "OK",
                json!({ "ok": true, "nextColumn": "week", "executionState": "queued" }),
                Some(AgentMutatedEvent {
                    task_id: task_id.to_string(),
                    event_type: "released".to_string(),
                    occurred_at: now_iso,
                }),
            );
        }

        if method == "POST" && (action == "progress" || action == "heartbeat") {
            let lease_token = body_json.get("leaseToken").and_then(Value::as_str).unwrap_or("");
            let valid: Option<String> = conn
                .query_row(
                    "SELECT holder_name FROM fastflow_task_leases WHERE task_id = ?1 AND lease_token = ?2 AND holder_id = ?3",
                    params![task_id, lease_token, agent.agent_id],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            let Some(holder_name) = valid else {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "LEASE_INVALID_OR_PREEMPTED", "error": "租约无效或已失效" }),
                    None,
                );
            };
            let extend = body_json
                .get("extendSeconds")
                .and_then(Value::as_i64)
                .unwrap_or(DEFAULT_LEASE_SECS)
                .clamp(60, 3600);
            let expires_at = format_iso_utc(now_secs + extend);
            let _ = conn.execute(
                "UPDATE fastflow_task_leases SET last_heartbeat_at = ?2, expires_at = ?3 WHERE task_id = ?1",
                params![task_id, now_iso, expires_at],
            );

            let mut delivered_steer = Value::Null;
            let mut pulse_val = Value::Null;
            if let Some(mut task) = load_entity_by_id(conn, "task", task_id) {
                let stage = body_json
                    .get("stage")
                    .and_then(Value::as_i64)
                    .or_else(|| task.get("progressPulse").and_then(|p| p.get("stage")).and_then(Value::as_i64))
                    .unwrap_or(2)
                    .clamp(1, 5);
                let label = body_json
                    .get("label")
                    .and_then(Value::as_str)
                    .unwrap_or_else(|| pulse_label(stage))
                    .to_string();
                let detail = body_json.get("detail").cloned().unwrap_or(Value::Null);
                pulse_val = json!({ "stage": stage, "label": label, "detail": detail, "updatedAt": now_iso });

                let pid = task.get("projectId").and_then(Value::as_str).map(|s| s.to_string());
                if let Some(steer) = task.get_mut("pendingHumanSteer") {
                    if steer.is_object() && steer.get("deliveredAt").map_or(true, Value::is_null) {
                        if let Some(s_obj) = steer.as_object_mut() {
                            s_obj.insert("deliveredAt".into(), json!(now_iso));
                        }
                        delivered_steer = steer.clone();
                        let instr = delivered_steer.get("instruction").and_then(Value::as_str).unwrap_or("");
                        append_audit_event(
                            conn,
                            task_id,
                            pid.as_deref(),
                            "human_steer_delivered",
                            &agent.agent_id,
                            &holder_name,
                            "agent",
                            &format!("已接收人类中途叮嘱：{instr}"),
                            json!({}),
                            &now_iso,
                        );
                    }
                }
                if let Some(obj) = task.as_object_mut() {
                    obj.insert("executionState".into(), json!(pulse_exec_state(stage)));
                    obj.insert("progressPulse".into(), pulse_val.clone());
                    obj.insert("updatedAt".into(), json!(now_iso));
                }
                let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
            }

            return (
                200,
                "OK",
                json!({
                    "ok": true,
                    "expiresAt": expires_at,
                    "progressPulse": pulse_val,
                    "humanSteer": delivered_steer
                }),
                Some(AgentMutatedEvent {
                    task_id: task_id.to_string(),
                    event_type: "progress".to_string(),
                    occurred_at: now_iso,
                }),
            );
        }

        if method == "POST" && action == "deliver" {
            let lease_token = body_json.get("leaseToken").and_then(Value::as_str).unwrap_or("");
            let valid: Option<String> = conn
                .query_row(
                    "SELECT holder_name FROM fastflow_task_leases WHERE task_id = ?1 AND lease_token = ?2 AND holder_id = ?3",
                    params![task_id, lease_token, agent.agent_id],
                    |r| r.get(0),
                )
                .optional()
                .unwrap_or(None);
            let Some(holder_name) = valid else {
                return (
                    409,
                    "Conflict",
                    json!({ "code": "LEASE_INVALID_OR_PREEMPTED", "error": "租约无效或已失效" }),
                    None,
                );
            };
            let Some(mut task) = load_entity_by_id(conn, "task", task_id) else {
                return (404, "Not Found", json!({ "code": "TASK_NOT_FOUND", "error": "任务不存在" }), None);
            };
            let _ = conn.execute("DELETE FROM fastflow_task_leases WHERE task_id = ?1", params![task_id]);

            let outcome = body_json.get("outcome").and_then(Value::as_str).unwrap_or("delivered");
            let verify_exit = body_json.get("verifyExitCode").and_then(Value::as_i64).unwrap_or(0);
            let summary = body_json.get("summary").and_then(Value::as_str).unwrap_or("已完成交付");
            let next_ver = task.get("version").and_then(Value::as_i64).unwrap_or(1) + 1;
            let pid = task.get("projectId").and_then(Value::as_str).map(|s| s.to_string());

            if outcome == "gate_failed" || verify_exit != 0 {
                let retry_count = task.get("retryCount").and_then(Value::as_i64).unwrap_or(0) + 1;
                let max_retries = task.get("maxRetries").and_then(Value::as_i64).unwrap_or(DEFAULT_MAX_RETRIES);
                let circuit_broken = retry_count >= max_retries;
                if let Some(obj) = task.as_object_mut() {
                    obj.insert("column".into(), json!("week"));
                    obj.insert(
                        "executionState".into(),
                        json!(if circuit_broken { "needs_decision" } else { "queued" }),
                    );
                    obj.insert("retryCount".into(), json!(retry_count));
                    obj.insert("claimLease".into(), Value::Null);
                    obj.insert("version".into(), json!(next_ver));
                    obj.insert("updatedAt".into(), json!(now_iso));
                    if circuit_broken {
                        obj.insert(
                            "pendingDecision".into(),
                            json!({
                                "id": generate_random_hex("dec_", 16),
                                "kind": "circuit_breaker",
                                "question": format!("连续第 {retry_count} 轮门禁失败已熔断：{summary}"),
                                "options": ["附提示解锁重试", "转交真人处理"],
                                "recommendedIndex": 0,
                                "createdAt": now_iso
                            }),
                        );
                    }
                }
                let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
                append_audit_event(
                    conn,
                    task_id,
                    pid.as_deref(),
                    if circuit_broken { "circuit_broken" } else { "gate_failed" },
                    &agent.agent_id,
                    &holder_name,
                    "agent",
                    &format!("门禁失败（第 {retry_count} 轮）：{summary}"),
                    json!({ "retryCount": retry_count }),
                    &now_iso,
                );
                return (
                    200,
                    "OK",
                    json!({ "ok": true, "circuitBroken": circuit_broken, "retryCount": retry_count }),
                    Some(AgentMutatedEvent {
                        task_id: task_id.to_string(),
                        event_type: if circuit_broken { "circuit_broken" } else { "gate_failed" }.to_string(),
                        occurred_at: now_iso,
                    }),
                );
            }

            let mut history = task
                .get("deliveryHistory")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let round = (history.len() as i64) + 1;
            let changes_since_reject = body_json
                .get("changesSinceLastReject")
                .and_then(Value::as_str)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let prev_reject_reason = task
                .get("lastFeedback")
                .and_then(|f| f.get("reason"))
                .and_then(Value::as_str)
                .map(|s| s.to_string());
            let receipt_id = generate_random_hex("rcpt_", 16);
            let receipt = json!({
                "id": receipt_id,
                "round": round,
                "actorId": agent.agent_id,
                "actorName": holder_name,
                "actorType": "agent",
                "summary": summary,
                "changesSinceLastReject": changes_since_reject,
                "previousRejectReason": prev_reject_reason,
                "commitSha": body_json.get("commitSha").cloned().unwrap_or(Value::Null),
                "prUrl": body_json.get("prUrl").cloned().unwrap_or(Value::Null),
                "branch": body_json.get("branch").cloned().unwrap_or(Value::Null),
                "changedFiles": body_json.get("changedFiles").cloned().unwrap_or_else(|| json!([])),
                "verifyCommand": body_json.get("verifyCommand").cloned().unwrap_or(Value::Null),
                "verifyExitCode": verify_exit,
                "verifySummary": body_json.get("verifySummary").cloned().unwrap_or(Value::Null),
                "reviewerModelId": body_json.get("reviewerModelId").cloned().unwrap_or(Value::Null),
                "reviewerVerdict": body_json.get("reviewerVerdict").cloned().unwrap_or(Value::Null),
                "reviewerNotes": body_json.get("reviewerNotes").cloned().unwrap_or(Value::Null),
                "deliveredAt": now_iso
            });
            history.push(receipt.clone());
            if history.len() > 20 {
                let drain_len = history.len() - 20;
                history.drain(0..drain_len);
            }
            if let Some(obj) = task.as_object_mut() {
                obj.insert("column".into(), json!("review"));
                obj.insert("executionState".into(), json!("awaiting_human_review"));
                obj.insert("claimLease".into(), Value::Null);
                if let Some(br) = body_json.get("branch").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
                    obj.insert("workBranch".into(), json!(br));
                }
                obj.insert("deliveryReceipt".into(), receipt.clone());
                obj.insert("deliveryHistory".into(), Value::Array(history));
                obj.insert("progressPulse".into(), json!({ "stage": 5, "label": "待复核", "detail": summary, "updatedAt": now_iso }));
                obj.insert("version".into(), json!(next_ver));
                obj.insert("updatedAt".into(), json!(now_iso));
            }
            let _ = save_task_and_enqueue_outbox(conn, &task, &now_iso);
            append_audit_event(
                conn,
                task_id,
                pid.as_deref(),
                "delivered",
                &agent.agent_id,
                &holder_name,
                "agent",
                &format!("{holder_name} 提交第 {round} 版交付，待人类复核"),
                json!({ "round": round }),
                &now_iso,
            );
            return (
                200,
                "OK",
                json!({
                    "ok": true,
                    "receiptId": receipt_id,
                    "round": round,
                    "nextColumn": "review",
                    "executionState": "awaiting_human_review",
                    "receipt": receipt
                }),
                Some(AgentMutatedEvent {
                    task_id: task_id.to_string(),
                    event_type: "delivered".to_string(),
                    occurred_at: now_iso,
                }),
            );
        }
    }

    (404, "Not Found", json!({ "code": "NOT_FOUND", "error": "未知端点" }), None)
}

fn handle_tcp_connection(
    mut stream: TcpStream,
    db_path: &Path,
    on_mutated: &Arc<dyn Fn(AgentMutatedEvent) + Send + Sync>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return;
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let target = parts[1];

    let mut headers = HashMap::new();
    let mut content_length: usize = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).unwrap_or(0) == 0 {
            break;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_lowercase();
            let val = v.trim().to_string();
            if key == "content-length" {
                content_length = val.parse().unwrap_or(0).min(2 * 1024 * 1024);
            }
            headers.insert(key, val);
        }
    }

    let mut body = vec![0u8; content_length];
    if content_length > 0 && reader.read_exact(&mut body).is_err() {
        write_http_json(&mut stream, 400, "Bad Request", &json!({ "error": "Incomplete body" }));
        return;
    }

    let Ok(conn) = Connection::open(db_path) else {
        write_http_json(&mut stream, 500, "Internal Server Error", &json!({ "error": "DB open failed" }));
        return;
    };
    let _ = conn.execute_batch("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");

    let (status, reason, response_json, mutated) = handle_http_request(&conn, method, target, &headers, &body);
    write_http_json(&mut stream, status, reason, &response_json);

    if let Some(ev) = mutated {
        on_mutated(ev);
    }
}

pub fn bind_loopback_listener_range(start_port: u16, end_port: u16) -> Result<TcpListener, String> {
    if start_port <= end_port {
        for port in start_port..=end_port {
            if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
                return Ok(listener);
            }
        }
    }
    TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())
}

pub fn start_loopback_server<F>(db_path: PathBuf, app_data_dir: PathBuf, on_mutated: F) -> Result<AgentServerInfo, String>
where
    F: Fn(AgentMutatedEvent) + Send + Sync + 'static,
{
    if db_path.as_os_str().is_empty() {
        return Err("loopback server skipped for in-memory database".to_string());
    }
    let listener = bind_loopback_listener_range(18787, 18799)?;
    let local_addr = listener.local_addr().map_err(|e| e.to_string())?;
    let port = local_addr.port();
    let bind_addr = format!("127.0.0.1:{port}");
    let base_url = format!("http://{bind_addr}");

    // Write discovery metadata (NEVER contains plaintext token!)
    let runtime_meta = json!({
        "port": port,
        "bindAddr": bind_addr,
        "baseUrl": base_url,
        "pid": std::process::id(),
        "startedAt": format_iso_utc(now_unix_secs())
    });
    let _ = std::fs::write(app_data_dir.join("agent-runtime.json"), runtime_meta.to_string());

    let callback: Arc<dyn Fn(AgentMutatedEvent) + Send + Sync> = Arc::new(on_mutated);
    let db_for_server = db_path.clone();
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let db_clone = db_for_server.clone();
            let cb_clone = callback.clone();
            thread::spawn(move || {
                let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    handle_tcp_connection(stream, &db_clone, &cb_clone);
                }));
            });
        }
    });

    // Background 60s expired-lease Reaper thread
    let db_for_reaper = db_path;
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(60));
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            if let Ok(conn) = Connection::open(&db_for_reaper) {
                let _ = conn.execute_batch("PRAGMA busy_timeout = 5000;");
                let _ = reap_expired_leases_in_db(&conn, &format_iso_utc(now_unix_secs()));
            }
        }));
    });

    Ok(AgentServerInfo {
        port,
        bind_addr,
        base_url,
        running: true,
    })
}
