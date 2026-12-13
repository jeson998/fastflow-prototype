import type {
  Bill,
  FinanceBudgetConfig,
  Note,
  OrchestrationConfigSet,
  Project,
  ProjectDevRule,
  Task,
  TaskAuditEvent,
  WorkspaceMember,
} from "@fastflow/domain";
import { mergeOrchestrationConfigSet } from "@fastflow/domain";
import { IndexedDbFinanceBudgetStore, IndexedDbOrchestrationConfigStore } from "./browser-sync-state";
import {
  IndexedDbBillRepository,
  IndexedDbMemberRepository,
  IndexedDbNoteRepository,
  IndexedDbProjectRepository,
  IndexedDbProjectRuleRepository,
  IndexedDbTaskEventRepository,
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
  projects?: Project[];
  members?: WorkspaceMember[];
  taskEvents?: TaskAuditEvent[];
  projectRules?: ProjectDevRule[];
  orchestrationConfig?: OrchestrationConfigSet;
}

export interface WorkspaceTransferStores {
  initialize?: () => Promise<void>;
  tasks: { list(): Promise<Task[]>; replaceAll(items: Task[]): Promise<void> };
  notes: { list(): Promise<Note[]>; replaceAll(items: Note[]): Promise<void> };
  bills: { list(): Promise<Bill[]>; replaceAll(items: Bill[]): Promise<void> };
  budgets?: { get(): Promise<FinanceBudgetConfig | null>; set(config: FinanceBudgetConfig): Promise<void> };
  projects?: { list(): Promise<Project[]>; replaceAll(items: Project[]): Promise<void> };
  members?: { list(): Promise<WorkspaceMember[]>; replaceAll(items: WorkspaceMember[]): Promise<void> };
  taskEvents?: { list(): Promise<TaskAuditEvent[]>; replaceAll(items: TaskAuditEvent[]): Promise<void> };
  projectRules?: { list(): Promise<ProjectDevRule[]>; replaceAll(items: ProjectDevRule[]): Promise<void> };
  orchestrationConfig?: { get(): Promise<OrchestrationConfigSet>; set(config: OrchestrationConfigSet): Promise<void> };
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
    projects: new IndexedDbProjectRepository(),
    members: new IndexedDbMemberRepository(),
    taskEvents: new IndexedDbTaskEventRepository(),
    projectRules: new IndexedDbProjectRuleRepository(),
    orchestrationConfig: new IndexedDbOrchestrationConfigStore(),
  };
}

export async function exportWorkspace(
  stores: WorkspaceTransferStores = defaultIndexedDbStores(),
): Promise<WorkspaceSnapshot> {
  if (stores.initialize) await stores.initialize();
  const [tasks, notes, bills, budgets, projects, members, taskEvents, projectRules, orchestrationConfig] =
    await Promise.all([
      stores.tasks.list(),
      stores.notes.list(),
      stores.bills.list(),
      stores.budgets ? stores.budgets.get() : Promise.resolve(null),
      stores.projects ? stores.projects.list() : Promise.resolve(undefined),
      stores.members ? stores.members.list() : Promise.resolve(undefined),
      stores.taskEvents ? stores.taskEvents.list() : Promise.resolve(undefined),
      stores.projectRules ? stores.projectRules.list() : Promise.resolve(undefined),
      stores.orchestrationConfig ? stores.orchestrationConfig.get() : Promise.resolve(undefined),
    ]);
  return {
    format: "fastflow-workspace",
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks,
    notes,
    bills,
    ...(budgets ? { budgets } : {}),
    ...(projects && projects.length > 0 ? { projects } : {}),
    ...(members && members.length > 0 ? { members } : {}),
    ...(taskEvents && taskEvents.length > 0 ? { taskEvents } : {}),
    ...(projectRules && projectRules.length > 0 ? { projectRules } : {}),
    ...(orchestrationConfig ? { orchestrationConfig } : {}),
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
  if (value.projects !== undefined) validateRecords(value.projects, "项目");
  if (value.members !== undefined) validateRecords(value.members, "成员");
  if (value.taskEvents !== undefined) validateRecords(value.taskEvents, "审计流");
  if (value.projectRules !== undefined) validateRecords(value.projectRules, "项目规范");
  const parsedBudgets = parseBudgetConfig(value.budgets);

  if (stores.initialize) await stores.initialize();
  await Promise.all([
    stores.tasks.replaceAll(value.tasks as Task[]),
    stores.notes.replaceAll(value.notes as Note[]),
    stores.bills.replaceAll(value.bills as Bill[]),
    ...(parsedBudgets && stores.budgets ? [stores.budgets.set(parsedBudgets)] : []),
    ...(value.projects && stores.projects ? [stores.projects.replaceAll(value.projects as Project[])] : []),
    ...(value.members && stores.members ? [stores.members.replaceAll(value.members as WorkspaceMember[])] : []),
    ...(value.taskEvents && stores.taskEvents
      ? [stores.taskEvents.replaceAll(value.taskEvents as TaskAuditEvent[])]
      : []),
    ...(value.projectRules && stores.projectRules
      ? [stores.projectRules.replaceAll(value.projectRules as ProjectDevRule[])]
      : []),
    ...(isRecord(value.orchestrationConfig) && stores.orchestrationConfig
      ? [
          stores.orchestrationConfig.set(
            mergeOrchestrationConfigSet(value.orchestrationConfig as Partial<OrchestrationConfigSet>),
          ),
        ]
      : []),
  ]);
}
