import type { Bill } from "@fastflow/domain";
import {
  ArrowDownLeft,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Receipt,
  Server,
  TrainFront,
  Utensils,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  REIMBURSEMENT_LABELS,
  REIMBURSEMENT_NEXT,
  type BillExtra,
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
  formatSignedMoney,
  shiftMonth,
} from "../utils/format";
import { CashflowChart, type MonthlyCashflowPoint } from "./CashflowChart";

interface LedgerViewProps {
  bills: Bill[];
  billExtras: Record<string, BillExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  scope: LedgerScope;
  scopeProjectId: string;
  monthKey: string;
  typeFilter: LedgerTypeFilter;
  selectedBillId: string | null;
  onScopeChange: (scope: LedgerScope) => void;
  onScopeProjectChange: (projectId: string) => void;
  onMonthChange: (monthKey: string) => void;
  onTypeFilterChange: (filter: LedgerTypeFilter) => void;
  onSelectBill: (billId: string) => void;
  onAdvanceReimbursement: (billId: string, nextStatus: ReimbursementStatus) => void;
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
  { id: "reimburse", label: "待报销" },
];

function CategoryIcon({ category, direction }: { category: string; direction: Bill["direction"] }) {
  if (direction === "in") return <ArrowDownLeft size={16} strokeWidth={1.5} />;
  if (category === "餐饮") return <Utensils size={16} strokeWidth={1.5} />;
  if (category === "交通") return <TrainFront size={16} strokeWidth={1.5} />;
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
  scope,
  scopeProjectId,
  monthKey,
  typeFilter,
  selectedBillId,
  onScopeChange,
  onScopeProjectChange,
  onMonthChange,
  onTypeFilterChange,
  onSelectBill,
  onAdvanceReimbursement,
}: LedgerViewProps) {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const projectMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!projectMenuOpen) return;
    function handleOutside(event: MouseEvent) {
      if (projectMenuRef.current && !projectMenuRef.current.contains(event.target as Node)) {
        setProjectMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [projectMenuOpen]);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  function getBillExtra(bill: Bill): BillExtra {
    return (
      billExtras[bill.id] ?? {
        scope: bill.projectId ? "project" : "team",
        reimbursementStatus: "none",
        receiptNote: "",
        payerId: bill.ownerId,
      }
    );
  }

  function matchesScope(bill: Bill): boolean {
    const extra = getBillExtra(bill);
    if (scope === "personal") return extra.scope === "personal";
    if (scope === "team") return extra.scope === "team" || extra.scope === "project";
    return bill.projectId === scopeProjectId;
  }

  const scopedBills = useMemo(() => bills.filter(matchesScope), [bills, billExtras, scope, scopeProjectId]);

  const monthBills = useMemo(
    () => scopedBills.filter((bill) => bill.date.startsWith(monthKey)),
    [scopedBills, monthKey],
  );

  const prevMonthKey = shiftMonth(monthKey, -1);
  const prevMonthBills = useMemo(
    () => scopedBills.filter((bill) => bill.date.startsWith(prevMonthKey)),
    [scopedBills, prevMonthKey],
  );

  const totalIncome = monthBills.filter((b) => b.direction === "in").reduce((sum, b) => sum + b.amount, 0);
  const totalExpense = monthBills.filter((b) => b.direction === "out").reduce((sum, b) => sum + b.amount, 0);
  const netBalance = totalIncome - totalExpense;

  const prevNet =
    prevMonthBills.filter((b) => b.direction === "in").reduce((sum, b) => sum + b.amount, 0) -
    prevMonthBills.filter((b) => b.direction === "out").reduce((sum, b) => sum + b.amount, 0);

  const netDeltaText =
    prevNet > 0
      ? `较上月 ${netBalance >= prevNet ? "+" : "\u2212"}${Math.abs(((netBalance - prevNet) / prevNet) * 100).toFixed(1)}%`
      : `本月共 ${monthBills.length} 笔流水`;

  const pendingReimburseBills = useMemo(
    () =>
      scopedBills.filter((bill) => {
        const status = getBillExtra(bill).reimbursementStatus;
        return status === "pending" || status === "approving" || status === "payout";
      }),
    [scopedBills, billExtras],
  );

  const pendingReimburseTotal = pendingReimburseBills.reduce((sum, b) => sum + b.amount, 0);

  const filteredMonthBills = useMemo(() => {
    return monthBills
      .filter((bill) => {
        if (typeFilter === "out") return bill.direction === "out";
        if (typeFilter === "in") return bill.direction === "in";
        if (typeFilter === "reimburse") {
          const status = getBillExtra(bill).reimbursementStatus;
          return status === "pending" || status === "approving" || status === "payout";
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [monthBills, billExtras, typeFilter]);

  const groupedBills = useMemo(() => {
    const groups = new Map<string, Bill[]>();
    for (const bill of filteredMonthBills) {
      const existing = groups.get(bill.date) ?? [];
      existing.push(bill);
      groups.set(bill.date, existing);
    }
    return [...groups.entries()];
  }, [filteredMonthBills]);

  const chartSeries = useMemo<MonthlyCashflowPoint[]>(() => {
    const months = [-4, -3, -2, -1, 0].map((offset) => shiftMonth(monthKey, offset));
    return months.map((key) => {
      const items = scopedBills.filter((bill) => bill.date.startsWith(key));
      return {
        monthKey: key,
        label: `${Number(key.slice(5))}月`,
        income: items.filter((b) => b.direction === "in").reduce((sum, b) => sum + b.amount, 0),
        expense: items.filter((b) => b.direction === "out").reduce((sum, b) => sum + b.amount, 0),
      };
    });
  }, [scopedBills, monthKey]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const bill of monthBills) {
      if (bill.direction !== "out") continue;
      totals.set(bill.category, (totals.get(bill.category) ?? 0) + bill.amount);
    }
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, amount]) => ({
        category,
        amount,
        share: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
      }));
  }, [monthBills, totalExpense]);

  const activeProject = projectMap.get(scopeProjectId) ?? projects[0];
  const monthlyBudget =
    scope === "personal" ? 3500 : scope === "project" ? (activeProject?.monthlyBudget ?? 8000) : 15000;
  const budgetPercent = Math.min(100, Math.round((totalExpense / Math.max(1, monthlyBudget)) * 100));

  const scopeCaption =
    scope === "personal"
      ? "个人账 · 林致远"
      : scope === "team"
        ? `团队公账 · ${members.length}人共享`
        : `项目账 · ${activeProject?.name ?? "全部项目"}`;

  return (
    <section className="ff-view-shell" aria-label="财务账本视图">
      <div className="ff-subbar ff-ledger-subbar">
        <div className="ff-ledger-subbar-left">
          <div className="ff-segmented" role="tablist" aria-label="账本作用域">
            {SCOPE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={scope === option.id}
                className={`ff-seg-btn ${scope === option.id ? "is-active" : ""}`}
                onClick={() => onScopeChange(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {scope === "project" ? (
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

          <div className="ff-month-nav" aria-label="月份切换">
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label="上一个月"
              onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
            >
              <ChevronLeft size={15} strokeWidth={1.5} />
            </button>
            <span className="ff-month-label ff-mono">{formatMonthLabel(monthKey)}</span>
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label="下一个月"
              onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
            >
              <ChevronRight size={15} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="ff-subbar-right">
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
          <span className="ff-scope-caption">{scopeCaption}</span>
        </div>
      </div>

      <div className="ff-view-scroll ff-ledger-scroll">
        <div className="ff-ledger-layout">
          <div className="ff-kpi-strip" aria-label="月度收支指标">
            <div className="ff-kpi-card">
              <span className="ff-kpi-label">本月净结余</span>
              <strong className="ff-kpi-figure ff-mono">{formatNetMoney(netBalance)}</strong>
              <span className="ff-kpi-delta ff-mono">{netDeltaText}</span>
            </div>

            <div className="ff-kpi-card">
              <span className="ff-kpi-label">本月收入</span>
              <strong className="ff-kpi-figure ff-mono ff-ink-positive">{formatMoney(totalIncome)}</strong>
              <span className="ff-kpi-delta ff-mono">
                共 {monthBills.filter((b) => b.direction === "in").length} 笔入账
              </span>
            </div>

            <div className="ff-kpi-card">
              <span className="ff-kpi-label">本月支出</span>
              <strong className="ff-kpi-figure ff-mono">{formatMoney(totalExpense)}</strong>
              <span className="ff-kpi-delta ff-mono">
                {pendingReimburseTotal > 0 ? `含 ${formatMoney(pendingReimburseTotal)} 待报销` : "无未核销报销"}
              </span>
            </div>
          </div>

          <div className="ff-ledger-columns">
            <div className="ff-ledger-main">
              <CashflowChart series={chartSeries} activeMonth={monthKey} onSelectMonth={onMonthChange} />

              <div className="ff-statement-card">
                <div className="ff-statement-head">
                  <h2 className="ff-section-title">对账流水</h2>
                  <span className="ff-mono ff-muted-text">{filteredMonthBills.length} 笔</span>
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
                            const extra = getBillExtra(bill);
                            const project = bill.projectId ? projectMap.get(bill.projectId) : null;
                            const payer = memberMap.get(extra.payerId) ?? memberMap.get(bill.ownerId);
                            const isSelected = selectedBillId === bill.id;
                            return (
                              <li
                                key={bill.id}
                                className={`ff-bill-row ${isSelected ? "is-selected" : ""}`}
                                onClick={() => onSelectBill(bill.id)}
                              >
                                <span className="ff-icon-slot ff-bill-cat-icon">
                                  <CategoryIcon category={bill.category} direction={bill.direction} />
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
                                  </div>
                                </div>

                                <span className={`ff-status-cell is-${extra.reimbursementStatus}`}>
                                  <span className="ff-status-dot" aria-hidden="true" />
                                  <span>{REIMBURSEMENT_LABELS[extra.reimbursementStatus]}</span>
                                </span>

                                <span
                                  className={`ff-bill-amount ff-mono ${bill.direction === "in" ? "ff-ink-positive" : ""}`}
                                >
                                  {formatSignedMoney(bill.amount, bill.direction)}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <aside className="ff-ledger-side" aria-label="报销审批与预算分析">
              <div className="ff-side-card">
                <div className="ff-side-card-head">
                  <h2 className="ff-section-title">待报销与审批队列</h2>
                  <span className="ff-mono ff-muted-text">{pendingReimburseBills.length} 笔</span>
                </div>

                {pendingReimburseBills.length === 0 ? (
                  <p className="ff-empty-compact">当前账本无待处理报销</p>
                ) : (
                  <ul className="ff-queue-list">
                    {pendingReimburseBills.map((bill) => {
                      const extra = getBillExtra(bill);
                      const payer = memberMap.get(extra.payerId) ?? memberMap.get(bill.ownerId);
                      const transition = REIMBURSEMENT_NEXT[extra.reimbursementStatus];
                      return (
                        <li
                          key={bill.id}
                          className={`ff-queue-item ${selectedBillId === bill.id ? "is-selected" : ""}`}
                          onClick={() => onSelectBill(bill.id)}
                        >
                          <div className="ff-queue-top">
                            <span className="ff-queue-title">{bill.title}</span>
                            <span className="ff-queue-amount ff-mono">{formatMoney(bill.amount)}</span>
                          </div>
                          <div className="ff-queue-bottom">
                            <span className={`ff-status-cell is-${extra.reimbursementStatus}`}>
                              <span className="ff-status-dot" aria-hidden="true" />
                              <span>
                                {REIMBURSEMENT_LABELS[extra.reimbursementStatus]}
                                {payer ? ` · ${payer.name}` : ""}
                              </span>
                            </span>
                            {transition ? (
                              <button
                                type="button"
                                className="ff-queue-action"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onAdvanceReimbursement(bill.id, transition.next);
                                }}
                              >
                                {transition.action}
                              </button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="ff-side-card">
                <div className="ff-side-card-head">
                  <h2 className="ff-section-title">月度预算执行</h2>
                  <span className={`ff-mono ${budgetPercent >= 85 ? "ff-ink-accent" : "ff-muted-text"}`}>
                    {budgetPercent}%
                  </span>
                </div>
                <div
                  className="ff-budget-bar-track"
                  role="progressbar"
                  aria-valuenow={budgetPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`ff-budget-bar-fill ${budgetPercent >= 85 ? "is-warning" : ""}`}
                    style={{ width: `${budgetPercent}%` }}
                  />
                </div>
                <div className="ff-budget-meta ff-mono">
                  <span>已支 {formatMoney(totalExpense)}</span>
                  <span>上限 {formatMoney(monthlyBudget)}</span>
                </div>
              </div>

              <div className="ff-side-card">
                <div className="ff-side-card-head">
                  <h2 className="ff-section-title">支出分类排行</h2>
                  <span className="ff-mono ff-muted-text">{categoryBreakdown.length} 类</span>
                </div>
                {categoryBreakdown.length === 0 ? (
                  <p className="ff-empty-compact">本月暂无支出分类</p>
                ) : (
                  <ul className="ff-category-rank">
                    {categoryBreakdown.map((item) => (
                      <li key={item.category} className="ff-category-row">
                        <div className="ff-category-top">
                          <span>{item.category}</span>
                          <span className="ff-mono ff-muted-text">
                            {formatMoney(item.amount)} · {item.share}%
                          </span>
                        </div>
                        <div className="ff-thin-bar-track">
                          <div className="ff-thin-bar-fill" style={{ width: `${Math.max(4, item.share)}%` }} />
                        </div>
                      </li>
                    ))}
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
