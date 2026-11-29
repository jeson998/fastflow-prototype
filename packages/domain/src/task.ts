export type TaskId = string;
import type { ProjectId } from "./project";
export type MemberId = string;

export type TaskPriority = "high" | "mid" | "low" | null;
export type TaskColumn = "backlog" | "week" | "doing" | "review" | "done" | null;

export interface TaskSubtaskRecord {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: TaskId;
  title: string;
  projectId: ProjectId | null;
  assigneeId: MemberId;
  collaboratorIds: MemberId[];
  priority: TaskPriority;
  dueDate: string | null;
  column: TaskColumn;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deviceId: string | null;
  subtasks?: TaskSubtaskRecord[];
  blockedByIds?: TaskId[];
  startDate?: string | null;
  sourceNoteId?: string | null;
  summary?: string;
}

export interface CreateTaskInput {
  title: string;
  projectId?: ProjectId | null;
  assigneeId: MemberId;
  collaboratorIds?: MemberId[];
  priority?: TaskPriority;
  dueDate?: string | null;
  column?: TaskColumn;
}
