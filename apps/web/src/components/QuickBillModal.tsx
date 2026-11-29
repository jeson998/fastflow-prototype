import {
  BILL_CATEGORIES,
  BILL_FLOW_LABELS,
  PAYMENT_ACCOUNTS,
  type BillFlowType,
  type WorkspaceFinanceRole,
} from "@fastflow/domain";
import { Plus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { LedgerScope, TeamMember, WorkspaceProject } from "../types/workspace";
import { DEMO_TODAY } from "../utils/format";
import { DatePickerPopover } from "./DatePickerPopover";

export interface QuickBillSubmitPayload {
  title: string;
  amount: number;
  flowType: BillFlowType;
  occurredOn: string;
  scope: LedgerScope;
  projectId: string | null;
  category: string;
  account: string;
  targetAccount?: string;
  payerId: string;
  invoiceNo: string;
  receiptNote: string;
}

interface QuickBillModalProps {
  open: boolean;
  defaultScope: LedgerScope;
  defaultProjectId: string;
  currentMemberId: string;
  role: WorkspaceFinanceRole;
  projects: WorkspaceProject[];
  members: TeamMember[];
  onClose: () => void;
  onSubmit: (payload: QuickBillSubmitPayload) => void;
}

const FLOW_OPTIONS: { id: BillFlowType; label: string }[] = [
  { id: "expense", label: BILL_FLOW_LABELS.expense },
  { id: "income", label: BILL_FLOW_LABELS.income },
  { id: "reimbursement", label: BILL_FLOW_LABELS.reimbursement },
  { id: "transfer", label: BILL_FLOW_LABELS.transfer },
];

export function QuickBillModal({
  open,
  defaultScope,
  defaultProjectId,
  currentMemberId,
  role,
  projects,
  members,
  onClose,
  onSubmit,
}: QuickBillModalProps) {
  const isMemberOnly = role === "member";

  const [flowType, setFlowType] = useState<BillFlowType>(isMemberOnly ? "reimbursement" : "expense");
  const [title, setTitle] = useState("");
  const [amountText, setAmountText] = useState("");
  const [occurredOn, setOccurredOn] = useState<string>(DEMO_TODAY);
  const [scope, setScope] = useState<LedgerScope>(isMemberOnly ? "personal" : defaultScope);
  const [projectId, setProjectId] = useState<string | null>(defaultScope === "project" ? defaultProjectId : null);
  const [category, setCategory] = useState<string>("餐饮");
  const [account, setAccount] = useState<string>(isMemberOnly ? "个人垫付" : "对公账户");
  const [targetAccount, setTargetAccount] = useState<string>("支付宝");
  const [payerId, setPayerId] = useState<string>(currentMemberId);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [receiptNote, setReceiptNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setFlowType(isMemberOnly ? "reimbursement" : "expense");
    setTitle("");
    setAmountText("");
    setOccurredOn(DEMO_TODAY);
    setScope(isMemberOnly ? "personal" : defaultScope);
    setProjectId(defaultScope === "project" ? defaultProjectId : null);
    setCategory(isMemberOnly ? "差旅" : "餐饮");
    setAccount(isMemberOnly ? "个人垫付" : "对公账户");
    setTargetAccount("支付宝");
    setPayerId(currentMemberId);
    setInvoiceNo("");
    setReceiptNote("");
    setError("");
  }, [open, defaultScope, defaultProjectId, currentMemberId, isMemberOnly]);

  if (!open) return null;

  function handleFlowChange(nextFlow: BillFlowType) {
    setFlowType(nextFlow);
    if (nextFlow === "income") {
      setCategory("项目回款");
      if (account === "个人垫付") setAccount("对公账户");
    } else if (nextFlow === "transfer") {
      setCategory("内部转账");
      setAccount("对公账户");
      setTargetAccount("支付宝");
      if (!isMemberOnly) setScope("team");
      setProjectId(null);
    } else if (nextFlow === "reimbursement") {
      setAccount("个人垫付");
      if (category === "项目回款" || category === "收入" || category === "内部转账") {
        setCategory("差旅");
      }
    } else {
      if (category === "项目回款" || category === "收入" || category === "内部转账") {
        setCategory("办公");
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numeric = Number(amountText.replace(/[,，\s¥￥]/g, ""));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("请输入大于 0 的有效金额");
      return;
    }
    if (flowType === "transfer" && account === targetAccount) {
      setError("内部转账的转出与转入账户不能相同");
      return;
    }
    const resolvedScope: LedgerScope =
      isMemberOnly && flowType !== "reimbursement" ? "personal" : projectId ? "project" : scope;
    onSubmit({
      title: title.trim() || `${BILL_FLOW_LABELS[flowType]} · ${category}`,
      amount: Math.round(numeric * 100) / 100,
      flowType,
      occurredOn: occurredOn || DEMO_TODAY,
      scope: resolvedScope,
      projectId: flowType === "transfer" ? null : projectId,
      category,
      account,
      targetAccount: flowType === "transfer" ? targetAccount : undefined,
      payerId: isMemberOnly ? currentMemberId : payerId,
      invoiceNo: invoiceNo.trim(),
      receiptNote: receiptNote.trim(),
    });
    onClose();
  }

  const availableFlows = isMemberOnly
    ? FLOW_OPTIONS.filter((opt) => opt.id === "expense" || opt.id === "income" || opt.id === "reimbursement")
    : FLOW_OPTIONS;

  return (
    <div
      className="ff-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="记一笔财务流水"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ff-quick-bill-modal">
        <div className="ff-templates-head">
          <div className="ff-templates-title-group">
            <Plus size={16} strokeWidth={1.5} className="ff-muted-icon" />
            <h2>记一笔</h2>
            <span className="ff-muted-text">提交后支持 Ctrl+Z 撤销</span>
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭记账弹窗" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form className="ff-quick-bill-form" onSubmit={handleSubmit}>
          <div className="ff-quick-bill-field">
            <span className="ff-inspector-label">流水类型</span>
            <div className="ff-chip-wrap" role="group" aria-label="选择流水类型">
              {availableFlows.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`ff-option-chip ${flowType === opt.id ? "is-active" : ""}`}
                  onClick={() => handleFlowChange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ff-quick-bill-grid-2">
            <div className="ff-quick-bill-field">
              <label className="ff-inspector-label" htmlFor="ff-qb-amount">
                金额 (CNY)
              </label>
              <input
                id="ff-qb-amount"
                className="ff-field-input ff-mono"
                aria-label="流水金额"
                inputMode="decimal"
                placeholder="0.00"
                value={amountText}
                onChange={(event) => {
                  setAmountText(event.target.value);
                  setError("");
                }}
                autoFocus
                required
              />
            </div>

            <div className="ff-quick-bill-field">
              <span className="ff-inspector-label">记账日期</span>
              <DatePickerPopover
                value={occurredOn}
                onChange={(next) => setOccurredOn(next ?? DEMO_TODAY)}
                label="记账日期"
                placeholder="选择日期"
                dialogLabel="选择记账日期"
                clearLabel="重置为今天"
                align="right"
              />
            </div>
          </div>

          <div className="ff-quick-bill-field">
            <label className="ff-inspector-label" htmlFor="ff-qb-title">
              摘要说明
            </label>
            <input
              id="ff-qb-title"
              className="ff-field-input"
              aria-label="流水摘要"
              placeholder="例如：华东客户差旅高铁票、云服务器月度续费"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="ff-quick-bill-grid-2">
            <div className="ff-quick-bill-field">
              <span className="ff-inspector-label">账本作用域</span>
              <div className="ff-chip-wrap">
                {(
                  [
                    { id: "personal", label: "个人账" },
                    ...(!isMemberOnly || flowType === "reimbursement"
                      ? [
                          { id: "team" as const, label: "团队公账" },
                          { id: "project" as const, label: "项目账" },
                        ]
                      : []),
                  ] as { id: LedgerScope; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`ff-option-chip ${scope === opt.id ? "is-active" : ""}`}
                    onClick={() => {
                      setScope(opt.id);
                      if (opt.id === "project" && !projectId) {
                        setProjectId(projects[0]?.id ?? null);
                      } else if (opt.id === "personal") {
                        setProjectId(null);
                      }
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {flowType !== "transfer" ? (
              <div className="ff-quick-bill-field">
                <span className="ff-inspector-label">归属项目</span>
                <div className="ff-chip-wrap">
                  <button
                    type="button"
                    className={`ff-option-chip ${projectId === null ? "is-active" : ""}`}
                    onClick={() => setProjectId(null)}
                  >
                    无项目
                  </button>
                  {projects.map((project) => (
                    <button
                      key={project.id}
                      type="button"
                      className={`ff-option-chip ${projectId === project.id ? "is-active" : ""}`}
                      onClick={() => {
                        setProjectId(project.id);
                        if (scope !== "personal") setScope("project");
                      }}
                    >
                      <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                      <span>{project.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="ff-quick-bill-field">
            <span className="ff-inspector-label">分类科目</span>
            <div className="ff-chip-wrap">
              {BILL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`ff-option-chip ${category === cat ? "is-active" : ""}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="ff-quick-bill-grid-2">
            <div className="ff-quick-bill-field">
              <span className="ff-inspector-label">{flowType === "transfer" ? "转出账户" : "支付账户"}</span>
              <div className="ff-chip-wrap">
                {PAYMENT_ACCOUNTS.map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    className={`ff-option-chip ${account === acc ? "is-active" : ""}`}
                    onClick={() => setAccount(acc)}
                  >
                    {acc}
                  </button>
                ))}
              </div>
            </div>

            {flowType === "transfer" ? (
              <div className="ff-quick-bill-field">
                <span className="ff-inspector-label">转入账户</span>
                <div className="ff-chip-wrap">
                  {PAYMENT_ACCOUNTS.map((acc) => (
                    <button
                      key={acc}
                      type="button"
                      className={`ff-option-chip ${targetAccount === acc ? "is-active" : ""}`}
                      onClick={() => setTargetAccount(acc)}
                    >
                      {acc}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="ff-quick-bill-field">
                <span className="ff-inspector-label">经手成员</span>
                <div className="ff-chip-wrap">
                  {(isMemberOnly ? members.filter((m) => m.id === currentMemberId) : members).map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className={`ff-option-chip ${payerId === member.id ? "is-active" : ""}`}
                      onClick={() => setPayerId(member.id)}
                    >
                      {member.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="ff-quick-bill-grid-2">
            <div className="ff-quick-bill-field">
              <label className="ff-inspector-label" htmlFor="ff-qb-invoice">
                发票号 / 单据号
              </label>
              <input
                id="ff-qb-invoice"
                className="ff-field-input ff-mono"
                aria-label="发票号"
                placeholder="选填，如 FP-20261128"
                value={invoiceNo}
                onChange={(event) => setInvoiceNo(event.target.value)}
              />
            </div>

            <div className="ff-quick-bill-field">
              <label className="ff-inspector-label" htmlFor="ff-qb-note">
                凭证备注
              </label>
              <input
                id="ff-qb-note"
                className="ff-field-input"
                aria-label="凭证说明"
                placeholder="选填，如发票抬头或打款说明"
                value={receiptNote}
                onChange={(event) => setReceiptNote(event.target.value)}
              />
            </div>
          </div>

          {error ? (
            <p className="ff-field-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="ff-quick-bill-footer">
            <button type="button" className="ff-btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="ff-btn-primary">
              确认记账
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
