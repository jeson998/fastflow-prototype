import type { AiEnhancementConfig, StagingBillDraft } from "@fastflow/ai";
import {
  CANONICAL_REIMBURSEMENT_LABELS,
  type ActorType,
  type AgentProfile,
  type AgentTokenMetadata,
  type BillFlowType,
  type BillId,
  type CanonicalReimbursementStatus,
  type FinanceBudgetConfig,
  type NoteId,
  type OrchestrationConfigSet,
  type OrchestrationStageKey,
  type ProjectDevRule,
  type ProjectDispatchPolicy,
  type ProjectStageModelOverride,
  type TaskAuditEvent,
  type TaskColumn,
  type TaskComment,
  type TaskId,
  type TaskPriority,
  type TaskRecurrence,
  type WorkspaceFinanceRole,
} from "@fastflow/domain";

export type WorkspaceView = "tasks" | "board" | "ledger" | "notes";
export type KanbanDisplayMode = "flat" | "member" | "week";
export type LedgerMainTab = "stream" | "reports";
export type HostMode = "desktop-panel" | "web";
export type TaskFilterTab = "today" | "week" | "inbox" | "all";
export type TaskSortMode = "smart" | "dueDate" | "priority" | "estimate";
export type LedgerScope = "personal" | "team" | "project";
export type LedgerPeriodMode = "month" | "quarter";
export type LedgerTypeFilter = "all" | "out" | "in" | "transfer" | "reimburse" | "reconciled";
export type NoteFilterTab = "all" | "pinned" | "inbox" | "converted";

export type ReimbursementStatus = CanonicalReimbursementStatus;

export interface TeamMember {
  id: string;
  name: string;
  short: string;
  role: string;
  dotColor: string;
  actorType?: ActorType;
  agent?: AgentProfile | null;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  dotColor: string;
  monthlyBudget: number;
  isTeam: boolean;
  repoPath?: string | null;
  repoUrl?: string | null;
  defaultBranch?: string | null;
  verifyCommand?: string | null;
  dispatchPolicy?: ProjectDispatchPolicy;
  preferredAgentId?: string | null;
  maxConcurrency?: number;
  autoApproveLowRisk?: boolean;
  promptAddendum?: string | null;
  stageModelOverrides?: Partial<Record<OrchestrationStageKey, ProjectStageModelOverride>> | null;
}

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskExtra {
  subtasks: TaskSubtask[];
  blockedByIds: TaskId[];
  startDate: string | null;
  estimateHours?: number | null;
  isMilestone?: boolean;
  recurrence?: TaskRecurrence | null;
  comments?: TaskComment[];
  sourceNoteId: NoteId | null;
  summary: string;
}

export interface BillExtra {
  scope: LedgerScope;
  flowType?: BillFlowType;
  account?: string;
  targetAccount?: string;
  reimbursementStatus: ReimbursementStatus;
  invoiceNo?: string;
  receiptNote: string;
  payerId: string;
  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  reconciledAt?: string;
}

export interface TaskTemplateItem {
  title: string;
  projectId?: string | null;
  assigneeId?: string;
  priority?: TaskPriority;
  column?: Exclude<TaskColumn, null>;
  startOffsetDays: number;
  dueOffsetDays: number;
  estimateHours?: number | null;
  isMilestone?: boolean;
  recurrence?: TaskRecurrence | null;
  blockedByIndices?: number[];
  subtasks?: string[];
  summary?: string;
}

export interface TaskTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  builtIn?: boolean;
  tasks: TaskTemplateItem[];
}

export type WipLimits = Partial<Record<Exclude<TaskColumn, null>, number>>;

export const DEFAULT_WIP_LIMITS: WipLimits = {
  doing: 4,
  review: 3,
};

export interface WorkspaceMetaStore {
  version: 1;
  seeded: boolean;
  members: TeamMember[];
  projects: WorkspaceProject[];
  taskExtras: Record<TaskId, TaskExtra>;
  billExtras: Record<BillId, BillExtra>;
  wipLimits?: WipLimits;
  templates?: TaskTemplate[];
  budgetConfig?: FinanceBudgetConfig;
  demoRole?: WorkspaceFinanceRole;
  aiConfig?: AiEnhancementConfig;
  stagingBills?: StagingBillDraft[];
  orchestrationConfig?: OrchestrationConfigSet;
  projectRules?: ProjectDevRule[];
  taskEvents?: TaskAuditEvent[];
  agentTokens?: AgentTokenMetadata[];
}

export type InspectorSelection =
  { type: "task"; id: TaskId } | { type: "bill"; id: BillId } | { type: "note"; id: NoteId } | null;

export const BOARD_COLUMNS: readonly { id: Exclude<TaskColumn, null>; label: string }[] = [
  { id: "week", label: "待领取" },
  { id: "doing", label: "处理中" },
  { id: "review", label: "待复核" },
  { id: "done", label: "已完成" },
] as const;

export const REIMBURSEMENT_LABELS: Record<ReimbursementStatus, string> = CANONICAL_REIMBURSEMENT_LABELS;

export const REIMBURSEMENT_NEXT: Partial<Record<ReimbursementStatus, { next: ReimbursementStatus; action: string }>> = {
  draft: { next: "pending_approval", action: "提交审批" },
  pending_approval: { next: "pending_payout", action: "审批通过" },
  pending_payout: { next: "reimbursed", action: "确认打款" },
  rejected: { next: "pending_approval", action: "重新提交" },
  reimbursed: { next: "reconciled", action: "标记已对账" },
};
