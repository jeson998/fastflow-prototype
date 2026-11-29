import type { Bill, Note, Task } from "@fastflow/domain";
import {
  IndexedDbBillRepository,
  IndexedDbNoteRepository,
  IndexedDbTaskRepository,
  initializeIndexedDbStorage,
} from "./indexeddb-repositories";

export interface WorkspaceSnapshot {
  format: "fastflow-workspace";
  version: 1;
  exportedAt: string;
  tasks: Task[];
  notes: Note[];
  bills: Bill[];
}

export interface WorkspaceTransferStores {
  initialize?: () => Promise<void>;
  tasks: { list(): Promise<Task[]>; replaceAll(items: Task[]): Promise<void> };
  notes: { list(): Promise<Note[]>; replaceAll(items: Note[]): Promise<void> };
  bills: { list(): Promise<Bill[]>; replaceAll(items: Bill[]): Promise<void> };
}

export class WorkspaceSnapshotValidationError extends Error {
  constructor(message: string) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateRecords(value: unknown, label: string): asserts value is { id: string }[] {
  if (!Array.isArray(value) || value.some((item) => !isRecord(item) || typeof item.id !== "string")) {
    throw new WorkspaceSnapshotValidationError(`${label} 数据格式无效`);
  }
}

function defaultIndexedDbStores(): WorkspaceTransferStores {
  return {
    initialize: initializeIndexedDbStorage,
    tasks: new IndexedDbTaskRepository(),
    notes: new IndexedDbNoteRepository(),
    bills: new IndexedDbBillRepository(),
  };
}

export async function exportWorkspace(
  stores: WorkspaceTransferStores = defaultIndexedDbStores(),
): Promise<WorkspaceSnapshot> {
  if (stores.initialize) await stores.initialize();
  const [tasks, notes, bills] = await Promise.all([stores.tasks.list(), stores.notes.list(), stores.bills.list()]);
  return { format: "fastflow-workspace", version: 1, exportedAt: new Date().toISOString(), tasks, notes, bills };
}

export async function importWorkspace(
  value: unknown,
  stores: WorkspaceTransferStores = defaultIndexedDbStores(),
): Promise<void> {
  if (!isRecord(value) || value.format !== "fastflow-workspace" || value.version !== 1) {
    throw new WorkspaceSnapshotValidationError("不是可识别的 FastFlow 备份文件");
  }
  validateRecords(value.tasks, "任务");
  validateRecords(value.notes, "闪念");
  validateRecords(value.bills, "账本");

  if (stores.initialize) await stores.initialize();
  await Promise.all([
    stores.tasks.replaceAll(value.tasks as Task[]),
    stores.notes.replaceAll(value.notes as Note[]),
    stores.bills.replaceAll(value.bills as Bill[]),
  ]);
}
