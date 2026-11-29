import {
  createNextRecurringTask,
  getDependentTasks,
  shiftDateByDays,
  shiftDateByRecurrence,
  wouldCreateDependencyCycle,
  type Task,
} from "@fastflow/domain";
import { describe, expect, it } from "vitest";

function makeTask(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: `Task ${id}`,
    projectId: "p-core",
    assigneeId: "me",
    collaboratorIds: ["m-chen"],
    priority: "high",
    dueDate: "2026-11-28",
    startDate: "2026-11-26",
    estimateHours: 4,
    isMilestone: false,
    recurrence: null,
    column: "doing",
    completed: false,
    createdAt: "2026-11-25T09:00:00.000Z",
    updatedAt: "2026-11-28T09:00:00.000Z",
    version: 1,
    deviceId: null,
    subtasks: [],
    blockedByIds: [],
    comments: [],
    ...overrides,
  };
}

describe("task-orchestration", () => {
  it("detects self, direct, and transitive dependency cycles while allowing DAG edges", () => {
    const tasks = [
      makeTask("A", { blockedByIds: [] }),
      makeTask("B", { blockedByIds: ["A"] }),
      makeTask("C", { blockedByIds: ["B"] }),
      makeTask("D", { blockedByIds: [] }),
    ];

    expect(wouldCreateDependencyCycle(tasks, "A", "A")).toBe(true);
    expect(wouldCreateDependencyCycle(tasks, "A", "B")).toBe(true);
    expect(wouldCreateDependencyCycle(tasks, "A", "C")).toBe(true);
    expect(wouldCreateDependencyCycle(tasks, "B", "C")).toBe(true);

    expect(wouldCreateDependencyCycle(tasks, "D", "C")).toBe(false);
    expect(wouldCreateDependencyCycle(tasks, "C", "D")).toBe(false);
    expect(wouldCreateDependencyCycle(tasks, "C", "A")).toBe(false);
  });

  it("queries downstream dependent tasks accurately", () => {
    const tasks = [
      makeTask("A"),
      makeTask("B", { blockedByIds: ["A"] }),
      makeTask("C", { blockedByIds: ["A", "B"] }),
      makeTask("D", { blockedByIds: ["B"] }),
    ];

    expect(getDependentTasks(tasks, "A").map((t) => t.id)).toEqual(["B", "C"]);
    expect(getDependentTasks(tasks, "B").map((t) => t.id)).toEqual(["C", "D"]);
    expect(getDependentTasks(tasks, "C")).toEqual([]);
  });

  it("shifts dates across days, weeks, and month boundaries cleanly", () => {
    expect(shiftDateByDays("2026-11-28", 5)).toBe("2026-12-03");
    expect(shiftDateByDays("2026-12-01", -2)).toBe("2026-11-29");
    expect(shiftDateByRecurrence("2026-11-28", { frequency: "daily", interval: 2 })).toBe("2026-11-30");
    expect(shiftDateByRecurrence("2026-11-28", { frequency: "weekly" })).toBe("2026-12-05");
    expect(shiftDateByRecurrence("2026-01-31", { frequency: "monthly" })).toBe("2026-02-28");
    expect(shiftDateByRecurrence("2026-11-28", { frequency: "monthly", interval: 2 })).toBe("2027-01-28");
  });

  it("generates the next occurrence of a recurring task preserving metadata and resetting subtasks", () => {
    const task = makeTask("rec-1", {
      title: "每周产品进度复盘",
      startDate: "2026-11-26",
      dueDate: "2026-11-28",
      estimateHours: 2,
      isMilestone: true,
      recurrence: { frequency: "weekly", interval: 1 },
      subtasks: [
        { id: "st-1", title: "汇总燃尽进度", done: true },
        { id: "st-2", title: "同步下周排期", done: true },
      ],
      blockedByIds: ["prev-task"],
      comments: [
        {
          id: "c-1",
          authorId: "me",
          authorName: "林致远",
          content: "本周按时交付",
          createdAt: "2026-11-28T10:00:00.000Z",
        },
      ],
    });

    const next = createNextRecurringTask(task, {
      nextId: "rec-2",
      nowIso: "2026-11-28T12:00:00.000Z",
      fallbackToday: "2026-11-28",
    });

    expect(next).not.toBeNull();
    expect(next).toMatchObject({
      id: "rec-2",
      title: "每周产品进度复盘",
      projectId: "p-core",
      assigneeId: "me",
      collaboratorIds: ["m-chen"],
      priority: "high",
      startDate: "2026-12-03",
      dueDate: "2026-12-05",
      estimateHours: 2,
      isMilestone: true,
      recurrence: { frequency: "weekly", interval: 1 },
      completed: false,
      column: "week",
      blockedByIds: [],
      comments: [],
    });
    expect(next?.subtasks).toEqual([
      { id: "rec-2-st-1", title: "汇总燃尽进度", done: false },
      { id: "rec-2-st-2", title: "同步下周排期", done: false },
    ]);
  });
});
