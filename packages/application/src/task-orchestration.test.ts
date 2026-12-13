import {
  PROMPT_TEMPLATE_VARIABLES,
  composeClarificationReply,
  createNextRecurringTask,
  formatClarificationHistory,
  formatRejectionHistory,
  getDependentTasks,
  getLatestTaskCheckpoint,
  renderStagePrompt,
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

  it("formats multi-round clarification history, checkpoints, rejection history and auto-appends into custom prompts", () => {
    expect(PROMPT_TEMPLATE_VARIABLES.map((v) => v.key)).toContain("clarification_history");
    expect(PROMPT_TEMPLATE_VARIABLES.map((v) => v.key)).toContain("rejection_history");

    expect(composeClarificationReply("方案A", "请顺带兼容旧字段")).toBe("已选「方案A」；补充说明：请顺带兼容旧字段");
    expect(composeClarificationReply(null, "纯自由回复")).toBe("纯自由回复");
    expect(composeClarificationReply("仅选方案B", "")).toBe("仅选方案B");

    const task = makeTask("multi-1", {
      clarificationThread: [
        {
          id: "c-1",
          round: 1,
          phase: "preflight",
          actorId: "ag-core",
          actorName: "全栈Agent",
          question: "是否保留旧版 API 路径？",
          options: ["保留兼容", "直接移除"],
          recommendedIndex: 0,
          askedAt: "2026-12-13T10:00:00.000Z",
          humanAnswer: {
            selectedOption: "保留兼容",
            freeText: "并在注释中标记",
            combinedReply: "已选「保留兼容」；补充说明：并在注释中标记",
            answeredBy: "林致远",
            answeredAt: "2026-12-13T10:02:00.000Z",
          },
        },
        {
          id: "c-2",
          round: 2,
          phase: "mid_coding",
          actorId: "ag-core",
          actorName: "全栈Agent",
          question: "SQLite 索引字段是否区分大小写？",
          options: [],
          checkpoint: {
            workBranch: "feat/v031-thread",
            worktreePath: "D:/code/todo-kanban",
            completedSummary: "已完成 domain 类型定义",
            progressStage: 2,
          },
          askedAt: "2026-12-13T10:15:00.000Z",
          humanAnswer: {
            freeText: "保持默认区分大小写即可",
            combinedReply: "保持默认区分大小写即可",
            answeredBy: "林致远",
            answeredAt: "2026-12-13T10:16:00.000Z",
          },
        },
      ],
      deliveryHistory: [
        {
          id: "rcpt-1",
          round: 1,
          actorId: "ag-core",
          actorName: "全栈Agent",
          actorType: "agent",
          summary: "完成第 1 版多轮问答协议",
          deliveredAt: "2026-12-13T10:30:00.000Z",
        },
      ],
      lastFeedback: {
        round: 1,
        reason: "请补齐 MCP 工具的错误码校验",
        reviewerName: "林致远",
        createdAt: "2026-12-13T10:35:00.000Z",
      },
    });

    const cp = getLatestTaskCheckpoint(task);
    expect(cp?.workBranch).toBe("feat/v031-thread");
    const clarificationText = formatClarificationHistory(task.clarificationThread, cp);
    expect(clarificationText).toContain("[第1轮 · 探路阶段]");
    expect(clarificationText).toContain("保留兼容");
    expect(clarificationText).toContain("[第2轮 · 写码中途]");
    expect(clarificationText).toContain("feat/v031-thread");

    const rejectionText = formatRejectionHistory(task);
    expect(rejectionText).toContain("[第1版交付]");
    expect(rejectionText).toContain("请补齐 MCP 工具的错误码校验");

    // Custom prompt WITHOUT placeholders still safely receives both sections
    const renderedFallback = renderStagePrompt("自定义极简提示词：{{task_title}}", {
      task_title: task.title,
      clarification_history: clarificationText,
      rejection_history: rejectionText,
    });
    expect(renderedFallback).toContain("[多轮沟通问答与中途检查点]");
    expect(renderedFallback).toContain("feat/v031-thread");
    expect(renderedFallback).toContain("[历史交付与打回批注]");
    expect(renderedFallback).toContain("请补齐 MCP 工具的错误码校验");

    // Prompt WITH placeholders renders inline without duplicating sections
    const renderedExplicit = renderStagePrompt("问答={{clarification_history}}\n打回={{rejection_history}}", {
      clarification_history: clarificationText,
      rejection_history: rejectionText,
    });
    expect(renderedExplicit).not.toContain("[多轮沟通问答与中途检查点]");
    expect(renderedExplicit).not.toContain("[历史交付与打回批注]");
    expect(renderedExplicit).toContain("feat/v031-thread");
  });
});
