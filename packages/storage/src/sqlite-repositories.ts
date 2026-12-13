import type { BillRepository, NoteRepository, TaskRepository } from "@fastflow/application";
import type {
  Bill,
  BillId,
  FinanceBudgetConfig,
  Note,
  NoteId,
  OrchestrationConfigSet,
  OrchestrationStageKey,
  Project,
  ProjectDevRule,
  ProjectId,
  Task,
  TaskAuditEvent,
  TaskId,
  WorkspaceMember,
} from "@fastflow/domain";
import {
  createDefaultOrchestrationConfigSet,
  mergeOrchestrationConfigSet,
  resetStageToDefault,
} from "@fastflow/domain";
import type {
  AuthSession,
  OutboxItem,
  OutboxRepository,
  RemoteChangeApplier,
  SyncChange,
  SyncCursorStore,
} from "@fastflow/sync";

const SESSION_KEY = "auth-session-v1";
const BUDGET_CONFIG_KEY = "finance-budgets-v1";
const ORCHESTRATION_CONFIG_KEY = "orchestration-config-v1";
const CURSOR_PREFIX = "sync-cursor:";
const TOMBSTONE_PREFIX = "sync-tombstone:";

interface Tombstone {
  version: number;
  occurredAt: string;
}

export interface SqliteStatement {
  sql: string;
  params?: unknown[];
}

export interface SqliteDriver {
  execute(sql: string, params?: unknown[]): Promise<void>;
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
  executeBatch?(statements: SqliteStatement[]): Promise<void>;
}

const SCHEMA_STATEMENTS: SqliteStatement[] = [
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_entities (entity_type TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (entity_type, id))",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_outbox (id TEXT PRIMARY KEY, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', occurred_at TEXT NOT NULL)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_outbox_status_occurred ON fastflow_outbox (status, occurred_at)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_meta (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_receipts (id TEXT PRIMARY KEY, bill_id TEXT, sha256 TEXT NOT NULL, mime TEXT NOT NULL, size_bytes INTEGER NOT NULL, thumb_data_url TEXT NOT NULL, local_path TEXT, remote_url TEXT, created_at TEXT NOT NULL)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_receipts_sha256 ON fastflow_receipts (sha256)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_task_events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, task_id TEXT NOT NULL, project_id TEXT, event_type TEXT NOT NULL, actor_id TEXT NOT NULL, actor_name TEXT NOT NULL, actor_type TEXT NOT NULL, summary TEXT NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}', occurred_at TEXT NOT NULL)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_task_events_task_seq ON fastflow_task_events (task_id, seq DESC)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_task_events_project_seq ON fastflow_task_events (project_id, seq ASC)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_task_leases (task_id TEXT PRIMARY KEY, project_id TEXT, holder_id TEXT NOT NULL, holder_name TEXT NOT NULL DEFAULT '', holder_type TEXT NOT NULL DEFAULT 'agent', lease_token TEXT NOT NULL UNIQUE, session_ref TEXT, assigned_model_id TEXT, assigned_provider TEXT, escalated_from_model_id TEXT, state TEXT NOT NULL DEFAULT 'active', claimed_at TEXT NOT NULL, last_heartbeat_at TEXT NOT NULL, expires_at TEXT NOT NULL)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_task_leases_project_expires ON fastflow_task_leases (project_id, expires_at)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_agent_tokens (id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, label TEXT NOT NULL, token_prefix TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, scopes_json TEXT NOT NULL, allowed_project_ids_json TEXT, revoked_at TEXT, last_used_at TEXT, created_at TEXT NOT NULL)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_agent_tokens_agent ON fastflow_agent_tokens (agent_id)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_project_rules (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, content TEXT NOT NULL, source_task_id TEXT, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  },
  {
    sql: "CREATE INDEX IF NOT EXISTS idx_fastflow_project_rules_project ON fastflow_project_rules (project_id, status)",
  },
  {
    sql: "CREATE TABLE IF NOT EXISTS fastflow_orchestration_configs (stage_key TEXT PRIMARY KEY, payload TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)",
  },
];

export interface SqliteReceiptRow {
  id: string;
  billId: string | null;
  sha256: string;
  mime: string;
  sizeBytes: number;
  thumbDataUrl: string;
  localPath?: string | null;
  remoteUrl?: string | null;
  createdAt: string;
}

export async function initializeSqliteStorage(driver: SqliteDriver): Promise<void> {
  if (driver.executeBatch) {
    await driver.executeBatch(SCHEMA_STATEMENTS);
    return;
  }
  for (const statement of SCHEMA_STATEMENTS) {
    await driver.execute(statement.sql, statement.params);
  }
}

export class SqliteCollectionRepository<T extends { id: string }> {
  constructor(
    private readonly driver: SqliteDriver,
    private readonly entityType: string,
  ) {}

  async list(): Promise<T[]> {
    const rows = await this.driver.query<{ payload: string }>(
      "SELECT payload FROM fastflow_entities WHERE entity_type = ?",
      [this.entityType],
    );
    return rows.map((row) => JSON.parse(row.payload) as T);
  }

  async getById(id: string): Promise<T | null> {
    const rows = await this.driver.query<{ payload: string }>(
      "SELECT payload FROM fastflow_entities WHERE entity_type = ? AND id = ?",
      [this.entityType, id],
    );
    return rows[0] ? (JSON.parse(rows[0].payload) as T) : null;
  }

  async save(item: T): Promise<void> {
    await this.driver.execute(
      "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES (?, ?, ?) ON CONFLICT(entity_type, id) DO UPDATE SET payload = excluded.payload",
      [this.entityType, item.id, JSON.stringify(item)],
    );
  }

  async replaceAll(items: T[]): Promise<void> {
    const statements: SqliteStatement[] = [
      { sql: "DELETE FROM fastflow_entities WHERE entity_type = ?", params: [this.entityType] },
      ...items.map((item) => ({
        sql: "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES (?, ?, ?)",
        params: [this.entityType, item.id, JSON.stringify(item)],
      })),
    ];
    if (this.driver.executeBatch) {
      await this.driver.executeBatch(statements);
      return;
    }
    for (const statement of statements) {
      await this.driver.execute(statement.sql, statement.params);
    }
  }

  async remove(id: string): Promise<void> {
    await this.driver.execute("DELETE FROM fastflow_entities WHERE entity_type = ? AND id = ?", [this.entityType, id]);
  }
}

export class SqliteTaskRepository extends SqliteCollectionRepository<Task> implements TaskRepository {
  constructor(driver: SqliteDriver) {
    super(driver, "task");
  }
  override getById(id: TaskId): Promise<Task | null> {
    return super.getById(id);
  }
}

export class SqliteNoteRepository extends SqliteCollectionRepository<Note> implements NoteRepository {
  constructor(driver: SqliteDriver) {
    super(driver, "note");
  }
  override getById(id: NoteId): Promise<Note | null> {
    return super.getById(id);
  }
}

export class SqliteBillRepository extends SqliteCollectionRepository<Bill> implements BillRepository {
  constructor(driver: SqliteDriver) {
    super(driver, "bill");
  }
  override getById(id: BillId): Promise<Bill | null> {
    return super.getById(id);
  }
}

export class SqliteProjectRepository extends SqliteCollectionRepository<Project> {
  constructor(driver: SqliteDriver) {
    super(driver, "project");
  }
  override getById(id: ProjectId): Promise<Project | null> {
    return super.getById(id);
  }
}

export class SqliteMemberRepository<T extends { id: string } = WorkspaceMember> extends SqliteCollectionRepository<T> {
  constructor(driver: SqliteDriver) {
    super(driver, "member");
  }
}

export class SqliteTaskEventRepository {
  constructor(private readonly driver: SqliteDriver) {}

  async append(event: TaskAuditEvent): Promise<void> {
    await this.driver.execute(
      "INSERT OR IGNORE INTO fastflow_task_events (id, task_id, project_id, event_type, actor_id, actor_name, actor_type, summary, meta_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        event.id,
        event.taskId,
        event.projectId ?? null,
        event.eventType,
        event.actorId,
        event.actorName,
        event.actorType,
        event.summary,
        JSON.stringify(event.meta ?? {}),
        event.occurredAt,
      ],
    );
  }

  async list(limit = 500): Promise<TaskAuditEvent[]> {
    const rows = await this.driver.query<{
      seq: number;
      id: string;
      task_id: string;
      project_id: string | null;
      event_type: TaskAuditEvent["eventType"];
      actor_id: string;
      actor_name: string;
      actor_type: TaskAuditEvent["actorType"];
      summary: string;
      meta_json: string;
      occurred_at: string;
    }>("SELECT * FROM fastflow_task_events ORDER BY seq DESC LIMIT ?", [limit]);
    return rows.map((r) => ({
      seq: r.seq,
      id: r.id,
      taskId: r.task_id,
      projectId: r.project_id,
      eventType: r.event_type,
      actorId: r.actor_id,
      actorName: r.actor_name,
      actorType: r.actor_type,
      summary: r.summary,
      meta: r.meta_json ? (JSON.parse(r.meta_json) as Record<string, unknown>) : {},
      occurredAt: r.occurred_at,
    }));
  }

  async listByTaskId(taskId: TaskId, limit = 100): Promise<TaskAuditEvent[]> {
    const rows = await this.driver.query<{
      seq: number;
      id: string;
      task_id: string;
      project_id: string | null;
      event_type: TaskAuditEvent["eventType"];
      actor_id: string;
      actor_name: string;
      actor_type: TaskAuditEvent["actorType"];
      summary: string;
      meta_json: string;
      occurred_at: string;
    }>("SELECT * FROM fastflow_task_events WHERE task_id = ? ORDER BY seq DESC LIMIT ?", [taskId, limit]);
    return rows.map((r) => ({
      seq: r.seq,
      id: r.id,
      taskId: r.task_id,
      projectId: r.project_id,
      eventType: r.event_type,
      actorId: r.actor_id,
      actorName: r.actor_name,
      actorType: r.actor_type,
      summary: r.summary,
      meta: r.meta_json ? (JSON.parse(r.meta_json) as Record<string, unknown>) : {},
      occurredAt: r.occurred_at,
    }));
  }

  async replaceAll(events: TaskAuditEvent[]): Promise<void> {
    const statements: SqliteStatement[] = [
      { sql: "DELETE FROM fastflow_task_events" },
      ...events.map((event) => ({
        sql: "INSERT OR IGNORE INTO fastflow_task_events (id, task_id, project_id, event_type, actor_id, actor_name, actor_type, summary, meta_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        params: [
          event.id,
          event.taskId,
          event.projectId ?? null,
          event.eventType,
          event.actorId,
          event.actorName,
          event.actorType,
          event.summary,
          JSON.stringify(event.meta ?? {}),
          event.occurredAt,
        ],
      })),
    ];
    if (this.driver.executeBatch) {
      await this.driver.executeBatch(statements);
      return;
    }
    for (const st of statements) await this.driver.execute(st.sql, st.params);
  }
}

export class SqliteProjectRuleRepository {
  constructor(private readonly driver: SqliteDriver) {}

  async list(): Promise<ProjectDevRule[]> {
    const rows = await this.driver.query<{
      id: string;
      project_id: string;
      content: string;
      source_task_id: string | null;
      created_by: string;
      status: ProjectDevRule["status"];
      version: number;
      created_at: string;
      updated_at: string;
    }>("SELECT * FROM fastflow_project_rules ORDER BY created_at DESC");
    return rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      content: r.content,
      sourceTaskId: r.source_task_id,
      createdBy: r.created_by,
      status: r.status,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getById(id: string): Promise<ProjectDevRule | null> {
    const rows = await this.driver.query<{
      id: string;
      project_id: string;
      content: string;
      source_task_id: string | null;
      created_by: string;
      status: ProjectDevRule["status"];
      version: number;
      created_at: string;
      updated_at: string;
    }>("SELECT * FROM fastflow_project_rules WHERE id = ?", [id]);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      projectId: r.project_id,
      content: r.content,
      sourceTaskId: r.source_task_id,
      createdBy: r.created_by,
      status: r.status,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async save(rule: ProjectDevRule): Promise<void> {
    await this.driver.execute(
      "INSERT INTO fastflow_project_rules (id, project_id, content, source_task_id, created_by, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content, status = excluded.status, version = excluded.version, updated_at = excluded.updated_at",
      [
        rule.id,
        rule.projectId,
        rule.content,
        rule.sourceTaskId ?? null,
        rule.createdBy,
        rule.status,
        rule.version,
        rule.createdAt,
        rule.updatedAt,
      ],
    );
  }

  async remove(id: string): Promise<void> {
    await this.driver.execute("DELETE FROM fastflow_project_rules WHERE id = ?", [id]);
  }

  async replaceAll(rules: ProjectDevRule[]): Promise<void> {
    const statements: SqliteStatement[] = [
      { sql: "DELETE FROM fastflow_project_rules" },
      ...rules.map((rule) => ({
        sql: "INSERT INTO fastflow_project_rules (id, project_id, content, source_task_id, created_by, status, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        params: [
          rule.id,
          rule.projectId,
          rule.content,
          rule.sourceTaskId ?? null,
          rule.createdBy,
          rule.status,
          rule.version,
          rule.createdAt,
          rule.updatedAt,
        ],
      })),
    ];
    if (this.driver.executeBatch) {
      await this.driver.executeBatch(statements);
      return;
    }
    for (const st of statements) await this.driver.execute(st.sql, st.params);
  }
}

export class SqliteOrchestrationConfigStore {
  private readonly kv: SqliteKeyValueStore;
  constructor(private readonly driver: SqliteDriver) {
    this.kv = new SqliteKeyValueStore(driver);
  }

  async get(): Promise<OrchestrationConfigSet> {
    const rows = await this.driver.query<{ stage_key: string; payload: string; version: number; updated_at: string }>(
      "SELECT stage_key, payload, version, updated_at FROM fastflow_orchestration_configs",
    );
    if (rows.length > 0) {
      const stages: Record<string, unknown> = {};
      let maxVersion = 1;
      let latestUpdatedAt = "";
      for (const row of rows) {
        stages[row.stage_key] = JSON.parse(row.payload);
        if (row.version > maxVersion) maxVersion = row.version;
        if (row.updated_at > latestUpdatedAt) latestUpdatedAt = row.updated_at;
      }
      return mergeOrchestrationConfigSet({
        stages: stages as OrchestrationConfigSet["stages"],
        version: maxVersion,
        updatedAt: latestUpdatedAt || new Date().toISOString(),
      });
    }
    const metaFallback = await this.kv.get<OrchestrationConfigSet>(ORCHESTRATION_CONFIG_KEY);
    return metaFallback ? mergeOrchestrationConfigSet(metaFallback) : createDefaultOrchestrationConfigSet();
  }

  async set(config: OrchestrationConfigSet): Promise<void> {
    const normalized = mergeOrchestrationConfigSet(config);
    const statements: SqliteStatement[] = Object.values(normalized.stages).map((stage) => ({
      sql: "INSERT INTO fastflow_orchestration_configs (stage_key, payload, version, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(stage_key) DO UPDATE SET payload = excluded.payload, version = excluded.version, updated_at = excluded.updated_at",
      params: [stage.stageKey, JSON.stringify(stage), normalized.version, stage.updatedAt || normalized.updatedAt],
    }));
    statements.push({
      sql: "INSERT INTO fastflow_meta (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload",
      params: [ORCHESTRATION_CONFIG_KEY, JSON.stringify(normalized)],
    });
    if (this.driver.executeBatch) {
      await this.driver.executeBatch(statements);
      return;
    }
    for (const st of statements) await this.driver.execute(st.sql, st.params);
  }

  async resetStage(stageKey: OrchestrationStageKey): Promise<OrchestrationConfigSet> {
    const current = await this.get();
    const now = new Date().toISOString();
    const updated: OrchestrationConfigSet = {
      ...current,
      version: current.version + 1,
      updatedAt: now,
      stages: {
        ...current.stages,
        [stageKey]: resetStageToDefault(stageKey, now),
      },
    };
    await this.set(updated);
    return updated;
  }
}

export class SqliteOutboxRepository implements OutboxRepository {
  constructor(private readonly driver: SqliteDriver) {}

  async listPending(limit: number): Promise<OutboxItem[]> {
    const rows = await this.driver.query<{ payload: string }>(
      "SELECT payload FROM fastflow_outbox WHERE status = ? ORDER BY occurred_at ASC LIMIT ?",
      ["pending", limit],
    );
    return rows.map((row) => JSON.parse(row.payload) as OutboxItem);
  }

  async getById(id: string): Promise<OutboxItem | null> {
    const rows = await this.driver.query<{ payload: string }>("SELECT payload FROM fastflow_outbox WHERE id = ?", [id]);
    return rows[0] ? (JSON.parse(rows[0].payload) as OutboxItem) : null;
  }

  async enqueue(change: SyncChange): Promise<void> {
    const item: OutboxItem = { ...change, attempts: 0, lastError: null, status: "pending" };
    await this.driver.execute(
      "INSERT INTO fastflow_outbox (id, payload, status, occurred_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, status = excluded.status, occurred_at = excluded.occurred_at",
      [item.id, JSON.stringify(item), item.status, item.occurredAt],
    );
  }

  async markSent(ids: string[]): Promise<void> {
    for (const id of ids) {
      const item = await this.getById(id);
      if (!item) continue;
      const updated: OutboxItem = { ...item, status: "sent" };
      await this.driver.execute("UPDATE fastflow_outbox SET payload = ?, status = ? WHERE id = ?", [
        JSON.stringify(updated),
        updated.status,
        id,
      ]);
    }
  }

  async markFailed(id: string, message: string): Promise<void> {
    const item = await this.getById(id);
    if (!item) return;
    const updated: OutboxItem = { ...item, attempts: item.attempts + 1, lastError: message };
    await this.driver.execute("UPDATE fastflow_outbox SET payload = ? WHERE id = ?", [JSON.stringify(updated), id]);
  }
}

export class SqliteKeyValueStore {
  constructor(private readonly driver: SqliteDriver) {}

  async get<T>(id: string): Promise<T | null> {
    const rows = await this.driver.query<{ payload: string }>("SELECT payload FROM fastflow_meta WHERE id = ?", [id]);
    return rows[0] ? (JSON.parse(rows[0].payload) as T) : null;
  }

  async set<T>(id: string, value: T): Promise<void> {
    await this.driver.execute(
      "INSERT INTO fastflow_meta (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload",
      [id, JSON.stringify(value)],
    );
  }

  async remove(id: string): Promise<void> {
    await this.driver.execute("DELETE FROM fastflow_meta WHERE id = ?", [id]);
  }
}

export class SqliteSessionStore {
  constructor(private readonly store: SqliteKeyValueStore) {}

  get(): Promise<AuthSession | null> {
    return this.store.get<AuthSession>(SESSION_KEY);
  }

  set(session: AuthSession): Promise<void> {
    return this.store.set(SESSION_KEY, session);
  }

  clear(): Promise<void> {
    return this.store.remove(SESSION_KEY);
  }
}

export class SqliteSyncCursorStore implements SyncCursorStore {
  constructor(private readonly store: SqliteKeyValueStore) {}

  get(workspaceId: string): Promise<string | null> {
    return this.store.get<string>(`${CURSOR_PREFIX}${workspaceId}`);
  }

  set(workspaceId: string, cursor: string | null): Promise<void> {
    return cursor === null
      ? this.store.remove(`${CURSOR_PREFIX}${workspaceId}`)
      : this.store.set(`${CURSOR_PREFIX}${workspaceId}`, cursor);
  }
}

export class SqliteFinanceBudgetStore {
  constructor(private readonly store: SqliteKeyValueStore) {}

  get(): Promise<FinanceBudgetConfig | null> {
    return this.store.get<FinanceBudgetConfig>(BUDGET_CONFIG_KEY);
  }

  set(config: FinanceBudgetConfig): Promise<void> {
    return this.store.set(BUDGET_CONFIG_KEY, config);
  }

  clear(): Promise<void> {
    return this.store.remove(BUDGET_CONFIG_KEY);
  }
}

export class SqliteReceiptIndexRepository {
  constructor(private readonly driver: SqliteDriver) {}

  async save(row: SqliteReceiptRow): Promise<void> {
    await this.driver.execute(
      "INSERT INTO fastflow_receipts (id, bill_id, sha256, mime, size_bytes, thumb_data_url, local_path, remote_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET bill_id = excluded.bill_id, local_path = excluded.local_path, remote_url = excluded.remote_url",
      [
        row.id,
        row.billId,
        row.sha256,
        row.mime,
        row.sizeBytes,
        row.thumbDataUrl,
        row.localPath ?? null,
        row.remoteUrl ?? null,
        row.createdAt,
      ],
    );
  }

  async listByBillId(billId: string): Promise<SqliteReceiptRow[]> {
    const rows = await this.driver.query<{
      id: string;
      bill_id: string | null;
      sha256: string;
      mime: string;
      size_bytes: number;
      thumb_data_url: string;
      local_path: string | null;
      remote_url: string | null;
      created_at: string;
    }>("SELECT * FROM fastflow_receipts WHERE bill_id = ? ORDER BY created_at DESC", [billId]);
    return rows.map((r) => ({
      id: r.id,
      billId: r.bill_id,
      sha256: r.sha256,
      mime: r.mime,
      sizeBytes: r.size_bytes,
      thumbDataUrl: r.thumb_data_url,
      localPath: r.local_path,
      remoteUrl: r.remote_url,
      createdAt: r.created_at,
    }));
  }

  async findBySha256(sha256: string): Promise<SqliteReceiptRow | null> {
    const rows = await this.driver.query<{
      id: string;
      bill_id: string | null;
      sha256: string;
      mime: string;
      size_bytes: number;
      thumb_data_url: string;
      local_path: string | null;
      remote_url: string | null;
      created_at: string;
    }>("SELECT * FROM fastflow_receipts WHERE sha256 = ? LIMIT 1", [sha256]);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      billId: r.bill_id,
      sha256: r.sha256,
      mime: r.mime,
      sizeBytes: r.size_bytes,
      thumbDataUrl: r.thumb_data_url,
      localPath: r.local_path,
      remoteUrl: r.remote_url,
      createdAt: r.created_at,
    };
  }
}

export class SqliteRemoteChangeApplier implements RemoteChangeApplier {
  private readonly tasks: SqliteTaskRepository;
  private readonly notes: SqliteNoteRepository;
  private readonly bills: SqliteBillRepository;
  private readonly projects: SqliteProjectRepository;
  private readonly members: SqliteMemberRepository<WorkspaceMember>;
  private readonly taskEvents: SqliteTaskEventRepository;
  private readonly projectRules: SqliteProjectRuleRepository;
  private readonly orchestration: SqliteOrchestrationConfigStore;
  private readonly metadata: SqliteKeyValueStore;

  constructor(
    driver: SqliteDriver,
    overrides?: {
      tasks?: SqliteTaskRepository;
      notes?: SqliteNoteRepository;
      bills?: SqliteBillRepository;
      projects?: SqliteProjectRepository;
      members?: SqliteMemberRepository<WorkspaceMember>;
      taskEvents?: SqliteTaskEventRepository;
      projectRules?: SqliteProjectRuleRepository;
      orchestration?: SqliteOrchestrationConfigStore;
      metadata?: SqliteKeyValueStore;
    },
  ) {
    this.tasks = overrides?.tasks ?? new SqliteTaskRepository(driver);
    this.notes = overrides?.notes ?? new SqliteNoteRepository(driver);
    this.bills = overrides?.bills ?? new SqliteBillRepository(driver);
    this.projects = overrides?.projects ?? new SqliteProjectRepository(driver);
    this.members = overrides?.members ?? new SqliteMemberRepository<WorkspaceMember>(driver);
    this.taskEvents = overrides?.taskEvents ?? new SqliteTaskEventRepository(driver);
    this.projectRules = overrides?.projectRules ?? new SqliteProjectRuleRepository(driver);
    this.orchestration = overrides?.orchestration ?? new SqliteOrchestrationConfigStore(driver);
    this.metadata = overrides?.metadata ?? new SqliteKeyValueStore(driver);
  }

  async apply(change: SyncChange): Promise<void> {
    if (change.operation === "delete") return this.applyDeletion(change);
    if (change.entityType === "task") await this.applyIfNewer(this.tasks, change, change.payload as Task);
    if (change.entityType === "note") await this.applyIfNewer(this.notes, change, change.payload as Note);
    if (change.entityType === "bill") await this.applyIfNewer(this.bills, change, change.payload as Bill);
    if (change.entityType === "project") {
      await this.applyIfNewer(
        this.projects as unknown as {
          getById(id: string): Promise<(Project & { version: number }) | null>;
          save(item: Project & { version: number }): Promise<void>;
        },
        change,
        { ...(change.payload as Project), version: change.version },
      );
    }
    if (change.entityType === "member") {
      await this.applyIfNewer(
        this.members as unknown as {
          getById(id: string): Promise<(WorkspaceMember & { version: number }) | null>;
          save(item: WorkspaceMember & { version: number }): Promise<void>;
        },
        change,
        { ...(change.payload as WorkspaceMember), version: change.version },
      );
    }
    if (change.entityType === "task_event") {
      await this.taskEvents.append(change.payload as TaskAuditEvent);
    }
    if (change.entityType === "project_rule") {
      await this.applyIfNewer(this.projectRules, change, {
        ...(change.payload as ProjectDevRule),
        version: change.version,
      });
    }
    if (change.entityType === "orchestration_config") {
      const current = await this.orchestration.get();
      const incoming = mergeOrchestrationConfigSet(change.payload as Partial<OrchestrationConfigSet>);
      if (
        incoming.version > current.version ||
        (incoming.version === current.version && incoming.updatedAt > current.updatedAt)
      ) {
        await this.orchestration.set(incoming);
      }
    }
  }

  private tombstoneKey(type: SyncChange["entityType"], id: string): string {
    return `${TOMBSTONE_PREFIX}${type}:${id}`;
  }

  private isNewer(incoming: Tombstone, current: Tombstone): boolean {
    return (
      incoming.version > current.version ||
      (incoming.version === current.version && incoming.occurredAt > current.occurredAt)
    );
  }

  private async applyDeletion(change: SyncChange): Promise<void> {
    const incoming: Tombstone = { version: change.version, occurredAt: change.occurredAt };
    const key = this.tombstoneKey(change.entityType, change.entityId);
    const existing = await this.metadata.get<Tombstone>(key);
    if (existing && !this.isNewer(incoming, existing)) return;
    const current = await this.getEntity(change.entityType, change.entityId);
    if (
      current &&
      !this.isNewer(incoming, { version: current.version, occurredAt: current.updatedAt ?? "" }) &&
      !(incoming.version === current.version && incoming.occurredAt === (current.updatedAt ?? ""))
    ) {
      return;
    }
    await this.remove(change.entityType, change.entityId);
    await this.metadata.set(key, incoming);
  }

  private async getEntity(
    type: SyncChange["entityType"],
    id: string,
  ): Promise<{ version: number; updatedAt?: string } | null> {
    if (type === "task") return this.tasks.getById(id);
    if (type === "note") return this.notes.getById(id);
    if (type === "bill") return this.bills.getById(id);
    if (type === "project") {
      const project = await this.projects.getById(id);
      if (!project) return null;
      const version = "version" in project && typeof project.version === "number" ? project.version : 1;
      return { version, updatedAt: project.updatedAt };
    }
    if (type === "member") {
      const member = await this.members.getById(id);
      if (!member) return null;
      return { version: member.version ?? 1, updatedAt: member.updatedAt };
    }
    if (type === "project_rule") {
      const rule = await this.projectRules.getById(id);
      if (!rule) return null;
      return { version: rule.version, updatedAt: rule.updatedAt };
    }
    return null;
  }

  private async remove(type: SyncChange["entityType"], id: string): Promise<void> {
    if (type === "task") await this.tasks.remove(id);
    if (type === "note") await this.notes.remove(id);
    if (type === "bill") await this.bills.remove(id);
    if (type === "project") await this.projects.remove(id);
    if (type === "member") await this.members.remove(id);
    if (type === "project_rule") await this.projectRules.remove(id);
  }

  private async applyIfNewer<T extends { id: string; version: number; updatedAt?: string }>(
    repository: { getById(id: string): Promise<T | null>; save(item: T): Promise<void> },
    change: SyncChange,
    incoming: T,
  ): Promise<void> {
    const tombstoneKey = this.tombstoneKey(change.entityType, incoming.id);
    const tombstone = await this.metadata.get<Tombstone>(tombstoneKey);
    const incomingVersion: Tombstone = {
      version: incoming.version,
      occurredAt: incoming.updatedAt ?? change.occurredAt,
    };
    if (tombstone && !this.isNewer(incomingVersion, tombstone)) return;
    const current = await repository.getById(incoming.id);
    if (
      !current ||
      incoming.version > current.version ||
      (incoming.version === current.version && (incoming.updatedAt ?? change.occurredAt) > (current.updatedAt ?? ""))
    ) {
      await repository.save(incoming);
    }
    if (tombstone && this.isNewer(incomingVersion, tombstone)) {
      await this.metadata.remove(tombstoneKey);
    }
  }
}
