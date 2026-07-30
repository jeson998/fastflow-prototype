import type { CreateTaskInput, Task } from "@fastflow/domain";
import type { Clock, IdGenerator, TaskRepository } from "./ports";

export class TaskTitleRequiredError extends Error {
  constructor() {
    super("任务标题不能为空");
  }
}

export interface CreateTaskDependencies {
  taskRepository: TaskRepository;
  idGenerator: IdGenerator;
  clock: Clock;
  deviceId?: string | null;
}

export async function createTask(input: CreateTaskInput, dependencies: CreateTaskDependencies): Promise<Task> {
  const title = input.title.trim();
  if (!title) {
    throw new TaskTitleRequiredError();
  }

  const now = dependencies.clock.now().toISOString();
  const task: Task = {
    id: dependencies.idGenerator.next(),
    title,
    projectId: input.projectId ?? null,
    assigneeId: input.assigneeId,
    collaboratorIds: input.collaboratorIds ?? [],
    priority: input.priority ?? null,
    dueDate: input.dueDate ?? null,
    column: input.column ?? null,
    completed: input.column === "done",
    createdAt: now,
    updatedAt: now,
    version: 1,
    deviceId: dependencies.deviceId ?? null,
  };

  await dependencies.taskRepository.save(task);
  return task;
}
