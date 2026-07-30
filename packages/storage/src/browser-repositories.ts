import type { BillRepository, NoteRepository, TaskRepository } from "@fastflow/application";
import type { Bill, BillId, Note, NoteId, Task, TaskId } from "@fastflow/domain";

class BrowserCollectionRepository<T extends { id: string }> {
  constructor(private readonly storageKey: string) {}

  async list(): Promise<T[]> {
    const raw = window.localStorage.getItem(this.storageKey);
    if (!raw) return [];
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? (value as T[]) : [];
    } catch {
      return [];
    }
  }

  async getById(id: string): Promise<T | null> {
    return (await this.list()).find((item) => item.id === id) ?? null;
  }

  async save(item: T): Promise<void> {
    const items = await this.list();
    const index = items.findIndex((current) => current.id === item.id);
    if (index === -1) items.push(item);
    else items[index] = item;
    window.localStorage.setItem(this.storageKey, JSON.stringify(items));
  }
}

export class BrowserTaskRepository extends BrowserCollectionRepository<Task> implements TaskRepository {
  constructor() {
    super("fastflow.tasks.v1");
  }
  override getById(id: TaskId): Promise<Task | null> {
    return super.getById(id);
  }
}

export class BrowserNoteRepository extends BrowserCollectionRepository<Note> implements NoteRepository {
  constructor() {
    super("fastflow.notes.v1");
  }
  override getById(id: NoteId): Promise<Note | null> {
    return super.getById(id);
  }
}

export class BrowserBillRepository extends BrowserCollectionRepository<Bill> implements BillRepository {
  constructor() {
    super("fastflow.bills.v1");
  }
  override getById(id: BillId): Promise<Bill | null> {
    return super.getById(id);
  }
}
