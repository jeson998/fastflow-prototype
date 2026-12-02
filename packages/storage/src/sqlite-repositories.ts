import type { BillRepository, NoteRepository, TaskRepository } from "@fastflow/application";
import type {
  Bill,
  BillId,
  FinanceBudgetConfig,
  Note,
  NoteId,
  Project,
  ProjectId,
  Task,
  TaskId,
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

export class SqliteMemberRepository<
  T extends { id: string } = { id: string; name: string },
> extends SqliteCollectionRepository<T> {
  constructor(driver: SqliteDriver) {
    super(driver, "member");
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
  private readonly metadata: SqliteKeyValueStore;

  constructor(
    driver: SqliteDriver,
    overrides?: {
      tasks?: SqliteTaskRepository;
      notes?: SqliteNoteRepository;
      bills?: SqliteBillRepository;
      projects?: SqliteProjectRepository;
      metadata?: SqliteKeyValueStore;
    },
  ) {
    this.tasks = overrides?.tasks ?? new SqliteTaskRepository(driver);
    this.notes = overrides?.notes ?? new SqliteNoteRepository(driver);
    this.bills = overrides?.bills ?? new SqliteBillRepository(driver);
    this.projects = overrides?.projects ?? new SqliteProjectRepository(driver);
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
    return null;
  }

  private async remove(type: SyncChange["entityType"], id: string): Promise<void> {
    if (type === "task") await this.tasks.remove(id);
    if (type === "note") await this.notes.remove(id);
    if (type === "bill") await this.bills.remove(id);
    if (type === "project") await this.projects.remove(id);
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
