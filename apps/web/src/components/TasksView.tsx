import type { Task, TaskColumn, TaskPriority } from "@fastflow/domain";
import { Calendar, Check, CheckCheck, Columns3, Flag, Folder, Link2, Trash2, User, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import type { TaskExtra, TaskFilterTab, TeamMember, WorkspaceProject } from "../types/workspace";
import { DEMO_TODAY, formatDueBadge } from "../utils/format";

export interface BatchTaskPatch {
  assigneeId?: string;
  projectId?: string | null;
  priority?: TaskPriority;
  column?: Exclude<TaskColumn, null>;
  dueDate?: string | null;
  startDate?: string | null;
}

interface TasksViewProps {
  tasks: Task[];
  taskExtras: Record<string, TaskExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  filterTab: TaskFilterTab;
  onlyMine: boolean;
  selectedProjectFilter: string | null;
  selectedTaskId: string | null;
  onClearProjectFilter: () => void;
  onToggleTask: (task: Task) => void;
  onSelectTask: (taskId: string) => void;
  onBatchUpdateTasks: (ids: string[], patch: BatchTaskPatch, label: string) => void;
  onBatchCompleteTasks: (ids: string[]) => void;
  onBatchDeleteTasks: (ids: string[]) => void;
  onFocusCapture: () => void;
}

const PRIORITY_RANK: Record<string, number> = { high: 0, mid: 1, low: 2 };

type BatchPopoverKind = "assignee" | "project" | "priority" | "column" | "schedule" | null;

export function TasksView({
  tasks,
  taskExtras,
  projects,
  members,
  filterTab,
  onlyMine,
  selectedProjectFilter,
  selectedTaskId,
  onClearProjectFilter,
  onToggleTask,
  onSelectTask,
  onBatchUpdateTasks,
  onBatchCompleteTasks,
  onBatchDeleteTasks,
  onFocusCapture,
}: TasksViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lastPickedId, setLastPickedId] = useState<string | null>(null);
  const [batchPopover, setBatchPopover] = useState<BatchPopoverKind>(null);
  const batchBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(event: globalThis.MouseEvent) {
      if (batchBarRef.current && !batchBarRef.current.contains(event.target as Node)) {
        setBatchPopover(null);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const projectMap = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const memberMap = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const taskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const next = prev.filter((id) => taskMap.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [taskMap]);

  function activeBlockerCount(task: Task): number {
    const ids = taskExtras[task.id]?.blockedByIds ?? task.blockedByIds ?? [];
    return ids.filter((id) => {
      const blocker = taskMap.get(id);
      return blocker && !blocker.completed;
    }).length;
  }

  const filtered = useMemo(
    () =>
      tasks.filter((task) => {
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
      }),
    [tasks, onlyMine, selectedProjectFilter, filterTab],
  );

  // Smart focus sorting by default: unblocked -> priority -> due date
  function sortSmart(list: Task[]): Task[] {
    return [...list].sort((a, b) => {
      const blockA = activeBlockerCount(a) > 0 ? 1 : 0;
      const blockB = activeBlockerCount(b) > 0 ? 1 : 0;
      if (blockA !== blockB) return blockA - blockB;
      const pa = a.priority ? (PRIORITY_RANK[a.priority] ?? 3) : 3;
      const pb = b.priority ? (PRIORITY_RANK[b.priority] ?? 3) : 3;
      if (pa !== pb) return pa - pb;
      return (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31");
    });
  }

  const activeItems = useMemo(
    () => sortSmart(filtered.filter((task) => !task.completed)),
    [filtered, taskExtras, taskMap],
  );
  const completedItems = useMemo(
    () => sortSmart(filtered.filter((task) => task.completed)),
    [filtered, taskExtras, taskMap],
  );
  const orderedVisibleIds = useMemo(
    () => [...activeItems, ...completedItems].map((task) => task.id),
    [activeItems, completedItems],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const activeProject = selectedProjectFilter ? projectMap.get(selectedProjectFilter) : null;

  function handleRowClick(event: MouseEvent<HTMLLIElement>, taskId: string) {
    if (event.shiftKey || event.ctrlKey || event.metaKey || selectedIds.length > 0) {
      event.preventDefault();
      if (event.shiftKey && lastPickedId && orderedVisibleIds.includes(lastPickedId)) {
        const start = orderedVisibleIds.indexOf(lastPickedId);
        const end = orderedVisibleIds.indexOf(taskId);
        if (start >= 0 && end >= 0) {
          const [lo, hi] = start <= end ? [start, end] : [end, start];
          const range = orderedVisibleIds.slice(lo, hi + 1);
          setSelectedIds((prev) => Array.from(new Set([...prev, ...range])));
          setLastPickedId(taskId);
          return;
        }
      }
      setSelectedIds((prev) => (prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]));
      setLastPickedId(taskId);
      return;
    }
    onSelectTask(taskId);
  }

  function handleSelectAllToggle() {
    if (selectedIds.length >= orderedVisibleIds.length && orderedVisibleIds.length > 0) {
      setSelectedIds([]);
      setBatchPopover(null);
    } else {
      setSelectedIds([...orderedVisibleIds]);
    }
  }

  function runBatchPatch(patch: BatchTaskPatch, label: string) {
    if (selectedIds.length === 0) return;
    onBatchUpdateTasks(selectedIds, patch, label);
    setBatchPopover(null);
  }

  // Slim 4-element task row: Check circle + Title + Project dot + Due date / Avatar
  function renderTaskRow(task: Task) {
    const project = task.projectId ? projectMap.get(task.projectId) : null;
    const member = memberMap.get(task.assigneeId) ?? members[0];
    const blockers = activeBlockerCount(task);
    const due = formatDueBadge(task.dueDate);
    const isSelected = selectedTaskId === task.id;
    const isBatchChecked = selectedSet.has(task.id);

    return (
      <li
        key={task.id}
        data-task-row={task.id}
        className={`ff-task-row is-slim ${isSelected ? "is-selected" : ""} ${isBatchChecked ? "is-batch-selected" : ""} ${
          task.completed ? "is-completed" : ""
        }`}
        onClick={(event) => handleRowClick(event, task.id)}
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
          {blockers > 0 ? (
            <span className="ff-inline-badge is-warning" title={`被 ${blockers} 项前置任务阻塞`}>
              <Link2 size={13} strokeWidth={1.5} />
              <span className="ff-mono">{blockers}</span>
            </span>
          ) : null}
        </div>

        <span className="ff-meta-project">
          {project ? (
            <>
              <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
              <span>{project.name}</span>
            </>
          ) : null}
        </span>

        <div className="ff-task-tail">
          {due ? (
            <span className={`ff-meta-due ff-mono ${due.overdue && !task.completed ? "is-overdue" : ""}`}>
              {due.text}
            </span>
          ) : null}
          <span
            className="ff-member-chip is-compact"
            title={member ? `${member.name} · ${member.role}` : "未指派"}
            aria-label={`负责人 ${member?.name ?? "未指派"}`}
          >
            {member?.short ?? "我"}
          </span>
        </div>
      </li>
    );
  }

  return (
    <section className="ff-view-shell ff-tasks-shell" aria-label="待办视图">
      <div className="ff-view-scroll ff-tasks-scroll">
        <div className="ff-tasks-container">
          {activeProject ? (
            <div className="ff-active-filter-bar">
              <button type="button" className="ff-filter-chip is-active" onClick={onClearProjectFilter}>
                <span className="ff-project-dot" style={{ backgroundColor: activeProject.dotColor }} />
                <span>{activeProject.name} ×</span>
              </button>
            </div>
          ) : null}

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

      {selectedIds.length > 0 ? (
        <div className="ff-batch-bar" ref={batchBarRef} role="region" aria-label="批量编排工具条">
          <div className="ff-batch-summary">
            <span className="ff-flow-rule-inline" aria-hidden="true" />
            <span className="ff-mono">已选 {selectedIds.length} 项</span>
            <button type="button" className="ff-text-link" onClick={handleSelectAllToggle}>
              {selectedIds.length >= orderedVisibleIds.length ? "取消全选" : "全选"}
            </button>
          </div>

          <div className="ff-batch-actions">
            <div className="ff-batch-popover-anchor">
              <button
                type="button"
                className={`ff-batch-btn ${batchPopover === "assignee" ? "is-active" : ""}`}
                onClick={() => setBatchPopover((prev) => (prev === "assignee" ? null : "assignee"))}
              >
                <User size={13} strokeWidth={1.5} />
                <span>指派</span>
              </button>
              {batchPopover === "assignee" ? (
                <div className="ff-batch-menu" role="menu" aria-label="批量指派负责人">
                  {members.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className="ff-dropdown-item"
                      onClick={() => runBatchPatch({ assigneeId: member.id }, `已批量指派给 ${member.name}`)}
                    >
                      <span>{member.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="ff-batch-popover-anchor">
              <button
                type="button"
                className={`ff-batch-btn ${batchPopover === "project" ? "is-active" : ""}`}
                onClick={() => setBatchPopover((prev) => (prev === "project" ? null : "project"))}
              >
                <Folder size={13} strokeWidth={1.5} />
                <span>项目</span>
              </button>
              {batchPopover === "project" ? (
                <div className="ff-batch-menu" role="menu" aria-label="批量移入项目">
                  <button
                    type="button"
                    className="ff-dropdown-item"
                    onClick={() => runBatchPatch({ projectId: null }, "已清除所选任务项目归属")}
                  >
                    <span>无项目</span>
                  </button>
                  {projects.map((project) => (
                    <button
                      key={project.id}
                      type="button"
                      className="ff-dropdown-item"
                      onClick={() => runBatchPatch({ projectId: project.id }, `已移入项目「${project.name}」`)}
                    >
                      <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                      <span>{project.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="ff-batch-popover-anchor">
              <button
                type="button"
                className={`ff-batch-btn ${batchPopover === "priority" ? "is-active" : ""}`}
                onClick={() => setBatchPopover((prev) => (prev === "priority" ? null : "priority"))}
              >
                <Flag size={13} strokeWidth={1.5} />
                <span>优先级</span>
              </button>
              {batchPopover === "priority" ? (
                <div className="ff-batch-menu" role="menu" aria-label="批量设置优先级">
                  {(
                    [
                      { id: "high", label: "高优先级" },
                      { id: "mid", label: "中优先级" },
                      { id: "low", label: "低优先级" },
                      { id: null, label: "清除优先级" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={String(opt.id)}
                      type="button"
                      className="ff-dropdown-item"
                      onClick={() => runBatchPatch({ priority: opt.id }, `已批量设为${opt.label}`)}
                    >
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="ff-batch-popover-anchor">
              <button
                type="button"
                className={`ff-batch-btn ${batchPopover === "column" ? "is-active" : ""}`}
                onClick={() => setBatchPopover((prev) => (prev === "column" ? null : "column"))}
              >
                <Columns3 size={13} strokeWidth={1.5} />
                <span>列</span>
              </button>
              {batchPopover === "column" ? (
                <div className="ff-batch-menu" role="menu" aria-label="批量移动到看板列">
                  {(
                    [
                      { id: "backlog", label: "待排期" },
                      { id: "week", label: "本周待办" },
                      { id: "doing", label: "进行中" },
                      { id: "review", label: "待验收" },
                    ] as const
                  ).map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      className="ff-dropdown-item"
                      onClick={() => runBatchPatch({ column: col.id }, `已批量移至「${col.label}」`)}
                    >
                      <span>{col.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="ff-batch-popover-anchor">
              <button
                type="button"
                className={`ff-batch-btn ${batchPopover === "schedule" ? "is-active" : ""}`}
                onClick={() => setBatchPopover((prev) => (prev === "schedule" ? null : "schedule"))}
              >
                <Calendar size={13} strokeWidth={1.5} />
                <span>排期</span>
              </button>
              {batchPopover === "schedule" ? (
                <div className="ff-batch-menu" role="menu" aria-label="批量调整排期">
                  <button
                    type="button"
                    className="ff-dropdown-item"
                    onClick={() => runBatchPatch({ startDate: DEMO_TODAY, dueDate: DEMO_TODAY }, "已批量排入今天")}
                  >
                    <span>今天</span>
                  </button>
                  <button
                    type="button"
                    className="ff-dropdown-item"
                    onClick={() => runBatchPatch({ startDate: null, dueDate: null }, "已批量清除排期")}
                  >
                    <span>清除排期</span>
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="ff-batch-btn"
              onClick={() => {
                onBatchCompleteTasks(selectedIds);
                setSelectedIds([]);
                setBatchPopover(null);
              }}
            >
              <CheckCheck size={13} strokeWidth={1.5} />
              <span>完成</span>
            </button>

            <button
              type="button"
              className="ff-batch-btn is-danger"
              onClick={() => {
                onBatchDeleteTasks(selectedIds);
                setSelectedIds([]);
                setBatchPopover(null);
              }}
            >
              <Trash2 size={13} strokeWidth={1.5} />
              <span>删除</span>
            </button>

            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label="退出批量选择"
              onClick={() => {
                setSelectedIds([]);
                setBatchPopover(null);
              }}
            >
              <X size={13} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
