import type { Bill, BillId, Note, NoteId, Task, TaskId } from "@fastflow/domain";

export interface TaskRepository {
  list(): Promise<Task[]>;
  getById(id: TaskId): Promise<Task | null>;
  save(task: Task): Promise<void>;
}

export interface NoteRepository {
  list(): Promise<Note[]>;
  getById(id: NoteId): Promise<Note | null>;
  save(note: Note): Promise<void>;
}

export interface BillRepository {
  list(): Promise<Bill[]>;
  getById(id: BillId): Promise<Bill | null>;
  save(bill: Bill): Promise<void>;
}

export interface IdGenerator {
  next(): TaskId;
}

export interface Clock {
  now(): Date;
}
