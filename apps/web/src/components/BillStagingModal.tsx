import type { StagingBillDraft } from "@fastflow/ai";
import {
  BILL_CATEGORIES,
  BILL_FLOW_LABELS,
  PAYMENT_ACCOUNTS,
  type BillFlowType,
  type BillReceiptAttachment,
  type WorkspaceFinanceRole,
} from "@fastflow/domain";
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Receipt,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { LedgerScope, TeamMember, WorkspaceProject } from "../types/workspace";
import { DEMO_TODAY, formatMoney } from "../utils/format";
import { loadReceiptFullDataUrl } from "../utils/receipt-media";
import { DatePickerPopover } from "./DatePickerPopover";

interface BillStagingModalProps {
  open: boolean;
  drafts: StagingBillDraft[];
  notice?: string;
  projects: WorkspaceProject[];
  members: TeamMember[];
  currentMemberId: string;
  role: WorkspaceFinanceRole;
  onClose: () => void;
  onUpdateDraft: (draftId: string, patch: Partial<StagingBillDraft>) => void;
  onConfirmDraft: (draft: StagingBillDraft) => Promise<void> | void;
  onConfirmAll: (drafts: StagingBillDraft[]) => Promise<void> | void;
  onSaveToStagingBox: (drafts: StagingBillDraft[]) => void;
  onDiscardDraft: (draftId: string) => void;
}

const FLOW_OPTIONS: { id: BillFlowType; label: string }[] = [
  { id: "expense", label: BILL_FLOW_LABELS.expense },
  { id: "income", label: BILL_FLOW_LABELS.income },
  { id: "reimbursement", label: BILL_FLOW_LABELS.reimbursement },
  { id: "transfer", label: BILL_FLOW_LABELS.transfer },
];

const QUICK_CATEGORIES = BILL_CATEGORIES.slice(0, 10);

export function BillStagingModal({
  open,
  drafts,
  notice,
  projects,
  members,
  currentMemberId,
  role,
  onClose,
  onUpdateDraft,
  onConfirmDraft,
  onConfirmAll,
  onSaveToStagingBox,
  onDiscardDraft,
}: BillStagingModalProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState("");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const safeIndex = Math.min(activeIndex, Math.max(0, drafts.length - 1));
  const current = drafts[safeIndex] ?? null;
  const isMemberOnly = role === "member";

  useEffect(() => {
    if (!open || !current) return;
    setError("");
    if (current.amount === null || current.amount <= 0) {
      requestAnimationFrame(() => amountInputRef.current?.focus());
    }
  }, [open, current?.id]);

  if (!open || !current) return null;

  const primaryReceipt: BillReceiptAttachment | null = current.receipts[0] ?? null;
  const fc = current.fieldConfidence;
  const amountLow = current.amount === null || current.amount <= 0 || fc.amount < 0.8;
  const payerLow = !current.payerId || fc.payerId < 0.8;
  const projectLow = current.flowType !== "transfer" && fc.projectId < 0.8;
  const categoryLow = fc.category < 0.8;

  const engineLabel =
    current.sourceEngine === "vlm-remote"
      ? `AI 识图 · ${(current.latencyMs / 1000).toFixed(1)}s`
      : current.sourceEngine === "local-fallback"
        ? "本地降级"
        : `本地极速 ${current.latencyMs}ms`;

  async function openLightbox(attachment: BillReceiptAttachment) {
    const full = await loadReceiptFullDataUrl(attachment);
    setLightboxSrc(full);
  }

  async function handleConfirmCurrent(event?: FormEvent) {
    event?.preventDefault();
    if (!current || submitting) return;
    if (current.amount === null || !Number.isFinite(current.amount) || current.amount <= 0) {
      setError("请填写大于 0 的有效金额后再确认入账");
      amountInputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await onConfirmDraft(current);
    } catch (err) {
      setError(err instanceof Error ? err.message : "入账失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmAllClick() {
    if (submitting) return;
    const invalid = drafts.find((d) => d.amount === null || !Number.isFinite(d.amount) || d.amount <= 0);
    if (invalid) {
      const idx = drafts.indexOf(invalid);
      if (idx >= 0) setActiveIndex(idx);
      setError(`第 ${idx + 1} 笔缺少有效金额，请补充后再全部确认`);
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await onConfirmAll(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "批量入账失败");
    } finally {
      setSubmitting(false);
    }
  }

  function handleFlowChange(nextFlow: BillFlowType) {
    if (!current) return;
    const nextPatch: Partial<StagingBillDraft> = {
      flowType: nextFlow,
      fieldConfidence: { ...current.fieldConfidence, flowType: 0.99 },
    };
    if (nextFlow === "income") {
      nextPatch.category = "项目回款";
      if (current.account === "个人垫付") nextPatch.account = "对公账户";
    } else if (nextFlow === "reimbursement") {
      nextPatch.account = "个人垫付";
      if (current.scope === "personal") nextPatch.scope = "team";
    } else if (nextFlow === "transfer") {
      nextPatch.category = "内部转账";
      nextPatch.projectId = null;
      nextPatch.scope = "team";
      nextPatch.targetAccount = current.targetAccount || "支付宝";
    }
    onUpdateDraft(current.id, nextPatch);
  }

  return (
    <>
      <div
        className="ff-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="待确认记账预览卡"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div className="ff-staging-card">
          <div className="ff-staging-head">
            <div className="ff-staging-head-left">
              <span className="ff-flow-rule-inline" aria-hidden="true" />
              <h2>
                待确认记账预览
                {drafts.length > 1 ? ` · ${safeIndex + 1} / ${drafts.length} 笔` : ""}
              </h2>
              <span className="ff-staging-engine-badge ff-mono">{engineLabel}</span>
            </div>

            <div className="ff-staging-head-right">
              {drafts.length > 1 ? (
                <div className="ff-month-nav">
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label="上一笔草稿"
                    disabled={safeIndex <= 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  >
                    <ChevronLeft size={14} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label="下一笔草稿"
                    disabled={safeIndex >= drafts.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(drafts.length - 1, i + 1))}
                  >
                    <ChevronRight size={14} strokeWidth={1.5} />
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                className="ff-filter-chip"
                onClick={() => onSaveToStagingBox(drafts)}
                title="暂存至账本顶部待确认箱，绝不污染正式收支统计"
              >
                <Archive size={13} strokeWidth={1.5} />
                <span>暂存待确认</span>
              </button>
              <button type="button" className="ff-icon-btn-sm" aria-label="关闭记账预览" onClick={onClose}>
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <form className="ff-staging-body" onSubmit={(event) => void handleConfirmCurrent(event)}>
            <div className="ff-staging-grid">
              <div className="ff-staging-receipt-col">
                {primaryReceipt ? (
                  <button
                    type="button"
                    className="ff-staging-thumb-box"
                    aria-label="放大查看票据原图"
                    onClick={() => void openLightbox(primaryReceipt)}
                  >
                    <img src={primaryReceipt.thumbDataUrl} alt="票据缩略凭证" />
                    <span className="ff-staging-zoom-pill">
                      <ZoomIn size={12} strokeWidth={1.5} />
                      <span>放大</span>
                    </span>
                  </button>
                ) : (
                  <div className="ff-staging-thumb-empty">
                    <Receipt size={22} strokeWidth={1.5} />
                    <span>口语解析</span>
                  </div>
                )}
              </div>

              <div className="ff-staging-fields-col">
                <div className="ff-qb-row-between">
                  <div className="ff-segmented" role="group" aria-label="确认流水类型">
                    {(isMemberOnly ? FLOW_OPTIONS.filter((o) => o.id !== "transfer") : FLOW_OPTIONS).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`ff-seg-btn ${current.flowType === opt.id ? "is-active" : ""}`}
                        onClick={() => handleFlowChange(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <DatePickerPopover
                    value={current.occurredOn}
                    onChange={(next) =>
                      onUpdateDraft(current.id, {
                        occurredOn: next ?? DEMO_TODAY,
                        fieldConfidence: { ...current.fieldConfidence, occurredOn: 0.99 },
                      })
                    }
                    label="确认记账日期"
                    placeholder="选择日期"
                    dialogLabel="选择记账日期"
                    clearLabel="重置为今天"
                    align="right"
                  />
                </div>

                <div className="ff-qb-main-inputs">
                  <div className={`ff-qb-amount-wrap ${amountLow ? "is-low-confidence" : ""}`}>
                    <span className="ff-qb-currency ff-mono">¥</span>
                    <input
                      ref={amountInputRef}
                      className="ff-field-input ff-mono ff-qb-amount-input"
                      aria-label="待确认金额"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={current.amount === null ? "" : String(current.amount)}
                      onChange={(event) => {
                        const raw = event.target.value.replace(/[,，\s¥￥]/g, "");
                        const num = raw ? Number(raw) : null;
                        setError("");
                        onUpdateDraft(current.id, {
                          amount: num !== null && Number.isFinite(num) ? num : null,
                          fieldConfidence: { ...current.fieldConfidence, amount: num && num > 0 ? 0.99 : 0.2 },
                        });
                      }}
                    />
                    {amountLow ? (
                      <span className="ff-low-conf-mark" title="金额置信度偏低，请核对">
                        ?
                      </span>
                    ) : null}
                  </div>

                  <input
                    className="ff-field-input ff-qb-title-input"
                    aria-label="待确认摘要"
                    value={current.title}
                    onChange={(event) => onUpdateDraft(current.id, { title: event.target.value })}
                    placeholder="商户或费用摘要"
                  />
                </div>

                <div className="ff-staging-chip-section">
                  <div className={`ff-staging-field-group ${categoryLow ? "is-low-confidence" : ""}`}>
                    <span className="ff-qb-row-label">分类{categoryLow ? "?" : ""}</span>
                    <div className="ff-chip-wrap">
                      {QUICK_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`ff-option-chip ${current.category === cat ? "is-active" : ""}`}
                          onClick={() =>
                            onUpdateDraft(current.id, {
                              category: cat,
                              fieldConfidence: { ...current.fieldConfidence, category: 0.99 },
                            })
                          }
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  {current.flowType !== "transfer" ? (
                    <div className={`ff-staging-field-group ${projectLow ? "is-low-confidence" : ""}`}>
                      <span className="ff-qb-row-label">项目{projectLow ? "?" : ""}</span>
                      <div className="ff-chip-wrap">
                        <button
                          type="button"
                          className={`ff-option-chip ${current.projectId === null ? "is-active" : ""}`}
                          onClick={() =>
                            onUpdateDraft(current.id, {
                              projectId: null,
                              scope: current.flowType === "reimbursement" ? "team" : ("team" as LedgerScope),
                              fieldConfidence: { ...current.fieldConfidence, projectId: 0.99 },
                            })
                          }
                        >
                          无项目
                        </button>
                        {projects.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`ff-option-chip ${current.projectId === p.id ? "is-active" : ""}`}
                            onClick={() =>
                              onUpdateDraft(current.id, {
                                projectId: p.id,
                                scope: "project",
                                fieldConfidence: { ...current.fieldConfidence, projectId: 0.99 },
                              })
                            }
                          >
                            <span className="ff-project-dot" style={{ backgroundColor: p.dotColor }} />
                            <span>{p.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className={`ff-staging-field-group ${payerLow ? "is-low-confidence" : ""}`}>
                    <span className="ff-qb-row-label">经手{payerLow ? "?" : ""}</span>
                    <div className="ff-chip-wrap">
                      {(isMemberOnly ? members.filter((m) => m.id === currentMemberId) : members).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`ff-option-chip ${current.payerId === m.id ? "is-active" : ""}`}
                          onClick={() =>
                            onUpdateDraft(current.id, {
                              payerId: m.id,
                              fieldConfidence: { ...current.fieldConfidence, payerId: 0.99 },
                            })
                          }
                        >
                          {m.short}·{m.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {current.duplicateCandidate ? (
              <div className="ff-staging-alert is-duplicate" role="alert">
                <AlertTriangle size={14} strokeWidth={1.75} />
                <span>
                  疑似重复账单：{current.duplicateCandidate.occurredOn} 已有{" "}
                  {formatMoney(current.duplicateCandidate.amount)}「{current.duplicateCandidate.title}」 （
                  {current.duplicateCandidate.category}），请核对后再入账
                </span>
              </div>
            ) : null}

            {current.warnings.length > 0 ? (
              <div className="ff-staging-alert is-warning" role="status">
                <AlertTriangle size={14} strokeWidth={1.75} />
                <span>{current.warnings.join("；")}</span>
              </div>
            ) : null}

            <button
              type="button"
              className="ff-fold-toggle is-slim"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((prev) => !prev)}
            >
              {moreOpen ? <ChevronDown size={13} strokeWidth={1.5} /> : <ChevronRight size={13} strokeWidth={1.5} />}
              <span>
                账户与凭证（{current.account}
                {current.invoiceNo ? ` · ${current.invoiceNo}` : ""}
                {current.rawText ? ` · 原句：${current.rawText.slice(0, 20)}` : ""}）
              </span>
            </button>

            {moreOpen ? (
              <div className="ff-qb-more-box">
                <div className="ff-qb-compact-row">
                  <span className="ff-qb-row-label">账户</span>
                  <div className="ff-chip-wrap">
                    {PAYMENT_ACCOUNTS.map((acc) => (
                      <button
                        key={acc}
                        type="button"
                        className={`ff-option-chip ${current.account === acc ? "is-active" : ""}`}
                        onClick={() =>
                          onUpdateDraft(current.id, {
                            account: acc,
                            fieldConfidence: { ...current.fieldConfidence, account: 0.99 },
                          })
                        }
                      >
                        {acc}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ff-quick-bill-grid-2">
                  <input
                    className="ff-field-input ff-mono"
                    aria-label="待确认发票号"
                    placeholder="发票号 / 单据号（选填）"
                    value={current.invoiceNo ?? ""}
                    onChange={(event) => onUpdateDraft(current.id, { invoiceNo: event.target.value })}
                  />
                  <input
                    className="ff-field-input"
                    aria-label="待确认凭证备注"
                    placeholder="补充备注"
                    value={current.receiptNote}
                    onChange={(event) => onUpdateDraft(current.id, { receiptNote: event.target.value })}
                  />
                </div>
              </div>
            ) : null}

            {notice ? <p className="ff-staging-notice">{notice}</p> : null}
            {error ? (
              <p className="ff-field-error" role="alert">
                {error}
              </p>
            ) : null}

            <div className="ff-staging-footer">
              <button type="button" className="ff-btn-ghost" onClick={() => onDiscardDraft(current.id)}>
                放弃
              </button>

              <div className="ff-staging-footer-right">
                {drafts.length > 1 ? (
                  <button
                    type="button"
                    className="ff-btn-secondary"
                    disabled={submitting}
                    onClick={() => void handleConfirmAllClick()}
                  >
                    <Check size={14} strokeWidth={1.75} />
                    <span>全部确认入账 ({drafts.length} 笔)</span>
                  </button>
                ) : null}
                <button type="submit" className="ff-btn-primary" disabled={submitting}>
                  <Check size={14} strokeWidth={1.75} />
                  <span>确认入账</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {lightboxSrc ? (
        <div
          className="ff-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="票据原图灯箱预览"
          onClick={() => setLightboxSrc(null)}
        >
          <div className="ff-lightbox-frame" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="ff-icon-btn-sm ff-lightbox-close"
              aria-label="关闭原图预览"
              onClick={() => setLightboxSrc(null)}
            >
              <X size={16} strokeWidth={1.75} />
            </button>
            <img src={lightboxSrc} alt="票据高清原图" />
          </div>
        </div>
      ) : null}
    </>
  );
}
