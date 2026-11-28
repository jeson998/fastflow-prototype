import type { Task } from "@fastflow/domain";
import { Check, GitBranch, Link2, ListChecks, User } from "lucide-react";
import type { TaskExtra, TaskFilterTab, TeamMember, WorkspaceProject } from "../types/workspace";
import { DEMO_TODAY, formatDueBadge } from "../utils/format";

interface TasksViewProps {
  tasks: Task[];
  taskExtras: Record<string, TaskExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  filterTab: TaskFilterTab;
  onlyMine: boolean;
  selectedProjectFilter: string | null;
  selectedTaskId: string | null;
  onFilterTabChange: (tab: TaskFilterTab) => void;
  onOnlyMineChange: (next: boolean) => void;
  onClearProjectFilter: () => void;
  onToggleTask: (task: Task) => void;
  onSelectTask: (taskId: string) => void;
  onFocusCapture: () => void;
}

const FILTER_TABS: { id: TaskFilterTab; label: string }[] = [
  { id: "today", label: "今天" },
  { id: "week", label: "本周" },
  { id: "inbox", label: "收件箱" },
  { id: "all", label: "全部" },
];

export function TasksView({
  tasks,
  taskExtras,
  projects,
  members,
  filterTab,
  onlyMine,
  selectedProjectFilter,
  selectedTaskId,
  onFilterTabChange,
  onOnlyMineChange,
  onClearProjectFilter,
  onToggleTask,
  onSelectTask,
  onFocusCapture,
}: TasksViewProps) {
  const projectMap = new Map(projects.map((project) => [project.id, project]));
  const memberMap = new Map(members.map((member) => [member.id, member]));
  const taskMap = new Map(tasks.map((task) => [task.id, task]));

  const filtered = tasks.filter((task) => {
    if (onlyMine && task.assigneeId !== "me") return false;
    if (selectedProjectFilter && task.projectId !== selectedProjectFilter) return false;
    if (filterTab === "today") {
      return !task.completed && (task.dueDate === null || task.dueDate <= DEMO_TODAY || task.column === "doing");
    }
    if (filterTab === "week") {
      return !task.completed && task.column !== "backlog";
    }
    if (filterTab === "inbox") {
      return !task.completed && (task.column === null || task.column === "backlog");
    }
    return true;
  });

  const activeItems = filtered.filter((task) => !task.completed);
  const completedItems = filtered.filter((task) => task.completed);
  const activeProject = selectedProjectFilter ? projectMap.get(selectedProjectFilter) : null;

  function renderTaskRow(task: Task) {
    const extra = taskExtras[task.id];
    const project = task.projectId ? projectMap.get(task.projectId) : null;
    const member = memberMap.get(task.assigneeId) ?? members[0];
    const subtasks = extra?.subtasks ?? [];
    const doneSubtasks = subtasks.filter((item) => item.done).length;
    const activeBlockers = (extra?.blockedByIds ?? []).filter((id) => {
      const blocker = taskMap.get(id);
      return blocker && !blocker.completed;
    });
    const due = formatDueBadge(task.dueDate);
    const isSelected = selectedTaskId === task.id;

    return (
      <li
        key={task.id}
        className={`ff-task-row ${isSelected ? "is-selected" : ""} ${task.completed ? "is-completed" : ""}`}
        onClick={() => onSelectTask(task.id)}
      >
        <button
          type="button"
          className={`ff-check-circle ${task.completed ? "is-checked" : ""} ${task.priority === "high" ? "is-high" : ""}`}
          aria-label={`完成 ${task.title}`}
          aria-pressed={task.completed}
          onClick={(event) => {
            event.stopPropagation();
            onToggleTask(task);
          }}
        >
          {task.completed ? <Check size={12} strokeWidth={2} /> : null}
        </button>

        <div className="ff-task-main">
          <span className="ff-task-title">{task.title}</span>
          {activeBlockers.length > 0 ? (
            <span className="ff-inline-badge is-warning" title={`被 ${activeBlockers.length} 项前置任务阻塞`}>
              <Link2 size={14} strokeWidth={1.5} />
              <span className="ff-mono">{activeBlockers.length}</span>
            </span>
          ) : null}
          {extra?.sourceNoteId ? (
            <span className="ff-provenance-chip" title="由闪念流转而来">
              <span className="ff-flow-rule-mini" aria-hidden="true" />
              <GitBranch size={12} strokeWidth={1.5} />
              <span>闪念</span>
            </span>
          ) : null}
        </div>

        <div className="ff-task-meta-cols">
          <span className="ff-meta-project">
            {project ? (
              <>
                <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                <span>{project.name}</span>
              </>
            ) : (
              <span className="ff-muted-dash">—</span>
            )}
          </span>

          <span className="ff-meta-subtasks ff-mono">
            {subtasks.length > 0 ? (
              <>
                <ListChecks size={14} strokeWidth={1.5} />
                <span>
                  {doneSubtasks}/{subtasks.length}
                </span>
              </>
            ) : null}
          </span>

          <span className={`ff-meta-due ff-mono ${due?.overdue && !task.completed ? "is-overdue" : ""}`}>
            {due ? due.text : ""}
          </span>
        </div>

        <span
          className="ff-member-chip"
          title={member ? `${member.name} · ${member.role}` : "未指派"}
          aria-label={`负责人 ${member?.name ?? "未指派"}`}
        >
          {member?.short ?? "我"}
        </span>
      </li>
    );
  }

  return (
    <section className="ff-view-shell" aria-label="待办视图">
      <div className="ff-subbar">
        <div className="ff-segmented" role="tablist" aria-label="待办视图筛选">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterTab === tab.id}
              className={`ff-seg-btn ${filterTab === tab.id ? "is-active" : ""}`}
              onClick={() => onFilterTabChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="ff-subbar-right">
          {activeProject ? (
            <button type="button" className="ff-filter-chip is-active" onClick={onClearProjectFilter}>
              <span className="ff-project-dot" style={{ backgroundColor: activeProject.dotColor }} />
              <span>{activeProject.name} ×</span>
            </button>
          ) : null}

          <button
            type="button"
            className={`ff-filter-chip ${onlyMine ? "is-active" : ""}`}
            aria-pressed={onlyMine}
            onClick={() => onOnlyMineChange(!onlyMine)}
          >
            <User size={14} strokeWidth={1.5} />
            <span>只看我的</span>
          </button>

          <span className="ff-subbar-count ff-mono">{activeItems.length} 项进行中</span>
        </div>
      </div>

      <div className="ff-view-scroll ff-tasks-scroll">
        <div className="ff-tasks-container">
          {activeItems.length === 0 && completedItems.length === 0 ? (
            <div className="ff-empty-block">
              <p className="ff-empty-title">当前筛选下暂无待办</p>
              <button type="button" className="ff-btn-secondary" onClick={onFocusCapture}>
                按 N 记下一条任务
              </button>
            </div>
          ) : (
            <>
              {activeItems.length > 0 ? (
                <ul className="ff-task-list" aria-label="待办任务列表">
                  {activeItems.map(renderTaskRow)}
                </ul>
              ) : null}

              {completedItems.length > 0 ? (
                <div className="ff-completed-group">
                  <div className="ff-group-header">
                    <span>已完成</span>
                    <span className="ff-mono">{completedItems.length}</span>
                  </div>
                  <ul className="ff-task-list" aria-label="已完成任务列表">
                    {completedItems.map(renderTaskRow)}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
