import type { Task, TaskColumn } from "@fastflow/domain";
import { ChevronLeft, ChevronRight, Link2, ListChecks, Plus } from "lucide-react";
import { useState } from "react";
import type { DragEvent, FormEvent } from "react";
import { BOARD_COLUMNS } from "../types/workspace";
import type { TaskExtra, TeamMember, WorkspaceProject } from "../types/workspace";
import { formatDueBadge } from "../utils/format";

interface KanbanViewProps {
  tasks: Task[];
  taskExtras: Record<string, TaskExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  selectedProjectFilter: string | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onMoveTask: (taskId: string, column: Exclude<TaskColumn, null>, beforeTaskId?: string | null) => void;
  onQuickCreateTask: (title: string, column: Exclude<TaskColumn, null>) => Promise<void>;
}

interface DropIndicator {
  column: Exclude<TaskColumn, null>;
  beforeTaskId: string | null;
}

export function KanbanView({
  tasks,
  taskExtras,
  projects,
  members,
  selectedProjectFilter,
  selectedTaskId,
  onSelectTask,
  onMoveTask,
  onQuickCreateTask,
}: KanbanViewProps) {
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropIndicator | null>(null);
  const [addingColumn, setAddingColumn] = useState<Exclude<TaskColumn, null> | null>(null);
  const [quickTitle, setQuickTitle] = useState("");

  const projectMap = new Map(projects.map((project) => [project.id, project]));
  const memberMap = new Map(members.map((member) => [member.id, member]));
  const taskMap = new Map(tasks.map((task) => [task.id, task]));

  const visibleTasks = tasks.filter((task) => {
    if (selectedProjectFilter && task.projectId !== selectedProjectFilter) return false;
    if (memberFilter !== "all" && task.assigneeId !== memberFilter) return false;
    return true;
  });

  function tasksInColumn(column: Exclude<TaskColumn, null>): Task[] {
    return visibleTasks.filter((task) => {
      if (column === "backlog") return !task.completed && (task.column === "backlog" || task.column === null);
      if (column === "done") return task.completed || task.column === "done";
      return !task.completed && task.column === column;
    });
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    setDraggingId(taskId);
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleColumnDragOver(event: DragEvent<HTMLElement>, column: Exclude<TaskColumn, null>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!dropTarget || dropTarget.column !== column || dropTarget.beforeTaskId !== null) {
      setDropTarget({ column, beforeTaskId: null });
    }
  }

  function handleCardDragOver(event: DragEvent<HTMLElement>, column: Exclude<TaskColumn, null>, targetTaskId: string) {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    if (draggingId === targetTaskId) return;
    setDropTarget({ column, beforeTaskId: targetTaskId });
  }

  function handleDrop(event: DragEvent<HTMLElement>, column: Exclude<TaskColumn, null>, beforeTaskId: string | null) {
    event.preventDefault();
    event.stopPropagation();
    const taskId = draggingId ?? event.dataTransfer.getData("text/plain");
    setDraggingId(null);
    setDropTarget(null);
    if (!taskId) return;
    onMoveTask(taskId, column, beforeTaskId);
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDropTarget(null);
  }

  async function submitQuickCreate(event: FormEvent<HTMLFormElement>, column: Exclude<TaskColumn, null>) {
    event.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    await onQuickCreateTask(trimmed, column);
    setQuickTitle("");
    setAddingColumn(null);
  }

  function renderCard(task: Task, column: Exclude<TaskColumn, null>) {
    const extra = taskExtras[task.id];
    const project = task.projectId ? projectMap.get(task.projectId) : null;
    const member = memberMap.get(task.assigneeId) ?? members[0];
    const subtasks = extra?.subtasks ?? [];
    const doneCount = subtasks.filter((item) => item.done).length;
    const blockerCount = (extra?.blockedByIds ?? []).filter((id) => {
      const blocker = taskMap.get(id);
      return blocker && !blocker.completed;
    }).length;
    const due = formatDueBadge(task.dueDate);
    const isSelected = selectedTaskId === task.id;
    const showLineAbove = dropTarget?.column === column && dropTarget.beforeTaskId === task.id;

    return (
      <div
        key={task.id}
        className="ff-board-card-slot"
        onDragOver={(event) => handleCardDragOver(event, column, task.id)}
        onDrop={(event) => handleDrop(event, column, task.id)}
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
          <p className="ff-board-card-title">{task.title}</p>

          {subtasks.length > 0 || blockerCount > 0 || due ? (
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
                <span className="ff-board-meta-item is-warning ff-mono">
                  <Link2 size={13} strokeWidth={1.5} />
                  <span>{blockerCount}</span>
                </span>
              ) : null}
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
        <div className="ff-segmented" role="group" aria-label="成员筛选">
          <button
            type="button"
            className={`ff-seg-btn ${memberFilter === "all" ? "is-active" : ""}`}
            onClick={() => setMemberFilter("all")}
          >
            全部成员
          </button>
          {members.map((member) => (
            <button
              key={member.id}
              type="button"
              className={`ff-seg-btn ${memberFilter === member.id ? "is-active" : ""}`}
              onClick={() => setMemberFilter(member.id)}
            >
              {member.name}
            </button>
          ))}
        </div>

        <div className="ff-subbar-right">
          <span className="ff-subbar-count">拖拽卡片跨列流转</span>
        </div>
      </div>

      <div className="ff-board-workspace">
        <aside
          className={`ff-backlog-rail ${backlogOpen ? "is-open" : ""}`}
          aria-label="待排期抽屉"
          onDragOver={(event) => handleColumnDragOver(event, "backlog")}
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
                      setAddingColumn("backlog");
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
                {addingColumn === "backlog" ? (
                  <form className="ff-quick-card-form" onSubmit={(event) => void submitQuickCreate(event, "backlog")}>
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
                {backlogTasks.map((task) => renderCard(task, "backlog"))}
                {dropTarget?.column === "backlog" && dropTarget.beforeTaskId === null ? (
                  <div className="ff-drop-line" aria-hidden="true" />
                ) : null}
              </div>
            </div>
          )}
        </aside>

        <div className="ff-board-columns">
          {BOARD_COLUMNS.map((column) => {
            const colTasks = tasksInColumn(column.id);
            const isDropEnd = dropTarget?.column === column.id && dropTarget.beforeTaskId === null;
            return (
              <div
                key={column.id}
                data-column={column.id}
                className={`ff-board-column ${dropTarget?.column === column.id ? "is-drag-over" : ""}`}
                onDragOver={(event) => handleColumnDragOver(event, column.id)}
                onDrop={(event) => handleDrop(event, column.id, null)}
              >
                <div className="ff-column-head">
                  <div className="ff-column-title-group">
                    <h3>{column.label}</h3>
                    <span className="ff-column-count ff-mono">{colTasks.length}</span>
                  </div>
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label={`在${column.label}新建任务`}
                    title={`在${column.label}快速新建`}
                    onClick={() => {
                      setAddingColumn(addingColumn === column.id ? null : column.id);
                      setQuickTitle("");
                    }}
                  >
                    <Plus size={15} strokeWidth={1.5} />
                  </button>
                </div>

                <div className="ff-column-body">
                  {addingColumn === column.id ? (
                    <form className="ff-quick-card-form" onSubmit={(event) => void submitQuickCreate(event, column.id)}>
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

                  {colTasks.length === 0 && addingColumn !== column.id ? (
                    <p className="ff-column-empty">暂无卡片</p>
                  ) : (
                    colTasks.map((task) => renderCard(task, column.id))
                  )}

                  {isDropEnd ? <div className="ff-drop-line" aria-hidden="true" /> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
