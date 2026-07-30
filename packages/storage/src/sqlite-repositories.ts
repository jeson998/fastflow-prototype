import type { BillRepository, NoteRepository, TaskRepository } from "@fastflow/application";
import type { Bill, BillId, Note, NoteId, Task, TaskId } from "@fastflow/domain";

export interface SqliteDriver {
  execute(sql: string, params?: unknown[]): Promise<void>;
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

export async function initializeSqliteStorage(driver: SqliteDriver): Promise<void> {
  await driver.execute(
    "CREATE TABLE IF NOT EXISTS fastflow_entities (entity_type TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (entity_type, id))",
  );
}

class SqliteCollectionRepository<T extends { id: string }> {
  constructor(
    private readonly driver: SqliteDriver,
    private readonly entityType: string,
  ) {}

  async list(): Promise<T[]> {
    const rows = await this.driver.query<{ payload: string }>(
      "SELECT payload FROM fastflow_entities WHERE entity_type = ?",
      [this.entityType],
    );
    return rows.map((row) => JSON.parse(row.payload) as T);
  }

  async getById(id: string): Promise<T | null> {
    const rows = await this.driver.query<{ payload: string }>(
      "SELECT payload FROM fastflow_entities WHERE entity_type = ? AND id = ?",
      [this.entityType, id],
    );
    return rows[0] ? (JSON.parse(rows[0].payload) as T) : null;
  }

  async save(item: T): Promise<void> {
    await this.driver.execute(
      "INSERT INTO fastflow_entities (entity_type, id, payload) VALUES (?, ?, ?) ON CONFLICT(entity_type, id) DO UPDATE SET payload = excluded.payload",
      [this.entityType, item.id, JSON.stringify(item)],
    );
  }

  async remove(id: string): Promise<void> {
    await this.driver.execute("DELETE FROM fastflow_entities WHERE entity_type = ? AND id = ?", [this.entityType, id]);
  }
}

export class SqliteTaskRepository extends SqliteCollectionRepository<Task> implements TaskRepository {
  constructor(driver: SqliteDriver) {
    super(driver, "task");
  }
  override getById(id: TaskId): Promise<Task | null> {
    return super.getById(id);
  }
}

export class SqliteNoteRepository extends SqliteCollectionRepository<Note> implements NoteRepository {
  constructor(driver: SqliteDriver) {
    super(driver, "note");
  }
  override getById(id: NoteId): Promise<Note | null> {
    return super.getById(id);
  }
}

export class SqliteBillRepository extends SqliteCollectionRepository<Bill> implements BillRepository {
  constructor(driver: SqliteDriver) {
    super(driver, "bill");
  }
  override getById(id: BillId): Promise<Bill | null> {
    return super.getById(id);
  }
}
