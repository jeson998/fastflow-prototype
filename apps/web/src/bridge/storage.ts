import type { Bill, Note, Project, Task } from "@fastflow/domain";
import {
  IndexedDbBillRepository,
  IndexedDbKeyValueStore,
  IndexedDbNoteRepository,
  IndexedDbOutboxRepository,
  IndexedDbRemoteChangeApplier,
  IndexedDbSessionStore,
  IndexedDbSyncCursorStore,
  IndexedDbTaskRepository,
  SqliteBillRepository,
  SqliteKeyValueStore,
  SqliteMemberRepository,
  SqliteNoteRepository,
  SqliteOutboxRepository,
  SqliteProjectRepository,
  SqliteRemoteChangeApplier,
  SqliteSessionStore,
  SqliteSyncCursorStore,
  SqliteTaskRepository,
  initializeIndexedDbStorage,
  initializeSqliteStorage,
  type SqliteDriver,
  type SqliteStatement,
  type WorkspaceTransferStores,
} from "@fastflow/storage";
import type { AuthSession, OutboxRepository, RemoteChangeApplier, SyncCursorStore } from "@fastflow/sync";
import { DEFAULT_MEMBERS, DEFAULT_PROJECTS } from "../data/seed";
import {
  DEFAULT_WIP_LIMITS,
  type TeamMember,
  type WorkspaceMetaStore,
  type WorkspaceProject,
} from "../types/workspace";
import { invokeTauriRequired, isTauriRuntime, loadLegacyWorkspaceSnapshot } from "./tauri";

const META_STORAGE_KEY = "fastflow.workspace.meta.v1";
const API_URL_STORAGE_KEY = "fastflow.sync.api-url.v1";
const SQLITE_META_KEY = "workspace-meta-v1";
const SQLITE_API_URL_KEY = "sync-api-url-v1";
const SQLITE_LEGACY_MIGRATED_KEY = "legacy-workspace-state-migrated-v1";

export const DEFAULT_API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8787";

export class TauriSqliteDriver implements SqliteDriver {
  async execute(sql: string, params: unknown[] = []): Promise<void> {
    await invokeTauriRequired<void>("sqlite_execute", { sql, params });
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    return invokeTauriRequired<T[]>("sqlite_query", { sql, params });
  }

  async executeBatch(statements: SqliteStatement[]): Promise<void> {
    await invokeTauriRequired<void>("sqlite_execute_batch", {
      statements: statements.map((statement) => ({
        sql: statement.sql,
        params: statement.params ?? [],
      })),
    });
  }
}

export interface WorkspaceEntityRepository<T extends { id: string }> {
  list(): Promise<T[]>;
  getById(id: string): Promise<T | null>;
  save(item: T): Promise<void>;
  replaceAll(items: T[]): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface WorkspaceSessionStore {
  get(): Promise<AuthSession | null>;
  set(session: AuthSession): Promise<void>;
  clear(): Promise<void>;
}

export interface WorkspaceStorageRuntime {
  readonly backend: "sqlite" | "indexeddb";
  initialize(): Promise<void>;
  tasks: WorkspaceEntityRepository<Task>;
  notes: WorkspaceEntityRepository<Note>;
  bills: WorkspaceEntityRepository<Bill>;
  outbox: OutboxRepository;
  sessions: WorkspaceSessionStore;
  cursors: SyncCursorStore;
  applier: RemoteChangeApplier;
  transferStores: WorkspaceTransferStores;
  loadMeta(): Promise<WorkspaceMetaStore>;
  saveMeta(meta: WorkspaceMetaStore): Promise<void>;
  loadApiUrl(): Promise<string>;
  saveApiUrl(url: string): Promise<void>;
}

function defaultMetaStore(): WorkspaceMetaStore {
  return {
    version: 1,
    seeded: false,
    members: DEFAULT_MEMBERS,
    projects: DEFAULT_PROJECTS,
    taskExtras: {},
    billExtras: {},
    wipLimits: { ...DEFAULT_WIP_LIMITS },
    templates: [],
  };
}

function normalizeMetaStore(parsed: Partial<WorkspaceMetaStore> | null | undefined): WorkspaceMetaStore {
  if (parsed && parsed.version === 1) {
    return {
      version: 1,
      seeded: Boolean(parsed.seeded),
      members: parsed.members?.length ? parsed.members : DEFAULT_MEMBERS,
      projects: parsed.projects?.length ? parsed.projects : DEFAULT_PROJECTS,
      taskExtras: parsed.taskExtras ?? {},
      billExtras: parsed.billExtras ?? {},
      wipLimits: parsed.wipLimits ? { ...parsed.wipLimits } : { ...DEFAULT_WIP_LIMITS },
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
    };
  }
  return defaultMetaStore();
}

export function readLocalMetaStore(): WorkspaceMetaStore {
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (raw) {
      return normalizeMetaStore(JSON.parse(raw) as Partial<WorkspaceMetaStore>);
    }
  } catch {
    /* Fall back to defaults */
  }
  return defaultMetaStore();
}

function writeLocalMetaStore(meta: WorkspaceMetaStore): void {
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    /* Storage quota ignore */
  }
}

export function readLocalApiUrl(): string {
  try {
    const saved = window.localStorage.getItem(API_URL_STORAGE_KEY)?.trim();
    if (saved) return saved;
  } catch {
    /* Ignore localStorage failures */
  }
  return DEFAULT_API_URL;
}

function writeLocalApiUrl(url: string): void {
  try {
    const normalized = url.trim() || DEFAULT_API_URL;
    window.localStorage.setItem(API_URL_STORAGE_KEY, normalized);
  } catch {
    /* Ignore localStorage failures */
  }
}

function workspaceProjectToDomain(project: WorkspaceProject): Project {
  const now = new Date().toISOString();
  return {
    id: project.id,
    name: project.name,
    color: project.dotColor,
    isTeam: project.isTeam,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };
}

function isValidEntityArray<T extends { id: string }>(value: unknown): value is T[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) => typeof item === "object" && item !== null && typeof (item as { id?: unknown }).id === "string",
    )
  );
}

export function createWorkspaceStorage(driverOverride?: SqliteDriver): WorkspaceStorageRuntime {
  const useSqlite = Boolean(driverOverride) || isTauriRuntime();

  if (useSqlite) {
    const driver = driverOverride ?? new TauriSqliteDriver();
    const tasks = new SqliteTaskRepository(driver);
    const notes = new SqliteNoteRepository(driver);
    const bills = new SqliteBillRepository(driver);
    const projects = new SqliteProjectRepository(driver);
    const members = new SqliteMemberRepository<TeamMember>(driver);
    const outbox = new SqliteOutboxRepository(driver);
    const kv = new SqliteKeyValueStore(driver);
    const sessions = new SqliteSessionStore(kv);
    const cursors = new SqliteSyncCursorStore(kv);
    const applier = new SqliteRemoteChangeApplier(driver, { tasks, notes, bills, projects, metadata: kv });

    let initialized = false;
    const initialize = async () => {
      if (initialized) return;
      await initializeSqliteStorage(driver);
      const alreadyMigrated = await kv.get<boolean>(SQLITE_LEGACY_MIGRATED_KEY);
      if (!alreadyMigrated) {
        try {
          const [existingTasks, existingNotes, existingBills, existingMeta] = await Promise.all([
            tasks.list(),
            notes.list(),
            bills.list(),
            kv.get<WorkspaceMetaStore>(SQLITE_META_KEY),
          ]);
          if (existingTasks.length === 0 && existingNotes.length === 0 && existingBills.length === 0 && !existingMeta) {
            const legacyRaw = await loadLegacyWorkspaceSnapshot().catch(() => null);
            if (legacyRaw) {
              const parsed = JSON.parse(legacyRaw) as Record<string, unknown>;
              const legacyTasks = isValidEntityArray<Task>(parsed.tasks) ? parsed.tasks : [];
              const legacyNotes = isValidEntityArray<Note>(parsed.notes) ? parsed.notes : [];
              const legacyBills = isValidEntityArray<Bill>(parsed.bills) ? parsed.bills : [];
              if (legacyTasks.length > 0 || legacyNotes.length > 0 || legacyBills.length > 0) {
                await Promise.all([
                  tasks.replaceAll(legacyTasks),
                  notes.replaceAll(legacyNotes),
                  bills.replaceAll(legacyBills),
                ]);
                await kv.set(SQLITE_META_KEY, { ...defaultMetaStore(), seeded: true });
              }
            }
          }
        } catch {
          /* Ignore malformed legacy snapshot so desktop boot never crashes */
        }
        await kv.set(SQLITE_LEGACY_MIGRATED_KEY, true);
      }
      initialized = true;
    };

    return {
      backend: "sqlite",
      initialize,
      tasks,
      notes,
      bills,
      outbox,
      sessions,
      cursors,
      applier,
      transferStores: { initialize, tasks, notes, bills },
      async loadMeta() {
        await initialize();
        const stored = await kv.get<WorkspaceMetaStore>(SQLITE_META_KEY);
        if (stored) return normalizeMetaStore(stored);
        return defaultMetaStore();
      },
      async saveMeta(meta) {
        await initialize();
        await Promise.all([
          kv.set(SQLITE_META_KEY, meta),
          projects.replaceAll(meta.projects.map(workspaceProjectToDomain)),
          members.replaceAll(meta.members),
        ]);
        writeLocalMetaStore(meta);
      },
      async loadApiUrl() {
        await initialize();
        const stored = await kv.get<string>(SQLITE_API_URL_KEY);
        return stored?.trim() || readLocalApiUrl();
      },
      async saveApiUrl(url) {
        await initialize();
        const normalized = url.trim() || DEFAULT_API_URL;
        await kv.set(SQLITE_API_URL_KEY, normalized);
        writeLocalApiUrl(normalized);
      },
    };
  }

  const tasks = new IndexedDbTaskRepository();
  const notes = new IndexedDbNoteRepository();
  const bills = new IndexedDbBillRepository();
  const outbox = new IndexedDbOutboxRepository();
  const kv = new IndexedDbKeyValueStore();
  const sessions = new IndexedDbSessionStore(kv);
  const cursors = new IndexedDbSyncCursorStore(kv);
  const applier = new IndexedDbRemoteChangeApplier(tasks, notes, bills, kv);

  return {
    backend: "indexeddb",
    initialize: initializeIndexedDbStorage,
    tasks,
    notes,
    bills,
    outbox,
    sessions,
    cursors,
    applier,
    transferStores: { initialize: initializeIndexedDbStorage, tasks, notes, bills },
    async loadMeta() {
      await initializeIndexedDbStorage();
      const stored = await kv.get<WorkspaceMetaStore>(SQLITE_META_KEY);
      if (stored) return normalizeMetaStore(stored);
      return readLocalMetaStore();
    },
    async saveMeta(meta) {
      await initializeIndexedDbStorage();
      await kv.set(SQLITE_META_KEY, meta);
      writeLocalMetaStore(meta);
    },
    async loadApiUrl() {
      await initializeIndexedDbStorage();
      const stored = await kv.get<string>(SQLITE_API_URL_KEY);
      return stored?.trim() || readLocalApiUrl();
    },
    async saveApiUrl(url) {
      await initializeIndexedDbStorage();
      const normalized = url.trim() || DEFAULT_API_URL;
      await kv.set(SQLITE_API_URL_KEY, normalized);
      writeLocalApiUrl(normalized);
    },
  };
}
