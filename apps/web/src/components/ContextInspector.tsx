import type { Bill, Note, Task, TaskColumn, TaskPriority } from "@fastflow/domain";
import { ArrowRight, Check, CheckSquare, Link2, Pin, Plus, Trash2, Wallet, X } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  REIMBURSEMENT_LABELS,
  REIMBURSEMENT_NEXT,
  type BillExtra,
  type InspectorSelection,
  type LedgerScope,
  type ReimbursementStatus,
  type TaskExtra,
  type TeamMember,
  type WorkspaceProject,
} from "../types/workspace";
import { formatSignedMoney } from "../utils/format";

interface ContextInspectorProps {
  selection: InspectorSelection;
  tasks: Task[];
  notes: Note[];
  bills: Bill[];
  taskExtras: Record<string, TaskExtra>;
  billExtras: Record<string, BillExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  onClose: () => void;
  onUpdateTask: (task: Task, extraPatch?: Partial<TaskExtra>) => void;
  onDeleteTask: (task: Task) => void;
  onUpdateBill: (bill: Bill, extraPatch?: Partial<BillExtra>) => void;
  onDeleteBill: (bill: Bill) => void;
  onUpdateNote: (note: Note) => void;
  onDeleteNote: (note: Note) => void;
  onConvertNoteToTask: (note: Note) => void;
  onConvertNoteToBill: (note: Note) => void;
  onNavigateSelection: (selection: InspectorSelection) => void;
}

const COLUMN_OPTIONS: { id: Exclude<TaskColumn, null>; label: string }[] = [
  { id: "backlog", label: "待排期" },
  { id: "week", label: "本周待办" },
  { id: "doing", label: "进行中" },
  { id: "review", label: "待验收" },
  { id: "done", label: "已完成" },
];

const PRIORITY_OPTIONS: { id: TaskPriority; label: string }[] = [
  { id: "high", label: "高" },
  { id: "mid", label: "中" },
  { id: "low", label: "低" },
  { id: null, label: "无" },
];

const SCOPE_OPTIONS: { id: LedgerScope; label: string }[] = [
  { id: "personal", label: "个人账" },
  { id: "team", label: "团队公账" },
  { id: "project", label: "项目账" },
];

const STATUS_ORDER: ReimbursementStatus[] = ["none", "pending", "approving", "payout", "reimbursed", "reconciled"];

export function ContextInspector({
  selection,
  tasks,
  notes,
  bills,
  taskExtras,
  billExtras,
  projects,
  members,
  onClose,
  onUpdateTask,
  onDeleteTask,
  onUpdateBill,
  onDeleteBill,
  onUpdateNote,
  onDeleteNote,
  onConvertNoteToTask,
  onConvertNoteToBill,
  onNavigateSelection,
}: ContextInspectorProps) {
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newTag, setNewTag] = useState("");

  if (!selection) return null;

  if (selection.type === "task") {
    const task = tasks.find((item) => item.id === selection.id);
    if (!task) return null;
    const extra: TaskExtra = taskExtras[task.id] ?? {
      subtasks: [],
      blockedByIds: [],
      startDate: null,
      sourceNoteId: null,
      summary: "",
    };
    const sourceNote = extra.sourceNoteId ? notes.find((n) => n.id === extra.sourceNoteId) : null;
    const availableBlockers = tasks.filter((item) => item.id !== task.id && !extra.blockedByIds.includes(item.id));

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

    return (
      <aside className="ff-inspector" aria-label="任务详情抽屉">
        <div className="ff-inspector-head">
          <span className="ff-inspector-kind">任务详情</span>
          <div className="ff-inspector-head-actions">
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
            <span className="ff-inspector-label">阶段状态</span>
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

            <div className="ff-inspector-section">
              <span className="ff-inspector-label">截止排期</span>
              <input
                type="date"
                className="ff-field-input ff-mono"
                aria-label="截止日期"
                value={task.dueDate ?? ""}
                onChange={(event) => onUpdateTask({ ...task, dueDate: event.target.value || null })}
              />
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
                        onClick={() =>
                          onUpdateTask(task, {
                            blockedByIds: extra.blockedByIds.filter((id) => id !== depId),
                          })
                        }
                      >
                        <X size={13} strokeWidth={1.5} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {availableBlockers.length > 0 ? (
              <div className="ff-dep-quick-add">
                {availableBlockers.slice(0, 2).map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    className="ff-option-chip"
                    onClick={() =>
                      onUpdateTask(task, {
                        blockedByIds: [...extra.blockedByIds, candidate.id],
                      })
                    }
                  >
                    + 关联「{candidate.title.slice(0, 10)}…」
                  </button>
                ))}
              </div>
            ) : null}
          </div>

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
      </aside>
    );
  }

  if (selection.type === "bill") {
    const bill = bills.find((item) => item.id === selection.id);
    if (!bill) return null;
    const extra: BillExtra = billExtras[bill.id] ?? {
      scope: bill.projectId ? "project" : "team",
      reimbursementStatus: "none",
      receiptNote: "",
      payerId: bill.ownerId,
    };
    const sourceNote = bill.sourceNoteId ? notes.find((n) => n.id === bill.sourceNoteId) : null;
    const nextTransition = REIMBURSEMENT_NEXT[extra.reimbursementStatus];

    return (
      <aside className="ff-inspector" aria-label="账单与报销核验抽屉">
        <div className="ff-inspector-head">
          <span className="ff-inspector-kind">账单与报销核验</span>
          <div className="ff-inspector-head-actions">
            <button
              type="button"
              className="ff-icon-btn-sm ff-danger-icon"
              aria-label={`删除 ${bill.title}`}
              onClick={() => onDeleteBill(bill)}
            >
              <Trash2 size={16} strokeWidth={1.5} />
            </button>
            <button type="button" className="ff-icon-btn-sm" aria-label="关闭详情" onClick={onClose}>
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="ff-inspector-body">
          <div className="ff-inspector-amount-banner">
            <span className="ff-inspector-label">{bill.direction === "in" ? "入账金额" : "支出金额"}</span>
            <strong className={`ff-inspector-figure ff-mono ${bill.direction === "in" ? "ff-ink-positive" : ""}`}>
              {formatSignedMoney(bill.amount, bill.direction)}
            </strong>
          </div>

          <div className="ff-inspector-field">
            <input
              className="ff-inspector-title-input"
              aria-label="编辑账单摘要"
              value={bill.title}
              onChange={(event) => onUpdateBill({ ...bill, title: event.target.value })}
            />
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

            {nextTransition ? (
              <button
                type="button"
                className="ff-btn-primary ff-full-btn"
                onClick={() => onUpdateBill(bill, { reimbursementStatus: nextTransition.next })}
              >
                <span>{nextTransition.action}</span>
                <ArrowRight size={15} strokeWidth={1.5} />
                <span>{REIMBURSEMENT_LABELS[nextTransition.next]}</span>
              </button>
            ) : null}

            <div className="ff-chip-wrap">
              {STATUS_ORDER.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`ff-option-chip ${extra.reimbursementStatus === status ? "is-active" : ""}`}
                  onClick={() => onUpdateBill(bill, { reimbursementStatus: status })}
                >
                  {REIMBURSEMENT_LABELS[status]}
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
                  className={`ff-option-chip ${extra.scope === option.id ? "is-active" : ""}`}
                  onClick={() => onUpdateBill(bill, { scope: option.id })}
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
                  className={`ff-option-chip ${extra.payerId === member.id ? "is-active" : ""}`}
                  onClick={() => onUpdateBill({ ...bill, ownerId: member.id }, { payerId: member.id })}
                >
                  {member.name}
                </button>
              ))}
            </div>
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">归属项目</span>
            <div className="ff-chip-wrap">
              <button
                type="button"
                className={`ff-option-chip ${bill.projectId === null ? "is-active" : ""}`}
                onClick={() => onUpdateBill({ ...bill, projectId: null })}
              >
                公用项
              </button>
              {projects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  className={`ff-option-chip ${bill.projectId === project.id ? "is-active" : ""}`}
                  onClick={() => onUpdateBill({ ...bill, projectId: project.id })}
                >
                  <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                  <span>{project.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="ff-inspector-section">
            <span className="ff-inspector-label">发票与凭证备注</span>
            <textarea
              className="ff-field-textarea"
              rows={3}
              aria-label="凭证备注"
              value={extra.receiptNote}
              onChange={(event) => onUpdateBill(bill, { receiptNote: event.target.value })}
              placeholder="记录电子发票编号、抬头或对账凭证说明"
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
