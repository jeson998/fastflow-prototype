import type { BillRepository, NoteRepository, TaskRepository } from "@fastflow/application";
import type {
  Bill,
  BillId,
  Note,
  NoteId,
  Project,
  ProjectDevRule,
  Task,
  TaskAuditEvent,
  TaskId,
  WorkspaceMember,
} from "@fastflow/domain";
import type { OutboxRepository } from "@fastflow/sync";
import type { OutboxItem, SyncChange } from "@fastflow/sync";

const DATABASE_NAME = "fastflow";
const DATABASE_VERSION = 4;
const MIGRATION_KEY = "legacy-local-storage-v1";
const LEGACY_KEYS = {
  tasks: "fastflow.tasks.v1",
  notes: "fastflow.notes.v1",
  bills: "fastflow.bills.v1",
} as const;

type StoreName = keyof typeof LEGACY_KEYS;
type DatabaseStoreName = StoreName | "outbox" | "meta" | "projects" | "members" | "task_events" | "project_rules";

export interface ReceiptBlobRecord {
  sha256: string;
  mime: string;
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: string;
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB 请求失败"));
  });
}

function transactionAsPromise(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB 事务失败"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB 事务中止"));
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

function parseLegacy<T>(key: string): T[] {
  const raw = globalThis.localStorage.getItem(key);
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

function normalizeLegacyRecord(record: {
  id: string;
}): { id: string; version: number; deviceId: string | null } & Record<string, unknown> {
  const value = record as Record<string, unknown>;
  return {
    ...value,
    id: record.id,
    version: typeof value.version === "number" ? value.version : 1,
    deviceId: typeof value.deviceId === "string" ? value.deviceId : null,
  };
}

export async function initializeIndexedDbStorage(): Promise<void> {
  const database = await openDatabase();
  try {
    const migration = database.transaction("meta", "readonly").objectStore("meta").get(MIGRATION_KEY);
    if (await requestAsPromise(migration)) return;

    const transaction = database.transaction(["tasks", "notes", "bills", "meta"], "readwrite");
    (Object.keys(LEGACY_KEYS) as StoreName[]).forEach((store) => {
      const records = parseLegacy<{ id: string }>(LEGACY_KEYS[store]);
      const objectStore = transaction.objectStore(store);
      records.forEach((record) => objectStore.put(normalizeLegacyRecord(record)));
    });
    transaction.objectStore("meta").put({ id: MIGRATION_KEY, completedAt: new Date().toISOString() });
    await transactionAsPromise(transaction);
  } finally {
    database.close();
  }
}

class IndexedDbCollectionRepository<T extends { id: string }> {
  constructor(private readonly storeName: DatabaseStoreName) {}

  async list(): Promise<T[]> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(this.storeName, "readonly");
      const records = await requestAsPromise(transaction.objectStore(this.storeName).getAll());
      await transactionAsPromise(transaction);
      return records as T[];
    } finally {
      database.close();
    }
  }

  async getById(id: string): Promise<T | null> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(this.storeName, "readonly");
      const record = await requestAsPromise(transaction.objectStore(this.storeName).get(id));
      await transactionAsPromise(transaction);
      return (record as T | undefined) ?? null;
    } finally {
      database.close();
    }
  }

  async save(item: T): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(this.storeName, "readwrite");
      transaction.objectStore(this.storeName).put(item);
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }

  async replaceAll(items: T[]): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(this.storeName, "readwrite");
      const store = transaction.objectStore(this.storeName);
      store.clear();
      items.forEach((item) => store.put(item));
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }

  async remove(id: string): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(this.storeName, "readwrite");
      transaction.objectStore(this.storeName).delete(id);
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }
}

export class IndexedDbTaskRepository extends IndexedDbCollectionRepository<Task> implements TaskRepository {
  constructor() {
    super("tasks");
  }
  override getById(id: TaskId): Promise<Task | null> {
    return super.getById(id);
  }
}

export class IndexedDbNoteRepository extends IndexedDbCollectionRepository<Note> implements NoteRepository {
  constructor() {
    super("notes");
  }
  override getById(id: NoteId): Promise<Note | null> {
    return super.getById(id);
  }
}

export class IndexedDbBillRepository extends IndexedDbCollectionRepository<Bill> implements BillRepository {
  constructor() {
    super("bills");
  }
  override getById(id: BillId): Promise<Bill | null> {
    return super.getById(id);
  }
}

export class IndexedDbProjectRepository extends IndexedDbCollectionRepository<Project> {
  constructor() {
    super("projects");
  }
}

export class IndexedDbMemberRepository extends IndexedDbCollectionRepository<WorkspaceMember> {
  constructor() {
    super("members");
  }
}

export class IndexedDbTaskEventRepository extends IndexedDbCollectionRepository<TaskAuditEvent> {
  constructor() {
    super("task_events");
  }

  async append(event: TaskAuditEvent): Promise<void> {
    const existing = await this.getById(event.id);
    if (!existing) await this.save(event);
  }

  async listByTaskId(taskId: TaskId): Promise<TaskAuditEvent[]> {
    const all = await this.list();
    return all.filter((item) => item.taskId === taskId).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }
}

export class IndexedDbProjectRuleRepository extends IndexedDbCollectionRepository<ProjectDevRule> {
  constructor() {
    super("project_rules");
  }
}

export class IndexedDbOutboxRepository extends IndexedDbCollectionRepository<OutboxItem> implements OutboxRepository {
  constructor() {
    super("outbox");
  }

  async listPending(limit: number): Promise<OutboxItem[]> {
    return (await this.list())
      .filter((item) => item.status === "pending")
      .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt))
      .slice(0, limit);
  }

  async enqueue(change: SyncChange): Promise<void> {
    await this.save({ ...change, attempts: 0, lastError: null, status: "pending" });
  }

  async markSent(ids: string[]): Promise<void> {
    await Promise.all(
      ids.map(async (id) => {
        const item = await this.getById(id);
        if (item) await this.save({ ...item, status: "sent" });
      }),
    );
  }

  async markFailed(id: string, message: string): Promise<void> {
    const item = await this.getById(id);
    if (item) await this.save({ ...item, attempts: item.attempts + 1, lastError: message });
  }
}

export class IndexedDbReceiptBlobStore {
  async put(record: ReceiptBlobRecord): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction("receipt_blobs", "readwrite");
      transaction.objectStore("receipt_blobs").put(record);
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }

  async get(sha256: string): Promise<ReceiptBlobRecord | null> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction("receipt_blobs", "readonly");
      const record = await requestAsPromise(transaction.objectStore("receipt_blobs").get(sha256));
      await transactionAsPromise(transaction);
      return (record as ReceiptBlobRecord | undefined) ?? null;
    } finally {
      database.close();
    }
  }

  async remove(sha256: string): Promise<void> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction("receipt_blobs", "readwrite");
      transaction.objectStore("receipt_blobs").delete(sha256);
      await transactionAsPromise(transaction);
    } finally {
      database.close();
    }
  }
}
