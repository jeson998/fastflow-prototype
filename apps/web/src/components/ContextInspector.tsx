import {
  BILL_CATEGORIES,
  BILL_FLOW_LABELS,
  PAYMENT_ACCOUNTS,
  PROGRESS_PULSE_STAGES,
  canApproveReimbursement,
  canEditBill,
  composeClarificationReply,
  getAvailableReimbursementActions,
  getDependentTasks,
  getLatestTaskCheckpoint,
  normalizeReimbursementStatus,
  resolveBillDate,
  resolveBillFlowType,
  resolveBillScope,
  resolveTaskExecutionState,
  wouldCreateDependencyCycle,
  type Bill,
  type BillFlowType,
  type Note,
  type Task,
  type TaskAuditEvent,
  type TaskColumn,
  type TaskComment,
  type TaskDeliveryReceipt,
  type TaskPriority,
  type TaskRecurrenceFrequency,
  type WorkspaceFinanceRole,
} from "@fastflow/domain";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Bot,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  CornerUpLeft,
  Flag,
  GitCommitHorizontal,
  HelpCircle,
  Link2,
  MessageSquare,
  Pin,
  Plus,
  Repeat,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  REIMBURSEMENT_LABELS,
  type BillExtra,
  type InspectorSelection,
  type LedgerScope,
  type ReimbursementStatus,
  type TaskExtra,
  type TeamMember,
  type WorkspaceProject,
} from "../types/workspace";
import { DEMO_TODAY, formatCommentTime, formatSignedMoney } from "../utils/format";
import { DatePickerPopover } from "./DatePickerPopover";

interface ContextInspectorProps {
  selection: InspectorSelection;
  tasks: Task[];
  notes: Note[];
  bills: Bill[];
  taskExtras: Record<string, TaskExtra>;
  billExtras: Record<string, BillExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  currentMember: TeamMember;
  activeRole: WorkspaceFinanceRole;
  taskEvents?: TaskAuditEvent[];
  onClose: () => void;
  onUpdateTask: (task: Task, extraPatch?: Partial<TaskExtra>) => void;
  onApproveTaskDelivery?: (task: Task) => void;
  onRejectTaskDelivery?: (task: Task, reason: string, promoteToRule: boolean) => void;
  onAnswerTaskDecision?: (
    task: Task,
    answer: string,
    action: "resume" | "takeover",
    meta?: { selectedOption?: string | null; freeText?: string | null },
  ) => void;
  onSendHumanSteer?: (task: Task, instruction: string) => void;
  onReleaseTaskLease?: (task: Task) => void;
  onSubmitHumanDelivery?: (
    task: Task,
    receipt: Omit<TaskDeliveryReceipt, "actorId" | "actorName" | "actorType" | "deliveredAt">,
  ) => void;
  onDeleteTask: (task: Task) => void;
  onSaveAsTemplate: (task: Task) => void;
  onUpdateBill: (bill: Bill, extraPatch?: Partial<BillExtra>) => void;
  onAdvanceReimbursement: (billId: string, nextStatus: ReimbursementStatus, note?: string) => void;
  onDeleteBill: (bill: Bill) => void;
  onUpdateNote: (note: Note) => void;
  onDeleteNote: (note: Note) => void;
  onConvertNoteToTask: (note: Note) => void;
  onConvertNoteToBill: (note: Note) => void;
  onNavigateSelection: (selection: InspectorSelection) => void;
}

const COLUMN_OPTIONS: { id: Exclude<TaskColumn, null>; label: string }[] = [
  { id: "backlog", label: "需求池" },
  { id: "week", label: "待领取" },
  { id: "doing", label: "处理中" },
  { id: "review", label: "待复核" },
  { id: "done", label: "已完成" },
];

const PRIORITY_OPTIONS: { id: TaskPriority; label: string }[] = [
  { id: "high", label: "高" },
  { id: "mid", label: "中" },
  { id: "low", label: "低" },
  { id: null, label: "无" },
];

const RECURRENCE_OPTIONS: { id: TaskRecurrenceFrequency | null; label: string }[] = [
  { id: null, label: "不重复" },
  { id: "daily", label: "每天" },
  { id: "weekly", label: "每周" },
  { id: "monthly", label: "每月" },
];

const ESTIMATE_PRESETS = [1, 2, 4, 8] as const;

const SCOPE_OPTIONS: { id: LedgerScope; label: string }[] = [
  { id: "personal", label: "个人账" },
  { id: "team", label: "团队公账" },
  { id: "project", label: "项目账" },
];

const FLOW_OPTIONS: { id: BillFlowType; label: string }[] = [
  { id: "expense", label: BILL_FLOW_LABELS.expense },
  { id: "income", label: BILL_FLOW_LABELS.income },
  { id: "reimbursement", label: BILL_FLOW_LABELS.reimbursement },
  { id: "transfer", label: BILL_FLOW_LABELS.transfer },
];

const STATUS_ORDER: ReimbursementStatus[] = [
  "none",
  "draft",
  "pending_approval",
  "pending_payout",
  "reimbursed",
  "rejected",
  "reconciled",
];

export function ContextInspector({
  selection,
  tasks,
  notes,
  bills,
  taskExtras,
  billExtras,
  projects,
  members,
  currentMember,
  activeRole,
  taskEvents = [],
  onClose,
  onUpdateTask,
  onApproveTaskDelivery,
  onRejectTaskDelivery,
  onAnswerTaskDecision,
  onSendHumanSteer,
  onReleaseTaskLease,
  onSubmitHumanDelivery,
  onDeleteTask,
  onSaveAsTemplate,
  onUpdateBill,
  onAdvanceReimbursement,
  onDeleteBill,
  onUpdateNote,
  onDeleteNote,
  onConvertNoteToTask,
  onConvertNoteToBill,
  onNavigateSelection,
}: ContextInspectorProps) {
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newTag, setNewTag] = useState("");
  const [depQuery, setDepQuery] = useState("");
  const [depWarning, setDepWarning] = useState("");
  const [commentText, setCommentText] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [promoteRule, setPromoteRule] = useState(true);
  const [decisionReply, setDecisionReply] = useState("");
  const [selectedDecisionOption, setSelectedDecisionOption] = useState<string | null>(null);
  const [historyFoldOpen, setHistoryFoldOpen] = useState(false);
  const [steerText, setSteerText] = useState("");
  const [humanDeliverOpen, setHumanDeliverOpen] = useState(false);
  const [humanDeliverSummary, setHumanDeliverSummary] = useState("");
  const [humanDeliverChanges, setHumanDeliverChanges] = useState("");
  const [humanDeliverCommit, setHumanDeliverCommit] = useState("");

  useEffect(() => {
    setSelectedDecisionOption(null);
    setDecisionReply("");
    setHistoryFoldOpen(false);
    setHumanDeliverChanges("");
  }, [selection?.type, selection?.id]);

  if (!selection) return null;

  if (selection.type === "task") {
    const task = tasks.find((item) => item.id === selection.id);
    if (!task) return null;
    const rawExtra = taskExtras[task.id];
    const extra: TaskExtra = {
      subtasks: rawExtra?.subtasks ?? task.subtasks ?? [],
      blockedByIds: rawExtra?.blockedByIds ?? task.blockedByIds ?? [],
      startDate: rawExtra?.startDate !== undefined ? rawExtra.startDate : (task.startDate ?? null),
      estimateHours: rawExtra?.estimateHours !== undefined ? rawExtra.estimateHours : (task.estimateHours ?? null),
      isMilestone: rawExtra?.isMilestone !== undefined ? rawExtra.isMilestone : Boolean(task.isMilestone),
      recurrence: rawExtra?.recurrence !== undefined ? rawExtra.recurrence : (task.recurrence ?? null),
      comments: rawExtra?.comments ?? task.comments ?? [],
      sourceNoteId: rawExtra?.sourceNoteId !== undefined ? rawExtra.sourceNoteId : (task.sourceNoteId ?? null),
      summary: rawExtra?.summary ?? task.summary ?? "",
    };

    const sourceNote = extra.sourceNoteId ? notes.find((n) => n.id === extra.sourceNoteId) : null;
    const execState = resolveTaskExecutionState(task);
    const showDecisionHero =
      execState === "needs_decision" || Boolean(task.pendingDecision && !task.pendingDecision.answeredAt);
    const showExecutionHero = !showDecisionHero && task.column === "doing" && !task.completed;
    const showReviewHero =
      !showDecisionHero &&
      !showExecutionHero &&
      (task.column === "review" || (task.column === "done" && Boolean(task.deliveryReceipt)));
    const clarificationThread = task.clarificationThread ?? [];
    const settledClarifications = clarificationThread.filter((round) => Boolean(round.humanAnswer));
    const activeClarification = clarificationThread.find((round) => !round.humanAnswer) ?? null;
    const activeDecisionRound =
      task.pendingDecision?.round ?? activeClarification?.round ?? clarificationThread.length + 1;
    const activeDecisionPhase = task.pendingDecision?.phase ?? activeClarification?.phase ?? "preflight";
    const activeCheckpoint =
      task.pendingDecision?.checkpoint ?? activeClarification?.checkpoint ?? getLatestTaskCheckpoint(task);
    const deliveryHistory = task.deliveryHistory ?? [];
    const currentDeliveryRound = task.deliveryReceipt?.round ?? Math.max(1, deliveryHistory.length);
    const hasCollapsibleHistory = !showDecisionHero && (settledClarifications.length > 0 || deliveryHistory.length > 1);
    const historyCount = settledClarifications.length + (deliveryHistory.length > 1 ? deliveryHistory.length : 0);
    const auditForTask = taskEvents
      .filter((ev) => ev.taskId === task.id)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 8);

    // Build normalized graph snapshot for accurate cycle detection & downstream lookup
    const tasksWithDeps = tasks.map((item) => ({
      ...item,
      blockedByIds: taskExtras[item.id]?.blockedByIds ?? item.blockedByIds ?? [],
    }));
    const downstreamTasks = getDependentTasks(tasksWithDeps, task.id);

    const trimmedDepQuery = depQuery.trim().toLowerCase();
    const candidateBlockers = tasks
      .filter((item) => item.id !== task.id && !extra.blockedByIds.includes(item.id))
      .filter((item) => !trimmedDepQuery || item.title.toLowerCase().includes(trimmedDepQuery));

    function handleAddSubtask(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      if (!task) return;
      const trimmed = newSubtaskTitle.trim();
      if (!trimmed) return;
      onUpdateTask(task, {
        subtasks: [...extra.subtasks, { id: `st-${Date.now()}`, title: trimmed, done: false }],
      });
      setNewSubtaskTitle("");
    }

    function handleAddBlocker(candidate: Task) {
      if (!task) return;
      if (wouldCreateDependencyCycle(tasksWithDeps, task.id, candidate.id)) {
        setDepWarning(`无法添加：关联「${candidate.title.slice(0, 14)}」将形成循环依赖`);
        return;
      }
      setDepWarning("");
      onUpdateTask(task, {
        blockedByIds: [...extra.blockedByIds, candidate.id],
      });
      setDepQuery("");
    }

    function handleToggleCollaborator(memberId: string) {
      if (!task) return;
      const exists = task.collaboratorIds.includes(memberId);
      const next = exists ? task.collaboratorIds.filter((id) => id !== memberId) : [...task.collaboratorIds, memberId];
      onUpdateTask({ ...task, collaboratorIds: next });
    }

    function handleEstimateChange(rawValue: string) {
      if (!task) return;
      if (!rawValue.trim()) {
        onUpdateTask({ ...task, estimateHours: null }, { estimateHours: null });
        return;
      }
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0) return;
      const rounded = Math.round(parsed * 10) / 10;
      onUpdateTask({ ...task, estimateHours: rounded }, { estimateHours: rounded });
    }

    function handleAddComment(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      if (!task) return;
      const content = commentText.trim();
      if (!content) return;
      const entry: TaskComment = {
        id: `cmt-${Date.now()}`,
        authorId: currentMember.id,
        authorName: currentMember.name,
        content,
        createdAt: new Date().toISOString(),
      };
      const nextComments = [...(extra.comments ?? []), entry];
      onUpdateTask({ ...task, comments: nextComments }, { comments: nextComments });
      setCommentText("");
    }

    return (
      <aside className="ff-inspector" aria-label="任务详情抽屉">
        <div className="ff-inspector-head">
          <span className="ff-inspector-kind">任务详情</span>
          <div className="ff-inspector-head-actions">
            <button
              type="button"
              className="ff-icon-btn-sm"
              aria-label="存为模板"
              title="将当前任务保存至模板库"
              onClick={() => onSaveAsTemplate(task)}
            >
              <BookmarkPlus size={16} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="ff-icon-btn-sm ff-danger-icon"
              aria-label={`删除 ${task.title}`}
              title="删除任务"
              onClick={() => onDeleteTask(task)}
            >
              <Trash2 size={16} strokeWidth={1.5} />
            </button>
            <button type="button" className="ff-icon-btn-sm" aria-label="关闭详情" onClick={onClose}>
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="ff-inspector-body">
          <div className="ff-inspector-field">
            <input
              className="ff-inspector-title-input"
              aria-label="编辑任务标题"
              value={task.title}
              onChange={(event) => onUpdateTask({ ...task, title: event.target.value })}
            />
          </div>

          {showDecisionHero && task.pendingDecision ? (
            <section className="ff-hero-card is-warning" aria-label="待您拍板卡">
              {settledClarifications.length > 0 ? (
                <div className="ff-clarification-thread" aria-label="前序问答楼层">
                  {settledClarifications.map((item) => (
                    <div key={item.id} className="ff-clarification-item">
                      <div className="ff-clarification-meta">
                        <span>
                          第 {item.round} 轮 · {item.phase === "mid_coding" ? "写码中途" : "探路"}
                        </span>
                        {item.checkpoint?.workBranch ? (
                          <span className="ff-mono">{item.checkpoint.workBranch}</span>
                        ) : null}
                      </div>
                      <p className="ff-clarification-q">问：{item.question}</p>
                      <p className="ff-clarification-a">答：{item.humanAnswer?.combinedReply}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="ff-hero-head">
                <span className="ff-hero-title">
                  {task.pendingDecision.kind === "circuit_breaker" ? (
                    <AlertTriangle size={15} strokeWidth={1.6} />
                  ) : (
                    <HelpCircle size={15} strokeWidth={1.6} />
                  )}
                  <span>
                    {task.pendingDecision.kind === "circuit_breaker"
                      ? "3 轮熔断待拍板"
                      : `第 ${activeDecisionRound} 轮提问 · ${
                          activeDecisionPhase === "mid_coding" ? "写码中途挂起" : "探路澄清"
                        }`}
                  </span>
                </span>
              </div>

              {activeCheckpoint && (activeCheckpoint.workBranch || activeCheckpoint.completedSummary) ? (
                <div className="ff-checkpoint-strip" aria-label="已暂存进度检查点">
                  <span>
                    已暂存进度检查点：
                    {activeCheckpoint.workBranch ? (
                      <span className="ff-mono">{activeCheckpoint.workBranch}</span>
                    ) : null}
                    {activeCheckpoint.workBranch && activeCheckpoint.completedSummary ? " · " : ""}
                    {activeCheckpoint.completedSummary ?? ""}
                  </span>
                </div>
              ) : null}

              <p className="ff-hero-summary">{task.pendingDecision.question}</p>

              {task.pendingDecision.options.length > 0 ? (
                <div className="ff-chip-wrap" role="group" aria-label="快捷拍板选项">
                  {task.pendingDecision.options.map((opt, idx) => {
                    const isSelected = selectedDecisionOption === opt;
                    const isRecommended = idx === task.pendingDecision?.recommendedIndex;
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={isSelected}
                        className={`ff-option-chip ${isSelected ? "is-active" : ""}`}
                        onClick={() => setSelectedDecisionOption((prev) => (prev === opt ? null : opt))}
                      >
                        {opt}
                        {isRecommended && !opt.includes("推荐") ? "（推荐）" : ""}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="ff-hero-input-row">
                <input
                  aria-label="输入拍板答复"
                  className="ff-field-input"
                  value={decisionReply}
                  onChange={(e) => setDecisionReply(e.target.value)}
                  placeholder="自由补充或直接打字回复…"
                />
                <button
                  type="button"
                  className="ff-btn-primary ff-btn-xs"
                  onClick={() => {
                    const fallbackOption =
                      !selectedDecisionOption && !decisionReply.trim()
                        ? (task.pendingDecision?.options[task.pendingDecision?.recommendedIndex ?? 0] ??
                          task.pendingDecision?.options[0] ??
                          null)
                        : selectedDecisionOption;
                    const freeText = decisionReply.trim() || null;
                    const combined = composeClarificationReply(fallbackOption, freeText, "已确认，继续执行");
                    onAnswerTaskDecision?.(task, combined, "resume", {
                      selectedOption: fallbackOption,
                      freeText,
                    });
                    setSelectedDecisionOption(null);
                    setDecisionReply("");
                  }}
                >
                  回复并唤醒续跑
                </button>
                <button
                  type="button"
                  className="ff-btn-secondary ff-btn-xs"
                  onClick={() => {
                    const freeText = decisionReply.trim() || null;
                    onAnswerTaskDecision?.(task, freeText || "转由真人接手处理", "takeover", {
                      selectedOption: null,
                      freeText,
                    });
                    setSelectedDecisionOption(null);
                    setDecisionReply("");
                  }}
                >
                  <UserCheck size={13} strokeWidth={1.5} />
                  <span>转交真人</span>
                </button>
              </div>
            </section>
          ) : null}

          {showReviewHero ? (
            <section className="ff-hero-card is-review" aria-label="交付反馈单">
              <div className="ff-hero-head">
                <span className="ff-hero-title">
                  <CheckCircle2 size={15} strokeWidth={1.6} />
                  <span>交付反馈单（第 {currentDeliveryRound} 版）</span>
                </span>
                {task.deliveryReceipt?.verifyExitCode === 0 ? (
                  <span className="ff-tag-pill is-positive ff-mono">门禁 Exit 0</span>
                ) : task.deliveryReceipt?.verifyExitCode !== undefined &&
                  task.deliveryReceipt?.verifyExitCode !== null ? (
                  <span className="ff-tag-pill is-warning ff-mono">Exit {task.deliveryReceipt.verifyExitCode}</span>
                ) : null}
              </div>

              {task.deliveryReceipt ? (
                <>
                  {task.deliveryReceipt.changesSinceLastReject ? (
                    <div className="ff-delivery-delta-strip" aria-label="本轮增量修改">
                      <span>本轮增量修改：{task.deliveryReceipt.changesSinceLastReject}</span>
                    </div>
                  ) : null}
                  <p className="ff-hero-summary">{task.deliveryReceipt.summary}</p>
                  <div className="ff-hero-meta ff-mono">
                    <span>
                      执行：{task.deliveryReceipt.actorName}
                      {task.deliveryReceipt.durationSec
                        ? ` · ${Math.max(1, Math.round(task.deliveryReceipt.durationSec / 60))}m`
                        : ""}
                    </span>
                    {task.deliveryReceipt.commitSha ? (
                      <span className="ff-hero-commit">
                        <GitCommitHorizontal size={12} strokeWidth={1.5} />
                        {task.deliveryReceipt.commitSha.slice(0, 7)}
                      </span>
                    ) : null}
                    {task.deliveryReceipt.branch ? <span>{task.deliveryReceipt.branch}</span> : null}
                  </div>
                  {task.deliveryReceipt.reviewerVerdict ? (
                    <div className="ff-hero-reviewer">
                      <ShieldCheck size={13} strokeWidth={1.5} />
                      <span>
                        异构审查 ({task.deliveryReceipt.reviewerModelId ?? "cross_review"}):{" "}
                        {task.deliveryReceipt.reviewerVerdict === "approved" ? "通过" : "建议修改"}
                        {task.deliveryReceipt.reviewerNotes ? ` · ${task.deliveryReceipt.reviewerNotes}` : ""}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="ff-muted-text">任务已进入待复核列，可直接验收通过或打回修改。</p>
              )}

              {task.column === "review" ? (
                <div className="ff-hero-actions">
                  <button
                    type="button"
                    className="ff-btn-primary ff-btn-xs"
                    onClick={() => onApproveTaskDelivery?.(task)}
                  >
                    <Check size={13} strokeWidth={1.7} />
                    <span>验收通过</span>
                  </button>
                  <button
                    type="button"
                    className="ff-btn-secondary ff-btn-xs"
                    onClick={() => setRejectOpen((prev) => !prev)}
                  >
                    <CornerUpLeft size={13} strokeWidth={1.5} />
                    <span>打回修改</span>
                  </button>
                </div>
              ) : null}

              {rejectOpen && task.column === "review" ? (
                <form
                  className="ff-reject-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!rejectReason.trim()) return;
                    onRejectTaskDelivery?.(task, rejectReason.trim(), promoteRule);
                    setRejectReason("");
                    setRejectOpen(false);
                  }}
                >
                  <textarea
                    aria-label="打回修改意见"
                    className="ff-field-textarea"
                    rows={2}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="填写打回意见（下次派单将自动升档模型并注入此意见）…"
                    autoFocus
                  />
                  <div className="ff-reject-foot">
                    <label className="ff-checkbox-row">
                      <input type="checkbox" checked={promoteRule} onChange={(e) => setPromoteRule(e.target.checked)} />
                      <span>沉淀为该项目长期规范</span>
                    </label>
                    <button type="submit" disabled={!rejectReason.trim()} className="ff-btn-primary ff-btn-xs">
                      确认打回
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : null}

          {showExecutionHero ? (
            <section className="ff-hero-card is-running" aria-label="执行脉搏与中途叮嘱">
              <div className="ff-hero-head">
                <span className="ff-hero-title">
                  <Bot size={15} strokeWidth={1.6} />
                  <span>执行中{task.claimLease?.assignedModelId ? ` · ${task.claimLease.assignedModelId}` : ""}</span>
                </span>
                {task.claimLease ? (
                  <button type="button" className="ff-text-link" onClick={() => onReleaseTaskLease?.(task)}>
                    强制收回锁
                  </button>
                ) : null}
              </div>

              <div className="ff-pulse-strip" aria-label="五段式进度脉冲">
                {PROGRESS_PULSE_STAGES.map((st) => {
                  const currentStage = task.progressPulse?.stage ?? 1;
                  const active = st.stage <= currentStage;
                  return (
                    <span key={st.stage} className={`ff-pulse-step ${active ? "is-done" : ""}`}>
                      {st.stage}.{st.label}
                    </span>
                  );
                })}
              </div>

              {task.preflightPlan ? <p className="ff-hero-plan">30s 探路方案：{task.preflightPlan.summary}</p> : null}

              {task.pendingHumanSteer ? (
                <p className="ff-hero-steer-status">
                  已发中途叮嘱：{task.pendingHumanSteer.instruction}（
                  {task.pendingHumanSteer.deliveredAt ? "已随心跳送达" : "等待下次心跳捎带"}）
                </p>
              ) : null}

              <form
                className="ff-hero-input-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!steerText.trim()) return;
                  onSendHumanSteer?.(task, steerText.trim());
                  setSteerText("");
                }}
              >
                <input
                  aria-label="发送中途叮嘱"
                  className="ff-field-input"
                  value={steerText}
                  onChange={(e) => setSteerText(e.target.value)}
                  placeholder="发送中途叮嘱（随下次心跳实时捎带，不打断执行）…"
                />
                <button type="submit" disabled={!steerText.trim()} className="ff-btn-secondary ff-btn-xs">
                  叮嘱
                </button>
              </form>

              <div className="ff-hero-actions">
                <button type="button" className="ff-text-link" onClick={() => setHumanDeliverOpen((prev) => !prev)}>
                  {humanDeliverOpen ? "收起交付表单" : "人工提交交付单并送审 →"}
                </button>
              </div>

              {humanDeliverOpen ? (
                <form
                  className="ff-reject-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!humanDeliverSummary.trim()) return;
                    onSubmitHumanDelivery?.(task, {
                      summary: humanDeliverSummary.trim(),
                      changesSinceLastReject: humanDeliverChanges.trim() || null,
                      commitSha: humanDeliverCommit.trim() || null,
                      verifyExitCode: 0,
                      reviewerVerdict: "skipped",
                    });
                    setHumanDeliverSummary("");
                    setHumanDeliverChanges("");
                    setHumanDeliverCommit("");
                    setHumanDeliverOpen(false);
                  }}
                >
                  <input
                    aria-label="人工交付摘要"
                    className="ff-field-input"
                    value={humanDeliverSummary}
                    onChange={(e) => setHumanDeliverSummary(e.target.value)}
                    placeholder="填写本次完成摘要…"
                  />
                  {task.lastFeedback || deliveryHistory.length > 0 ? (
                    <input
                      aria-label="本轮增量修改说明"
                      className="ff-field-input"
                      value={humanDeliverChanges}
                      onChange={(e) => setHumanDeliverChanges(e.target.value)}
                      placeholder="本轮针对打回批注的增量修改说明（选填）…"
                    />
                  ) : null}
                  <div className="ff-hero-input-row">
                    <input
                      aria-label="提交 Commit SHA"
                      className="ff-field-input ff-mono"
                      value={humanDeliverCommit}
                      onChange={(e) => setHumanDeliverCommit(e.target.value)}
                      placeholder="Commit SHA（选填）"
                    />
                    <button type="submit" disabled={!humanDeliverSummary.trim()} className="ff-btn-primary ff-btn-xs">
                      提交待复核
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : null}

          {hasCollapsibleHistory ? (
            <section className="ff-history-fold" aria-label="前序问答与历史交付记录">
              <button
                type="button"
                className="ff-history-fold-toggle"
                aria-expanded={historyFoldOpen}
                onClick={() => setHistoryFoldOpen((prev) => !prev)}
              >
                {historyFoldOpen ? (
                  <ChevronDown size={14} strokeWidth={1.5} />
                ) : (
                  <ChevronRight size={14} strokeWidth={1.5} />
                )}
                <span>查看前序问答与历史交付记录（{historyCount} 轮）</span>
              </button>
              {historyFoldOpen ? (
                <div className="ff-history-fold-body">
                  {settledClarifications.length > 0 ? (
                    <div className="ff-clarification-thread">
                      {settledClarifications.map((item) => (
                        <div key={item.id} className="ff-clarification-item">
                          <div className="ff-clarification-meta">
                            <span>
                              第 {item.round} 轮问答 · {item.phase === "mid_coding" ? "写码中途" : "探路"}
                            </span>
                            {item.checkpoint?.workBranch ? (
                              <span className="ff-mono">{item.checkpoint.workBranch}</span>
                            ) : null}
                          </div>
                          <p className="ff-clarification-q">问：{item.question}</p>
                          <p className="ff-clarification-a">答：{item.humanAnswer?.combinedReply}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {deliveryHistory.length > 1 ? (
                    <div className="ff-clarification-thread">
                      {deliveryHistory.map((rcpt, idx) => (
                        <div key={rcpt.id ?? `rcpt-${idx}`} className="ff-clarification-item">
                          <div className="ff-clarification-meta">
                            <span>
                              第 {rcpt.round ?? idx + 1} 版交付 · {rcpt.actorName}
                            </span>
                            {rcpt.commitSha ? <span className="ff-mono">{rcpt.commitSha.slice(0, 7)}</span> : null}
                          </div>
                          <p className="ff-clarification-q">{rcpt.summary}</p>
                          {rcpt.changesSinceLastReject ? (
                            <p className="ff-clarification-a">增量修改：{rcpt.changesSinceLastReject}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {sourceNote ? (
            <div className="ff-inspector-section">
              <span className="ff-inspector-label">流转溯源</span>
              <button
                type="button"
                className="ff-provenance-link-btn"
                onClick={() => onNavigateSelection({ type: "note", id: sourceNote.id })}
              >
                <span className="ff-flow-connector" aria-hidden="true" />
                <span>闪念</span>
                <ArrowRight size={13} strokeWidth={1.5} />
                <span className="ff-provenance-target-name">{sourceNote.content}</span>
              </button>
            </div>
          ) : null}

          <div className="ff-inspector-core-grid">
            <div className="ff-inspector-section">
              <span className="ff-inspector-label">阶段</span>
              <div className="ff-chip-wrap">
                {COLUMN_OPTIONS.map((option) => {
                  const active = (task.column ?? "backlog") === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`ff-option-chip ${active ? "is-active" : ""}`}
                      onClick={() => onUpdateTask({ ...task, column: option.id, completed: option.id === "done" })}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ff-inspector-grid-2">
              <div className="ff-inspector-section">
                <span className="ff-inspector-label">截止日</span>
                <DatePickerPopover
                  value={task.dueDate}
                  label="截止日期"
                  placeholder="未设截止"
                  dialogLabel="选择截止日期"
                  clearLabel="清除截止排期"
                  onChange={(nextDate) => {
                    const nextStart =
                      nextDate && extra.startDate && nextDate < extra.startDate ? nextDate : extra.startDate;
                    onUpdateTask({ ...task, dueDate: nextDate, startDate: nextStart }, { startDate: nextStart });
                  }}
                />
              </div>

              <div className="ff-inspector-section">
                <span className="ff-inspector-label">优先级</span>
                <div className="ff-chip-wrap">
                  {PRIORITY_OPTIONS.map((option) => (
                    <button
                      key={String(option.id)}
                      type="button"
                      className={`ff-option-chip ${task.priority === option.id ? "is-active" : ""}`}
                      onClick={() => onUpdateTask({ ...task, priority: option.id })}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="ff-inspector-section">
              <span className="ff-inspector-label">负责人</span>
              <div className="ff-chip-wrap">
                {members.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    className={`ff-option-chip ${task.assigneeId === member.id ? "is-active" : ""}`}
                    onClick={() => onUpdateTask({ ...task, assigneeId: member.id })}
                  >
                    {member.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="ff-inspector-section">
              <span className="ff-inspector-label">所属项目</span>
              <div className="ff-chip-wrap">
                <button
                  type="button"
                  className={`ff-option-chip ${task.projectId === null ? "is-active" : ""}`}
                  onClick={() => onUpdateTask({ ...task, projectId: null })}
                >
                  无项目
                </button>
                {projects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className={`ff-option-chip ${task.projectId === project.id ? "is-active" : ""}`}
                    onClick={() => onUpdateTask({ ...task, projectId: project.id })}
                  >
                    <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                    <span>{project.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="ff-inspector-section">
            <div className="ff-inspector-label-row">
              <span className="ff-inspector-label">子任务清单</span>
              <span className="ff-mono ff-muted-text">
                {extra.subtasks.filter((s) => s.done).length}/{extra.subtasks.length}
              </span>
            </div>
            <ul className="ff-subtask-list">
              {extra.subtasks.map((sub) => (
                <li key={sub.id} className="ff-subtask-row">
                  <button
                    type="button"
                    className={`ff-check-circle is-sm ${sub.done ? "is-checked" : ""}`}
                    aria-label={`切换子任务 ${sub.title}`}
                    onClick={() =>
                      onUpdateTask(task, {
                        subtasks: extra.subtasks.map((item) =>
                          item.id === sub.id ? { ...item, done: !item.done } : item,
                        ),
                      })
                    }
                  >
                    {sub.done ? <Check size={10} strokeWidth={2} /> : null}
                  </button>
                  <span className={sub.done ? "is-done" : ""}>{sub.title}</span>
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label={`移除子任务 ${sub.title}`}
                    onClick={() =>
                      onUpdateTask(task, {
                        subtasks: extra.subtasks.filter((item) => item.id !== sub.id),
                      })
                    }
                  >
                    <X size={13} strokeWidth={1.5} />
                  </button>
                </li>
              ))}
            </ul>
            <form className="ff-inline-add-form" onSubmit={handleAddSubtask}>
              <input
                className="ff-field-input"
                aria-label="新增子任务"
                value={newSubtaskTitle}
                onChange={(event) => setNewSubtaskTitle(event.target.value)}
                placeholder="添加子任务后回车"
              />
              <button type="submit" className="ff-icon-btn-sm" aria-label="添加子任务">
                <Plus size={16} strokeWidth={1.5} />
              </button>
            </form>
          </div>

          <div className="ff-inspector-section">
            <div className="ff-inspector-label-row">
              <span className="ff-inspector-label">
                <MessageSquare size={12} strokeWidth={1.5} /> 团队简评
              </span>
              <span className="ff-mono ff-muted-text">{(extra.comments ?? []).length}</span>
            </div>

            {(extra.comments ?? []).length === 0 ? (
              <p className="ff-empty-compact">暂无团队简评</p>
            ) : (
              <ul className="ff-comment-list">
                {(extra.comments ?? []).map((comment) => (
                  <li key={comment.id} className="ff-comment-item">
                    <div className="ff-comment-head">
                      <span className="ff-comment-author">{comment.authorName}</span>
                      <span className="ff-comment-time ff-mono">{formatCommentTime(comment.createdAt)}</span>
                    </div>
                    <p className="ff-comment-content">{comment.content}</p>
                  </li>
                ))}
              </ul>
            )}

            <form className="ff-inline-add-form" onSubmit={handleAddComment}>
              <input
                className="ff-field-input"
                aria-label="输入任务评论"
                value={commentText}
                onChange={(event) => setCommentText(event.target.value)}
                placeholder="记录进展或 @队友，回车发送"
              />
              <button type="submit" className="ff-icon-btn-sm" aria-label="发送评论">
                <Send size={14} strokeWidth={1.5} />
              </button>
            </form>
          </div>

          <button
            type="button"
            className="ff-fold-toggle"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((prev) => !prev)}
          >
            {advancedOpen ? <ChevronDown size={14} strokeWidth={1.5} /> : <ChevronRight size={14} strokeWidth={1.5} />}
            <span>更多排期与依赖属性</span>
          </button>

          {advancedOpen ? (
            <div className="ff-inspector-advanced">
              <div className="ff-inspector-grid-2">
                <div className="ff-inspector-section">
                  <span className="ff-inspector-label">开始排期</span>
                  <DatePickerPopover
                    value={extra.startDate}
                    label="开始日期"
                    placeholder="未设开始"
                    dialogLabel="选择开始日期"
                    clearLabel="清除开始排期"
                    align="left"
                    onChange={(nextStart) => {
                      const nextDue = nextStart && task.dueDate && nextStart > task.dueDate ? nextStart : task.dueDate;
                      onUpdateTask({ ...task, startDate: nextStart, dueDate: nextDue }, { startDate: nextStart });
                    }}
                  />
                </div>

                <div className="ff-inspector-section">
                  <span className="ff-inspector-label">里程碑</span>
                  <div className="ff-chip-wrap">
                    <button
                      type="button"
                      className={`ff-option-chip ${extra.isMilestone ? "is-active" : ""}`}
                      aria-pressed={Boolean(extra.isMilestone)}
                      onClick={() => {
                        const next = !extra.isMilestone;
                        onUpdateTask({ ...task, isMilestone: next }, { isMilestone: next });
                      }}
                    >
                      <Flag size={13} strokeWidth={1.5} />
                      <span>{extra.isMilestone ? "关键里程碑" : "标记里程碑"}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="ff-inspector-section">
                <span className="ff-inspector-label">预估工时（小时）</span>
                <div className="ff-estimate-row">
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    className="ff-field-input ff-mono ff-estimate-input"
                    aria-label="预估工时"
                    value={extra.estimateHours ?? ""}
                    placeholder="0"
                    onChange={(event) => handleEstimateChange(event.target.value)}
                  />
                  <div className="ff-chip-wrap">
                    {ESTIMATE_PRESETS.map((hrs) => (
                      <button
                        key={hrs}
                        type="button"
                        className={`ff-option-chip ff-mono ${extra.estimateHours === hrs ? "is-active" : ""}`}
                        onClick={() => onUpdateTask({ ...task, estimateHours: hrs }, { estimateHours: hrs })}
                      >
                        {hrs}h
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ff-inspector-section">
                <span className="ff-inspector-label">
                  <Repeat size={12} strokeWidth={1.5} /> 周期重复
                </span>
                <div className="ff-chip-wrap">
                  {RECURRENCE_OPTIONS.map((option) => {
                    const active = (extra.recurrence?.frequency ?? null) === option.id;
                    return (
                      <button
                        key={String(option.id)}
                        type="button"
                        className={`ff-option-chip ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => {
                          const nextRec = option.id ? { frequency: option.id, interval: 1 } : null;
                          onUpdateTask({ ...task, recurrence: nextRec }, { recurrence: nextRec });
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ff-inspector-section">
                <span className="ff-inspector-label">协作者</span>
                <div className="ff-chip-wrap">
                  {members.map((member) => {
                    const active = task.collaboratorIds.includes(member.id);
                    return (
                      <button
                        key={`collab-${member.id}`}
                        type="button"
                        className={`ff-option-chip ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => handleToggleCollaborator(member.id)}
                      >
                        {active ? <Check size={12} strokeWidth={1.8} /> : null}
                        <span>{member.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ff-inspector-section">
                <span className="ff-inspector-label">前置阻塞依赖</span>
                {extra.blockedByIds.length === 0 ? (
                  <p className="ff-empty-compact">无前置阻塞任务</p>
                ) : (
                  <ul className="ff-dep-list">
                    {extra.blockedByIds.map((depId) => {
                      const blocker = tasks.find((item) => item.id === depId);
                      if (!blocker) return null;
                      return (
                        <li key={depId} className="ff-dep-row">
                          <button
                            type="button"
                            className="ff-dep-jump"
                            onClick={() => onNavigateSelection({ type: "task", id: blocker.id })}
                          >
                            <Link2 size={14} strokeWidth={1.5} />
                            <span className={blocker.completed ? "is-done" : ""}>{blocker.title}</span>
                          </button>
                          <button
                            type="button"
                            className="ff-icon-btn-xs"
                            aria-label={`移除依赖 ${blocker.title}`}
                            onClick={() => {
                              setDepWarning("");
                              onUpdateTask(task, {
                                blockedByIds: extra.blockedByIds.filter((id) => id !== depId),
                              });
                            }}
                          >
                            <X size={13} strokeWidth={1.5} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {depWarning ? (
                  <p className="ff-dep-warning" role="alert">
                    {depWarning}
                  </p>
                ) : null}

                <input
                  className="ff-field-input"
                  aria-label="搜索前置依赖任务"
                  value={depQuery}
                  onChange={(event) => {
                    setDepQuery(event.target.value);
                    setDepWarning("");
                  }}
                  placeholder="搜索任务标题以添加前置阻塞…"
                />

                {candidateBlockers.length > 0 ? (
                  <div className="ff-dep-quick-add">
                    {candidateBlockers.slice(0, trimmedDepQuery ? 5 : 3).map((candidate) => (
                      <button
                        key={candidate.id}
                        type="button"
                        className="ff-option-chip"
                        onClick={() => handleAddBlocker(candidate)}
                      >
                        + {candidate.title.slice(0, 14)}
                        {candidate.title.length > 14 ? "…" : ""}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {downstreamTasks.length > 0 ? (
                <div className="ff-inspector-section">
                  <div className="ff-inspector-label-row">
                    <span className="ff-inspector-label">被此任务阻塞的下游任务</span>
                    <span className="ff-mono ff-muted-text">{downstreamTasks.length}</span>
                  </div>
                  <ul className="ff-dep-list">
                    {downstreamTasks.map((depTask) => (
                      <li key={depTask.id} className="ff-dep-row">
                        <button
                          type="button"
                          className="ff-dep-jump"
                          onClick={() => onNavigateSelection({ type: "task", id: depTask.id })}
                        >
                          <ArrowRight size={13} strokeWidth={1.5} />
                          <span className={depTask.completed ? "is-done" : ""}>{depTask.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="ff-inspector-section">
                <span className="ff-inspector-label">任务说明</span>
                <textarea
                  className="ff-field-textarea"
                  rows={3}
                  aria-label="任务说明"
                  value={extra.summary}
                  onChange={(event) => onUpdateTask(task, { summary: event.target.value })}
                  placeholder="补充背景或验收标准"
                />
              </div>
            </div>
          ) : null}

          {auditForTask.length > 0 ? (
            <div className="ff-inspector-section ff-audit-section" aria-label="流转审计时间线">
              <div className="ff-inspector-label-row">
                <span className="ff-inspector-label">
                  <Clock size={12} strokeWidth={1.5} /> 流转审计时间线
                </span>
                <span className="ff-mono ff-muted-text">{auditForTask.length}</span>
              </div>
              <ul className="ff-audit-list">
                {auditForTask.map((ev) => (
                  <li key={ev.id} className="ff-audit-row">
                    <span className="ff-mono ff-muted-text">{formatCommentTime(ev.occurredAt)}</span>
                    <span className="ff-audit-summary">{ev.summary}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </aside>
    );
  }

  if (selection.type === "bill") {
    const bill = bills.find((item) => item.id === selection.id);
    if (!bill) return null;
    const rawExtra = billExtras[bill.id];
    const canonicalStatus = normalizeReimbursementStatus(rawExtra?.reimbursementStatus ?? bill.reimbursementStatus);
    const flowType = rawExtra?.flowType ?? resolveBillFlowType({ ...bill, reimbursementStatus: canonicalStatus });
    const extra: BillExtra = {
      scope: rawExtra?.scope ?? resolveBillScope(bill),
      flowType,
      account: rawExtra?.account ?? bill.account ?? "对公账户",
      targetAccount: rawExtra?.targetAccount ?? bill.targetAccount ?? "支付宝",
      reimbursementStatus: canonicalStatus,
      invoiceNo: rawExtra?.invoiceNo ?? bill.invoiceNo ?? "",
      receiptNote: rawExtra?.receiptNote ?? bill.receiptNote ?? "",
      payerId: rawExtra?.payerId ?? bill.payerId ?? bill.ownerId,
      approvedBy: rawExtra?.approvedBy ?? bill.approvedBy,
      approvedAt: rawExtra?.approvedAt ?? bill.approvedAt,
      paidAt: rawExtra?.paidAt ?? bill.paidAt,
      reconciledAt: rawExtra?.reconciledAt ?? bill.reconciledAt,
    };
    const mergedBill: Bill = { ...bill, ...extra, reimbursementStatus: canonicalStatus };
    const editable = canEditBill(activeRole, mergedBill, currentMember.id);
    const canApprove = canApproveReimbursement(activeRole);
    const sourceNote = bill.sourceNoteId ? notes.find((n) => n.id === bill.sourceNoteId) : null;
    const actions = getAvailableReimbursementActions(canonicalStatus, activeRole);
    const billDate = resolveBillDate(bill);

    function handleFlowTypeChange(nextFlow: BillFlowType) {
      if (!bill || !editable) return;
      const nextDirection = nextFlow === "income" ? "in" : "out";
      const nextStatus: ReimbursementStatus =
        nextFlow === "reimbursement" && extra.reimbursementStatus === "none"
          ? "pending_approval"
          : extra.reimbursementStatus;
      onUpdateBill(
        {
          ...bill,
          direction: nextDirection,
          flowType: nextFlow,
          type: nextDirection === "in" ? "income" : "expense",
          projectId: nextFlow === "transfer" ? null : bill.projectId,
        },
        {
          flowType: nextFlow,
          reimbursementStatus: nextStatus,
          ...(nextFlow === "transfer" ? { targetAccount: extra.targetAccount || "支付宝" } : {}),
        },
      );
    }

    return (
      <aside className="ff-inspector" aria-label="账单与报销核验抽屉">
        <div className="ff-inspector-head">
          <span className="ff-inspector-kind">账单与报销核验</span>
          <div className="ff-inspector-head-actions">
            {editable ? (
              <button
                type="button"
                className="ff-icon-btn-sm ff-danger-icon"
                aria-label={`删除 ${bill.title}`}
                onClick={() => onDeleteBill(bill)}
              >
                <Trash2 size={16} strokeWidth={1.5} />
              </button>
            ) : null}
            <button type="button" className="ff-icon-btn-sm" aria-label="关闭详情" onClick={onClose}>
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="ff-inspector-body">
          <div className="ff-inspector-amount-banner">
            <span className="ff-inspector-label">{BILL_FLOW_LABELS[flowType]}金额</span>
            <strong
              className={`ff-inspector-figure ff-mono ${
                flowType === "transfer" ? "ff-muted-text" : flowType === "income" ? "ff-ink-positive" : ""
              }`}
            >
              {formatSignedMoney(bill.amount, bill.direction, flowType)}
            </strong>
          </div>

          {!editable ? (
            <p className="ff-empty-compact" role="status">
              当前角色无此单据编辑权限（只读核验模式）
            </p>
          ) : null}

          <div className="ff-inspector-field">
            <input
              className="ff-inspector-title-input"
              aria-label="编辑账单摘要"
              disabled={!editable}
              value={bill.title}
              onChange={(event) => onUpdateBill({ ...bill, title: event.target.value })}
            />
          </div>

          <div className="ff-inspector-section">
            <div className="ff-inspector-two-col">
              <div className="ff-inspector-col-field">
                <span className="ff-inspector-label">金额 (CNY)</span>
                <input
                  className="ff-field-input ff-mono"
                  aria-label="编辑账单金额"
                  inputMode="decimal"
                  disabled={!editable}
                  value={String(bill.amount)}
                  onChange={(event) => {
                    const num = Number(event.target.value);
                    if (Number.isFinite(num) && num > 0) {
                      onUpdateBill({ ...bill, amount: Math.round(num * 100) / 100 });
                    }
                  }}
                />
              </div>
              <div className="ff-inspector-col-field">
                <span className="ff-inspector-label">记账日期</span>
                {editable ? (
                  <DatePickerPopover
                    value={billDate}
                    onChange={(next) => {
                      const nextDate = next ?? DEMO_TODAY;
                      onUpdateBill({ ...bill, date: nextDate, occurredOn: nextDate });
                    }}
                    label="账单记账日期"
                    placeholder="选择日期"
                    dialogLabel="选择账单记账日期"
                    clearLabel="重置为今天"
                    align="right"
                  />
                ) : (
                  <span className="ff-mono ff-muted-text">{billDate}</span>
                )}
              </div>
            </div>
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">流水类型</span>
            <div className="ff-chip-wrap">
              {FLOW_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!editable}
                  className={`ff-option-chip ${flowType === opt.id ? "is-active" : ""}`}
                  onClick={() => handleFlowTypeChange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {sourceNote ? (
            <div className="ff-inspector-section">
              <span className="ff-inspector-label">流转溯源</span>
              <button
                type="button"
                className="ff-provenance-link-btn"
                onClick={() => onNavigateSelection({ type: "note", id: sourceNote.id })}
              >
                <span className="ff-flow-connector" aria-hidden="true" />
                <span>闪念</span>
                <ArrowRight size={13} strokeWidth={1.5} />
                <span className="ff-provenance-target-name">{sourceNote.content}</span>
              </button>
            </div>
          ) : null}

          <div className="ff-inspector-section">
            <div className="ff-inspector-label-row">
              <span className="ff-inspector-label">报销与对账状态</span>
              <span className={`ff-status-cell is-${extra.reimbursementStatus}`}>
                <span className="ff-status-dot" aria-hidden="true" />
                <span>{REIMBURSEMENT_LABELS[extra.reimbursementStatus]}</span>
              </span>
            </div>

            {actions.length > 0 ? (
              <div className="ff-inspector-action-row">
                {actions.map((opt) => (
                  <button
                    key={opt.action}
                    type="button"
                    className={
                      opt.action === "reject" ? "ff-btn-secondary ff-danger-text-btn" : "ff-btn-primary ff-full-btn"
                    }
                    onClick={() => onAdvanceReimbursement(bill.id, opt.nextStatus)}
                  >
                    <span>{opt.label}</span>
                    {opt.action !== "reject" ? (
                      <>
                        <ArrowRight size={14} strokeWidth={1.5} />
                        <span>{REIMBURSEMENT_LABELS[opt.nextStatus]}</span>
                      </>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : null}

            {canApprove ? (
              <div className="ff-chip-wrap">
                {STATUS_ORDER.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={`ff-option-chip ${extra.reimbursementStatus === status ? "is-active" : ""}`}
                    onClick={() => onAdvanceReimbursement(bill.id, status)}
                  >
                    {REIMBURSEMENT_LABELS[status]}
                  </button>
                ))}
              </div>
            ) : null}

            {extra.approvedBy || extra.paidAt || extra.reconciledAt ? (
              <div className="ff-audit-trail ff-mono">
                {extra.approvedBy ? (
                  <span>
                    审批人：{extra.approvedBy}
                    {extra.approvedAt ? ` (${formatCommentTime(extra.approvedAt)})` : ""}
                  </span>
                ) : null}
                {extra.paidAt ? <span>打款时间：{formatCommentTime(extra.paidAt)}</span> : null}
                {extra.reconciledAt ? <span>对账时间：{formatCommentTime(extra.reconciledAt)}</span> : null}
              </div>
            ) : null}
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">{flowType === "transfer" ? "转出账户" : "支付账户"}</span>
            <div className="ff-chip-wrap">
              {PAYMENT_ACCOUNTS.map((acc) => (
                <button
                  key={acc}
                  type="button"
                  disabled={!editable}
                  className={`ff-option-chip ${extra.account === acc ? "is-active" : ""}`}
                  onClick={() => onUpdateBill({ ...bill, account: acc }, { account: acc })}
                >
                  {acc}
                </button>
              ))}
            </div>
          </div>

          {flowType === "transfer" ? (
            <div className="ff-inspector-section">
              <span className="ff-inspector-label">转入账户</span>
              <div className="ff-chip-wrap">
                {PAYMENT_ACCOUNTS.map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    disabled={!editable}
                    className={`ff-option-chip ${extra.targetAccount === acc ? "is-active" : ""}`}
                    onClick={() => onUpdateBill({ ...bill, targetAccount: acc }, { targetAccount: acc })}
                  >
                    {acc}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">分类科目</span>
            <div className="ff-chip-wrap">
              {BILL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  disabled={!editable}
                  className={`ff-option-chip ${bill.category === cat ? "is-active" : ""}`}
                  onClick={() => onUpdateBill({ ...bill, category: cat })}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">所属账本</span>
            <div className="ff-chip-wrap">
              {SCOPE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={!editable}
                  className={`ff-option-chip ${extra.scope === option.id ? "is-active" : ""}`}
                  onClick={() => onUpdateBill({ ...bill, scope: option.id }, { scope: option.id })}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">经手成员</span>
            <div className="ff-chip-wrap">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  disabled={!editable}
                  className={`ff-option-chip ${extra.payerId === member.id ? "is-active" : ""}`}
                  onClick={() =>
                    onUpdateBill({ ...bill, ownerId: member.id, payerId: member.id }, { payerId: member.id })
                  }
                >
                  {member.name}
                </button>
              ))}
            </div>
          </div>

          {flowType !== "transfer" ? (
            <div className="ff-inspector-section">
              <span className="ff-inspector-label">归属项目</span>
              <div className="ff-chip-wrap">
                <button
                  type="button"
                  disabled={!editable}
                  className={`ff-option-chip ${bill.projectId === null ? "is-active" : ""}`}
                  onClick={() => onUpdateBill({ ...bill, projectId: null })}
                >
                  公用项
                </button>
                {projects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    disabled={!editable}
                    className={`ff-option-chip ${bill.projectId === project.id ? "is-active" : ""}`}
                    onClick={() => onUpdateBill({ ...bill, projectId: project.id })}
                  >
                    <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                    <span>{project.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">发票号 / 单据号</span>
            <input
              className="ff-field-input ff-mono"
              aria-label="编辑发票号"
              disabled={!editable}
              value={extra.invoiceNo ?? ""}
              onChange={(event) =>
                onUpdateBill({ ...bill, invoiceNo: event.target.value }, { invoiceNo: event.target.value })
              }
              placeholder="例如 FP-20261128-01"
            />
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">发票与凭证备注</span>
            <textarea
              className="ff-field-textarea"
              rows={3}
              aria-label="凭证备注"
              disabled={!editable}
              value={extra.receiptNote}
              onChange={(event) =>
                onUpdateBill({ ...bill, receiptNote: event.target.value }, { receiptNote: event.target.value })
              }
              placeholder="记录电子发票编号、抬头或驳回说明"
            />
          </div>
        </div>
      </aside>
    );
  }

  const note = notes.find((item) => item.id === selection.id);
  if (!note) return null;

  function handleAddTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!note) return;
    const clean = newTag.replace(/^#/, "").trim();
    if (!clean || note.tags.includes(clean)) return;
    onUpdateNote({ ...note, tags: [...note.tags, clean] });
    setNewTag("");
  }

  return (
    <aside className="ff-inspector" aria-label="闪念详情抽屉">
      <div className="ff-inspector-head">
        <span className="ff-inspector-kind">闪念详情</span>
        <div className="ff-inspector-head-actions">
          <button
            type="button"
            className={`ff-icon-btn-sm ${note.pinned ? "is-pinned" : ""}`}
            aria-label={note.pinned ? "取消置顶" : "置顶闪念"}
            onClick={() => onUpdateNote({ ...note, pinned: !note.pinned })}
          >
            <Pin size={16} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className="ff-icon-btn-sm ff-danger-icon"
            aria-label="删除闪念"
            onClick={() => onDeleteNote(note)}
          >
            <Trash2 size={16} strokeWidth={1.5} />
          </button>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭详情" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div className="ff-inspector-body">
        <div className="ff-inspector-section">
          <span className="ff-inspector-label">内容</span>
          <textarea
            className="ff-field-textarea"
            rows={5}
            aria-label="编辑闪念内容"
            value={note.content}
            onChange={(event) => onUpdateNote({ ...note, content: event.target.value })}
          />
        </div>

        <div className="ff-inspector-section">
          <span className="ff-inspector-label">流转操作</span>
          <div className="ff-sync-btn-row">
            <button type="button" className="ff-btn-secondary" onClick={() => onConvertNoteToTask(note)}>
              <CheckSquare size={15} strokeWidth={1.5} />
              <span>转为待办</span>
            </button>
            <button type="button" className="ff-btn-secondary" onClick={() => onConvertNoteToBill(note)}>
              <Wallet size={15} strokeWidth={1.5} />
              <span>转为账单</span>
            </button>
          </div>
        </div>

        {note.convertedTo.length > 0 ? (
          <div className="ff-inspector-section">
            <span className="ff-inspector-label">已流转对象</span>
            <div className="ff-provenance-links">
              {note.convertedTo.map((item) => {
                const title =
                  item.type === "task"
                    ? (tasks.find((t) => t.id === item.id)?.title ?? "任务")
                    : (bills.find((b) => b.id === item.id)?.title ?? "账单");
                return (
                  <button
                    key={`${item.type}-${item.id}`}
                    type="button"
                    className="ff-provenance-link-btn"
                    onClick={() => onNavigateSelection({ type: item.type, id: item.id })}
                  >
                    <span className="ff-flow-connector" aria-hidden="true" />
                    <span>{item.type === "task" ? "任务" : "账单"}</span>
                    <ArrowRight size={13} strokeWidth={1.5} />
                    <span className="ff-provenance-target-name">{title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="ff-inspector-section">
          <span className="ff-inspector-label">标签</span>
          <div className="ff-chip-wrap">
            {note.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="ff-option-chip"
                onClick={() => onUpdateNote({ ...note, tags: note.tags.filter((t) => t !== tag) })}
              >
                #{tag} ×
              </button>
            ))}
          </div>
          <form className="ff-inline-add-form" onSubmit={handleAddTag}>
            <input
              className="ff-field-input"
              aria-label="添加闪念标签"
              value={newTag}
              onChange={(event) => setNewTag(event.target.value)}
              placeholder="新增标签后回车"
            />
            <button type="submit" className="ff-icon-btn-sm" aria-label="添加标签">
              <Plus size={16} strokeWidth={1.5} />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
