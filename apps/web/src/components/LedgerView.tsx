import {
  BILL_FLOW_LABELS,
  WORKSPACE_ROLE_LABELS,
  WORKSPACE_ROLE_SHORT_LABELS,
  aggregateReimbursementsByMember,
  canApproveReimbursement,
  canCreateBill,
  canEditBill,
  canManageBudgets,
  canViewTeamFinance,
  computeProjectProfitAndLoss,
  filterVisibleBills,
  getAvailableReimbursementActions,
  isReimbursementPending,
  isTransferBill,
  normalizeReimbursementStatus,
  resolveBillDate,
  resolveBillFlowType,
  resolveBillScope,
  summarizeCashflow,
  type Bill,
  type FinanceBudgetConfig,
  type WorkspaceFinanceRole,
} from "@fastflow/domain";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  Building2,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  GitBranch,
  Plus,
  Receipt,
  Server,
  Shield,
  SlidersHorizontal,
  TrainFront,
  Trash2,
  Utensils,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  REIMBURSEMENT_LABELS,
  type BillExtra,
  type LedgerPeriodMode,
  type LedgerScope,
  type LedgerTypeFilter,
  type ReimbursementStatus,
  type TeamMember,
  type WorkspaceProject,
} from "../types/workspace";
import {
  formatDateGroupLabel,
  formatMoney,
  formatMonthLabel,
  formatNetMoney,
  formatQuarterLabel,
  formatSignedMoney,
  getQuarterKeyFromMonth,
  getQuarterMonths,
  shiftMonth,
  shiftQuarter,
} from "../utils/format";
import { CashflowChart, type MonthlyCashflowPoint } from "./CashflowChart";

interface LedgerViewProps {
  bills: Bill[];
  billExtras: Record<string, BillExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  currentMember: TeamMember;
  activeRole: WorkspaceFinanceRole;
  isServerRoleLocked: boolean;
  budgetConfig: FinanceBudgetConfig;
  scope: LedgerScope;
  scopeProjectId: string;
  monthKey: string;
  periodMode: LedgerPeriodMode;
  typeFilter: LedgerTypeFilter;
  selectedBillId: string | null;
  onScopeChange: (scope: LedgerScope) => void;
  onScopeProjectChange: (projectId: string) => void;
  onMonthChange: (monthKey: string) => void;
  onPeriodModeChange: (mode: LedgerPeriodMode) => void;
  onTypeFilterChange: (filter: LedgerTypeFilter) => void;
  onRoleChange: (role: WorkspaceFinanceRole) => void;
  onSelectBill: (billId: string) => void;
  onOpenQuickBill: () => void;
  onExportCsv: (billsToExport: Bill[], meta: { scopeLabel: string; periodLabel: string }) => void;
  onAdvanceReimbursement: (billId: string, nextStatus: ReimbursementStatus, note?: string) => void;
  onSettleMemberPayouts: (memberId: string, memberName: string, billIds: string[]) => void;
  onBatchReconcileBills: (billIds: string[]) => void;
  onBatchDeleteBills: (billIds: string[]) => void;
  onSaveBudgets: (config: FinanceBudgetConfig) => void;
  onJumpToProjectBoard: (projectId: string) => void;
}

const SCOPE_OPTIONS: { id: LedgerScope; label: string }[] = [
  { id: "personal", label: "个人账" },
  { id: "team", label: "团队公账" },
  { id: "project", label: "项目账" },
];

const TYPE_FILTERS: { id: LedgerTypeFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "out", label: "支出" },
  { id: "in", label: "收入" },
  { id: "transfer", label: "转账" },
  { id: "reimburse", label: "待报销" },
  { id: "reconciled", label: "已对账" },
];

const ALL_ROLES: WorkspaceFinanceRole[] = ["owner", "admin", "member", "viewer"];

function CategoryIcon({
  category,
  direction,
  flowType,
}: {
  category: string;
  direction: Bill["direction"];
  flowType: ReturnType<typeof resolveBillFlowType>;
}) {
  if (flowType === "transfer") return <ArrowLeftRight size={16} strokeWidth={1.5} />;
  if (direction === "in" || flowType === "income") return <ArrowDownLeft size={16} strokeWidth={1.5} />;
  if (category === "餐饮") return <Utensils size={16} strokeWidth={1.5} />;
  if (category === "交通" || category === "差旅") return <TrainFront size={16} strokeWidth={1.5} />;
  if (category === "服务费") return <Server size={16} strokeWidth={1.5} />;
  if (category === "工具") return <Wrench size={16} strokeWidth={1.5} />;
  if (category === "办公") return <Building2 size={16} strokeWidth={1.5} />;
  return <Receipt size={16} strokeWidth={1.5} />;
}

export function LedgerView({
  bills,
  billExtras,
  projects,
  members,
  currentMember,
  activeRole,
  isServerRoleLocked,
  budgetConfig,
  scope,
  scopeProjectId,
  monthKey,
  periodMode,
  typeFilter,
  selectedBillId,
  onScopeChange,
  onScopeProjectChange,
  onMonthChange,
  onPeriodModeChange,
  onTypeFilterChange,
  onRoleChange,
  onSelectBill,
  onOpenQuickBill,
  onExportCsv,
  onAdvanceReimbursement,
  onSettleMemberPayouts,
  onBatchReconcileBills,
  onBatchDeleteBills,
  onSaveBudgets,
  onJumpToProjectBoard,
}: LedgerViewProps) {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [queueMode, setQueueMode] = useState<"bills" | "members">("bills");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [budgetEditorOpen, setBudgetEditorOpen] = useState(false);
  const [draftTeamBudget, setDraftTeamBudget] = useState<string>(String(budgetConfig.monthlyTeamBudget));
  const [draftProjectBudgets, setDraftProjectBudgets] = useState<Record<string, string>>({});

  const projectMenuRef = useRef<HTMLDivElement>(null);
  const roleMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!projectMenuOpen && !roleMenuOpen) return;
    function handleOutside(event: MouseEvent) {
      if (projectMenuOpen && projectMenuRef.current && !projectMenuRef.current.contains(event.target as Node)) {
        setProjectMenuOpen(false);
      }
      if (roleMenuOpen && roleMenuRef.current && !roleMenuRef.current.contains(event.target as Node)) {
        setRoleMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [projectMenuOpen, roleMenuOpen]);

  useEffect(() => {
    if (!budgetEditorOpen) return;
    setDraftTeamBudget(String(budgetConfig.monthlyTeamBudget));
    const map: Record<string, string> = {};
    for (const p of projects) {
      map[p.id] = String(budgetConfig.projectBudgets[p.id] ?? p.monthlyBudget);
    }
    setDraftProjectBudgets(map);
  }, [budgetEditorOpen, budgetConfig, projects]);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const canViewTeam = canViewTeamFinance(activeRole);
  const canApprove = canApproveReimbursement(activeRole);
  const canManageBudget = canManageBudgets(activeRole);
  const canCreate = canCreateBill(activeRole);

  // Merge Bill + BillExtra so pure domain functions always see canonical fields
  const mergedBills = useMemo<Bill[]>(() => {
    return bills.map((bill) => {
      const extra = billExtras[bill.id];
      const status = normalizeReimbursementStatus(extra?.reimbursementStatus ?? bill.reimbursementStatus);
      return {
        ...bill,
        scope: extra?.scope ?? resolveBillScope(bill),
        flowType: extra?.flowType ?? resolveBillFlowType({ ...bill, reimbursementStatus: status }),
        account: extra?.account ?? bill.account,
        targetAccount: extra?.targetAccount ?? bill.targetAccount,
        reimbursementStatus: status,
        invoiceNo: extra?.invoiceNo ?? bill.invoiceNo,
        receiptNote: extra?.receiptNote ?? bill.receiptNote ?? "",
        payerId: extra?.payerId ?? bill.payerId ?? bill.ownerId,
        approvedBy: extra?.approvedBy ?? bill.approvedBy,
        approvedAt: extra?.approvedAt ?? bill.approvedAt,
        paidAt: extra?.paidAt ?? bill.paidAt,
        reconciledAt: extra?.reconciledAt ?? bill.reconciledAt,
      };
    });
  }, [bills, billExtras]);

  // Apply RBAC visibility filter first
  const visibleBills = useMemo(
    () => filterVisibleBills(mergedBills, { role: activeRole, currentMemberId: currentMember.id }),
    [mergedBills, activeRole, currentMember.id],
  );

  // Effective scope (Member is isolated to personal + own reimbursements)
  const effectiveScope: LedgerScope = canViewTeam ? scope : "personal";

  const scopedBills = useMemo(() => {
    if (!canViewTeam) {
      // Member sees all visible bills (personal + own submitted reimbursements)
      return visibleBills;
    }
    return visibleBills.filter((bill) => {
      const billScope = resolveBillScope(bill);
      if (effectiveScope === "personal") return billScope === "personal";
      if (effectiveScope === "team") return billScope === "team" || billScope === "project";
      return bill.projectId === scopeProjectId;
    });
  }, [visibleBills, canViewTeam, effectiveScope, scopeProjectId]);

  const activePeriodMonths = useMemo(
    () => (periodMode === "quarter" ? getQuarterMonths(monthKey) : [monthKey]),
    [monthKey, periodMode],
  );
  const prevPeriodMonths = useMemo(
    () => (periodMode === "quarter" ? getQuarterMonths(shiftQuarter(monthKey, -1)) : [shiftMonth(monthKey, -1)]),
    [monthKey, periodMode],
  );

  const periodBills = useMemo(
    () =>
      scopedBills.filter((bill) => {
        const d = resolveBillDate(bill);
        return activePeriodMonths.some((m) => d.startsWith(m));
      }),
    [scopedBills, activePeriodMonths],
  );

  const prevPeriodBills = useMemo(
    () =>
      scopedBills.filter((bill) => {
        const d = resolveBillDate(bill);
        return prevPeriodMonths.some((m) => d.startsWith(m));
      }),
    [scopedBills, prevPeriodMonths],
  );

  const summary = useMemo(() => summarizeCashflow(periodBills), [periodBills]);
  const prevSummary = useMemo(() => summarizeCashflow(prevPeriodBills), [prevPeriodBills]);

  const netDeltaText = useMemo(() => {
    if (prevSummary.netBalance > 0) {
      const pct = Math.abs(((summary.netBalance - prevSummary.netBalance) / prevSummary.netBalance) * 100).toFixed(1);
      const sign = summary.netBalance >= prevSummary.netBalance ? "+" : "\u2212";
      const base = `${periodMode === "quarter" ? "较上季" : "较上月"} ${sign}${pct}%`;
      return summary.transferCount > 0 ? `${base} · 不含转账` : base;
    }
    const base = `本期共 ${summary.incomeCount + summary.expenseCount} 笔收支`;
    return summary.transferCount > 0 ? `${base} · 另含 ${summary.transferCount} 笔内部转账` : base;
  }, [prevSummary.netBalance, summary, periodMode]);

  const pendingReimburseBills = useMemo(
    () =>
      scopedBills
        .filter((bill) => isReimbursementPending(bill.reimbursementStatus))
        .sort((a, b) => resolveBillDate(b).localeCompare(resolveBillDate(a))),
    [scopedBills],
  );

  const pendingApprovalBills = useMemo(
    () =>
      pendingReimburseBills.filter((b) => normalizeReimbursementStatus(b.reimbursementStatus) === "pending_approval"),
    [pendingReimburseBills],
  );
  const pendingPayoutBills = useMemo(
    () => pendingReimburseBills.filter((b) => normalizeReimbursementStatus(b.reimbursementStatus) === "pending_payout"),
    [pendingReimburseBills],
  );
  const pendingApprovalTotal = pendingApprovalBills.reduce((sum, b) => sum + b.amount, 0);
  const pendingPayoutTotal = pendingPayoutBills.reduce((sum, b) => sum + b.amount, 0);
  const pendingReimburseTotal = pendingReimburseBills
    .filter((b) => normalizeReimbursementStatus(b.reimbursementStatus) !== "rejected")
    .reduce((sum, b) => sum + b.amount, 0);

  const memberSummaries = useMemo(
    () => aggregateReimbursementsByMember(pendingReimburseBills, members),
    [pendingReimburseBills, members],
  );

  const filteredPeriodBills = useMemo(() => {
    return periodBills
      .filter((bill) => {
        const flowType = resolveBillFlowType(bill);
        const status = normalizeReimbursementStatus(bill.reimbursementStatus);
        if (categoryFilter && bill.category !== categoryFilter) return false;
        if (typeFilter === "out") return flowType === "expense" || flowType === "reimbursement";
        if (typeFilter === "in") return flowType === "income";
        if (typeFilter === "transfer") return flowType === "transfer";
        if (typeFilter === "reimburse") return isReimbursementPending(status);
        if (typeFilter === "reconciled") return status === "reconciled";
        return true;
      })
      .sort((a, b) => resolveBillDate(b).localeCompare(resolveBillDate(a)) || b.createdAt.localeCompare(a.createdAt));
  }, [periodBills, typeFilter, categoryFilter]);

  // Clear selection for bills no longer in filtered list
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validSet = new Set(filteredPeriodBills.map((b) => b.id));
      const next = new Set([...prev].filter((id) => validSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filteredPeriodBills]);

  const groupedBills = useMemo(() => {
    const groups = new Map<string, Bill[]>();
    for (const bill of filteredPeriodBills) {
      const dateKey = resolveBillDate(bill);
      const existing = groups.get(dateKey) ?? [];
      existing.push(bill);
      groups.set(dateKey, existing);
    }
    return [...groups.entries()];
  }, [filteredPeriodBills]);

  const chartSeries = useMemo<MonthlyCashflowPoint[]>(() => {
    if (periodMode === "quarter") {
      return [-3, -2, -1, 0].map((offset) => {
        const qMonth = shiftQuarter(monthKey, offset);
        const qMonths = getQuarterMonths(qMonth);
        const qKey = getQuarterKeyFromMonth(qMonth);
        const items = scopedBills.filter((bill) => {
          const d = resolveBillDate(bill);
          return qMonths.some((m) => d.startsWith(m));
        });
        const cf = summarizeCashflow(items);
        return {
          periodKey: qKey,
          selectMonthKey: qMonths[2] ?? qMonth,
          label: qKey.replace("-", " "),
          income: cf.totalIncome,
          expense: cf.totalExpense,
        };
      });
    }
    const months = [-4, -3, -2, -1, 0].map((offset) => shiftMonth(monthKey, offset));
    return months.map((key) => {
      const items = scopedBills.filter((bill) => resolveBillDate(bill).startsWith(key));
      const cf = summarizeCashflow(items);
      return {
        periodKey: key,
        selectMonthKey: key,
        label: `${Number(key.slice(5))}月`,
        income: cf.totalIncome,
        expense: cf.totalExpense,
      };
    });
  }, [scopedBills, monthKey, periodMode]);

  const activePeriodKey = periodMode === "quarter" ? getQuarterKeyFromMonth(monthKey) : monthKey;
  const periodLabel = periodMode === "quarter" ? formatQuarterLabel(monthKey) : formatMonthLabel(monthKey);
  const periodMultiplier = periodMode === "quarter" ? 3 : 1;

  // Project P&L across visible team/project bills in current period
  const teamPeriodBills = useMemo(() => {
    if (!canViewTeam) return [];
    return visibleBills.filter((bill) => {
      const d = resolveBillDate(bill);
      return activePeriodMonths.some((m) => d.startsWith(m));
    });
  }, [visibleBills, canViewTeam, activePeriodMonths]);

  const projectPnlRows = useMemo(
    () => computeProjectProfitAndLoss(teamPeriodBills, projects, budgetConfig, periodMultiplier),
    [teamPeriodBills, projects, budgetConfig, periodMultiplier],
  );

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const bill of periodBills) {
      const flowType = resolveBillFlowType(bill);
      if (flowType === "income" || flowType === "transfer") continue;
      totals.set(bill.category, (totals.get(bill.category) ?? 0) + bill.amount);
    }
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, amount]) => ({
        category,
        amount,
        share: summary.totalExpense > 0 ? Math.round((amount / summary.totalExpense) * 100) : 0,
      }));
  }, [periodBills, summary.totalExpense]);

  const activeProject = projectMap.get(scopeProjectId) ?? projects[0];
  const baseMonthlyBudget =
    effectiveScope === "personal"
      ? (budgetConfig.personalMonthlyBudget ?? 3500)
      : effectiveScope === "project"
        ? (budgetConfig.projectBudgets[activeProject?.id ?? ""] ?? activeProject?.monthlyBudget ?? 8000)
        : budgetConfig.monthlyTeamBudget;
  const periodBudget = baseMonthlyBudget * periodMultiplier;
  const rawBudgetPercent = periodBudget > 0 ? Math.round((summary.totalExpense / periodBudget) * 100) : 0;
  const budgetBarWidth = Math.min(100, rawBudgetPercent);
  const budgetStatus: "normal" | "warning" | "over" =
    rawBudgetPercent > 100 ? "over" : rawBudgetPercent >= 85 ? "warning" : "normal";

  const scopeCaption = !canViewTeam
    ? `个人账与本人报销 · ${currentMember.name}`
    : effectiveScope === "personal"
      ? `个人账 · ${currentMember.name}`
      : effectiveScope === "team"
        ? `团队公账 · ${members.length}人共享`
        : `项目账 · ${activeProject?.name ?? "全部项目"}`;

  const selectedBillsList = useMemo(
    () => filteredPeriodBills.filter((b) => selectedIds.has(b.id)),
    [filteredPeriodBills, selectedIds],
  );
  const selectedTotalAmount = selectedBillsList.reduce((sum, b) => sum + b.amount, 0);

  function toggleBillSelected(billId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(billId)) next.delete(billId);
      else next.add(billId);
      return next;
    });
  }

  function handleSaveBudgetSubmit() {
    const parsedTeam = Number(draftTeamBudget);
    const nextProjectBudgets: Record<string, number> = { ...budgetConfig.projectBudgets };
    for (const p of projects) {
      const val = Number(draftProjectBudgets[p.id]);
      if (Number.isFinite(val) && val >= 0) {
        nextProjectBudgets[p.id] = Math.round(val);
      }
    }
    onSaveBudgets({
      monthlyTeamBudget:
        Number.isFinite(parsedTeam) && parsedTeam >= 0 ? Math.round(parsedTeam) : budgetConfig.monthlyTeamBudget,
      personalMonthlyBudget: budgetConfig.personalMonthlyBudget ?? 3500,
      projectBudgets: nextProjectBudgets,
      updatedAt: new Date().toISOString(),
    });
    setBudgetEditorOpen(false);
  }

  return (
    <section className="ff-view-shell" aria-label="财务账本视图">
      <div className="ff-subbar ff-ledger-subbar">
        <div className="ff-ledger-subbar-left">
          {canViewTeam ? (
            <div className="ff-segmented" role="tablist" aria-label="账本作用域">
              {SCOPE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveScope === option.id}
                  className={`ff-seg-btn ${effectiveScope === option.id ? "is-active" : ""}`}
                  onClick={() => onScopeChange(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="ff-segmented" role="tablist" aria-label="账本作用域">
              <button type="button" role="tab" aria-selected className="ff-seg-btn is-active">
                个人与报销
              </button>
            </div>
          )}

          {canViewTeam && effectiveScope === "project" ? (
            <div className="ff-project-dropdown" ref={projectMenuRef}>
              <button
                type="button"
                className="ff-filter-chip is-active"
                aria-label="切换账本项目"
                aria-expanded={projectMenuOpen}
                onClick={() => setProjectMenuOpen((prev) => !prev)}
              >
                <span
                  className="ff-project-dot"
                  style={{ backgroundColor: activeProject?.dotColor ?? "var(--ff-accent)" }}
                />
                <span>{activeProject?.name ?? "项目"}</span>
                <ChevronDown size={13} strokeWidth={1.5} />
              </button>
              {projectMenuOpen ? (
                <div className="ff-project-dropdown-menu" role="menu" aria-label="选择账本项目">
                  {projects.map((project) => (
                    <button
                      key={project.id}
                      type="button"
                      role="menuitem"
                      className={`ff-project-dropdown-item ${scopeProjectId === project.id ? "is-active" : ""}`}
                      onClick={() => {
                        onScopeProjectChange(project.id);
                        setProjectMenuOpen(false);
                      }}
                    >
                      <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                      <span>{project.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="ff-month-nav" aria-label="账期切换">
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label={periodMode === "quarter" ? "上一季度" : "上一个月"}
              onClick={() =>
                onMonthChange(periodMode === "quarter" ? shiftQuarter(monthKey, -1) : shiftMonth(monthKey, -1))
              }
            >
              <ChevronLeft size={14} strokeWidth={1.5} />
            </button>
            <span className="ff-month-label ff-mono">{periodLabel}</span>
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label={periodMode === "quarter" ? "下一季度" : "下一个月"}
              onClick={() =>
                onMonthChange(periodMode === "quarter" ? shiftQuarter(monthKey, 1) : shiftMonth(monthKey, 1))
              }
            >
              <ChevronRight size={14} strokeWidth={1.5} />
            </button>
          </div>

          <div className="ff-segmented ff-period-toggle" role="tablist" aria-label="周期维度">
            <button
              type="button"
              role="tab"
              aria-selected={periodMode === "month"}
              className={`ff-seg-btn ${periodMode === "month" ? "is-active" : ""}`}
              onClick={() => onPeriodModeChange("month")}
            >
              按月
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={periodMode === "quarter"}
              className={`ff-seg-btn ${periodMode === "quarter" ? "is-active" : ""}`}
              onClick={() => onPeriodModeChange("quarter")}
            >
              按季
            </button>
          </div>
        </div>

        <div className="ff-subbar-right ff-ledger-subbar-actions">
          <div className="ff-project-dropdown" ref={roleMenuRef}>
            <button
              type="button"
              className="ff-filter-chip ff-role-chip"
              aria-label="切换财务权限角色"
              aria-expanded={roleMenuOpen}
              title={isServerRoleLocked ? "当前角色由云端工作区同步决定" : "本地演示可切换角色体验 RBAC 权限隔离"}
              onClick={() => {
                if (!isServerRoleLocked) setRoleMenuOpen((prev) => !prev);
              }}
            >
              <Shield size={13} strokeWidth={1.5} />
              <span className="ff-mono">{WORKSPACE_ROLE_SHORT_LABELS[activeRole]}</span>
              {!isServerRoleLocked ? <ChevronDown size={12} strokeWidth={1.5} /> : null}
            </button>
            {roleMenuOpen && !isServerRoleLocked ? (
              <div className="ff-project-dropdown-menu ff-role-menu" role="menu" aria-label="选择成员财务角色">
                {ALL_ROLES.map((roleOption) => (
                  <button
                    key={roleOption}
                    type="button"
                    role="menuitemradio"
                    aria-checked={activeRole === roleOption}
                    className={`ff-project-dropdown-item ${activeRole === roleOption ? "is-active" : ""}`}
                    onClick={() => {
                      onRoleChange(roleOption);
                      setRoleMenuOpen(false);
                    }}
                  >
                    <span>{WORKSPACE_ROLE_LABELS[roleOption]}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="ff-filter-chip"
            aria-label="导出 CSV 对账单"
            onClick={() =>
              onExportCsv(filteredPeriodBills, {
                scopeLabel: effectiveScope,
                periodLabel: activePeriodKey,
              })
            }
          >
            <Download size={13} strokeWidth={1.5} />
            <span>导出 CSV</span>
          </button>

          {canCreate ? (
            <button type="button" className="ff-ledger-quick-btn" aria-label="记一笔" onClick={onOpenQuickBill}>
              <Plus size={14} strokeWidth={1.5} />
              <span>记一笔</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="ff-view-scroll ff-ledger-scroll">
        <div className="ff-ledger-layout">
          <div className="ff-ledger-context-strip">
            <span className="ff-scope-caption">{scopeCaption}</span>
            {activeRole === "member" ? (
              <span className="ff-rbac-notice" role="status">
                成员视角（Member）：仅展示个人账与本人提交的报销单，团队总账与审批打款已隔离
              </span>
            ) : activeRole === "viewer" ? (
              <span className="ff-rbac-notice" role="status">
                只读视角（Viewer）：可查阅财务数据与导出报表，写入、预算设置与审批操作已禁用
              </span>
            ) : null}
          </div>

          <div className="ff-kpi-strip" aria-label="财务收支指标">
            <div className="ff-kpi-card">
              <span className="ff-kpi-label">{canViewTeam ? "净结余" : "个人净结余"}</span>
              <strong className="ff-kpi-figure ff-mono">{formatNetMoney(summary.netBalance)}</strong>
              <span className="ff-kpi-delta ff-mono">{netDeltaText}</span>
            </div>

            <div className="ff-kpi-card">
              <span className="ff-kpi-label">{canViewTeam ? "总收入" : "个人收入"}</span>
              <strong className="ff-kpi-figure ff-mono ff-ink-positive">{formatMoney(summary.totalIncome)}</strong>
              <span className="ff-kpi-delta ff-mono">共 {summary.incomeCount} 笔入账</span>
            </div>

            <div className="ff-kpi-card">
              <span className="ff-kpi-label">{canViewTeam ? "总支出" : "个人支出与垫付"}</span>
              <strong className="ff-kpi-figure ff-mono">{formatMoney(summary.totalExpense)}</strong>
              <span className="ff-kpi-delta ff-mono">
                {pendingReimburseTotal > 0 ? `含 ${formatMoney(pendingReimburseTotal)} 待报销` : "无未核销报销"}
                {canViewTeam ? ` · 预算已用 ${rawBudgetPercent}%` : ""}
              </span>
            </div>
          </div>

          <div className="ff-ledger-columns">
            <div className="ff-ledger-main">
              <CashflowChart
                series={chartSeries}
                activePeriodKey={activePeriodKey}
                periodMode={periodMode}
                onSelectMonth={onMonthChange}
              />

              {canViewTeam && (effectiveScope === "team" || effectiveScope === "project") ? (
                <div className="ff-pnl-card" aria-label="项目盈亏与预算核算">
                  <div className="ff-statement-head">
                    <div className="ff-pnl-head-left">
                      <h2 className="ff-section-title">项目盈亏与预算核算</h2>
                      <span className="ff-muted-text ff-mono">{periodLabel}</span>
                    </div>
                    <span className="ff-muted-text">点击行过滤项目账</span>
                  </div>

                  <div className="ff-pnl-table" role="table" aria-label="项目盈亏表">
                    <div className="ff-pnl-row is-header" role="row">
                      <span role="columnheader">项目</span>
                      <span role="columnheader" className="ff-align-right">
                        项目收入
                      </span>
                      <span role="columnheader" className="ff-align-right">
                        项目支出
                      </span>
                      <span role="columnheader" className="ff-align-right">
                        净毛利
                      </span>
                      <span role="columnheader">预算进度</span>
                      <span role="columnheader" className="ff-align-right">
                        看板
                      </span>
                    </div>

                    {projectPnlRows.map((row) => {
                      const isSelectedProject = effectiveScope === "project" && scopeProjectId === row.projectId;
                      return (
                        <div
                          key={row.projectId}
                          role="row"
                          data-pnl-project={row.projectId}
                          className={`ff-pnl-row ${isSelectedProject ? "is-active" : ""}`}
                          onClick={() => {
                            onScopeProjectChange(row.projectId);
                            onScopeChange("project");
                          }}
                        >
                          <span role="cell" className="ff-pnl-project-cell">
                            <span className="ff-project-dot" style={{ backgroundColor: row.dotColor }} />
                            <span className="ff-pnl-project-name">{row.projectName}</span>
                          </span>
                          <span role="cell" className="ff-mono ff-align-right ff-ink-positive">
                            {formatMoney(row.income)}
                          </span>
                          <span role="cell" className="ff-mono ff-align-right">
                            {formatMoney(row.expense)}
                          </span>
                          <span
                            role="cell"
                            className={`ff-mono ff-align-right ${row.netProfit >= 0 ? "ff-ink-positive" : "ff-ink-negative"}`}
                          >
                            {formatNetMoney(row.netProfit)}
                          </span>
                          <span role="cell" className="ff-pnl-budget-cell">
                            <div className="ff-pnl-budget-top ff-mono">
                              <span
                                className={
                                  row.budgetStatus === "over"
                                    ? "ff-ink-negative"
                                    : row.budgetStatus === "warning"
                                      ? "ff-ink-warning"
                                      : "ff-muted-text"
                                }
                              >
                                {row.budgetUsedPercent}%
                                {row.budgetStatus === "over" ? " 超支" : row.budgetStatus === "warning" ? " 预警" : ""}
                              </span>
                              <span className="ff-muted-text">{formatMoney(row.budget)}</span>
                            </div>
                            <div className="ff-thin-bar-track">
                              <div
                                className={`ff-thin-bar-fill is-budget-${row.budgetStatus}`}
                                style={{ width: `${Math.min(100, row.budgetUsedPercent)}%` }}
                              />
                            </div>
                          </span>
                          <span role="cell" className="ff-align-right">
                            <button
                              type="button"
                              className="ff-icon-btn-xs"
                              title={`跳转到 ${row.projectName} 看板泳道`}
                              aria-label={`跳转到 ${row.projectName} 看板`}
                              onClick={(event) => {
                                event.stopPropagation();
                                onJumpToProjectBoard(row.projectId);
                              }}
                            >
                              <ExternalLink size={13} strokeWidth={1.5} />
                            </button>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="ff-statement-card">
                <div className="ff-statement-head ff-statement-head-wrap">
                  <div className="ff-statement-title-group">
                    <h2 className="ff-section-title">对账流水</h2>
                    <span className="ff-mono ff-muted-text">{filteredPeriodBills.length} 笔</span>
                    {categoryFilter ? (
                      <button
                        type="button"
                        className="ff-filter-chip is-active"
                        onClick={() => setCategoryFilter(null)}
                      >
                        分类：{categoryFilter} ×
                      </button>
                    ) : null}
                  </div>

                  <div className="ff-inline-filter-group" role="group" aria-label="流水筛选">
                    {TYPE_FILTERS.map((filter) => (
                      <button
                        key={filter.id}
                        type="button"
                        className={`ff-filter-chip ${typeFilter === filter.id ? "is-active" : ""}`}
                        onClick={() => onTypeFilterChange(filter.id)}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </div>

                {groupedBills.length === 0 ? (
                  <p className="ff-empty-state">当前条件下暂无流水记录</p>
                ) : (
                  <div className="ff-statement-groups">
                    {groupedBills.map(([dateStr, items]) => (
                      <div key={dateStr} className="ff-date-group">
                        <div className="ff-date-group-head ff-mono">{formatDateGroupLabel(dateStr)}</div>
                        <ul className="ff-bill-list">
                          {items.map((bill) => {
                            const flowType = resolveBillFlowType(bill);
                            const status = normalizeReimbursementStatus(bill.reimbursementStatus);
                            const project = bill.projectId ? projectMap.get(bill.projectId) : null;
                            const payer = memberMap.get(bill.payerId ?? bill.ownerId) ?? memberMap.get(bill.ownerId);
                            const isSelected = selectedBillId === bill.id;
                            const isChecked = selectedIds.has(bill.id);
                            const editable = canEditBill(activeRole, bill, currentMember.id);
                            const isTransfer = isTransferBill(bill);

                            return (
                              <li
                                key={bill.id}
                                data-bill-row={bill.id}
                                className={`ff-bill-row ${isSelected ? "is-selected" : ""}`}
                                onClick={() => onSelectBill(bill.id)}
                              >
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isChecked}
                                  aria-label={`选择流水 ${bill.title}`}
                                  disabled={!editable}
                                  className={`ff-bill-select-box ${isChecked ? "is-checked" : ""}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    if (editable) toggleBillSelected(bill.id);
                                  }}
                                >
                                  {isChecked ? <Check size={11} strokeWidth={2} /> : null}
                                </button>

                                <span className="ff-icon-slot ff-bill-cat-icon">
                                  <CategoryIcon
                                    category={bill.category}
                                    direction={bill.direction}
                                    flowType={flowType}
                                  />
                                </span>

                                <div className="ff-bill-main">
                                  <div className="ff-bill-title-line">
                                    <span className="ff-bill-title">{bill.title}</span>
                                    {bill.sourceNoteId ? (
                                      <span className="ff-provenance-chip">
                                        <span className="ff-flow-rule-mini" aria-hidden="true" />
                                        <GitBranch size={12} strokeWidth={1.5} />
                                        <span>闪念</span>
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="ff-bill-sub-line">
                                    <span>{bill.category}</span>
                                    {bill.account ? (
                                      <>
                                        <span className="ff-dot-sep">·</span>
                                        <span>
                                          {isTransfer && bill.targetAccount
                                            ? `${bill.account} → ${bill.targetAccount}`
                                            : bill.account}
                                        </span>
                                      </>
                                    ) : null}
                                    {project ? (
                                      <>
                                        <span className="ff-dot-sep">·</span>
                                        <span className="ff-inline-project">
                                          <span
                                            className="ff-project-dot"
                                            style={{ backgroundColor: project.dotColor }}
                                          />
                                          <span>{project.name}</span>
                                        </span>
                                      </>
                                    ) : null}
                                    {payer ? (
                                      <>
                                        <span className="ff-dot-sep">·</span>
                                        <span>{payer.name}</span>
                                      </>
                                    ) : null}
                                    {bill.invoiceNo ? (
                                      <>
                                        <span className="ff-dot-sep">·</span>
                                        <span className="ff-mono">{bill.invoiceNo}</span>
                                      </>
                                    ) : null}
                                  </div>
                                </div>

                                <span className={`ff-status-cell is-${isTransfer ? "transfer" : status}`}>
                                  <span className="ff-status-dot" aria-hidden="true" />
                                  <span>{isTransfer ? BILL_FLOW_LABELS.transfer : REIMBURSEMENT_LABELS[status]}</span>
                                </span>

                                <span
                                  className={`ff-bill-amount ff-mono ${
                                    isTransfer ? "ff-muted-text" : flowType === "income" ? "ff-ink-positive" : ""
                                  }`}
                                >
                                  {formatSignedMoney(bill.amount, bill.direction, flowType)}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {selectedBillsList.length > 0 ? (
                  <div className="ff-ledger-batch-bar" role="region" aria-label="账单批量操作栏">
                    <span className="ff-mono ff-batch-count">
                      已选 {selectedBillsList.length} 笔 · {formatMoney(selectedTotalAmount)}
                    </span>
                    <div className="ff-batch-actions">
                      {canApprove ? (
                        <button
                          type="button"
                          className="ff-btn-secondary"
                          onClick={() => {
                            onBatchReconcileBills(selectedBillsList.map((b) => b.id));
                            setSelectedIds(new Set());
                          }}
                        >
                          <CheckCheck size={14} strokeWidth={1.5} />
                          <span>标记已对账</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ff-btn-secondary ff-danger-text-btn"
                        onClick={() => {
                          onBatchDeleteBills(selectedBillsList.map((b) => b.id));
                          setSelectedIds(new Set());
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                        <span>删除</span>
                      </button>
                      <button type="button" className="ff-btn-ghost" onClick={() => setSelectedIds(new Set())}>
                        取消
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <aside className="ff-ledger-side" aria-label="报销审批与预算分析">
              <div className="ff-side-card">
                <div className="ff-side-card-head">
                  <h2 className="ff-section-title">待报销与审批队列</h2>
                  <span className="ff-mono ff-muted-text">{pendingReimburseBills.length} 笔</span>
                </div>

                <div className="ff-reimburse-summary-strip ff-mono">
                  <div className="ff-reimburse-summary-item">
                    <span className="ff-muted-text">待审批 {pendingApprovalBills.length} 笔</span>
                    <span>{formatMoney(pendingApprovalTotal)}</span>
                  </div>
                  <div className="ff-reimburse-summary-item">
                    <span className="ff-muted-text">待打款 {pendingPayoutBills.length} 笔</span>
                    <span className="ff-ink-accent">{formatMoney(pendingPayoutTotal)}</span>
                  </div>
                </div>

                <div className="ff-segmented ff-queue-mode-tabs" role="tablist" aria-label="报销队列分组方式">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={queueMode === "bills"}
                    className={`ff-seg-btn ${queueMode === "bills" ? "is-active" : ""}`}
                    onClick={() => setQueueMode("bills")}
                  >
                    按单据
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={queueMode === "members"}
                    className={`ff-seg-btn ${queueMode === "members" ? "is-active" : ""}`}
                    onClick={() => setQueueMode("members")}
                  >
                    按成员汇总
                  </button>
                </div>

                {pendingReimburseBills.length === 0 ? (
                  <p className="ff-empty-compact">当前账本无待处理报销</p>
                ) : queueMode === "bills" ? (
                  <ul className="ff-queue-list">
                    {pendingReimburseBills.map((bill) => {
                      const status = normalizeReimbursementStatus(bill.reimbursementStatus);
                      const payer = memberMap.get(bill.payerId ?? bill.ownerId) ?? memberMap.get(bill.ownerId);
                      const actions = getAvailableReimbursementActions(status, activeRole);
                      return (
                        <li
                          key={bill.id}
                          data-queue-bill={bill.id}
                          className={`ff-queue-item ${selectedBillId === bill.id ? "is-selected" : ""}`}
                          onClick={() => onSelectBill(bill.id)}
                        >
                          <div className="ff-queue-top">
                            <span className="ff-queue-title">{bill.title}</span>
                            <span className="ff-queue-amount ff-mono">{formatMoney(bill.amount)}</span>
                          </div>
                          <div className="ff-queue-bottom">
                            <span className={`ff-status-cell is-${status}`}>
                              <span className="ff-status-dot" aria-hidden="true" />
                              <span>
                                {REIMBURSEMENT_LABELS[status]}
                                {payer ? ` · ${payer.name}` : ""}
                              </span>
                            </span>
                            {actions.length > 0 ? (
                              <div className="ff-queue-btn-group">
                                {actions.map((opt) => (
                                  <button
                                    key={opt.action}
                                    type="button"
                                    className={`ff-queue-action ${opt.action === "reject" ? "is-danger" : ""}`}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      onAdvanceReimbursement(bill.id, opt.nextStatus);
                                    }}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <ul className="ff-queue-list" aria-label="按成员待报销汇总">
                    {memberSummaries.map((item) => (
                      <li key={item.memberId} data-member-reimburse={item.memberId} className="ff-queue-item">
                        <div className="ff-queue-top">
                          <span className="ff-queue-title">{item.memberName}</span>
                          <span className="ff-queue-amount ff-mono">{formatMoney(item.totalPendingAmount)}</span>
                        </div>
                        <div className="ff-member-reimburse-meta ff-mono">
                          <span>
                            待审批 {item.pendingApprovalCount} 笔 · {formatMoney(item.pendingApprovalAmount)}
                          </span>
                          <span>
                            待打款 {item.pendingPayoutCount} 笔 · {formatMoney(item.pendingPayoutAmount)}
                          </span>
                        </div>
                        {canApprove && item.pendingPayoutCount > 0 ? (
                          <div className="ff-queue-bottom">
                            <span className="ff-muted-text">支持一键结清并可撤销</span>
                            <button
                              type="button"
                              className="ff-queue-action is-primary-outline"
                              onClick={() =>
                                onSettleMemberPayouts(item.memberId, item.memberName, item.pendingPayoutBillIds)
                              }
                            >
                              结清待打款
                            </button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {canViewTeam ? (
                <div className="ff-side-card">
                  <div className="ff-side-card-head">
                    <h2 className="ff-section-title">{periodMode === "quarter" ? "季度预算执行" : "月度预算执行"}</h2>
                    <div className="ff-budget-head-right">
                      <span
                        className={`ff-mono ${
                          budgetStatus === "over"
                            ? "ff-ink-negative"
                            : budgetStatus === "warning"
                              ? "ff-ink-warning"
                              : "ff-muted-text"
                        }`}
                      >
                        {rawBudgetPercent}%
                      </span>
                      {canManageBudget ? (
                        <button
                          type="button"
                          className="ff-queue-action"
                          aria-label="设置预算"
                          onClick={() => setBudgetEditorOpen((prev) => !prev)}
                        >
                          <SlidersHorizontal size={12} strokeWidth={1.5} />
                          <span>设置预算</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div
                    className="ff-budget-bar-track"
                    role="progressbar"
                    aria-valuenow={Math.min(100, rawBudgetPercent)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className={`ff-budget-bar-fill is-${budgetStatus}`} style={{ width: `${budgetBarWidth}%` }} />
                  </div>
                  <div className="ff-budget-meta ff-mono">
                    <span>已支 {formatMoney(summary.totalExpense)}</span>
                    <span>上限 {formatMoney(periodBudget)}</span>
                  </div>

                  {budgetEditorOpen && canManageBudget ? (
                    <div className="ff-budget-editor" role="region" aria-label="预算配置编辑">
                      <div className="ff-budget-editor-row">
                        <label htmlFor="ff-budget-team">团队月度预算</label>
                        <input
                          id="ff-budget-team"
                          aria-label="团队月度预算"
                          className="ff-field-input ff-mono"
                          inputMode="numeric"
                          value={draftTeamBudget}
                          onChange={(event) => setDraftTeamBudget(event.target.value)}
                        />
                      </div>
                      {projects.map((project) => (
                        <div key={project.id} className="ff-budget-editor-row">
                          <label htmlFor={`ff-budget-${project.id}`}>{project.name}</label>
                          <input
                            id={`ff-budget-${project.id}`}
                            aria-label={`${project.name} 月度预算`}
                            className="ff-field-input ff-mono"
                            inputMode="numeric"
                            value={draftProjectBudgets[project.id] ?? String(project.monthlyBudget)}
                            onChange={(event) =>
                              setDraftProjectBudgets((prev) => ({ ...prev, [project.id]: event.target.value }))
                            }
                          />
                        </div>
                      ))}
                      <div className="ff-budget-editor-actions">
                        <button type="button" className="ff-btn-ghost" onClick={() => setBudgetEditorOpen(false)}>
                          取消
                        </button>
                        <button type="button" className="ff-btn-primary" onClick={handleSaveBudgetSubmit}>
                          保存预算
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="ff-side-card">
                <div className="ff-side-card-head">
                  <h2 className="ff-section-title">支出分类排行</h2>
                  <span className="ff-mono ff-muted-text">{categoryBreakdown.length} 类</span>
                </div>
                {categoryBreakdown.length === 0 ? (
                  <p className="ff-empty-compact">本期暂无支出分类</p>
                ) : (
                  <ul className="ff-category-rank">
                    {categoryBreakdown.map((item) => {
                      const active = categoryFilter === item.category;
                      return (
                        <li key={item.category}>
                          <button
                            type="button"
                            className={`ff-category-row ff-category-btn ${active ? "is-active" : ""}`}
                            onClick={() => setCategoryFilter((prev) => (prev === item.category ? null : item.category))}
                          >
                            <div className="ff-category-top">
                              <span>{item.category}</span>
                              <span className="ff-mono ff-muted-text">
                                {formatMoney(item.amount)} · {item.share}%
                              </span>
                            </div>
                            <div className="ff-thin-bar-track">
                              <div className="ff-thin-bar-fill" style={{ width: `${Math.max(4, item.share)}%` }} />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
