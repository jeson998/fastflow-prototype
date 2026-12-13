import type {
  Bill,
  FinanceBudgetConfig,
  Note,
  OrchestrationConfigSet,
  OrchestrationStageKey,
  Project,
  ProjectDevRule,
  Task,
  TaskAuditEvent,
  WorkspaceMember,
} from "@fastflow/domain";
import {
  createDefaultOrchestrationConfigSet,
  mergeOrchestrationConfigSet,
  resetStageToDefault,
} from "@fastflow/domain";
import type { AuthSession, RemoteChangeApplier, SyncChange, SyncCursorStore } from "@fastflow/sync";
import {
  IndexedDbBillRepository,
  IndexedDbMemberRepository,
  IndexedDbNoteRepository,
  IndexedDbProjectRepository,
  IndexedDbProjectRuleRepository,
  IndexedDbTaskEventRepository,
  IndexedDbTaskRepository,
} from "./indexeddb-repositories";

const DATABASE_NAME = "fastflow";
const DATABASE_VERSION = 4;
const SESSION_KEY = "auth-session-v1";
const BUDGET_CONFIG_KEY = "finance-budgets-v1";
const ORCHESTRATION_CONFIG_KEY = "orchestration-config-v1";
const CURSOR_PREFIX = "sync-cursor:";
const TOMBSTONE_PREFIX = "sync-tombstone:";

interface Tombstone {
  version: number;
  occurredAt: string;
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionAsPromise(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });
}

async function openDatabase(): Promise<IDBDatabase> {
  const request = globalThis.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
  request.onupgradeneeded = () => {
    const database = request.result;
    for (const store of [
      "tasks",
      "notes",
      "bills",
      "outbox",
      "meta",
      "projects",
      "members",
      "task_events",
      "project_rules",
    ]) {
      if (!database.objectStoreNames.contains(store)) database.createObjectStore(store, { keyPath: "id" });
    }
    if (!database.objectStoreNames.contains("receipt_blobs")) {
      database.createObjectStore("receipt_blobs", { keyPath: "sha256" });
    }
  };
  return requestAsPromise(request);
}

export class IndexedDbKeyValueStore {
  async get<T>(id: string): Promise<T | null> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction("meta", "readonly");
      const record = (await requestAsPromise(transaction.objectStore("meta").get(id))) as { value?: T } | undefined;
      await transactionAsPromise(transaction);
      return record?.value ?? null;
    } finally {
      database.close();
    }
  }

  async set<T>(id: string, value: T): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction("meta", "readwrite");
      transaction.objectStore("meta").put({ id, value });
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }

  async remove(id: string): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction("meta", "readwrite");
      transaction.objectStore("meta").delete(id);
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }
}

export class IndexedDbSessionStore {
  constructor(private readonly store = new IndexedDbKeyValueStore()) {}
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

export class IndexedDbSyncCursorStore implements SyncCursorStore {
  constructor(private readonly store = new IndexedDbKeyValueStore()) {}
  get(workspaceId: string): Promise<string | null> {
    return this.store.get<string>(`${CURSOR_PREFIX}${workspaceId}`);
  }
  set(workspaceId: string, cursor: string | null): Promise<void> {
    return cursor === null
      ? this.store.remove(`${CURSOR_PREFIX}${workspaceId}`)
      : this.store.set(`${CURSOR_PREFIX}${workspaceId}`, cursor);
  }
}

export class IndexedDbFinanceBudgetStore {
  constructor(private readonly store = new IndexedDbKeyValueStore()) {}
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

export class IndexedDbOrchestrationConfigStore {
  constructor(private readonly store = new IndexedDbKeyValueStore()) {}
  async get(): Promise<OrchestrationConfigSet> {
    const raw = await this.store.get<OrchestrationConfigSet>(ORCHESTRATION_CONFIG_KEY);
    return raw ? mergeOrchestrationConfigSet(raw) : createDefaultOrchestrationConfigSet();
  }
  async set(config: OrchestrationConfigSet): Promise<void> {
    await this.store.set(ORCHESTRATION_CONFIG_KEY, mergeOrchestrationConfigSet(config));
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

export class IndexedDbRemoteChangeApplier implements RemoteChangeApplier {
  constructor(
    private readonly tasks = new IndexedDbTaskRepository(),
    private readonly notes = new IndexedDbNoteRepository(),
    private readonly bills = new IndexedDbBillRepository(),
    private readonly metadata = new IndexedDbKeyValueStore(),
    private readonly projects = new IndexedDbProjectRepository(),
    private readonly members = new IndexedDbMemberRepository(),
    private readonly taskEvents = new IndexedDbTaskEventRepository(),
    private readonly projectRules = new IndexedDbProjectRuleRepository(),
    private readonly orchestration = new IndexedDbOrchestrationConfigStore(metadata),
  ) {}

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
    const incoming = { version: change.version, occurredAt: change.occurredAt };
    const key = this.tombstoneKey(change.entityType, change.entityId);
    const existing = await this.metadata.get<Tombstone>(key);
    if (existing && !this.isNewer(incoming, existing)) return;
    const current = await this.getEntity(change.entityType, change.entityId);
    if (
      current &&
      !this.isNewer(incoming, { version: current.version, occurredAt: current.updatedAt ?? "" }) &&
      !(incoming.version === current.version && incoming.occurredAt === (current.updatedAt ?? ""))
    )
      return;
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
      const p = await this.projects.getById(id);
      return p ? { version: p.version ?? 1, updatedAt: p.updatedAt } : null;
    }
    if (type === "member") {
      const m = await this.members.getById(id);
      return m ? { version: m.version ?? 1, updatedAt: m.updatedAt } : null;
    }
    if (type === "project_rule") {
      const r = await this.projectRules.getById(id);
      return r ? { version: r.version, updatedAt: r.updatedAt } : null;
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
    const incomingVersion = { version: incoming.version, occurredAt: incoming.updatedAt ?? change.occurredAt };
    if (tombstone && !this.isNewer(incomingVersion, tombstone)) return;
    const current = await repository.getById(incoming.id);
    if (
      !current ||
      incoming.version > current.version ||
      (incoming.version === current.version && (incoming.updatedAt ?? "") > (current.updatedAt ?? ""))
    )
      await repository.save(incoming);
    if (tombstone && this.isNewer(incomingVersion, tombstone)) await this.metadata.remove(tombstoneKey);
  }
}
