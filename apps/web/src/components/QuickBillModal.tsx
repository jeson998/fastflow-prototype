import {
  BILL_CATEGORIES,
  BILL_FLOW_LABELS,
  PAYMENT_ACCOUNTS,
  type BillFlowType,
  type WorkspaceFinanceRole,
} from "@fastflow/domain";
import { ChevronDown, ChevronRight, ImagePlus, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
  onAttachReceiptImages?: (files: FileList | File[]) => void;
}

const FLOW_OPTIONS: { id: BillFlowType; label: string }[] = [
  { id: "expense", label: BILL_FLOW_LABELS.expense },
  { id: "income", label: BILL_FLOW_LABELS.income },
  { id: "reimbursement", label: BILL_FLOW_LABELS.reimbursement },
  { id: "transfer", label: BILL_FLOW_LABELS.transfer },
];

const QUICK_CATEGORIES = BILL_CATEGORIES.slice(0, 8);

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
  onAttachReceiptImages,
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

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
    setMoreOpen(false);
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
      setMoreOpen(true);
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
      <div className="ff-quick-bill-modal is-compact">
        <div className="ff-templates-head">
          <div className="ff-templates-title-group">
            <Plus size={15} strokeWidth={1.5} className="ff-muted-icon" />
            <h2>记一笔</h2>
            {onAttachReceiptImages ? (
              <>
                <button type="button" className="ff-filter-chip" onClick={() => fileRef.current?.click()}>
                  <ImagePlus size={13} strokeWidth={1.5} />
                  <span>贴图填单</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(event) => {
                    if (event.target.files?.length) {
                      onAttachReceiptImages(event.target.files);
                      event.target.value = "";
                      onClose();
                    }
                  }}
                />
              </>
            ) : null}
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭记账弹窗" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form className="ff-quick-bill-form is-compact" onSubmit={handleSubmit}>
          <div className="ff-qb-row-between">
            <div className="ff-segmented" role="group" aria-label="选择流水类型">
              {availableFlows.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`ff-seg-btn ${flowType === opt.id ? "is-active" : ""}`}
                  onClick={() => handleFlowChange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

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

          <div className="ff-qb-main-inputs">
            <div className="ff-qb-amount-wrap">
              <span className="ff-qb-currency ff-mono">¥</span>
              <input
                id="ff-qb-amount"
                className="ff-field-input ff-mono ff-qb-amount-input"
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

            <input
              id="ff-qb-title"
              className="ff-field-input ff-qb-title-input"
              aria-label="流水摘要"
              placeholder="摘要（如：客户晚餐、打车票、云服务器续费）"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="ff-qb-compact-row">
            <span className="ff-qb-row-label">分类</span>
            <div className="ff-chip-wrap">
              {QUICK_CATEGORIES.map((cat) => (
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

          <div className="ff-qb-compact-row">
            <span className="ff-qb-row-label">归属</span>
            <div className="ff-chip-wrap">
              {flowType !== "transfer" ? (
                <>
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
                </>
              ) : null}

              {(isMemberOnly ? members.filter((m) => m.id === currentMemberId) : members).map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className={`ff-option-chip ${payerId === member.id ? "is-active" : ""}`}
                  onClick={() => setPayerId(member.id)}
                >
                  {member.short}·{member.name}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="ff-fold-toggle is-slim"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((prev) => !prev)}
          >
            {moreOpen ? <ChevronDown size={13} strokeWidth={1.5} /> : <ChevronRight size={13} strokeWidth={1.5} />}
            <span>
              更多凭证与账户（{account}
              {invoiceNo ? ` · ${invoiceNo}` : ""}）
            </span>
          </button>

          {moreOpen ? (
            <div className="ff-qb-more-box">
              <div className="ff-qb-compact-row">
                <span className="ff-qb-row-label">{flowType === "transfer" ? "转出" : "账户"}</span>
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
                <div className="ff-qb-compact-row">
                  <span className="ff-qb-row-label">转入</span>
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
              ) : null}

              <div className="ff-quick-bill-grid-2">
                <input
                  id="ff-qb-invoice"
                  className="ff-field-input ff-mono"
                  aria-label="发票号"
                  placeholder="发票号（选填）"
                  value={invoiceNo}
                  onChange={(event) => setInvoiceNo(event.target.value)}
                />
                <input
                  id="ff-qb-note"
                  className="ff-field-input"
                  aria-label="凭证说明"
                  placeholder="凭证备注（选填）"
                  value={receiptNote}
                  onChange={(event) => setReceiptNote(event.target.value)}
                />
              </div>
            </div>
          ) : null}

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
