import {
  resolveTaskExecutionState,
  shiftDateByDays,
  type Task,
  type TaskColumn,
  type TaskPriority,
} from "@fastflow/domain";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  HelpCircle,
  Link2,
  ListChecks,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Plus,
  Send,
  UserCheck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, PointerEvent as ReactPointerEvent } from "react";
import { BOARD_COLUMNS } from "../types/workspace";
import type { KanbanDisplayMode, TaskExtra, TeamMember, WipLimits, WorkspaceProject } from "../types/workspace";
import { DEMO_TODAY, formatDueBadge } from "../utils/format";

export interface KanbanTaskPatch {
  projectId?: string | null;
  assigneeId?: string;
  priority?: TaskPriority;
}

interface KanbanViewProps {
  tasks: Task[];
  taskExtras: Record<string, TaskExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  currentMember: TeamMember;
  wipLimits: WipLimits;
  displayMode: KanbanDisplayMode;
  memberFilter: string;
  selectedProjectFilter: string | null;
  backlogOpen: boolean;
  decisionTrayOpen?: boolean;
  selectedTaskId: string | null;
  onCloseBacklog: () => void;
  onCloseDecisionTray?: () => void;
  onSelectTask: (taskId: string) => void;
  onMoveTask: (
    taskId: string,
    column: Exclude<TaskColumn, null>,
    beforeTaskId?: string | null,
    patch?: KanbanTaskPatch,
  ) => void;
  onAssignTask: (taskId: string, assigneeId: string, moveToWeek?: boolean) => void;
  onRescheduleTask: (taskId: string, nextStartDate: string | null, nextDueDate: string | null) => void;
  onQuickComment: (taskId: string, content: string) => void;
  onQuickCreateTask: (
    title: string,
    column: Exclude<TaskColumn, null>,
    patch?: KanbanTaskPatch & { dueDate?: string | null },
  ) => Promise<void>;
  onUpdateWipLimit: (column: Exclude<TaskColumn, null>, limit: number | null) => void;
  onDragHoverMemberChange?: (memberId: string | null) => void;
}

interface PointerDragState {
  taskId: string;
  title: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
}

interface PointerDropHover {
  kind: "column" | "member" | "day";
  column?: Exclude<TaskColumn, null>;
  laneId?: string;
  assigneeId?: string;
  beforeTaskId?: string | null;
  dayDate?: string;
}

const VALID_COLUMNS = new Set<string>(["backlog", "week", "doing", "review", "done"]);
const NEXT_COLUMN: Partial<Record<Exclude<TaskColumn, null>, Exclude<TaskColumn, null>>> = {
  backlog: "week",
  week: "doing",
  doing: "review",
  review: "done",
};
const WEEKDAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

function resolveTaskColumn(task: Task): Exclude<TaskColumn, null> {
  if (task.completed || task.column === "done") return "done";
  if (task.column && VALID_COLUMNS.has(task.column)) return task.column;
  return "week";
}

function getMondayOfWeek(anchorDate: string, weekOffset: number): string {
  const [y, m, d] = anchorDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  return shiftDateByDays(anchorDate, diffToMon + weekOffset * 7);
}

function formatDayHeader(dateStr: string): { short: string; weekday: string; isToday: boolean } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  return {
    short: dateStr.slice(5),
    weekday: WEEKDAY_NAMES[dt.getUTCDay()] ?? "",
    isToday: dateStr === DEMO_TODAY,
  };
}

export function KanbanView({
  tasks,
  taskExtras,
  projects,
  members,
  currentMember,
  wipLimits,
  displayMode,
  memberFilter,
  selectedProjectFilter,
  backlogOpen,
  decisionTrayOpen = false,
  selectedTaskId,
  onCloseBacklog,
  onCloseDecisionTray,
  onSelectTask,
  onMoveTask,
  onAssignTask,
  onRescheduleTask,
  onQuickComment,
  onQuickCreateTask,
  onUpdateWipLimit,
  onDragHoverMemberChange,
}: KanbanViewProps) {
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({});
  const [editingWipCol, setEditingWipCol] = useState<Exclude<TaskColumn, null> | null>(null);
  const [addingTarget, setAddingTarget] = useState<{
    laneId: string;
    column: Exclude<TaskColumn, null>;
    patch?: KanbanTaskPatch & { dueDate?: string | null };
  } | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [backlogInput, setBacklogInput] = useState("");
  const [backlogOnlyUnassigned, setBacklogOnlyUnassigned] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);

  // Drawerless team micro-interaction state
  const [avatarMenuTaskId, setAvatarMenuTaskId] = useState<string | null>(null);
  const [commentTaskId, setCommentTaskId] = useState<string | null>(null);
  const [inlineComment, setInlineComment] = useState("");

  // Pointer Events drag-and-drop state (zero conflict with Tauri native dragDropEnabled: true)
  const [dragState, setDragState] = useState<PointerDragState | null>(null);
  const [dropHover, setDropHover] = useState<PointerDropHover | null>(null);
  const dragRef = useRef<PointerDragState | null>(null);
  const dropHoverRef = useRef<PointerDropHover | null>(null);
  const suppressClickRef = useRef(false);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) => {
        if (selectedProjectFilter && task.projectId !== selectedProjectFilter) return false;
        if (memberFilter !== "all" && task.assigneeId !== memberFilter) return false;
        return true;
      }),
    [tasks, selectedProjectFilter, memberFilter],
  );

  const backlogTasks = useMemo(() => {
    const all = tasks.filter((task) => {
      if (resolveTaskColumn(task) !== "backlog") return false;
      if (selectedProjectFilter && task.projectId !== selectedProjectFilter) return false;
      if (backlogOnlyUnassigned && task.assigneeId && task.assigneeId !== "me") return false;
      return true;
    });
    return all;
  }, [tasks, selectedProjectFilter, backlogOnlyUnassigned]);

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(DEMO_TODAY, weekOffset);
    return Array.from({ length: 7 }, (_, i) => shiftDateByDays(monday, i));
  }, [weekOffset]);

  // Close inline avatar popover on outside click
  useEffect(() => {
    if (!avatarMenuTaskId) return;
    function handleOutside(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".ff-card-avatar-anchor")) {
        setAvatarMenuTaskId(null);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [avatarMenuTaskId]);

  // Global Pointer Events drag loop
  useEffect(() => {
    if (!dragState) return;

    function resolveHitTarget(clientX: number, clientY: number, draggedTaskId: string): PointerDropHover | null {
      const elements = document.elementsFromPoint(clientX, clientY);

      for (const el of elements) {
        const htmlEl = el as HTMLElement;
        const memberId = htmlEl.dataset?.dropMember;
        if (memberId) {
          return { kind: "member", assigneeId: memberId };
        }
      }

      for (const el of elements) {
        const htmlEl = el as HTMLElement;
        const dayDate = htmlEl.dataset?.dropDay;
        if (dayDate) {
          return { kind: "day", dayDate };
        }
      }

      let beforeTaskId: string | null = null;
      for (const el of elements) {
        const htmlEl = el as HTMLElement;
        const hoveredTaskId = htmlEl.dataset?.taskId;
        if (hoveredTaskId && hoveredTaskId !== draggedTaskId) {
          beforeTaskId = hoveredTaskId;
          break;
        }
      }

      for (const el of elements) {
        const htmlEl = el as HTMLElement;
        const col = htmlEl.dataset?.column as Exclude<TaskColumn, null> | undefined;
        if (col && VALID_COLUMNS.has(col)) {
          const laneId = htmlEl.dataset?.laneId ?? "flat";
          const laneMember = htmlEl.dataset?.laneMember;
          return {
            kind: "column",
            column: col,
            laneId,
            assigneeId: laneMember || undefined,
            beforeTaskId,
          };
        }
      }
      return null;
    }

    function handlePointerMove(event: PointerEvent) {
      const current = dragRef.current;
      if (!current) return;
      const dist = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
      const active = current.active || dist > 6;
      const next: PointerDragState = {
        ...current,
        x: event.clientX,
        y: event.clientY,
        active,
      };
      dragRef.current = next;
      setDragState(next);

      if (active) {
        const hit = resolveHitTarget(event.clientX, event.clientY, current.taskId);
        dropHoverRef.current = hit;
        setDropHover(hit);
        onDragHoverMemberChange?.(hit?.kind === "member" ? (hit.assigneeId ?? null) : null);
      }
    }

    function handlePointerUp() {
      const current = dragRef.current;
      const hit = dropHoverRef.current;
      dragRef.current = null;
      dropHoverRef.current = null;
      setDragState(null);
      setDropHover(null);
      onDragHoverMemberChange?.(null);

      if (current?.active) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);

        if (hit?.kind === "member" && hit.assigneeId) {
          onAssignTask(current.taskId, hit.assigneeId, false);
        } else if (hit?.kind === "day" && hit.dayDate) {
          onRescheduleTask(current.taskId, hit.dayDate, hit.dayDate);
        } else if (hit?.kind === "column" && hit.column) {
          const patch: KanbanTaskPatch | undefined = hit.assigneeId ? { assigneeId: hit.assigneeId } : undefined;
          onMoveTask(current.taskId, hit.column, hit.beforeTaskId ?? null, patch);
        }
      }
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [Boolean(dragState), onAssignTask, onDragHoverMemberChange, onMoveTask, onRescheduleTask]);

  function startPointerDrag(event: ReactPointerEvent<HTMLElement>, task: Task) {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, form, .ff-card-avatar-menu")) return;
    const initial: PointerDragState = {
      taskId: task.id,
      title: task.title,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
    dragRef.current = initial;
    setDragState(initial);
  }

  function tasksInColumn(column: Exclude<TaskColumn, null>, memberId?: string): Task[] {
    return visibleTasks.filter((task) => {
      if (resolveTaskColumn(task) !== column) return false;
      if (memberId && task.assigneeId !== memberId) return false;
      return true;
    });
  }

  async function submitQuickCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!addingTarget) return;
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    await onQuickCreateTask(trimmed, addingTarget.column, addingTarget.patch);
    setQuickTitle("");
    setAddingTarget(null);
  }

  async function submitBacklogQuickAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = backlogInput.trim();
    if (!trimmed) return;
    await onQuickCreateTask(
      trimmed,
      "backlog",
      selectedProjectFilter ? { projectId: selectedProjectFilter } : undefined,
    );
    setBacklogInput("");
  }

  function submitInlineComment(event: FormEvent<HTMLFormElement>, taskId: string) {
    event.preventDefault();
    const content = inlineComment.trim();
    if (!content) return;
    onQuickComment(taskId, content);
    setInlineComment("");
    setCommentTaskId(null);
  }

  function renderColumnCountAndWip(columnId: Exclude<TaskColumn, null>, colLabel: string, count: number) {
    const limit = wipLimits[columnId];
    const hasLimit = typeof limit === "number" && limit > 0;
    const exceeded = hasLimit && count > limit;
    const isEditing = editingWipCol === columnId;

    return (
      <div className="ff-wip-anchor">
        {exceeded ? (
          <button
            type="button"
            className="ff-wip-badge ff-mono is-exceeded"
            aria-label={`调整 ${colLabel} WIP 上限`}
            title={`超出在制品上限 ${limit}（点击调整）`}
            onClick={() => setEditingWipCol(isEditing ? null : columnId)}
          >
            {count}/{limit}
          </button>
        ) : (
          <span className="ff-column-count ff-mono">{count}</span>
        )}

        <button
          type="button"
          className="ff-col-more-btn"
          aria-label={`配置 ${colLabel} 上限`}
          title={hasLimit ? `WIP 上限 ${limit}` : "设置 WIP 上限"}
          onClick={() => setEditingWipCol(isEditing ? null : columnId)}
        >
          <MoreHorizontal size={13} strokeWidth={1.5} />
        </button>

        {isEditing ? (
          <div className="ff-wip-popover" role="dialog" aria-label={`设置${colLabel}在制品上限`}>
            <span className="ff-wip-popover-label">WIP 上限</span>
            <div className="ff-wip-stepper">
              <button
                type="button"
                className="ff-icon-btn-xs"
                aria-label={`减少${colLabel}WIP上限`}
                onClick={() => onUpdateWipLimit(columnId, Math.max(1, (limit ?? 3) - 1))}
              >
                <Minus size={12} strokeWidth={1.5} />
              </button>
              <span className="ff-wip-value ff-mono">{hasLimit ? limit : "不限"}</span>
              <button
                type="button"
                className="ff-icon-btn-xs"
                aria-label={`增加${colLabel}WIP上限`}
                onClick={() => onUpdateWipLimit(columnId, (limit ?? 0) + 1)}
              >
                <Plus size={12} strokeWidth={1.5} />
              </button>
            </div>
            <div className="ff-wip-popover-foot">
              {hasLimit ? (
                <button
                  type="button"
                  className="ff-text-link"
                  onClick={() => {
                    onUpdateWipLimit(columnId, null);
                    setEditingWipCol(null);
                  }}
                >
                  取消上限
                </button>
              ) : (
                <button
                  type="button"
                  className="ff-text-link"
                  onClick={() => onUpdateWipLimit(columnId, columnId === "doing" ? 4 : 3)}
                >
                  启用上限
                </button>
              )}
              <button type="button" className="ff-text-link" onClick={() => setEditingWipCol(null)}>
                完成
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  function renderCard(task: Task, laneId: string, column: Exclude<TaskColumn, null>) {
    const extra = taskExtras[task.id];
    const project = task.projectId ? projectMap.get(task.projectId) : null;
    const member = memberMap.get(task.assigneeId) ?? members[0];
    const subtasks = extra?.subtasks ?? task.subtasks ?? [];
    const doneCount = subtasks.filter((item) => item.done).length;
    const blockedByIds = extra?.blockedByIds ?? task.blockedByIds ?? [];
    const blockerCount = blockedByIds.filter((id) => {
      const blocker = taskMap.get(id);
      return blocker && !blocker.completed;
    }).length;
    const comments = extra?.comments ?? task.comments ?? [];
    const latestComment = comments[comments.length - 1];
    const due = formatDueBadge(task.dueDate);
    const isSelected = selectedTaskId === task.id;
    const isDraggingThis = dragState?.active && dragState.taskId === task.id;
    const showLineAbove =
      dropHover?.kind === "column" &&
      dropHover.laneId === laneId &&
      dropHover.column === column &&
      dropHover.beforeTaskId === task.id;
    const nextCol = NEXT_COLUMN[column];
    const hideProjectBadge = Boolean(selectedProjectFilter && task.projectId === selectedProjectFilter);
    const execState = resolveTaskExecutionState(task);
    const isAgentAssignee = member?.actorType === "agent";
    const isNeedsDecision =
      execState === "needs_decision" || Boolean(task.pendingDecision && !task.pendingDecision.answeredAt);
    const isCircuitBreaker = task.pendingDecision?.kind === "circuit_breaker";
    const isGateGreen = column === "review" && task.deliveryReceipt?.verifyExitCode === 0;
    const retryRound = task.retryCount ?? 0;

    return (
      <div key={task.id} className="ff-board-card-slot">
        {showLineAbove ? <div className="ff-drop-line" aria-hidden="true" /> : null}
        <article
          data-task-id={task.id}
          className={`ff-board-card is-compact-2line ${task.priority === "high" ? "is-high-prio" : ""} ${
            isSelected ? "is-selected" : ""
          } ${isDraggingThis ? "is-dragging" : ""}`}
          onPointerDown={(event) => startPointerDrag(event, task)}
          onClick={() => {
            if (suppressClickRef.current) return;
            onSelectTask(task.id);
          }}
        >
          <p className="ff-board-card-title">{task.title}</p>

          <div className="ff-board-card-foot">
            <div className="ff-board-signals">
              {!hideProjectBadge && project ? (
                <span className="ff-board-project">
                  <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                  <span>{project.name}</span>
                </span>
              ) : null}

              {isNeedsDecision ? (
                <span className={`ff-board-meta-item ${isCircuitBreaker ? "is-overdue" : "is-warning"}`}>
                  {isCircuitBreaker ? (
                    <AlertTriangle size={12} strokeWidth={1.6} />
                  ) : (
                    <HelpCircle size={12} strokeWidth={1.6} />
                  )}
                  <span>{isCircuitBreaker ? "3轮熔断" : "待拍板"}</span>
                </span>
              ) : isGateGreen ? (
                <span className="ff-board-meta-item is-positive">
                  <CheckCircle2 size={12} strokeWidth={1.6} />
                  <span>门禁全绿</span>
                </span>
              ) : column === "doing" && task.progressPulse ? (
                <span className="ff-board-pulse-chip" title={task.progressPulse.detail ?? task.progressPulse.label}>
                  <span className="ff-pulse-dots" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((step) => (
                      <span
                        key={step}
                        className={`ff-pulse-dot ${step <= (task.progressPulse?.stage ?? 1) ? "is-filled" : ""}`}
                      />
                    ))}
                  </span>
                  <span>{task.progressPulse.label}</span>
                </span>
              ) : column === "week" && retryRound > 0 ? (
                <span className="ff-board-meta-item is-warning">
                  <CornerUpLeft size={12} strokeWidth={1.6} />
                  <span>打回第{retryRound}轮 · 已升档</span>
                </span>
              ) : due && !task.completed && (due.overdue || due.text === "今天" || due.text === "明天") ? (
                <span className={`ff-board-meta-item ff-mono ${due.overdue ? "is-overdue" : ""}`}>{due.text}</span>
              ) : null}

              {blockerCount > 0 ? (
                <span className="ff-board-meta-item is-warning ff-mono" title={`被 ${blockerCount} 项前置任务阻塞`}>
                  <Link2 size={12} strokeWidth={1.5} />
                  <span>{blockerCount}</span>
                </span>
              ) : null}

              {subtasks.length > 0 && !isNeedsDecision && !(column === "doing" && task.progressPulse) ? (
                <span className="ff-board-meta-item ff-mono" title={`子任务 ${doneCount}/${subtasks.length}`}>
                  <ListChecks size={12} strokeWidth={1.5} />
                  <span>
                    {doneCount}/{subtasks.length}
                  </span>
                </span>
              ) : null}

              {comments.length > 0 ? (
                <span
                  className="ff-board-meta-item ff-mono ff-comment-count-pill"
                  title={
                    latestComment
                      ? `${latestComment.authorName}：${latestComment.content}`
                      : `${comments.length} 条简评`
                  }
                >
                  <MessageSquare size={12} strokeWidth={1.5} />
                  <span>{comments.length}</span>
                </span>
              ) : null}
            </div>

            <div className="ff-board-card-right">
              <div className="ff-card-hover-actions">
                <button
                  type="button"
                  className="ff-card-micro-btn"
                  aria-label={`简评 ${task.title}`}
                  title="原地简评"
                  onClick={(event) => {
                    event.stopPropagation();
                    setCommentTaskId((prev) => (prev === task.id ? null : task.id));
                    setInlineComment("");
                  }}
                >
                  <MessageSquare size={12} strokeWidth={1.5} />
                </button>
                {nextCol ? (
                  <button
                    type="button"
                    className="ff-card-micro-btn"
                    aria-label={`推进 ${task.title} 到下一列`}
                    title="推进到下一列"
                    onClick={(event) => {
                      event.stopPropagation();
                      onMoveTask(task.id, nextCol);
                    }}
                  >
                    <ArrowRight size={12} strokeWidth={1.5} />
                  </button>
                ) : null}
              </div>

              <div className="ff-card-avatar-anchor">
                <button
                  type="button"
                  className={`ff-card-avatar-btn ${isAgentAssignee ? "is-agent" : ""}`}
                  aria-label={`改派 ${task.title} 负责人`}
                  title={`负责人：${member?.name ?? "未指派"}（点击快速换人）`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setAvatarMenuTaskId((prev) => (prev === task.id ? null : task.id));
                  }}
                >
                  {isAgentAssignee ? <Bot size={12} strokeWidth={1.6} /> : (member?.short ?? "我")}
                </button>

                {avatarMenuTaskId === task.id ? (
                  <div
                    className="ff-card-avatar-menu"
                    role="menu"
                    aria-label="快速改派负责人"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {task.assigneeId !== currentMember.id ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="ff-dropdown-item is-claim"
                        onClick={() => {
                          onAssignTask(task.id, currentMember.id, false);
                          setAvatarMenuTaskId(null);
                        }}
                      >
                        <UserCheck size={13} strokeWidth={1.5} />
                        <span>我来接手</span>
                      </button>
                    ) : null}
                    {members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="menuitem"
                        className={`ff-dropdown-item ${task.assigneeId === m.id ? "is-active" : ""}`}
                        onClick={() => {
                          onAssignTask(task.id, m.id, false);
                          setAvatarMenuTaskId(null);
                        }}
                      >
                        <span className="ff-mini-dot-avatar">{m.short}</span>
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {commentTaskId === task.id ? (
            <form
              className="ff-card-inline-comment"
              onClick={(event) => event.stopPropagation()}
              onSubmit={(event) => submitInlineComment(event, task.id)}
            >
              <input
                className="ff-card-comment-input"
                aria-label="输入原地简评"
                value={inlineComment}
                onChange={(event) => setInlineComment(event.target.value)}
                placeholder="说一句进展或 @队友，回车发送…"
                autoFocus
              />
              <button type="submit" className="ff-card-micro-btn" aria-label="发送简评">
                <Send size={12} strokeWidth={1.5} />
              </button>
            </form>
          ) : null}
        </article>
      </div>
    );
  }

  return (
    <section className="ff-view-shell ff-kanban-shell" aria-label="团队看板视图">
      <div className="ff-board-workspace">
        {backlogOpen ? (
          <aside className="ff-backlog-floating-tray" role="dialog" aria-label="待排期一键直派托盘">
            <div className="ff-tray-head">
              <div className="ff-column-title-group">
                <h3>待排期</h3>
                <span className="ff-column-count ff-mono">{backlogTasks.length}</span>
              </div>
              <div className="ff-tray-head-right">
                <button
                  type="button"
                  className={`ff-filter-chip ${backlogOnlyUnassigned ? "is-active" : ""}`}
                  onClick={() => setBacklogOnlyUnassigned((prev) => !prev)}
                >
                  仅未指派
                </button>
                <button type="button" className="ff-icon-btn-xs" aria-label="关闭待排期托盘" onClick={onCloseBacklog}>
                  <X size={15} strokeWidth={1.5} />
                </button>
              </div>
            </div>

            <form className="ff-tray-add-form" onSubmit={(event) => void submitBacklogQuickAdd(event)}>
              <input
                className="ff-field-input"
                aria-label="快速塞入待排期"
                value={backlogInput}
                onChange={(event) => setBacklogInput(event.target.value)}
                placeholder="回车快速塞入待排期…"
              />
            </form>

            <div className="ff-tray-list" data-column="backlog" data-lane-id="backlog">
              {backlogTasks.length === 0 ? (
                <p className="ff-column-empty">暂无待排期任务</p>
              ) : (
                backlogTasks.map((task) => {
                  const project = task.projectId ? projectMap.get(task.projectId) : null;
                  return (
                    <div
                      key={task.id}
                      data-task-id={task.id}
                      data-backlog-task={task.id}
                      className="ff-backlog-item"
                      onPointerDown={(event) => startPointerDrag(event, task)}
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        onSelectTask(task.id);
                      }}
                    >
                      <div className="ff-backlog-item-top">
                        <span className="ff-backlog-item-title">{task.title}</span>
                        {project ? (
                          <span className="ff-board-project">
                            <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                            <span>{project.name}</span>
                          </span>
                        ) : null}
                      </div>

                      <div className="ff-backlog-direct-assign" onClick={(event) => event.stopPropagation()}>
                        <button
                          type="button"
                          className="ff-backlog-to-week-btn"
                          aria-label={`将 ${task.title} 移入本周`}
                          onClick={() => onMoveTask(task.id, "week")}
                        >
                          → 本周
                        </button>
                        <div className="ff-backlog-avatars" role="group" aria-label="一键指派并移入本周">
                          {members.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              className="ff-backlog-avatar-btn"
                              aria-label={`指派给 ${m.name} 并移入本周`}
                              title={`1 键指派给 ${m.name} 并移入本周待办`}
                              onClick={() => onAssignTask(task.id, m.id, true)}
                            >
                              {m.short}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        ) : null}

        {displayMode === "flat" ? (
          <div className="ff-board-columns">
            {BOARD_COLUMNS.map((column) => {
              const colTasks = tasksInColumn(column.id);
              const isDropHere =
                dropHover?.kind === "column" && dropHover.laneId === "flat" && dropHover.column === column.id;
              const isDropEnd = isDropHere && !dropHover?.beforeTaskId;
              return (
                <div
                  key={column.id}
                  data-column={column.id}
                  data-lane-id="flat"
                  className={`ff-board-column ${isDropHere ? "is-drag-over" : ""}`}
                >
                  <div className="ff-column-head">
                    <div className="ff-column-title-group">
                      <h3>{column.label}</h3>
                      {renderColumnCountAndWip(column.id, column.label, colTasks.length)}
                    </div>
                    {column.id !== "done" ? (
                      <button
                        type="button"
                        className="ff-icon-btn-xs"
                        aria-label={`在${column.label}新建任务`}
                        title={`在${column.label}快速新建`}
                        onClick={() => {
                          setAddingTarget(
                            addingTarget?.laneId === "flat" && addingTarget.column === column.id
                              ? null
                              : {
                                  laneId: "flat",
                                  column: column.id,
                                  patch: {
                                    ...(selectedProjectFilter ? { projectId: selectedProjectFilter } : {}),
                                    ...(memberFilter !== "all" ? { assigneeId: memberFilter } : {}),
                                  },
                                },
                          );
                          setQuickTitle("");
                        }}
                      >
                        <Plus size={15} strokeWidth={1.5} />
                      </button>
                    ) : null}
                  </div>

                  <div className="ff-column-body">
                    {addingTarget?.laneId === "flat" && addingTarget.column === column.id ? (
                      <form className="ff-quick-card-form" onSubmit={(event) => void submitQuickCreate(event)}>
                        <input
                          className="ff-field-input"
                          aria-label={`新建${column.label}任务`}
                          value={quickTitle}
                          onChange={(event) => setQuickTitle(event.target.value)}
                          placeholder="输入标题后回车"
                          autoFocus
                        />
                      </form>
                    ) : null}

                    {colTasks.length === 0 &&
                    !(addingTarget?.laneId === "flat" && addingTarget.column === column.id) ? (
                      <p className="ff-column-empty">暂无卡片</p>
                    ) : (
                      colTasks.map((task) => renderCard(task, "flat", column.id))
                    )}

                    {isDropEnd ? <div className="ff-drop-line" aria-hidden="true" /> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {displayMode === "member" ? (
          <div className="ff-swimlane-board" aria-label="按成员分组看板">
            <div className="ff-swimlane-col-headers">
              {BOARD_COLUMNS.map((column) => (
                <div key={column.id} data-col-header={column.id} className="ff-swimlane-col-header">
                  <h3>{column.label}</h3>
                  {renderColumnCountAndWip(column.id, column.label, tasksInColumn(column.id).length)}
                </div>
              ))}
            </div>

            <div className="ff-swimlane-list">
              {members.map((member) => {
                const laneId = `member:${member.id}`;
                const doingCount = tasksInColumn("doing", member.id).length;
                const weekCount = tasksInColumn("week", member.id).length;
                const isCollapsed = Boolean(collapsedLanes[laneId]);
                return (
                  <section key={laneId} data-lane={laneId} className="ff-swimlane is-slim-lane">
                    <div className="ff-swimlane-head is-slim">
                      <button
                        type="button"
                        className="ff-swimlane-toggle"
                        aria-expanded={!isCollapsed}
                        onClick={() => setCollapsedLanes((prev) => ({ ...prev, [laneId]: !prev[laneId] }))}
                      >
                        {isCollapsed ? (
                          <ChevronRight size={14} strokeWidth={1.5} />
                        ) : (
                          <ChevronDown size={14} strokeWidth={1.5} />
                        )}
                        <span className="ff-member-chip is-compact">{member.short}</span>
                        <span className="ff-swimlane-title">{member.name}</span>
                        <span className="ff-swimlane-stat ff-mono">
                          · 进行中 {doingCount} · 本周 {weekCount}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="ff-icon-btn-xs"
                        aria-label={`给 ${member.name} 新建任务`}
                        title={`给 ${member.name} 新建任务`}
                        onClick={() => {
                          setCollapsedLanes((prev) => ({ ...prev, [laneId]: false }));
                          setAddingTarget({ laneId, column: "week", patch: { assigneeId: member.id } });
                          setQuickTitle("");
                        }}
                      >
                        <Plus size={14} strokeWidth={1.5} />
                      </button>
                    </div>

                    {!isCollapsed ? (
                      <div className="ff-swimlane-grid">
                        {BOARD_COLUMNS.map((column) => {
                          const cellTasks = tasksInColumn(column.id, member.id);
                          const isCellHover =
                            dropHover?.kind === "column" &&
                            dropHover.laneId === laneId &&
                            dropHover.column === column.id;
                          const isDropEnd = isCellHover && !dropHover?.beforeTaskId;
                          const isAddingHere = addingTarget?.laneId === laneId && addingTarget.column === column.id;

                          return (
                            <div
                              key={column.id}
                              data-column={column.id}
                              data-lane-id={laneId}
                              data-lane-member={member.id}
                              data-lane-cell={`${laneId}:${column.id}`}
                              className={`ff-swimlane-cell ${isCellHover ? "is-drag-over" : ""}`}
                            >
                              {isAddingHere ? (
                                <form
                                  className="ff-quick-card-form"
                                  onSubmit={(event) => void submitQuickCreate(event)}
                                >
                                  <input
                                    className="ff-field-input"
                                    aria-label={`给${member.name}新建任务`}
                                    value={quickTitle}
                                    onChange={(event) => setQuickTitle(event.target.value)}
                                    placeholder="输入标题后回车"
                                    autoFocus
                                  />
                                </form>
                              ) : null}

                              {cellTasks.map((task) => renderCard(task, laneId, column.id))}
                              {isDropEnd ? <div className="ff-drop-line" aria-hidden="true" /> : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          </div>
        ) : null}

        {displayMode === "week" ? (
          <div className="ff-week-calendar-shell" aria-label="本周 7 天轻量日历排期">
            <div className="ff-week-nav-bar">
              <div className="ff-month-nav">
                <button
                  type="button"
                  className="ff-icon-btn-xs"
                  aria-label="上一周"
                  onClick={() => setWeekOffset((w) => w - 1)}
                >
                  <ChevronLeft size={14} strokeWidth={1.5} />
                </button>
                <button type="button" className="ff-filter-chip" onClick={() => setWeekOffset(0)}>
                  {weekOffset === 0 ? "本周" : weekOffset < 0 ? `${Math.abs(weekOffset)} 周前` : `${weekOffset} 周后`}
                </button>
                <button
                  type="button"
                  className="ff-icon-btn-xs"
                  aria-label="下一周"
                  onClick={() => setWeekOffset((w) => w + 1)}
                >
                  <ChevronRight size={14} strokeWidth={1.5} />
                </button>
              </div>
              <span className="ff-muted-text ff-mono">
                {weekDays[0]} ~ {weekDays[6]} · 拖拽卡片至任意日期列即调整截止日
              </span>
            </div>

            <div className="ff-week-columns">
              {weekDays.map((dayDate) => {
                const info = formatDayHeader(dayDate);
                const dayTasks = visibleTasks.filter((t) => t.dueDate === dayDate);
                const isDayHover = dropHover?.kind === "day" && dropHover.dayDate === dayDate;
                return (
                  <div
                    key={dayDate}
                    data-drop-day={dayDate}
                    className={`ff-week-day-col ${info.isToday ? "is-today" : ""} ${isDayHover ? "is-drag-over" : ""}`}
                  >
                    <div className="ff-week-day-head">
                      <span className="ff-week-day-title">
                        <span>{info.weekday}</span>
                        <span className="ff-mono ff-muted-text">{info.short}</span>
                      </span>
                      <button
                        type="button"
                        className="ff-icon-btn-xs"
                        aria-label={`在 ${dayDate} 新建任务`}
                        onClick={() => {
                          setAddingTarget({
                            laneId: `day:${dayDate}`,
                            column: "week",
                            patch: {
                              dueDate: dayDate,
                              ...(selectedProjectFilter ? { projectId: selectedProjectFilter } : {}),
                              ...(memberFilter !== "all" ? { assigneeId: memberFilter } : {}),
                            },
                          });
                          setQuickTitle("");
                        }}
                      >
                        <Plus size={14} strokeWidth={1.5} />
                      </button>
                    </div>

                    <div className="ff-column-body">
                      {addingTarget?.laneId === `day:${dayDate}` ? (
                        <form className="ff-quick-card-form" onSubmit={(event) => void submitQuickCreate(event)}>
                          <input
                            className="ff-field-input"
                            aria-label={`在 ${dayDate} 新建任务`}
                            value={quickTitle}
                            onChange={(event) => setQuickTitle(event.target.value)}
                            placeholder="标题后回车"
                            autoFocus
                          />
                        </form>
                      ) : null}

                      {dayTasks.map((task) => renderCard(task, `day:${dayDate}`, resolveTaskColumn(task)))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {decisionTrayOpen ? (
        <aside className="ff-backlog-floating-tray ff-decision-tray" role="dialog" aria-label="待拍板决策队列">
          <div className="ff-backlog-tray-head">
            <div className="ff-backlog-tray-title">
              <HelpCircle size={14} strokeWidth={1.6} />
              <span>待拍板任务</span>
            </div>
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label="关闭待拍板托盘"
              onClick={() => onCloseDecisionTray?.()}
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
          <div className="ff-backlog-tray-list">
            {tasks
              .filter(
                (t) =>
                  !t.completed &&
                  (t.executionState === "needs_decision" ||
                    Boolean(t.pendingDecision && !t.pendingDecision.answeredAt)),
              )
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="ff-decision-tray-item"
                  onClick={() => {
                    onSelectTask(t.id);
                    onCloseDecisionTray?.();
                  }}
                >
                  <div className="ff-decision-tray-top">
                    <span className="ff-tag-pill is-warning">
                      {t.pendingDecision?.kind === "circuit_breaker" ? "3轮熔断" : "探路反问"}
                    </span>
                    <span className="ff-decision-tray-title">{t.title}</span>
                  </div>
                  {t.pendingDecision?.question ? <p className="ff-muted-text">{t.pendingDecision.question}</p> : null}
                </button>
              ))}
          </div>
        </aside>
      ) : null}

      {dragState?.active ? (
        <div
          className="ff-pointer-drag-ghost"
          style={{ left: `${dragState.x + 12}px`, top: `${dragState.y + 12}px` }}
          aria-hidden="true"
        >
          <span>{dragState.title}</span>
        </div>
      ) : null}
    </section>
  );
}
