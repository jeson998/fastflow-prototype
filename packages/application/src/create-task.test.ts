import { describe, expect, it } from "vitest";
import { createTask, TaskTitleRequiredError } from "./create-task";
import type { Clock, IdGenerator, TaskRepository } from "./ports";

describe("createTask", () => {
  it("规范化标题并保存一条未完成任务", async () => {
    const saved: unknown[] = [];
    const repository: TaskRepository = {
      list: async () => [],
      getById: async () => null,
      save: async (task) => void saved.push(task),
    };
    const ids: IdGenerator = { next: () => "task_001" };
    const clock: Clock = { now: () => new Date("2026-07-29T08:00:00.000Z") };

    const task = await createTask(
      { title: "  完成工程化迁移  ", assigneeId: "me", priority: "high" },
      { taskRepository: repository, idGenerator: ids, clock },
    );

    expect(task.title).toBe("完成工程化迁移");
    expect(task.completed).toBe(false);
    expect(saved).toEqual([task]);
  });

  it("拒绝空标题", async () => {
    const repository: TaskRepository = {
      list: async () => [],
      getById: async () => null,
      save: async () => undefined,
    };

    await expect(
      createTask(
        { title: "  ", assigneeId: "me" },
        {
          taskRepository: repository,
          idGenerator: { next: () => "unused" },
          clock: { now: () => new Date() },
        },
      ),
    ).rejects.toBeInstanceOf(TaskTitleRequiredError);
  });
});
