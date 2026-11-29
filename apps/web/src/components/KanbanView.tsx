import { isTransferBill, type Bill, type Task, type TaskColumn, type TaskPriority } from "@fastflow/domain";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutTemplate,
  Link2,
  ListChecks,
  Minus,
  Plus,
  Repeat,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { DragEvent, FormEvent } from "react";
import { BOARD_COLUMNS } from "../types/workspace";
import type { TaskExtra, TeamMember, WipLimits, WorkspaceProject } from "../types/workspace";
import { DEMO_MONTH, formatDueBadge, formatEstimateHours, formatMoney } from "../utils/format";

export type SwimlaneMode = "project" | "member" | "priority" | "flat";

export interface KanbanTaskPatch {
  projectId?: string | null;
  assigneeId?: string;
  priority?: TaskPriority;
}

interface KanbanViewProps {
  tasks: Task[];
  bills: Bill[];
  taskExtras: Record<string, TaskExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  wipLimits: WipLimits;
  selectedProjectFilter: string | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onMoveTask: (
    taskId: string,
    column: Exclude<TaskColumn, null>,
    beforeTaskId?: string | null,
    patch?: KanbanTaskPatch,
  ) => void;
  onQuickCreateTask: (title: string, column: Exclude<TaskColumn, null>, patch?: KanbanTaskPatch) => Promise<void>;
  onUpdateWipLimit: (column: Exclude<TaskColumn, null>, limit: number | null) => void;
  onOpenTemplates: () => void;
}

interface DropIndicator {
  laneId: string;
  column: Exclude<TaskColumn, null>;
  beforeTaskId: string | null;
}

interface LaneDefinition {
  id: string;
  title: string;
  subtitle?: string;
  dotColor?: string;
  avatarText?: string;
  budgetBrief?: string;
  patch: KanbanTaskPatch;
  matches: (task: Task) => boolean;
}

const SWIMLANE_TABS: readonly { id: SwimlaneMode; label: string }[] = [
  { id: "project", label: "项目泳道" },
  { id: "member", label: "成员泳道" },
  { id: "priority", label: "优先级泳道" },
  { id: "flat", label: "平铺列" },
];

const VALID_COLUMNS = new Set<string>(["backlog", "week", "doing", "review", "done"]);

function resolveTaskColumn(task: Task): Exclude<TaskColumn, null> {
  if (task.completed || task.column === "done") return "done";
  if (task.column && VALID_COLUMNS.has(task.column)) return task.column;
  return "week";
}

export function KanbanView({
  tasks,
  bills,
  taskExtras,
  projects,
  members,
  wipLimits,
  selectedProjectFilter,
  selectedTaskId,
  onSelectTask,
  onMoveTask,
  onQuickCreateTask,
  onUpdateWipLimit,
  onOpenTemplates,
}: KanbanViewProps) {
  const [swimlaneMode, setSwimlaneMode] = useState<SwimlaneMode>("project");
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({});
  const [editingWipCol, setEditingWipCol] = useState<Exclude<TaskColumn, null> | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropIndicator | null>(null);
  const [addingTarget, setAddingTarget] = useState<{
    laneId: string;
    column: Exclude<TaskColumn, null>;
    patch?: KanbanTaskPatch;
  } | null>(null);
  const [quickTitle, setQuickTitle] = useState("");

  const projectMap = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const memberMap = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const taskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) => {
        if (selectedProjectFilter && task.projectId !== selectedProjectFilter) return false;
        if (memberFilter !== "all" && task.assigneeId !== memberFilter) return false;
        return true;
      }),
    [tasks, selectedProjectFilter, memberFilter],
  );

  const projectLedgerSummary = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const bill of bills) {
      if (!bill.projectId || !bill.date.startsWith(DEMO_MONTH) || isTransferBill(bill)) continue;
      const entry = map.get(bill.projectId) ?? { income: 0, expense: 0 };
      if (bill.direction === "in") entry.income += bill.amount;
      else entry.expense += bill.amount;
      map.set(bill.projectId, entry);
    }
    return map;
  }, [bills]);

  const lanes = useMemo<LaneDefinition[]>(() => {
    if (swimlaneMode === "project") {
      const list: LaneDefinition[] = projects.map((project) => {
        const ledger = projectLedgerSummary.get(project.id);
        const expense = ledger?.expense ?? 0;
        const income = ledger?.income ?? 0;
        const budgetPct = Math.round((expense / Math.max(1, project.monthlyBudget)) * 100);
        const brief =
          income > 0
            ? `本月入 ${formatMoney(income)} · 出 ${formatMoney(expense)}`
            : `本月支出 ${formatMoney(expense)} · 预算 ${budgetPct}%`;
        return {
          id: `proj:${project.id}`,
          title: project.name,
          dotColor: project.dotColor,
          budgetBrief: brief,
          patch: { projectId: project.id },
          matches: (task) => task.projectId === project.id,
        };
      });
      const hasUnassigned = visibleTasks.some(
        (task) => task.projectId === null && resolveTaskColumn(task) !== "backlog",
      );
      if (hasUnassigned) {
        list.push({
          id: "proj:none",
          title: "未归属项目",
          dotColor: "var(--ff-ink-muted)",
          patch: { projectId: null },
          matches: (task) => task.projectId === null,
        });
      }
      return list;
    }

    if (swimlaneMode === "member") {
      return members.map((member) => ({
        id: `member:${member.id}`,
        title: member.name,
        subtitle: member.role,
        avatarText: member.short,
        patch: { assigneeId: member.id },
        matches: (task) => task.assigneeId === member.id,
      }));
    }

    if (swimlaneMode === "priority") {
      return [
        {
          id: "prio:high",
          title: "高优先级",
          dotColor: "var(--ff-accent)",
          patch: { priority: "high" },
          matches: (task) => task.priority === "high",
        },
        {
          id: "prio:mid",
          title: "中优先级",
          dotColor: "var(--ff-warning)",
          patch: { priority: "mid" },
          matches: (task) => task.priority === "mid",
        },
        {
          id: "prio:low",
          title: "低优先级与常规",
          dotColor: "var(--ff-ink-muted)",
          patch: { priority: "low" },
          matches: (task) => task.priority === "low" || task.priority === null,
        },
      ];
    }

    return [];
  }, [swimlaneMode, projects, members, projectLedgerSummary, visibleTasks]);

  function tasksInColumn(column: Exclude<TaskColumn, null>, lane?: LaneDefinition): Task[] {
    return visibleTasks.filter((task) => {
      if (resolveTaskColumn(task) !== column) return false;
      if (lane) return lane.matches(task);
      return true;
    });
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    setDraggingId(taskId);
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleCellDragOver(event: DragEvent<HTMLElement>, laneId: string, column: Exclude<TaskColumn, null>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (
      !dropTarget ||
      dropTarget.laneId !== laneId ||
      dropTarget.column !== column ||
      dropTarget.beforeTaskId !== null
    ) {
      setDropTarget({ laneId, column, beforeTaskId: null });
    }
  }

  function handleCardDragOver(
    event: DragEvent<HTMLElement>,
    laneId: string,
    column: Exclude<TaskColumn, null>,
    targetTaskId: string,
  ) {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    if (draggingId === targetTaskId) return;
    setDropTarget({ laneId, column, beforeTaskId: targetTaskId });
  }

  function handleDrop(
    event: DragEvent<HTMLElement>,
    column: Exclude<TaskColumn, null>,
    beforeTaskId: string | null,
    patch?: KanbanTaskPatch,
  ) {
    event.preventDefault();
    event.stopPropagation();
    const taskId = draggingId ?? event.dataTransfer.getData("text/plain");
    setDraggingId(null);
    setDropTarget(null);
    if (!taskId) return;
    onMoveTask(taskId, column, beforeTaskId, patch);
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDropTarget(null);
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

  function renderWipControl(columnId: Exclude<TaskColumn, null>, colLabel: string, count: number) {
    const limit = wipLimits[columnId];
    const hasLimit = typeof limit === "number" && limit > 0;
    const exceeded = hasLimit && count > limit;
    const isEditing = editingWipCol === columnId;

    return (
      <div className="ff-wip-anchor">
        <button
          type="button"
          className={`ff-wip-badge ff-mono ${exceeded ? "is-exceeded" : ""}`}
          aria-label={`调整 ${colLabel} WIP 上限`}
          title={hasLimit ? `在制品上限 ${limit}（点击调整）` : "点击设置 WIP 上限"}
          onClick={() => setEditingWipCol(isEditing ? null : columnId)}
        >
          {exceeded ? `超限 ${count}/${limit}` : hasLimit ? `${count}/${limit}` : `${count}`}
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

  function renderCard(task: Task, laneId: string, column: Exclude<TaskColumn, null>, patch?: KanbanTaskPatch) {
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
    const estimateLabel = formatEstimateHours(extra?.estimateHours ?? task.estimateHours);
    const isMilestone = Boolean(extra?.isMilestone ?? task.isMilestone);
    const hasRecurrence = Boolean(extra?.recurrence ?? task.recurrence);
    const due = formatDueBadge(task.dueDate);
    const isSelected = selectedTaskId === task.id;
    const showLineAbove =
      dropTarget?.laneId === laneId && dropTarget.column === column && dropTarget.beforeTaskId === task.id;
    const hasMeta = subtasks.length > 0 || blockerCount > 0 || Boolean(due) || Boolean(estimateLabel) || hasRecurrence;

    return (
      <div
        key={task.id}
        className="ff-board-card-slot"
        onDragOver={(event) => handleCardDragOver(event, laneId, column, task.id)}
        onDrop={(event) => handleDrop(event, column, task.id, patch)}
      >
        {showLineAbove ? <div className="ff-drop-line" aria-hidden="true" /> : null}
        <article
          draggable
          data-task-id={task.id}
          className={`ff-board-card ${isSelected ? "is-selected" : ""} ${draggingId === task.id ? "is-dragging" : ""}`}
          onDragStart={(event) => handleDragStart(event, task.id)}
          onDragEnd={handleDragEnd}
          onClick={() => onSelectTask(task.id)}
        >
          <p className="ff-board-card-title">
            {isMilestone ? <span className="ff-milestone-diamond is-inline" title="里程碑" aria-hidden="true" /> : null}
            <span>{task.title}</span>
          </p>

          {hasMeta ? (
            <div className="ff-board-card-meta">
              {subtasks.length > 0 ? (
                <span className="ff-board-meta-item ff-mono">
                  <ListChecks size={13} strokeWidth={1.5} />
                  <span>
                    {doneCount}/{subtasks.length}
                  </span>
                </span>
              ) : null}
              {blockerCount > 0 ? (
                <span className="ff-board-meta-item is-warning ff-mono" title={`被 ${blockerCount} 项前置任务阻塞`}>
                  <Link2 size={13} strokeWidth={1.5} />
                  <span>{blockerCount}</span>
                </span>
              ) : null}
              {hasRecurrence ? (
                <span className="ff-board-meta-item" title="周期重复任务">
                  <Repeat size={13} strokeWidth={1.5} />
                </span>
              ) : null}
              {estimateLabel ? <span className="ff-board-meta-item ff-mono">{estimateLabel}</span> : null}
              {due ? (
                <span className={`ff-board-meta-item ff-mono ${due.overdue && !task.completed ? "is-overdue" : ""}`}>
                  {due.text}
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="ff-board-card-foot">
            <span className="ff-board-project">
              {project ? (
                <>
                  <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                  <span>{project.name}</span>
                </>
              ) : (
                <span className="ff-muted-dash">未分类</span>
              )}
            </span>
            <span className="ff-member-chip is-compact" title={member?.name}>
              {member?.short ?? "我"}
            </span>
          </div>
        </article>
      </div>
    );
  }

  const backlogTasks = tasksInColumn("backlog");

  return (
    <section className="ff-view-shell" aria-label="团队看板视图">
      <div className="ff-subbar">
        <div className="ff-segmented" role="tablist" aria-label="看板泳道维度">
          {SWIMLANE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={swimlaneMode === tab.id}
              className={`ff-seg-btn ${swimlaneMode === tab.id ? "is-active" : ""}`}
              onClick={() => setSwimlaneMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="ff-subbar-right">
          <div className="ff-inline-filter-group" role="group" aria-label="成员筛选">
            <button
              type="button"
              className={`ff-filter-chip ${memberFilter === "all" ? "is-active" : ""}`}
              onClick={() => setMemberFilter("all")}
            >
              全部成员
            </button>
            {members.map((member) => (
              <button
                key={member.id}
                type="button"
                className={`ff-filter-chip ${memberFilter === member.id ? "is-active" : ""}`}
                onClick={() => setMemberFilter(memberFilter === member.id ? "all" : member.id)}
              >
                {member.name}
              </button>
            ))}
          </div>

          <button type="button" className="ff-filter-chip" onClick={onOpenTemplates}>
            <LayoutTemplate size={14} strokeWidth={1.5} />
            <span>模板库</span>
          </button>
        </div>
      </div>

      <div className="ff-board-workspace">
        <aside
          className={`ff-backlog-rail ${backlogOpen ? "is-open" : ""}`}
          aria-label="待排期抽屉"
          onDragOver={(event) => handleCellDragOver(event, "backlog", "backlog")}
          onDrop={(event) => handleDrop(event, "backlog", null)}
        >
          {!backlogOpen ? (
            <button
              type="button"
              className="ff-backlog-toggle-vertical"
              onClick={() => setBacklogOpen(true)}
              aria-label="展开待排期"
              title="展开待排期"
            >
              <ChevronRight size={16} strokeWidth={1.5} />
              <span className="ff-vertical-label">待排期</span>
              <span className="ff-backlog-count ff-mono">{backlogTasks.length}</span>
            </button>
          ) : (
            <div className="ff-backlog-drawer">
              <div className="ff-column-head">
                <div className="ff-column-title-group">
                  <h3>待排期</h3>
                  <span className="ff-column-count ff-mono">{backlogTasks.length}</span>
                </div>
                <div className="ff-column-actions">
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label="在待排期新建任务"
                    onClick={() => {
                      setAddingTarget({ laneId: "backlog", column: "backlog" });
                      setQuickTitle("");
                    }}
                  >
                    <Plus size={15} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label="收起待排期"
                    onClick={() => setBacklogOpen(false)}
                  >
                    <ChevronLeft size={15} strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              <div className="ff-column-body">
                {addingTarget?.laneId === "backlog" ? (
                  <form className="ff-quick-card-form" onSubmit={(event) => void submitQuickCreate(event)}>
                    <input
                      className="ff-field-input"
                      aria-label="新建待排期任务"
                      value={quickTitle}
                      onChange={(event) => setQuickTitle(event.target.value)}
                      placeholder="输入任务标题，回车创建"
                      autoFocus
                    />
                  </form>
                ) : null}
                {backlogTasks.map((task) => renderCard(task, "backlog", "backlog"))}
                {dropTarget?.laneId === "backlog" && dropTarget.beforeTaskId === null ? (
                  <div className="ff-drop-line" aria-hidden="true" />
                ) : null}
              </div>
            </div>
          )}
        </aside>

        {swimlaneMode === "flat" ? (
          <div className="ff-board-columns">
            {BOARD_COLUMNS.map((column) => {
              const colTasks = tasksInColumn(column.id);
              const isDropEnd =
                dropTarget?.laneId === "flat" && dropTarget.column === column.id && dropTarget.beforeTaskId === null;
              return (
                <div
                  key={column.id}
                  data-column={column.id}
                  className={`ff-board-column ${dropTarget?.laneId === "flat" && dropTarget.column === column.id ? "is-drag-over" : ""}`}
                  onDragOver={(event) => handleCellDragOver(event, "flat", column.id)}
                  onDrop={(event) => handleDrop(event, column.id, null)}
                >
                  <div className="ff-column-head">
                    <div className="ff-column-title-group">
                      <h3>{column.label}</h3>
                      {renderWipControl(column.id, column.label, colTasks.length)}
                    </div>
                    <button
                      type="button"
                      className="ff-icon-btn-xs"
                      aria-label={`在${column.label}新建任务`}
                      title={`在${column.label}快速新建`}
                      onClick={() => {
                        setAddingTarget(
                          addingTarget?.laneId === "flat" && addingTarget.column === column.id
                            ? null
                            : { laneId: "flat", column: column.id },
                        );
                        setQuickTitle("");
                      }}
                    >
                      <Plus size={15} strokeWidth={1.5} />
                    </button>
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
        ) : (
          <div className="ff-swimlane-board" aria-label="多维信息泳道看板">
            <div className="ff-swimlane-col-headers">
              {BOARD_COLUMNS.map((column) => (
                <div key={column.id} data-col-header={column.id} className="ff-swimlane-col-header">
                  <h3>{column.label}</h3>
                  {renderWipControl(column.id, column.label, tasksInColumn(column.id).length)}
                </div>
              ))}
            </div>

            <div className="ff-swimlane-list">
              {lanes.map((lane) => {
                const laneBoardTasks = BOARD_COLUMNS.flatMap((col) => tasksInColumn(col.id, lane));
                const doneCount = tasksInColumn("done", lane).length;
                const doingCount = tasksInColumn("doing", lane).length;
                const weekCount = tasksInColumn("week", lane).length;
                const isCollapsed = Boolean(collapsedLanes[lane.id]);

                return (
                  <section key={lane.id} data-lane={lane.id} className="ff-swimlane">
                    <div className="ff-swimlane-head">
                      <button
                        type="button"
                        className="ff-swimlane-toggle"
                        aria-expanded={!isCollapsed}
                        onClick={() =>
                          setCollapsedLanes((prev) => ({
                            ...prev,
                            [lane.id]: !prev[lane.id],
                          }))
                        }
                      >
                        {isCollapsed ? (
                          <ChevronRight size={15} strokeWidth={1.5} />
                        ) : (
                          <ChevronDown size={15} strokeWidth={1.5} />
                        )}
                        {lane.avatarText ? (
                          <span className="ff-member-chip is-compact">{lane.avatarText}</span>
                        ) : lane.dotColor ? (
                          <span className="ff-project-dot" style={{ backgroundColor: lane.dotColor }} />
                        ) : null}
                        <span className="ff-swimlane-title">{lane.title}</span>
                        {lane.subtitle ? <span className="ff-swimlane-sub">{lane.subtitle}</span> : null}
                      </button>

                      <div className="ff-swimlane-stats">
                        <span className="ff-swimlane-stat ff-mono">
                          进度 {doneCount}/{laneBoardTasks.length}
                        </span>
                        <span className="ff-dot-sep">·</span>
                        <span className="ff-swimlane-stat ff-mono">
                          {swimlaneMode === "member"
                            ? `进行中 ${doingCount} · 本周 ${weekCount}`
                            : `进行中 ${doingCount}`}
                        </span>
                        {lane.budgetBrief ? (
                          <>
                            <span className="ff-dot-sep">·</span>
                            <span className="ff-swimlane-stat ff-mono">{lane.budgetBrief}</span>
                          </>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        className="ff-swimlane-add-btn"
                        aria-label={`在${lane.title}新建任务`}
                        onClick={() => {
                          setCollapsedLanes((prev) => ({ ...prev, [lane.id]: false }));
                          setAddingTarget({ laneId: lane.id, column: "week", patch: lane.patch });
                          setQuickTitle("");
                        }}
                      >
                        <Plus size={14} strokeWidth={1.5} />
                        <span>新建</span>
                      </button>
                    </div>

                    {!isCollapsed ? (
                      <div className="ff-swimlane-grid">
                        {BOARD_COLUMNS.map((column) => {
                          const cellTasks = tasksInColumn(column.id, lane);
                          const isCellDragOver = dropTarget?.laneId === lane.id && dropTarget.column === column.id;
                          const isDropEnd = isCellDragOver && dropTarget.beforeTaskId === null;
                          const isAddingHere = addingTarget?.laneId === lane.id && addingTarget.column === column.id;

                          return (
                            <div
                              key={column.id}
                              data-column={column.id}
                              data-lane-cell={`${lane.id}:${column.id}`}
                              className={`ff-swimlane-cell ${isCellDragOver ? "is-drag-over" : ""}`}
                              onDragOver={(event) => handleCellDragOver(event, lane.id, column.id)}
                              onDrop={(event) => handleDrop(event, column.id, null, lane.patch)}
                            >
                              {isAddingHere ? (
                                <form
                                  className="ff-quick-card-form"
                                  onSubmit={(event) => void submitQuickCreate(event)}
                                >
                                  <input
                                    className="ff-field-input"
                                    aria-label={`在${lane.title}新建任务`}
                                    value={quickTitle}
                                    onChange={(event) => setQuickTitle(event.target.value)}
                                    placeholder="输入标题后回车"
                                    autoFocus
                                  />
                                </form>
                              ) : null}

                              {cellTasks.map((task) => renderCard(task, lane.id, column.id, lane.patch))}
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
        )}
      </div>
    </section>
  );
}
