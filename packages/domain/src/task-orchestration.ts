import type { Task, TaskId, TaskRecurrence } from "./task";

/**
 * Checks whether adding `blockerId` as an upstream dependency of `taskId`
 * (meaning `taskId` is blocked by `blockerId`) would create a cycle in the task graph.
 */
export function wouldCreateDependencyCycle(
  tasks: readonly Pick<Task, "id" | "blockedByIds">[],
  taskId: TaskId,
  blockerId: TaskId,
): boolean {
  if (!taskId || !blockerId) return false;
  if (taskId === blockerId) return true;

  const blockerMap = new Map<TaskId, readonly TaskId[]>();
  for (const task of tasks) {
    blockerMap.set(task.id, task.blockedByIds ?? []);
  }

  const visited = new Set<TaskId>();
  const stack: TaskId[] = [blockerId];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    visited.add(current);

    const upstream = blockerMap.get(current) ?? [];
    for (const parentId of upstream) {
      if (parentId === taskId) return true;
      if (!visited.has(parentId)) {
        stack.push(parentId);
      }
    }
  }

  return false;
}

/**
 * Returns all downstream tasks that are directly blocked by `taskId`.
 */
export function getDependentTasks<T extends Pick<Task, "id" | "blockedByIds">>(
  tasks: readonly T[],
  taskId: TaskId,
): T[] {
  return tasks.filter((task) => task.id !== taskId && (task.blockedByIds ?? []).includes(taskId));
}

function parseYmdParts(ymd: string): { year: number; month: number; day: number } | null {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  return { year, month, day };
}

function formatYmdParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function shiftDateByDays(ymd: string, deltaDays: number): string {
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return formatYmdParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function shiftDateByRecurrence(ymd: string, recurrence: TaskRecurrence): string {
  const interval = Math.max(1, Math.floor(recurrence.interval ?? 1));
  if (recurrence.frequency === "daily") {
    return shiftDateByDays(ymd, interval);
  }
  if (recurrence.frequency === "weekly") {
    return shiftDateByDays(ymd, interval * 7);
  }
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd;
  const targetTotalMonths = parts.year * 12 + (parts.month - 1) + interval;
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonthIndex = ((targetTotalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(parts.day, lastDayOfTargetMonth);
  return formatYmdParts(targetYear, targetMonthIndex + 1, clampedDay);
}

export interface CreateNextRecurringTaskOptions {
  nextId: string;
  nowIso: string;
  fallbackToday: string;
  nextSubtaskId?: (index: number) => string;
}

/**
 * Builds the next occurrence of a recurring task when the current occurrence is completed.
 */
export function createNextRecurringTask(task: Task, options: CreateNextRecurringTaskOptions): Task | null {
  if (!task.recurrence) return null;

  const nextStartDate = task.startDate ? shiftDateByRecurrence(task.startDate, task.recurrence) : null;
  const nextDueDate = task.dueDate
    ? shiftDateByRecurrence(task.dueDate, task.recurrence)
    : nextStartDate
      ? null
      : shiftDateByRecurrence(options.fallbackToday, task.recurrence);

  const subtaskTemplates = (task.subtasks ?? []).map((subtask, index) => ({
    id: options.nextSubtaskId ? options.nextSubtaskId(index) : `${options.nextId}-st-${index + 1}`,
    title: subtask.title,
    done: false,
  }));

  return {
    id: options.nextId,
    title: task.title,
    projectId: task.projectId,
    assigneeId: task.assigneeId,
    collaboratorIds: [...task.collaboratorIds],
    priority: task.priority,
    dueDate: nextDueDate,
    startDate: nextStartDate,
    estimateHours: task.estimateHours ?? null,
    isMilestone: Boolean(task.isMilestone),
    recurrence: { ...task.recurrence },
    column: "week",
    completed: false,
    createdAt: options.nowIso,
    updatedAt: options.nowIso,
    version: 1,
    deviceId: task.deviceId,
    subtasks: subtaskTemplates,
    blockedByIds: [],
    comments: [],
    sourceNoteId: task.sourceNoteId ?? null,
    summary: task.summary ?? "",
  };
}
