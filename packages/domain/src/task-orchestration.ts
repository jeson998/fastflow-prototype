import type { Task, TaskExecutionState, TaskId, TaskProgressPulseStage, TaskRecurrence, TaskRiskLevel } from "./task";

export const PROGRESS_PULSE_STAGES: readonly { stage: TaskProgressPulseStage; label: string }[] = [
  { stage: 1, label: "探路确认" },
  { stage: 2, label: "编码实现" },
  { stage: 3, label: "门禁自测" },
  { stage: 4, label: "异构审查" },
  { stage: 5, label: "待复核" },
] as const;

export function getProgressPulseLabel(stage: TaskProgressPulseStage): string {
  return PROGRESS_PULSE_STAGES.find((item) => item.stage === stage)?.label ?? "编码实现";
}

export function isTaskBlocked(
  task: Pick<Task, "blockedByIds">,
  allTasks: readonly Pick<Task, "id" | "completed">[],
): boolean {
  const blockers = task.blockedByIds ?? [];
  if (blockers.length === 0) return false;
  const completedSet = new Set(allTasks.filter((t) => t.completed).map((t) => t.id));
  return blockers.some((id) => !completedSet.has(id));
}

export function resolveTaskExecutionState(
  task: Pick<Task, "column" | "completed" | "executionState" | "pendingDecision">,
): TaskExecutionState {
  if (task.executionState) return task.executionState;
  if (task.pendingDecision && !task.pendingDecision.answeredAt) return "needs_decision";
  if (task.completed || task.column === "done") return "completed";
  if (task.column === "review") return "awaiting_human_review";
  if (task.column === "doing") return "coding";
  if (task.column === "week") return "queued";
  return "idle";
}

/**
 * Given a task that just transitioned to completed, returns downstream tasks
 * whose entire blockedByIds set is now satisfied.
 */
export function getUnblockedDownstreamTasks<T extends Pick<Task, "id" | "blockedByIds" | "completed">>(
  completedTaskId: TaskId,
  allTasks: readonly T[],
): T[] {
  const completedIds = new Set(allTasks.filter((t) => t.completed || t.id === completedTaskId).map((t) => t.id));
  return allTasks.filter((task) => {
    if (task.id === completedTaskId || task.completed) return false;
    const blockers = task.blockedByIds ?? [];
    if (!blockers.includes(completedTaskId)) return false;
    return blockers.every((blockerId) => completedIds.has(blockerId));
  });
}

const HIGH_RISK_PATH_PATTERNS: readonly RegExp[] = [
  /(^|\/)migrations\//i,
  /(^|\/)(auth|security|token)/i,
  /(^|\/)(bill|finance|ledger|receipt)/i,
  /\.sql$/i,
  /(^|\/)\.github\/workflows\//i,
];

export function evaluateEffectiveRiskLevel(
  baseRisk: TaskRiskLevel | undefined,
  changedFiles?: readonly string[],
  reviewerVerdict?: string | null,
): TaskRiskLevel {
  if (baseRisk === "high") return "high";
  if (reviewerVerdict && reviewerVerdict !== "approved") return "high";
  const files = changedFiles ?? [];
  if (files.length > 15) return "high";
  if (files.some((file) => HIGH_RISK_PATH_PATTERNS.some((pattern) => pattern.test(file)))) {
    return "high";
  }
  return baseRisk ?? "medium";
}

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
