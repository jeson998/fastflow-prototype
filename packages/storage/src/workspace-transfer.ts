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

export async function exportWorkspace(): Promise<WorkspaceSnapshot> {
  await initializeIndexedDbStorage();
  const [tasks, notes, bills] = await Promise.all([
    new IndexedDbTaskRepository().list(),
    new IndexedDbNoteRepository().list(),
    new IndexedDbBillRepository().list(),
  ]);
  return { format: "fastflow-workspace", version: 1, exportedAt: new Date().toISOString(), tasks, notes, bills };
}

export async function importWorkspace(value: unknown): Promise<void> {
  if (!isRecord(value) || value.format !== "fastflow-workspace" || value.version !== 1) {
    throw new WorkspaceSnapshotValidationError("不是可识别的 FastFlow 备份文件");
  }
  validateRecords(value.tasks, "任务");
  validateRecords(value.notes, "闪念");
  validateRecords(value.bills, "账本");

  await initializeIndexedDbStorage();
  await Promise.all([
    new IndexedDbTaskRepository().replaceAll(value.tasks as Task[]),
    new IndexedDbNoteRepository().replaceAll(value.notes as Note[]),
    new IndexedDbBillRepository().replaceAll(value.bills as Bill[]),
  ]);
}
