import {
  BILL_FLOW_LABELS,
  aggregateReimbursementsByMember,
  canApproveReimbursement,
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
  Download,
  ExternalLink,
  GitBranch,
  ImagePlus,
  Receipt,
  Server,
  SlidersHorizontal,
  TrainFront,
  Trash2,
  Utensils,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  REIMBURSEMENT_LABELS,
  type BillExtra,
  type LedgerMainTab,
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
  budgetConfig: FinanceBudgetConfig;
  scope: LedgerScope;
  scopeProjectId: string;
  monthKey: string;
  periodMode: LedgerPeriodMode;
  mainTab: LedgerMainTab;
  typeFilter: LedgerTypeFilter;
  selectedBillId: string | null;
  stagingCount?: number;
  stagingSlot?: ReactNode;
  onScopeChange: (scope: LedgerScope) => void;
  onScopeProjectChange: (projectId: string) => void;
  onMonthChange: (monthKey: string) => void;
  onTypeFilterChange: (filter: LedgerTypeFilter) => void;
  onSelectBill: (billId: string) => void;
  onAttachReceiptImages?: (files: FileList | File[]) => void;
  onExportCsv: (billsToExport: Bill[], meta: { scopeLabel: string; periodLabel: string }) => void;
  onAdvanceReimbursement: (billId: string, nextStatus: ReimbursementStatus, note?: string) => void;
  onSettleMemberPayouts: (memberId: string, memberName: string, billIds: string[]) => void;
  onBatchReconcileBills: (billIds: string[]) => void;
  onBatchDeleteBills: (billIds: string[]) => void;
  onSaveBudgets: (config: FinanceBudgetConfig) => void;
  onJumpToProjectBoard: (projectId: string) => void;
}

const TYPE_FILTERS: { id: LedgerTypeFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "out", label: "支出" },
  { id: "in", label: "收入" },
  { id: "transfer", label: "转账" },
  { id: "reimburse", label: "待报销" },
  { id: "reconciled", label: "已对账" },
];

function CategoryIcon({
  category,
  direction,
  flowType,
}: {
  category: string;
  direction: Bill["direction"];
  flowType: ReturnType<typeof resolveBillFlowType>;
}) {
  if (flowType === "transfer") return <ArrowLeftRight size={15} strokeWidth={1.5} />;
  if (direction === "in" || flowType === "income") return <ArrowDownLeft size={15} strokeWidth={1.5} />;
  if (category === "餐饮") return <Utensils size={15} strokeWidth={1.5} />;
  if (category === "交通" || category === "差旅") return <TrainFront size={15} strokeWidth={1.5} />;
  if (category === "服务费") return <Server size={15} strokeWidth={1.5} />;
  if (category === "工具") return <Wrench size={15} strokeWidth={1.5} />;
  if (category === "办公") return <Building2 size={15} strokeWidth={1.5} />;
  return <Receipt size={15} strokeWidth={1.5} />;
}

export function LedgerView({
  bills,
  billExtras,
  projects,
  members,
  currentMember,
  activeRole,
  budgetConfig,
  scope,
  scopeProjectId,
  monthKey,
  periodMode,
  mainTab,
  typeFilter,
  selectedBillId,
  stagingCount = 0,
  stagingSlot,
  onScopeChange,
  onScopeProjectChange,
  onMonthChange,
  onTypeFilterChange,
  onSelectBill,
  onAttachReceiptImages,
  onExportCsv,
  onAdvanceReimbursement,
  onSettleMemberPayouts,
  onBatchReconcileBills,
  onBatchDeleteBills,
  onSaveBudgets,
  onJumpToProjectBoard,
}: LedgerViewProps) {
  const [queueMode, setQueueMode] = useState<"bills" | "members">("bills");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [budgetEditorOpen, setBudgetEditorOpen] = useState(false);
  const [draftTeamBudget, setDraftTeamBudget] = useState<string>(String(budgetConfig.monthlyTeamBudget));
  const [draftProjectBudgets, setDraftProjectBudgets] = useState<Record<string, string>>({});
  const receiptInputRef = useRef<HTMLInputElement>(null);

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

  const visibleBills = useMemo(
    () => filterVisibleBills(mergedBills, { role: activeRole, currentMemberId: currentMember.id }),
    [mergedBills, activeRole, currentMember.id],
  );

  const effectiveScope: LedgerScope = canViewTeam ? scope : "personal";

  const scopedBills = useMemo(() => {
    if (!canViewTeam) return visibleBills;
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

  const periodBills = useMemo(
    () =>
      scopedBills.filter((bill) => {
        const d = resolveBillDate(bill);
        return activePeriodMonths.some((m) => d.startsWith(m));
      }),
    [scopedBills, activePeriodMonths],
  );

  const summary = useMemo(() => summarizeCashflow(periodBills), [periodBills]);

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
    ? `个人账 · ${currentMember.name}`
    : effectiveScope === "personal"
      ? `个人账 · ${currentMember.name}`
      : effectiveScope === "team"
        ? `团队公账 · ${members.length}人`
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
      <div className="ff-view-scroll ff-ledger-scroll">
        <div className="ff-ledger-layout">
          {/* Compact Single-Line KPI Summary Strip (replaces 3 giant KPI cards) */}
          <div className="ff-ledger-summary-bar" aria-label="财务收支指标">
            <div className="ff-summary-metrics ff-mono">
              <span className="ff-scope-caption">{scopeCaption}</span>
              <span className="ff-summary-metric">
                <span className="ff-muted-text">结余</span>
                <strong className="ff-summary-val">{formatNetMoney(summary.netBalance)}</strong>
              </span>
              <span className="ff-summary-metric">
                <span className="ff-muted-text">收入</span>
                <strong className="ff-summary-val ff-ink-positive">{formatMoney(summary.totalIncome)}</strong>
              </span>
              <span className="ff-summary-metric">
                <span className="ff-muted-text">支出</span>
                <strong className="ff-summary-val">{formatMoney(summary.totalExpense)}</strong>
              </span>
              <span className="ff-summary-metric">
                <span className="ff-muted-text">待审批/待确认</span>
                <strong className="ff-summary-val ff-ink-accent">
                  {pendingReimburseBills.length + stagingCount} 笔
                </strong>
              </span>
            </div>

            <div className="ff-summary-actions">
              {onAttachReceiptImages ? (
                <>
                  <button
                    type="button"
                    className="ff-filter-chip"
                    aria-label="贴图记账"
                    title="上传或 Ctrl+V 粘贴票据截图记账"
                    onClick={() => receiptInputRef.current?.click()}
                  >
                    <ImagePlus size={13} strokeWidth={1.5} />
                    <span>贴图记账</span>
                  </button>
                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(event) => {
                      if (event.target.files?.length) {
                        onAttachReceiptImages(event.target.files);
                        event.target.value = "";
                      }
                    }}
                  />
                </>
              ) : null}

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
            </div>
          </div>

          {activeRole === "member" ? (
            <span className="ff-rbac-notice" role="status">
              成员视角（Member）：仅展示个人账与本人提交的报销单，团队总账与审批打款已隔离
            </span>
          ) : activeRole === "viewer" ? (
            <span className="ff-rbac-notice" role="status">
              只读视角（Viewer）：可查阅财务数据与导出报表，写入、预算设置与审批操作已禁用
            </span>
          ) : null}

          {stagingSlot}

          {mainTab === "stream" ? (
            <div className="ff-ledger-columns">
              <div className="ff-ledger-main">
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
                              const thumb = bill.receipts?.[0]?.thumbDataUrl;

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

                                  {thumb ? (
                                    <img src={thumb} alt="票据缩略凭证" className="ff-bill-receipt-thumb" />
                                  ) : (
                                    <span className="ff-icon-slot ff-bill-cat-icon">
                                      <CategoryIcon
                                        category={bill.category}
                                        direction={bill.direction}
                                        flowType={flowType}
                                      />
                                    </span>
                                  )}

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

              <aside className="ff-ledger-side" aria-label="待报销与审批队列">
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
              </aside>
            </div>
          ) : (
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
                                  {row.budgetStatus === "over"
                                    ? " 超支"
                                    : row.budgetStatus === "warning"
                                      ? " 预警"
                                      : ""}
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
                                title={`跳转到 ${row.projectName} 看板`}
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
              </div>

              <aside className="ff-ledger-side" aria-label="预算执行与分类分析">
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
                      <div
                        className={`ff-budget-bar-fill is-${budgetStatus}`}
                        style={{ width: `${budgetBarWidth}%` }}
                      />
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
                              onClick={() =>
                                setCategoryFilter((prev) => (prev === item.category ? null : item.category))
                              }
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
          )}
        </div>
      </div>
    </section>
  );
}
