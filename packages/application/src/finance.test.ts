import {
  aggregateReimbursementsByMember,
  canApproveReimbursement,
  canCreateBill,
  canEditBill,
  canManageBudgets,
  canViewTeamFinance,
  computeProjectProfitAndLoss,
  escapeCsvCell,
  exportBillsToCsv,
  filterVisibleBills,
  getAvailableReimbursementActions,
  normalizeReimbursementStatus,
  summarizeCashflow,
  transitionReimbursementBill,
  type Bill,
} from "@fastflow/domain";
import { describe, expect, it } from "vitest";

const MEMBERS = [
  { id: "me", name: "林致远" },
  { id: "m-chen", name: "陈明" },
  { id: "m-su", name: "苏禾" },
];

const PROJECTS = [
  { id: "p-core", name: "快流核心", dotColor: "#B8472E", monthlyBudget: 1000 },
  { id: "p-brand", name: "品牌官网", dotColor: "#16794B", monthlyBudget: 1000 },
];

function makeBill(overrides: Partial<Bill> & { id: string }): Bill {
  return {
    title: "测试流水",
    amount: 100,
    direction: "out",
    flowType: "expense",
    category: "办公",
    projectId: null,
    ownerId: "me",
    date: "2026-11-28",
    occurredOn: "2026-11-28",
    createdAt: "2026-11-28T09:00:00.000Z",
    sourceNoteId: null,
    version: 1,
    deviceId: null,
    scope: "team",
    account: "对公账户",
    reimbursementStatus: "none",
    payerId: "me",
    ...overrides,
  };
}

describe("Phase 3 finance domain: RBAC, reimbursement state machine, P&L, and CSV", () => {
  it("enforces 4-role RBAC permissions and visibility isolation", () => {
    expect(canViewTeamFinance("owner")).toBe(true);
    expect(canViewTeamFinance("admin")).toBe(true);
    expect(canViewTeamFinance("viewer")).toBe(true);
    expect(canViewTeamFinance("member")).toBe(false);

    expect(canApproveReimbursement("owner")).toBe(true);
    expect(canApproveReimbursement("admin")).toBe(true);
    expect(canApproveReimbursement("member")).toBe(false);
    expect(canApproveReimbursement("viewer")).toBe(false);

    expect(canManageBudgets("owner")).toBe(true);
    expect(canManageBudgets("admin")).toBe(true);
    expect(canManageBudgets("member")).toBe(false);
    expect(canManageBudgets("viewer")).toBe(false);

    expect(canCreateBill("member")).toBe(true);
    expect(canCreateBill("viewer")).toBe(false);

    const bills: Bill[] = [
      makeBill({ id: "b-team", scope: "team", ownerId: "m-chen", payerId: "m-chen" }),
      makeBill({ id: "b-my-personal", scope: "personal", ownerId: "me", payerId: "me" }),
      makeBill({ id: "b-other-personal", scope: "personal", ownerId: "m-chen", payerId: "m-chen" }),
      makeBill({
        id: "b-my-reimb",
        scope: "project",
        projectId: "p-core",
        flowType: "reimbursement",
        reimbursementStatus: "pending_approval",
        ownerId: "me",
        payerId: "me",
      }),
      makeBill({
        id: "b-my-paid-reimb",
        scope: "project",
        projectId: "p-core",
        flowType: "reimbursement",
        reimbursementStatus: "reimbursed",
        ownerId: "me",
        payerId: "me",
      }),
    ];

    expect(filterVisibleBills(bills, { role: "owner", currentMemberId: "me" })).toHaveLength(5);
    expect(filterVisibleBills(bills, { role: "admin", currentMemberId: "me" })).toHaveLength(5);
    expect(filterVisibleBills(bills, { role: "viewer", currentMemberId: "me" }).map((b) => b.id)).toEqual([
      "b-team",
      "b-my-personal",
      "b-my-reimb",
      "b-my-paid-reimb",
    ]);
    expect(filterVisibleBills(bills, { role: "member", currentMemberId: "me" }).map((b) => b.id)).toEqual([
      "b-my-personal",
      "b-my-reimb",
      "b-my-paid-reimb",
    ]);

    expect(canEditBill("owner", bills[0]!, "me")).toBe(true);
    expect(canEditBill("viewer", bills[1]!, "me")).toBe(false);
    expect(canEditBill("member", bills[0]!, "me")).toBe(false);
    expect(canEditBill("member", bills[1]!, "me")).toBe(true);
    expect(canEditBill("member", bills[3]!, "me")).toBe(true);
    expect(canEditBill("member", bills[4]!, "me")).toBe(false);
  });

  it("normalizes legacy reimbursement statuses and runs state transitions with audit metadata", () => {
    expect(normalizeReimbursementStatus("pending")).toBe("pending_approval");
    expect(normalizeReimbursementStatus("approving")).toBe("pending_approval");
    expect(normalizeReimbursementStatus("approved")).toBe("pending_payout");
    expect(normalizeReimbursementStatus("payout")).toBe("pending_payout");
    expect(normalizeReimbursementStatus("paid")).toBe("reimbursed");
    expect(normalizeReimbursementStatus("rejected")).toBe("rejected");
    expect(normalizeReimbursementStatus("draft")).toBe("draft");

    expect(getAvailableReimbursementActions("pending_approval", "member")).toEqual([]);
    expect(getAvailableReimbursementActions("pending_approval", "admin").map((a) => a.action)).toEqual([
      "approve",
      "reject",
    ]);
    expect(getAvailableReimbursementActions("rejected", "member").map((a) => a.action)).toEqual(["resubmit"]);

    const base = makeBill({
      id: "r-1",
      flowType: "reimbursement",
      reimbursementStatus: "pending_approval",
      receiptNote: "电子客票",
    });

    const approved = transitionReimbursementBill(base, "pending_payout", {
      actorName: "林致远",
      nowIso: "2026-11-28T10:00:00.000Z",
    });
    expect(approved).toMatchObject({
      reimbursementStatus: "pending_payout",
      approvedBy: "林致远",
      approvedAt: "2026-11-28T10:00:00.000Z",
    });

    const paid = transitionReimbursementBill(approved, "reimbursed", {
      actorName: "周予安",
      nowIso: "2026-11-28T12:00:00.000Z",
    });
    expect(paid).toMatchObject({
      reimbursementStatus: "reimbursed",
      approvedBy: "林致远",
      paidAt: "2026-11-28T12:00:00.000Z",
    });

    const reconciled = transitionReimbursementBill(paid, "reconciled", {
      actorName: "周予安",
      nowIso: "2026-11-28T16:00:00.000Z",
    });
    expect(reconciled.reconciledAt).toBe("2026-11-28T16:00:00.000Z");

    const rejected = transitionReimbursementBill(base, "rejected", {
      actorName: "林致远",
      nowIso: "2026-11-28T10:05:00.000Z",
      note: "缺少税号",
    });
    expect(rejected.reimbursementStatus).toBe("rejected");
    expect(rejected.receiptNote).toContain("驳回说明：缺少税号");
  });

  it("aggregates pending reimbursements by member and excludes transfers from cashflow & project P&L", () => {
    const bills: Bill[] = [
      makeBill({ id: "i-1", direction: "in", flowType: "income", amount: 5000, projectId: "p-core" }),
      makeBill({
        id: "e-1",
        direction: "out",
        flowType: "reimbursement",
        amount: 900,
        projectId: "p-core",
        payerId: "me",
        reimbursementStatus: "pending_payout",
      }),
      makeBill({
        id: "e-2",
        direction: "out",
        flowType: "reimbursement",
        amount: 300,
        projectId: "p-core",
        payerId: "me",
        reimbursementStatus: "pending_payout",
      }),
      makeBill({
        id: "e-3",
        direction: "out",
        flowType: "reimbursement",
        amount: 880,
        projectId: "p-brand",
        payerId: "m-chen",
        reimbursementStatus: "pending_approval",
      }),
      makeBill({
        id: "t-1",
        direction: "out",
        flowType: "transfer",
        amount: 4000,
        projectId: "p-core",
        account: "对公账户",
        targetAccount: "支付宝",
      }),
    ];

    // Internal transfer (4000) must NOT inflate totalExpense or distort netBalance
    const cashflow = summarizeCashflow(bills);
    expect(cashflow).toEqual({
      totalIncome: 5000,
      totalExpense: 2080,
      netBalance: 2920,
      transferTotal: 4000,
      incomeCount: 1,
      expenseCount: 3,
      transferCount: 1,
    });

    // Member aggregation
    const byMember = aggregateReimbursementsByMember(bills, MEMBERS);
    expect(byMember).toHaveLength(2);
    expect(byMember[0]).toMatchObject({
      memberId: "me",
      memberName: "林致远",
      pendingPayoutCount: 2,
      pendingPayoutAmount: 1200,
      pendingPayoutBillIds: ["e-1", "e-2"],
    });
    expect(byMember[1]).toMatchObject({
      memberId: "m-chen",
      memberName: "陈明",
      pendingApprovalCount: 1,
      pendingApprovalAmount: 880,
    });

    // Project P&L: p-core expense = 1200 (>1000 budget -> over), p-brand expense = 880 (88% -> warning)
    const pnl = computeProjectProfitAndLoss(bills, PROJECTS, {
      monthlyTeamBudget: 15000,
      projectBudgets: { "p-core": 1000, "p-brand": 1000 },
    });
    expect(pnl[0]).toMatchObject({
      projectId: "p-core",
      income: 5000,
      expense: 1200,
      netProfit: 3800,
      budgetUsedPercent: 120,
      budgetStatus: "over",
    });
    expect(pnl[1]).toMatchObject({
      projectId: "p-brand",
      income: 0,
      expense: 880,
      netProfit: -880,
      budgetUsedPercent: 88,
      budgetStatus: "warning",
    });
  });

  it("exports UTF-8 BOM CSV with RFC-4180 escaping and formula injection neutralization", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('含"引号",和逗号')).toBe('"含""引号"",和逗号"');

    const csv = exportBillsToCsv(
      [
        makeBill({
          id: "csv-1",
          title: '=HYPERLINK("http://evil.example","点击"), 差旅费',
          amount: 553.5,
          flowType: "reimbursement",
          projectId: "p-core",
          account: "个人垫付",
          invoiceNo: "FP-20261128",
          reimbursementStatus: "pending_payout",
          approvedBy: "林致远",
          receiptNote: "第一行\n第二行",
        }),
      ],
      { projects: PROJECTS, members: MEMBERS },
    );

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const body = csv.slice(1);
    expect(body).toContain("记账日期,流向,摘要,分类,金额,作用域,归属项目,支付账户,转入账户,经手人,报销状态,发票号");
    expect(body).toContain(`"'=HYPERLINK(""http://evil.example"",""点击""), 差旅费"`);
    expect(body).toContain("553.50");
    expect(body).toContain("FP-20261128");
    expect(body).toContain('"第一行\n第二行"');
  });
});
