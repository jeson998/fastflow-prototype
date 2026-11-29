import { shiftDateByDays, type Task } from "@fastflow/domain";
import { CalendarPlus, ChevronLeft, ChevronRight, LayoutTemplate, Link2, Repeat } from "lucide-react";
import { useMemo, useState } from "react";
import type { DragEvent } from "react";
import type { TaskExtra, TeamMember, WorkspaceProject } from "../types/workspace";
import { DEMO_TODAY, diffDays, formatEstimateHours, getDateRangeDays } from "../utils/format";

export type ScheduleGroupMode = "project" | "member";

interface ScheduleViewProps {
  tasks: Task[];
  taskExtras: Record<string, TaskExtra>;
  projects: WorkspaceProject[];
  members: TeamMember[];
  selectedProjectFilter: string | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onRescheduleTask: (
    taskId: string,
    nextStartDate: string | null,
    nextDueDate: string | null,
    patch?: { projectId?: string | null; assigneeId?: string },
  ) => void;
  onOpenTemplates: () => void;
}

interface TimelineBar {
  task: Task;
  startDate: string;
  dueDate: string;
  startCol: number;
  endCol: number;
  estimateHours: number;
  isMilestone: boolean;
  hasRecurrence: boolean;
  blockerCount: number;
  clippedLeft: boolean;
  clippedRight: boolean;
}

const DEFAULT_WINDOW_START = "2026-11-23";
const WINDOW_DAYS = 14;
const WEEKLY_CAPACITY_HOURS = 40;

function resolveTaskRange(task: Task, extra?: TaskExtra): { startDate: string; dueDate: string } | null {
  const rawStart = extra?.startDate ?? task.startDate ?? null;
  const rawDue = task.dueDate ?? null;
  if (!rawStart && !rawDue) return null;
  const start = rawStart ?? rawDue!;
  const due = rawDue ?? rawStart!;
  if (start <= due) return { startDate: start, dueDate: due };
  return { startDate: due, dueDate: start };
}

function packBarsIntoLanes(bars: TimelineBar[]): TimelineBar[][] {
  const sorted = [...bars].sort((a, b) => a.startCol - b.startCol || a.endCol - b.endCol);
  const rows: TimelineBar[][] = [];
  for (const bar of sorted) {
    let placed = false;
    for (const row of rows) {
      const last = row[row.length - 1];
      if (last && last.endCol < bar.startCol) {
        row.push(bar);
        placed = true;
        break;
      }
    }
    if (!placed) rows.push([bar]);
  }
  return rows;
}

export function ScheduleView({
  tasks,
  taskExtras,
  projects,
  members,
  selectedProjectFilter,
  selectedTaskId,
  onSelectTask,
  onRescheduleTask,
  onOpenTemplates,
}: ScheduleViewProps) {
  const [groupMode, setGroupMode] = useState<ScheduleGroupMode>("project");
  const [windowStart, setWindowStart] = useState<string>(DEFAULT_WINDOW_START);
  const [unscheduledOpen, setUnscheduledOpen] = useState<boolean>(false);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropCellKey, setDropCellKey] = useState<string | null>(null);

  const days = useMemo(() => getDateRangeDays(windowStart, WINDOW_DAYS), [windowStart]);
  const windowEnd = days[days.length - 1]?.ymd ?? windowStart;
  const firstWeekEnd = days[6]?.ymd ?? windowEnd;

  const taskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) => {
        if (selectedProjectFilter && task.projectId !== selectedProjectFilter) return false;
        return true;
      }),
    [tasks, selectedProjectFilter],
  );

  const unscheduledTasks = useMemo(
    () =>
      visibleTasks.filter((task) => {
        if (task.completed) return false;
        return resolveTaskRange(task, taskExtras[task.id]) === null;
      }),
    [visibleTasks, taskExtras],
  );

  const scheduledCount = useMemo(
    () => visibleTasks.filter((task) => resolveTaskRange(task, taskExtras[task.id]) !== null).length,
    [visibleTasks, taskExtras],
  );

  function buildBar(task: Task): TimelineBar | null {
    const extra = taskExtras[task.id];
    const range = resolveTaskRange(task, extra);
    if (!range) return null;
    if (range.dueDate < windowStart || range.startDate > windowEnd) return null;

    const rawStartIdx = diffDays(windowStart, range.startDate);
    const rawEndIdx = diffDays(windowStart, range.dueDate);
    const startCol = Math.max(0, rawStartIdx) + 1;
    const endCol = Math.min(WINDOW_DAYS - 1, rawEndIdx) + 1;

    const blockedByIds = extra?.blockedByIds ?? task.blockedByIds ?? [];
    const blockerCount = blockedByIds.filter((id) => {
      const blocker = taskMap.get(id);
      return blocker && !blocker.completed;
    }).length;

    const estimateHours = extra?.estimateHours ?? task.estimateHours ?? 0;
    const isMilestone = Boolean(extra?.isMilestone ?? task.isMilestone);
    const hasRecurrence = Boolean(extra?.recurrence ?? task.recurrence);

    return {
      task,
      startDate: range.startDate,
      dueDate: range.dueDate,
      startCol,
      endCol,
      estimateHours: Number.isFinite(estimateHours) ? estimateHours : 0,
      isMilestone,
      hasRecurrence,
      blockerCount,
      clippedLeft: rawStartIdx < 0,
      clippedRight: rawEndIdx >= WINDOW_DAYS,
    };
  }

  const groups = useMemo(() => {
    if (groupMode === "member") {
      return members.map((member) => {
        const memberTasks = visibleTasks.filter((task) => task.assigneeId === member.id);
        const bars = memberTasks.map(buildBar).filter((item): item is TimelineBar => item !== null);

        // Compute weekly scheduled hours (overlapping first 7 days of window) and 14-day total
        let weeklyHours = 0;
        let biweeklyHours = 0;
        for (const task of memberTasks) {
          if (task.completed) continue;
          const extra = taskExtras[task.id];
          const range = resolveTaskRange(task, extra);
          if (!range) continue;
          const hours = extra?.estimateHours ?? task.estimateHours ?? 2;
          if (range.startDate <= windowEnd && range.dueDate >= windowStart) {
            biweeklyHours += hours;
          }
          if (range.startDate <= firstWeekEnd && range.dueDate >= windowStart) {
            weeklyHours += hours;
          }
        }

        const overloaded = weeklyHours > WEEKLY_CAPACITY_HOURS;
        const loadPct = Math.min(100, Math.round((weeklyHours / WEEKLY_CAPACITY_HOURS) * 100));

        return {
          id: `member:${member.id}`,
          title: member.name,
          subtitle: member.role,
          avatarText: member.short,
          dotColor: undefined as string | undefined,
          weeklyHours: Math.round(weeklyHours * 10) / 10,
          biweeklyHours: Math.round(biweeklyHours * 10) / 10,
          overloaded,
          loadPct,
          doneCount: memberTasks.filter((t) => t.completed).length,
          totalCount: memberTasks.length,
          milestoneCount: memberTasks.filter((t) => Boolean(taskExtras[t.id]?.isMilestone ?? t.isMilestone)).length,
          rows: packBarsIntoLanes(bars),
          dropPatch: { assigneeId: member.id } as { projectId?: string | null; assigneeId?: string },
        };
      });
    }

    const projectRows = projects.map((project) => {
      const projectTasks = visibleTasks.filter((task) => task.projectId === project.id);
      const bars = projectTasks.map(buildBar).filter((item): item is TimelineBar => item !== null);
      const doneCount = projectTasks.filter((t) => t.completed).length;
      const milestoneCount = projectTasks.filter((t) => Boolean(taskExtras[t.id]?.isMilestone ?? t.isMilestone)).length;

      return {
        id: `proj:${project.id}`,
        title: project.name,
        subtitle: undefined as string | undefined,
        avatarText: undefined as string | undefined,
        dotColor: project.dotColor,
        weeklyHours: 0,
        biweeklyHours: 0,
        overloaded: false,
        loadPct: 0,
        doneCount,
        totalCount: projectTasks.length,
        milestoneCount,
        rows: packBarsIntoLanes(bars),
        dropPatch: { projectId: project.id } as { projectId?: string | null; assigneeId?: string },
      };
    });

    const unassignedTasks = visibleTasks.filter((task) => task.projectId === null);
    if (unassignedTasks.length > 0) {
      const bars = unassignedTasks.map(buildBar).filter((item): item is TimelineBar => item !== null);
      projectRows.push({
        id: "proj:none",
        title: "未归属项目",
        subtitle: undefined,
        avatarText: undefined,
        dotColor: "var(--ff-ink-muted)",
        weeklyHours: 0,
        biweeklyHours: 0,
        overloaded: false,
        loadPct: 0,
        doneCount: unassignedTasks.filter((t) => t.completed).length,
        totalCount: unassignedTasks.length,
        milestoneCount: unassignedTasks.filter((t) => Boolean(taskExtras[t.id]?.isMilestone ?? t.isMilestone)).length,
        rows: packBarsIntoLanes(bars),
        dropPatch: { projectId: null },
      });
    }

    return projectRows;
  }, [groupMode, members, projects, visibleTasks, taskExtras, windowStart, windowEnd, firstWeekEnd, taskMap]);

  function shiftBar(bar: TimelineBar, deltaDays: number) {
    const nextStart = shiftDateByDays(bar.startDate, deltaDays);
    const nextDue = shiftDateByDays(bar.dueDate, deltaDays);
    onRescheduleTask(bar.task.id, nextStart, nextDue);
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    setDraggingTaskId(taskId);
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleCellDrop(
    event: DragEvent<HTMLDivElement>,
    targetYmd: string,
    patch: { projectId?: string | null; assigneeId?: string },
  ) {
    event.preventDefault();
    const taskId = draggingTaskId ?? event.dataTransfer.getData("text/plain");
    setDraggingTaskId(null);
    setDropCellKey(null);
    if (!taskId) return;
    const task = taskMap.get(taskId);
    if (!task) return;
    const existing = resolveTaskRange(task, taskExtras[task.id]);
    const span = existing ? Math.max(0, diffDays(existing.startDate, existing.dueDate)) : 0;
    const nextStart = targetYmd;
    const nextDue = shiftDateByDays(targetYmd, span);
    onRescheduleTask(taskId, nextStart, nextDue, patch);
  }

  const rangeLabel = `${windowStart.slice(5)} – ${windowEnd.slice(5)}`;

  return (
    <section className="ff-view-shell" aria-label="周排期与团队负载视图">
      <div className="ff-subbar ff-schedule-subbar">
        <div className="ff-segmented" role="tablist" aria-label="排期分组维度">
          <button
            type="button"
            role="tab"
            aria-selected={groupMode === "project"}
            className={`ff-seg-btn ${groupMode === "project" ? "is-active" : ""}`}
            onClick={() => setGroupMode("project")}
          >
            按项目
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={groupMode === "member"}
            className={`ff-seg-btn ${groupMode === "member" ? "is-active" : ""}`}
            onClick={() => setGroupMode("member")}
          >
            按成员负载
          </button>
        </div>

        <div className="ff-schedule-nav" role="group" aria-label="时间轴日期翻页">
          <button
            type="button"
            className="ff-filter-chip"
            aria-label="上周"
            onClick={() => setWindowStart((prev) => shiftDateByDays(prev, -7))}
          >
            <ChevronLeft size={14} strokeWidth={1.5} />
            <span>上周</span>
          </button>
          <button
            type="button"
            className={`ff-filter-chip ${windowStart === DEFAULT_WINDOW_START ? "is-active" : ""}`}
            onClick={() => setWindowStart(DEFAULT_WINDOW_START)}
          >
            今天
          </button>
          <button
            type="button"
            className="ff-filter-chip"
            aria-label="下周"
            onClick={() => setWindowStart((prev) => shiftDateByDays(prev, 7))}
          >
            <span>下周</span>
            <ChevronRight size={14} strokeWidth={1.5} />
          </button>
          <span className="ff-schedule-range ff-mono">{rangeLabel}</span>
        </div>

        <div className="ff-subbar-right">
          <button type="button" className="ff-filter-chip" onClick={onOpenTemplates}>
            <LayoutTemplate size={14} strokeWidth={1.5} />
            <span>模板库</span>
          </button>
          <span className="ff-subbar-count ff-mono">{scheduledCount} 项已排期</span>
        </div>
      </div>

      <div className="ff-schedule-workspace">
        <aside className={`ff-backlog-rail ${unscheduledOpen ? "is-open" : ""}`} aria-label="未排期任务抽屉">
          {!unscheduledOpen ? (
            <button
              type="button"
              className="ff-backlog-toggle-vertical"
              onClick={() => setUnscheduledOpen(true)}
              aria-label="展开未排期任务"
              title="展开未排期任务"
            >
              <ChevronRight size={16} strokeWidth={1.5} />
              <span className="ff-vertical-label">未排期</span>
              <span className="ff-backlog-count ff-mono">{unscheduledTasks.length}</span>
            </button>
          ) : (
            <div className="ff-backlog-drawer">
              <div className="ff-column-head">
                <div className="ff-column-title-group">
                  <h3>未排期任务</h3>
                  <span className="ff-column-count ff-mono">{unscheduledTasks.length}</span>
                </div>
                <button
                  type="button"
                  className="ff-icon-btn-xs"
                  aria-label="收起未排期任务"
                  onClick={() => setUnscheduledOpen(false)}
                >
                  <ChevronLeft size={15} strokeWidth={1.5} />
                </button>
              </div>
              <div className="ff-column-body">
                {unscheduledTasks.length === 0 ? (
                  <p className="ff-column-empty">全部任务均已排期</p>
                ) : (
                  unscheduledTasks.map((task) => {
                    const est = formatEstimateHours(taskExtras[task.id]?.estimateHours ?? task.estimateHours);
                    return (
                      <article
                        key={task.id}
                        draggable
                        data-unscheduled-task={task.id}
                        className={`ff-board-card ff-unscheduled-card ${selectedTaskId === task.id ? "is-selected" : ""}`}
                        onDragStart={(event) => handleDragStart(event, task.id)}
                        onDragEnd={() => {
                          setDraggingTaskId(null);
                          setDropCellKey(null);
                        }}
                        onClick={() => onSelectTask(task.id)}
                      >
                        <p className="ff-board-card-title">{task.title}</p>
                        <div className="ff-board-card-foot">
                          <span className="ff-mono ff-muted-text">{est ?? "待估时"}</span>
                          <button
                            type="button"
                            className="ff-option-chip"
                            onClick={(event) => {
                              event.stopPropagation();
                              onRescheduleTask(task.id, DEMO_TODAY, DEMO_TODAY);
                            }}
                          >
                            <CalendarPlus size={12} strokeWidth={1.5} />
                            <span>排入今天</span>
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </aside>

        <div className="ff-schedule-timeline" aria-label="14 天排期时间轴">
          <div className="ff-timeline-head">
            <div className="ff-timeline-head-corner">
              <span>{groupMode === "member" ? "团队成员与周负载" : "项目排期与里程碑"}</span>
            </div>
            <div className="ff-timeline-days">
              {days.map((day) => {
                const isToday = day.ymd === DEMO_TODAY;
                return (
                  <div
                    key={day.ymd}
                    data-day-header={day.ymd}
                    className={`ff-timeline-day-head ${isToday ? "is-today" : ""} ${day.isWeekend ? "is-weekend" : ""}`}
                  >
                    <span className="ff-timeline-day-num ff-mono">
                      {day.day === 1 || day.ymd === windowStart ? `${day.month}/${day.day}` : day.day}
                    </span>
                    <span className="ff-timeline-day-week">{isToday ? "今天" : day.weekday}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ff-timeline-rows">
            {groups.map((group) => {
              const rowTrackCount = Math.max(1, group.rows.length);
              return (
                <section key={group.id} data-schedule-group={group.id} className="ff-timeline-group">
                  <div className="ff-timeline-group-head">
                    <div className="ff-timeline-group-title-row">
                      {group.avatarText ? (
                        <span className="ff-member-chip is-compact">{group.avatarText}</span>
                      ) : group.dotColor ? (
                        <span className="ff-project-dot" style={{ backgroundColor: group.dotColor }} />
                      ) : null}
                      <span className="ff-timeline-group-name">{group.title}</span>
                    </div>

                    {groupMode === "member" ? (
                      <div className="ff-workload-meta">
                        <div className="ff-workload-figures ff-mono">
                          <span className={group.overloaded ? "is-overload" : ""}>
                            {group.weeklyHours}h / {WEEKLY_CAPACITY_HOURS}h
                          </span>
                          {group.overloaded ? <span className="ff-overload-tag">超负荷</span> : null}
                        </div>
                        <div className="ff-workload-bar-track" aria-hidden="true">
                          <div
                            className={`ff-workload-bar-fill ${group.overloaded ? "is-overload" : ""}`}
                            style={{ width: `${group.loadPct}%` }}
                          />
                        </div>
                        <span className="ff-timeline-group-sub ff-mono">两周 {group.biweeklyHours}h</span>
                      </div>
                    ) : (
                      <div className="ff-timeline-group-stats ff-mono">
                        <span>
                          完成 {group.doneCount}/{group.totalCount}
                        </span>
                        <span className="ff-dot-sep">·</span>
                        <span>{group.milestoneCount} 里程碑</span>
                      </div>
                    )}
                  </div>

                  <div
                    className="ff-timeline-grid-wrap"
                    style={{ minHeight: `${Math.max(64, rowTrackCount * 36 + 16)}px` }}
                  >
                    <div className="ff-timeline-bg-cells">
                      {days.map((day) => {
                        const cellKey = `${group.id}:${day.ymd}`;
                        const isToday = day.ymd === DEMO_TODAY;
                        const isOver = dropCellKey === cellKey;
                        return (
                          <div
                            key={day.ymd}
                            data-schedule-cell={cellKey}
                            className={`ff-timeline-bg-cell ${isToday ? "is-today" : ""} ${day.isWeekend ? "is-weekend" : ""} ${isOver ? "is-drag-over" : ""}`}
                            onDragOver={(event) => {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                              if (dropCellKey !== cellKey) setDropCellKey(cellKey);
                            }}
                            onDrop={(event) => handleCellDrop(event, day.ymd, group.dropPatch)}
                          />
                        );
                      })}
                    </div>

                    <div className="ff-timeline-tracks">
                      {group.rows.map((track, trackIdx) => (
                        <div key={`${group.id}-track-${trackIdx}`} className="ff-timeline-track">
                          {track.map((bar) => {
                            const isSelected = selectedTaskId === bar.task.id;
                            const hoursLabel = formatEstimateHours(bar.estimateHours);
                            return (
                              <div
                                key={bar.task.id}
                                draggable
                                data-schedule-task={bar.task.id}
                                style={{ gridColumn: `${bar.startCol} / ${bar.endCol + 1}` }}
                                className={`ff-timeline-bar ${isSelected ? "is-selected" : ""} ${bar.task.completed ? "is-completed" : ""} ${bar.isMilestone ? "is-milestone" : ""} ${bar.clippedLeft ? "is-clipped-left" : ""} ${bar.clippedRight ? "is-clipped-right" : ""}`}
                                onDragStart={(event) => handleDragStart(event, bar.task.id)}
                                onDragEnd={() => {
                                  setDraggingTaskId(null);
                                  setDropCellKey(null);
                                }}
                                onClick={() => onSelectTask(bar.task.id)}
                                title={`${bar.task.title}（${bar.startDate} → ${bar.dueDate}）`}
                              >
                                <button
                                  type="button"
                                  className="ff-bar-nudge-btn"
                                  aria-label={`前移1天 ${bar.task.title}`}
                                  title="前移 1 天"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    shiftBar(bar, -1);
                                  }}
                                >
                                  <ChevronLeft size={12} strokeWidth={1.5} />
                                </button>

                                {bar.isMilestone ? (
                                  <span className="ff-milestone-diamond" title="里程碑" aria-hidden="true" />
                                ) : null}
                                {bar.blockerCount > 0 ? (
                                  <span
                                    className="ff-bar-icon is-warning"
                                    title={`存在 ${bar.blockerCount} 项未完成前置依赖`}
                                  >
                                    <Link2 size={12} strokeWidth={1.5} />
                                  </span>
                                ) : null}
                                {bar.hasRecurrence ? (
                                  <span className="ff-bar-icon" title="周期重复任务">
                                    <Repeat size={12} strokeWidth={1.5} />
                                  </span>
                                ) : null}

                                <span className="ff-timeline-bar-title">{bar.task.title}</span>

                                {hoursLabel ? (
                                  <span className="ff-timeline-bar-hours ff-mono">{hoursLabel}</span>
                                ) : null}

                                <button
                                  type="button"
                                  className="ff-bar-nudge-btn"
                                  aria-label={`后移1天 ${bar.task.title}`}
                                  title="后移 1 天"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    shiftBar(bar, 1);
                                  }}
                                >
                                  <ChevronRight size={12} strokeWidth={1.5} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
