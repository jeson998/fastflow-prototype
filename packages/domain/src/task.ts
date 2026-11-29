export type TaskId = string;
import type { ProjectId } from "./project";
export type MemberId = string;

export type TaskPriority = "high" | "mid" | "low" | null;
export type TaskColumn = "backlog" | "week" | "doing" | "review" | "done" | null;
export type TaskRecurrenceFrequency = "daily" | "weekly" | "monthly";

export interface TaskRecurrence {
  frequency: TaskRecurrenceFrequency;
  interval?: number;
}

export interface TaskComment {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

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
  estimateHours?: number | null;
  isMilestone?: boolean;
  recurrence?: TaskRecurrence | null;
  comments?: TaskComment[];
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
  startDate?: string | null;
  estimateHours?: number | null;
  isMilestone?: boolean;
  recurrence?: TaskRecurrence | null;
  blockedByIds?: TaskId[];
  subtasks?: TaskSubtaskRecord[];
  comments?: TaskComment[];
  sourceNoteId?: string | null;
  summary?: string;
  column?: TaskColumn;
}
