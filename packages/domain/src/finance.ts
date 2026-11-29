import type { Bill, BillFlowType, BillReimbursementStatus, BillScope, CanonicalReimbursementStatus } from "./bill";

export type WorkspaceFinanceRole = "owner" | "admin" | "member" | "viewer";

export interface FinanceBudgetConfig {
  monthlyTeamBudget: number;
  personalMonthlyBudget?: number;
  projectBudgets: Record<string, number>;
  updatedAt?: string;
}

export const DEFAULT_FINANCE_BUDGETS: FinanceBudgetConfig = {
  monthlyTeamBudget: 15000,
  personalMonthlyBudget: 3500,
  projectBudgets: {
    "p-core": 12000,
    "p-brand": 6500,
    "p-client": 8000,
  },
};

export const PAYMENT_ACCOUNTS = ["对公账户", "支付宝", "微信支付", "个人垫付", "现金"] as const;

export const BILL_CATEGORIES = [
  "餐饮",
  "交通",
  "差旅",
  "服务费",
  "工具",
  "办公",
  "外包",
  "市场推广",
  "项目回款",
  "收入",
  "内部转账",
  "其他",
] as const;

export const BILL_FLOW_LABELS: Record<BillFlowType, string> = {
  expense: "支出",
  income: "收入",
  transfer: "内部转账",
  reimbursement: "报销",
};

export const CANONICAL_REIMBURSEMENT_LABELS: Record<CanonicalReimbursementStatus, string> = {
  none: "无需报销",
  draft: "草稿",
  pending_approval: "待审批",
  pending_payout: "待打款",
  reimbursed: "已报销",
  rejected: "已驳回",
  reconciled: "已对账",
};

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceFinanceRole, string> = {
  owner: "Owner · 负责人",
  admin: "Admin · 财务管理",
  member: "Member · 成员",
  viewer: "Viewer · 只读",
};

export const WORKSPACE_ROLE_SHORT_LABELS: Record<WorkspaceFinanceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

export function normalizeReimbursementStatus(status?: BillReimbursementStatus | null): CanonicalReimbursementStatus {
  switch (status) {
    case "draft":
      return "draft";
    case "pending":
    case "approving":
    case "pending_approval":
      return "pending_approval";
    case "approved":
    case "payout":
    case "pending_payout":
      return "pending_payout";
    case "paid":
    case "reimbursed":
      return "reimbursed";
    case "rejected":
      return "rejected";
    case "reconciled":
      return "reconciled";
    case "none":
    default:
      return "none";
  }
}

export function resolveBillFlowType(
  bill: Pick<Bill, "flowType" | "direction" | "type" | "reimbursementStatus">,
): BillFlowType {
  if (bill.flowType) return bill.flowType;
  if (bill.direction === "in" || bill.type === "income") return "income";
  const status = normalizeReimbursementStatus(bill.reimbursementStatus);
  if (
    status === "draft" ||
    status === "pending_approval" ||
    status === "pending_payout" ||
    status === "reimbursed" ||
    status === "rejected"
  ) {
    return "reimbursement";
  }
  return "expense";
}

export function resolveBillDate(bill: Pick<Bill, "date" | "occurredOn">): string {
  return bill.occurredOn?.trim() || bill.date;
}

export function resolveBillScope(bill: Pick<Bill, "scope" | "projectId">): BillScope {
  if (bill.scope) return bill.scope;
  return bill.projectId ? "project" : "team";
}

export function isTransferBill(bill: Pick<Bill, "flowType" | "direction" | "type" | "reimbursementStatus">): boolean {
  return resolveBillFlowType(bill) === "transfer";
}

export function isReimbursementPending(status?: BillReimbursementStatus | null): boolean {
  const canonical = normalizeReimbursementStatus(status);
  return (
    canonical === "draft" ||
    canonical === "pending_approval" ||
    canonical === "pending_payout" ||
    canonical === "rejected"
  );
}

export function isReimbursementBill(
  bill: Pick<Bill, "flowType" | "direction" | "type" | "reimbursementStatus">,
): boolean {
  if (resolveBillFlowType(bill) === "reimbursement") return true;
  const canonical = normalizeReimbursementStatus(bill.reimbursementStatus);
  return canonical !== "none" && canonical !== "reconciled";
}

/* ---------- RBAC Pure Functions ---------- */

export function canViewTeamFinance(role: WorkspaceFinanceRole): boolean {
  return role === "owner" || role === "admin" || role === "viewer";
}

export function canApproveReimbursement(role: WorkspaceFinanceRole): boolean {
  return role === "owner" || role === "admin";
}

export function canManageBudgets(role: WorkspaceFinanceRole): boolean {
  return role === "owner" || role === "admin";
}

export function canCreateBill(role: WorkspaceFinanceRole): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

export function canEditBill(
  role: WorkspaceFinanceRole,
  bill: Pick<
    Bill,
    "ownerId" | "payerId" | "scope" | "projectId" | "reimbursementStatus" | "flowType" | "direction" | "type"
  >,
  currentMemberId: string,
): boolean {
  if (role === "owner" || role === "admin") return true;
  if (role === "viewer") return false;
  // Member can only edit own personal bills or own non-finalized reimbursement bills
  const isMine = bill.ownerId === currentMemberId || bill.payerId === currentMemberId;
  if (!isMine) return false;
  const status = normalizeReimbursementStatus(bill.reimbursementStatus);
  if (status === "pending_payout" || status === "reimbursed" || status === "reconciled") {
    return resolveBillScope(bill) === "personal" && !isReimbursementBill(bill);
  }
  return resolveBillScope(bill) === "personal" || isReimbursementBill(bill);
}

export function filterVisibleBills<T extends Bill>(
  bills: T[],
  context: { role: WorkspaceFinanceRole; currentMemberId: string },
): T[] {
  const { role, currentMemberId } = context;
  if (role === "owner" || role === "admin") return bills;
  if (role === "viewer") {
    return bills.filter((bill) => {
      const scope = resolveBillScope(bill);
      if (scope === "personal") {
        return bill.ownerId === currentMemberId || bill.payerId === currentMemberId;
      }
      return true;
    });
  }
  // member: only own personal bills + own submitted reimbursement bills
  return bills.filter((bill) => {
    const isMine = bill.ownerId === currentMemberId || bill.payerId === currentMemberId;
    if (!isMine) return false;
    return resolveBillScope(bill) === "personal" || isReimbursementBill(bill);
  });
}

/* ---------- Reimbursement State Machine ---------- */

export type ReimbursementActionKind = "submit" | "approve" | "reject" | "payout" | "reconcile" | "resubmit";

export interface ReimbursementActionOption {
  action: ReimbursementActionKind;
  label: string;
  nextStatus: CanonicalReimbursementStatus;
  requiresApprover: boolean;
}

export function getAvailableReimbursementActions(
  status: BillReimbursementStatus | null | undefined,
  role: WorkspaceFinanceRole,
): ReimbursementActionOption[] {
  const canonical = normalizeReimbursementStatus(status);
  const canApprove = canApproveReimbursement(role);
  const canSubmit = role === "owner" || role === "admin" || role === "member";

  if (canonical === "draft") {
    return canSubmit
      ? [{ action: "submit", label: "提交审批", nextStatus: "pending_approval", requiresApprover: false }]
      : [];
  }
  if (canonical === "pending_approval") {
    return canApprove
      ? [
          { action: "approve", label: "审批通过", nextStatus: "pending_payout", requiresApprover: true },
          { action: "reject", label: "驳回", nextStatus: "rejected", requiresApprover: true },
        ]
      : [];
  }
  if (canonical === "pending_payout") {
    return canApprove
      ? [{ action: "payout", label: "确认打款", nextStatus: "reimbursed", requiresApprover: true }]
      : [];
  }
  if (canonical === "rejected") {
    return canSubmit
      ? [{ action: "resubmit", label: "重新提交", nextStatus: "pending_approval", requiresApprover: false }]
      : [];
  }
  if (canonical === "reimbursed") {
    return canApprove
      ? [{ action: "reconcile", label: "标记已对账", nextStatus: "reconciled", requiresApprover: true }]
      : [];
  }
  return [];
}

export function transitionReimbursementBill(
  bill: Bill,
  nextStatus: CanonicalReimbursementStatus,
  actor: { actorName: string; nowIso: string; note?: string },
): Bill {
  const updated: Bill = {
    ...bill,
    reimbursementStatus: nextStatus,
    updatedAt: actor.nowIso,
  };

  if (nextStatus === "pending_payout") {
    updated.approvedBy = actor.actorName;
    updated.approvedAt = actor.nowIso;
  } else if (nextStatus === "reimbursed") {
    if (!updated.approvedBy) updated.approvedBy = actor.actorName;
    updated.paidAt = actor.nowIso;
  } else if (nextStatus === "reconciled") {
    updated.reconciledAt = actor.nowIso;
  } else if (nextStatus === "rejected") {
    updated.approvedBy = actor.actorName;
    updated.approvedAt = actor.nowIso;
    if (actor.note?.trim()) {
      const prefix = updated.receiptNote?.trim() ? `${updated.receiptNote.trim()} | ` : "";
      updated.receiptNote = `${prefix}驳回说明：${actor.note.trim()}`;
    }
  } else if (nextStatus === "pending_approval") {
    if (!updated.flowType || updated.flowType === "expense") {
      updated.flowType = "reimbursement";
    }
  }

  return updated;
}

/* ---------- Cashflow, Member Summary, & Project P&L ---------- */

export interface CashflowSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  transferTotal: number;
  incomeCount: number;
  expenseCount: number;
  transferCount: number;
}

export function summarizeCashflow(bills: Bill[]): CashflowSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let transferTotal = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;

  for (const bill of bills) {
    const flowType = resolveBillFlowType(bill);
    if (flowType === "transfer") {
      transferTotal += bill.amount;
      transferCount += 1;
    } else if (flowType === "income") {
      totalIncome += bill.amount;
      incomeCount += 1;
    } else {
      totalExpense += bill.amount;
      expenseCount += 1;
    }
  }

  return {
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpense: Math.round(totalExpense * 100) / 100,
    netBalance: Math.round((totalIncome - totalExpense) * 100) / 100,
    transferTotal: Math.round(transferTotal * 100) / 100,
    incomeCount,
    expenseCount,
    transferCount,
  };
}

export interface MemberReimbursementSummary {
  memberId: string;
  memberName: string;
  draftCount: number;
  pendingApprovalCount: number;
  pendingApprovalAmount: number;
  pendingPayoutCount: number;
  pendingPayoutAmount: number;
  rejectedCount: number;
  totalPendingCount: number;
  totalPendingAmount: number;
  pendingPayoutBillIds: string[];
  billIds: string[];
}

export function aggregateReimbursementsByMember(
  bills: Bill[],
  members: readonly { id: string; name: string }[],
): MemberReimbursementSummary[] {
  const memberNameMap = new Map(members.map((m) => [m.id, m.name]));
  const map = new Map<string, MemberReimbursementSummary>();

  for (const bill of bills) {
    const status = normalizeReimbursementStatus(bill.reimbursementStatus);
    if (!isReimbursementPending(status)) continue;
    const memberId = bill.payerId || bill.ownerId;
    const existing = map.get(memberId) ?? {
      memberId,
      memberName: memberNameMap.get(memberId) ?? memberId,
      draftCount: 0,
      pendingApprovalCount: 0,
      pendingApprovalAmount: 0,
      pendingPayoutCount: 0,
      pendingPayoutAmount: 0,
      rejectedCount: 0,
      totalPendingCount: 0,
      totalPendingAmount: 0,
      pendingPayoutBillIds: [],
      billIds: [],
    };

    existing.billIds.push(bill.id);
    if (status === "draft") {
      existing.draftCount += 1;
    } else if (status === "pending_approval") {
      existing.pendingApprovalCount += 1;
      existing.pendingApprovalAmount = Math.round((existing.pendingApprovalAmount + bill.amount) * 100) / 100;
    } else if (status === "pending_payout") {
      existing.pendingPayoutCount += 1;
      existing.pendingPayoutAmount = Math.round((existing.pendingPayoutAmount + bill.amount) * 100) / 100;
      existing.pendingPayoutBillIds.push(bill.id);
    } else if (status === "rejected") {
      existing.rejectedCount += 1;
    }

    if (status !== "rejected") {
      existing.totalPendingCount += 1;
      existing.totalPendingAmount = Math.round((existing.totalPendingAmount + bill.amount) * 100) / 100;
    }

    map.set(memberId, existing);
  }

  return [...map.values()].sort(
    (a, b) => b.pendingPayoutAmount - a.pendingPayoutAmount || b.totalPendingAmount - a.totalPendingAmount,
  );
}

export interface ProjectProfitLossRow {
  projectId: string;
  projectName: string;
  dotColor: string;
  income: number;
  expense: number;
  netProfit: number;
  budget: number;
  budgetUsedPercent: number;
  budgetStatus: "normal" | "warning" | "over";
  billCount: number;
}

export function computeProjectProfitAndLoss(
  bills: Bill[],
  projects: readonly { id: string; name: string; dotColor?: string; color?: string; monthlyBudget?: number }[],
  budgetConfig?: FinanceBudgetConfig | null,
  periodMultiplier = 1,
): ProjectProfitLossRow[] {
  const rows = new Map<string, ProjectProfitLossRow>();

  for (const project of projects) {
    const baseBudget = budgetConfig?.projectBudgets?.[project.id] ?? project.monthlyBudget ?? 0;
    const budget = Math.max(0, Math.round(baseBudget * periodMultiplier * 100) / 100);
    rows.set(project.id, {
      projectId: project.id,
      projectName: project.name,
      dotColor: project.dotColor ?? project.color ?? "#4F5049",
      income: 0,
      expense: 0,
      netProfit: 0,
      budget,
      budgetUsedPercent: 0,
      budgetStatus: "normal",
      billCount: 0,
    });
  }

  for (const bill of bills) {
    if (!bill.projectId) continue;
    const row = rows.get(bill.projectId);
    if (!row) continue;
    const flowType = resolveBillFlowType(bill);
    if (flowType === "transfer") continue;
    if (flowType === "income") {
      row.income = Math.round((row.income + bill.amount) * 100) / 100;
    } else {
      row.expense = Math.round((row.expense + bill.amount) * 100) / 100;
    }
    row.billCount += 1;
  }

  return [...rows.values()].map((row) => {
    const netProfit = Math.round((row.income - row.expense) * 100) / 100;
    const budgetUsedPercent = row.budget > 0 ? Math.round((row.expense / row.budget) * 100) : 0;
    const budgetStatus: "normal" | "warning" | "over" =
      budgetUsedPercent > 100 ? "over" : budgetUsedPercent >= 85 ? "warning" : "normal";
    return {
      ...row,
      netProfit,
      budgetUsedPercent,
      budgetStatus,
    };
  });
}

/* ---------- CSV Export (UTF-8 BOM + Escaping + Formula Injection Guard) ---------- */

const FORMULA_TRIGGER_RE = /^[\s]*[=+\-@\t\r]/;

export function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? String(raw) : "";
  }
  let text = String(raw);
  // Prevent CSV/Excel formula injection (DDE / spreadsheet formulas)
  if (FORMULA_TRIGGER_RE.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function exportBillsToCsv(
  bills: readonly Bill[],
  options: {
    projects?: readonly { id: string; name: string }[];
    members?: readonly { id: string; name: string }[];
  } = {},
): string {
  const projectMap = new Map((options.projects ?? []).map((p) => [p.id, p.name]));
  const memberMap = new Map((options.members ?? []).map((m) => [m.id, m.name]));

  const headers = [
    "记账日期",
    "流向",
    "摘要",
    "分类",
    "金额",
    "作用域",
    "归属项目",
    "支付账户",
    "转入账户",
    "经手人",
    "报销状态",
    "发票号",
    "审批人",
    "打款时间",
    "对账时间",
    "凭证备注",
  ];

  const scopeLabels: Record<BillScope, string> = {
    personal: "个人账",
    team: "团队公账",
    project: "项目账",
  };

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const bill of bills) {
    const flowType = resolveBillFlowType(bill);
    const scope = resolveBillScope(bill);
    const status = normalizeReimbursementStatus(bill.reimbursementStatus);
    const date = resolveBillDate(bill);
    const projectName = bill.projectId ? (projectMap.get(bill.projectId) ?? bill.projectId) : "";
    const memberId = bill.payerId ?? bill.ownerId;
    const memberName = memberMap.get(memberId) ?? memberId;

    const row = [
      date,
      BILL_FLOW_LABELS[flowType],
      bill.title,
      bill.category,
      bill.amount.toFixed(2),
      scopeLabels[scope],
      projectName,
      bill.account ?? "",
      flowType === "transfer" ? (bill.targetAccount ?? "") : "",
      memberName,
      CANONICAL_REIMBURSEMENT_LABELS[status],
      bill.invoiceNo ?? "",
      bill.approvedBy ?? "",
      bill.paidAt ? bill.paidAt.slice(0, 10) : "",
      bill.reconciledAt ? bill.reconciledAt.slice(0, 10) : "",
      bill.receiptNote ?? "",
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}
