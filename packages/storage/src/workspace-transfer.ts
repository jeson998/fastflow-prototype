import type { Bill, FinanceBudgetConfig, Note, Task } from "@fastflow/domain";
import { IndexedDbFinanceBudgetStore } from "./browser-sync-state";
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
  budgets?: FinanceBudgetConfig;
}

export interface WorkspaceTransferStores {
  initialize?: () => Promise<void>;
  tasks: { list(): Promise<Task[]>; replaceAll(items: Task[]): Promise<void> };
  notes: { list(): Promise<Note[]>; replaceAll(items: Note[]): Promise<void> };
  bills: { list(): Promise<Bill[]>; replaceAll(items: Bill[]): Promise<void> };
  budgets?: { get(): Promise<FinanceBudgetConfig | null>; set(config: FinanceBudgetConfig): Promise<void> };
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

function parseBudgetConfig(value: unknown): FinanceBudgetConfig | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) {
    throw new WorkspaceSnapshotValidationError("预算配置数据格式无效");
  }
  const monthlyTeamBudget = Number(value.monthlyTeamBudget);
  if (!Number.isFinite(monthlyTeamBudget) || monthlyTeamBudget < 0) {
    throw new WorkspaceSnapshotValidationError("团队月度预算数值无效");
  }
  const projectBudgetsRaw = value.projectBudgets;
  if (!isRecord(projectBudgetsRaw)) {
    throw new WorkspaceSnapshotValidationError("项目预算映射格式无效");
  }
  const projectBudgets: Record<string, number> = {};
  for (const [key, amount] of Object.entries(projectBudgetsRaw)) {
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 0) {
      throw new WorkspaceSnapshotValidationError(`项目 ${key} 的预算数值无效`);
    }
    projectBudgets[key] = num;
  }
  const personalRaw = value.personalMonthlyBudget;
  const personalMonthlyBudget =
    personalRaw !== undefined && Number.isFinite(Number(personalRaw)) && Number(personalRaw) >= 0
      ? Number(personalRaw)
      : undefined;
  return {
    monthlyTeamBudget,
    ...(personalMonthlyBudget !== undefined ? { personalMonthlyBudget } : {}),
    projectBudgets,
    ...(typeof value.updatedAt === "string" ? { updatedAt: value.updatedAt } : {}),
  };
}

function defaultIndexedDbStores(): WorkspaceTransferStores {
  return {
    initialize: initializeIndexedDbStorage,
    tasks: new IndexedDbTaskRepository(),
    notes: new IndexedDbNoteRepository(),
    bills: new IndexedDbBillRepository(),
    budgets: new IndexedDbFinanceBudgetStore(),
  };
}

export async function exportWorkspace(
  stores: WorkspaceTransferStores = defaultIndexedDbStores(),
): Promise<WorkspaceSnapshot> {
  if (stores.initialize) await stores.initialize();
  const [tasks, notes, bills, budgets] = await Promise.all([
    stores.tasks.list(),
    stores.notes.list(),
    stores.bills.list(),
    stores.budgets ? stores.budgets.get() : Promise.resolve(null),
  ]);
  return {
    format: "fastflow-workspace",
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks,
    notes,
    bills,
    ...(budgets ? { budgets } : {}),
  };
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
  const parsedBudgets = parseBudgetConfig(value.budgets);

  if (stores.initialize) await stores.initialize();
  await Promise.all([
    stores.tasks.replaceAll(value.tasks as Task[]),
    stores.notes.replaceAll(value.notes as Note[]),
    stores.bills.replaceAll(value.bills as Bill[]),
    ...(parsedBudgets && stores.budgets ? [stores.budgets.set(parsedBudgets)] : []),
  ]);
}
