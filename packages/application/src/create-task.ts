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
    ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
    ...(input.estimateHours !== undefined ? { estimateHours: input.estimateHours } : {}),
    ...(input.isMilestone !== undefined ? { isMilestone: input.isMilestone } : {}),
    ...(input.recurrence !== undefined ? { recurrence: input.recurrence } : {}),
    ...(input.blockedByIds !== undefined ? { blockedByIds: input.blockedByIds } : {}),
    ...(input.subtasks !== undefined ? { subtasks: input.subtasks } : {}),
    ...(input.comments !== undefined ? { comments: input.comments } : {}),
    ...(input.sourceNoteId !== undefined ? { sourceNoteId: input.sourceNoteId } : {}),
    ...(input.summary !== undefined ? { summary: input.summary } : {}),
    ...(input.executionState !== undefined ? { executionState: input.executionState } : {}),
    ...(input.complexityTier !== undefined ? { complexityTier: input.complexityTier } : {}),
    ...(input.targetActorType !== undefined ? { targetActorType: input.targetActorType } : {}),
    ...(input.stageSlot !== undefined ? { stageSlot: input.stageSlot } : {}),
    ...(input.writeScope !== undefined ? { writeScope: input.writeScope } : {}),
    ...(input.acceptanceCriteria !== undefined ? { acceptanceCriteria: input.acceptanceCriteria } : {}),
    ...(input.verifyCommandOverride !== undefined ? { verifyCommandOverride: input.verifyCommandOverride } : {}),
    ...(input.riskLevel !== undefined ? { riskLevel: input.riskLevel } : {}),
    ...(input.parentTaskId !== undefined ? { parentTaskId: input.parentTaskId } : {}),
    ...(input.retryCount !== undefined ? { retryCount: input.retryCount } : {}),
    ...(input.maxRetries !== undefined ? { maxRetries: input.maxRetries } : {}),
    ...(input.workBranch !== undefined ? { workBranch: input.workBranch } : {}),
    ...(input.prUrl !== undefined ? { prUrl: input.prUrl } : {}),
  };

  await dependencies.taskRepository.save(task);
  return task;
}
