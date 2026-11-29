import type { Bill, Task } from "@fastflow/domain";
import {
  SqliteBillRepository,
  SqliteKeyValueStore,
  SqliteNoteRepository,
  SqliteOutboxRepository,
  SqliteRemoteChangeApplier,
  SqliteSyncCursorStore,
  SqliteTaskRepository,
  initializeSqliteStorage,
  type SqliteDriver,
  type SqliteStatement,
} from "@fastflow/storage/sqlite";
import { FastFlowApiClient, syncWorkspace } from "@fastflow/sync";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { InMemoryApiRepository } from "./repository";

class IsolatedSqliteClientDriver implements SqliteDriver {
  private readonly entities = new Map<string, string>();
  private readonly outbox = new Map<string, { payload: string; status: string; occurred_at: string }>();
  private readonly meta = new Map<string, string>();

  async executeBatch(statements: SqliteStatement[]): Promise<void> {
    for (const stmt of statements) {
      await this.execute(stmt.sql, stmt.params);
    }
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (/^CREATE (TABLE|INDEX) IF NOT EXISTS/i.test(normalized)) return;
    if (/^INSERT INTO fastflow_entities/i.test(normalized)) {
      const [entityType, id, payload] = params as [string, string, string];
      this.entities.set(`${entityType}:${id}`, payload);
      return;
    }
    if (/^DELETE FROM fastflow_entities WHERE entity_type = \? AND id = \?$/i.test(normalized)) {
      const [entityType, id] = params as [string, string];
      this.entities.delete(`${entityType}:${id}`);
      return;
    }
    if (/^DELETE FROM fastflow_entities WHERE entity_type = \?$/i.test(normalized)) {
      const [entityType] = params as [string];
      for (const key of [...this.entities.keys()]) {
        if (key.startsWith(`${entityType}:`)) this.entities.delete(key);
      }
      return;
    }
    if (/^INSERT INTO fastflow_outbox/i.test(normalized)) {
      const [id, payload, status, occurredAt] = params as [string, string, string, string];
      this.outbox.set(id, { payload, status, occurred_at: occurredAt });
      return;
    }
    if (/^UPDATE fastflow_outbox SET payload = \?, status = \? WHERE id = \?$/i.test(normalized)) {
      const [payload, status, id] = params as [string, string, string];
      const existing = this.outbox.get(id);
      if (existing) this.outbox.set(id, { ...existing, payload, status });
      return;
    }
    if (/^UPDATE fastflow_outbox SET payload = \? WHERE id = \?$/i.test(normalized)) {
      const [payload, id] = params as [string, string];
      const existing = this.outbox.get(id);
      if (existing) this.outbox.set(id, { ...existing, payload });
      return;
    }
    if (/^INSERT INTO fastflow_meta/i.test(normalized)) {
      const [id, payload] = params as [string, string];
      this.meta.set(id, payload);
      return;
    }
    if (/^DELETE FROM fastflow_meta WHERE id = \?$/i.test(normalized)) {
      const [id] = params as [string];
      this.meta.delete(id);
      return;
    }
    throw new Error(`Unsupported execute SQL: ${normalized}`);
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (/^SELECT payload FROM fastflow_entities WHERE entity_type = \? AND id = \?$/i.test(normalized)) {
      const [entityType, id] = params as [string, string];
      const payload = this.entities.get(`${entityType}:${id}`);
      return (payload ? [{ payload }] : []) as T[];
    }
    if (/^SELECT payload FROM fastflow_entities WHERE entity_type = \?$/i.test(normalized)) {
      const [entityType] = params as [string];
      const prefix = `${entityType}:`;
      return [...this.entities.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([, payload]) => ({ payload })) as T[];
    }
    if (/^SELECT payload FROM fastflow_outbox WHERE status = \? ORDER BY occurred_at ASC LIMIT \?$/i.test(normalized)) {
      const [status, limit] = params as [string, number];
      return [...this.outbox.values()]
        .filter((row) => row.status === status)
        .sort((left, right) => left.occurred_at.localeCompare(right.occurred_at))
        .slice(0, limit)
        .map((row) => ({ payload: row.payload })) as T[];
    }
    if (/^SELECT payload FROM fastflow_outbox WHERE id = \?$/i.test(normalized)) {
      const [id] = params as [string];
      const row = this.outbox.get(id);
      return (row ? [{ payload: row.payload }] : []) as T[];
    }
    if (/^SELECT payload FROM fastflow_meta WHERE id = \?$/i.test(normalized)) {
      const [id] = params as [string];
      const payload = this.meta.get(id);
      return (payload ? [{ payload }] : []) as T[];
    }
    throw new Error(`Unsupported query SQL: ${normalized}`);
  }
}

async function createClientStack() {
  const driver = new IsolatedSqliteClientDriver();
  await initializeSqliteStorage(driver);
  const kv = new SqliteKeyValueStore(driver);
  return {
    tasks: new SqliteTaskRepository(driver),
    notes: new SqliteNoteRepository(driver),
    bills: new SqliteBillRepository(driver),
    outbox: new SqliteOutboxRepository(driver),
    cursors: new SqliteSyncCursorStore(kv),
    applier: new SqliteRemoteChangeApplier(driver),
  };
}

describe("Two-client team cloud sync E2E (real HTTP Fastify + SQLite repositories)", () => {
  const runningApps: ReturnType<typeof buildApp>[] = [];

  afterEach(async () => {
    await Promise.all(runningApps.splice(0).map((instance) => instance.close()));
  });

  it("syncs a kanban task and reimbursable bill from Client A to Client B over HTTP with idempotent re-sync", async () => {
    const server = buildApp(new InMemoryApiRepository());
    runningApps.push(server);
    const baseUrl = await server.listen({ host: "127.0.0.1", port: 0 });

    // Health check endpoint
    const anonClient = new FastFlowApiClient(baseUrl, () => null);
    await expect(anonClient.health()).resolves.toEqual({ status: "ok" });

    // 1. Register Client A & Client B and create their devices
    const authA = await anonClient.register({
      email: "alice@studio.fastflow.dev",
      password: "team-password-1",
      displayName: "林致远",
    });
    const clientA = new FastFlowApiClient(baseUrl, () => authA.token);
    const deviceA = await clientA.createDevice({ name: "Windows Desktop", platform: "windows" });

    const authB = await anonClient.register({
      email: "bob@studio.fastflow.dev",
      password: "team-password-2",
      displayName: "周明远",
    });
    const clientB = new FastFlowApiClient(baseUrl, () => authB.token);
    const deviceB = await clientB.createDevice({ name: "Web Chrome", platform: "web" });

    // 2. Client A shares its workspace with Client B; Client B discovers and switches to it
    await clientA.inviteWorkspaceMember(authA.workspaceId, {
      email: "bob@studio.fastflow.dev",
      role: "member",
    });
    const workspacesB = await clientB.listWorkspaces();
    expect(workspacesB.workspaces).toContainEqual(expect.objectContaining({ id: authA.workspaceId, role: "member" }));
    const sharedWorkspaceId = authA.workspaceId;

    const storeA = await createClientStack();
    const storeB = await createClientStack();

    // 3. Client A creates a task (with kanban column, project, subtasks) and a reimbursable bill
    const taskFromA: Task = {
      id: "task-sync-e2e-1",
      title: "完成 Phase 1 桌面端 SQLite 与云同步验收",
      projectId: "p-core",
      assigneeId: "me",
      collaboratorIds: ["zhou"],
      priority: "high",
      dueDate: "2026-12-01",
      column: "doing",
      completed: false,
      createdAt: "2026-11-29T09:00:00.000Z",
      updatedAt: "2026-11-29T09:00:00.000Z",
      version: 1,
      deviceId: deviceA.id,
      subtasks: [{ id: "st-sync-1", title: "验证双端拉取一致性", done: false }],
      blockedByIds: [],
      startDate: "2026-11-29",
      sourceNoteId: null,
      summary: "跨端看板泳道与扩展字段同步验证",
    };

    const billFromA: Bill = {
      id: "bill-sync-e2e-1",
      title: "客户拜访高铁票报销",
      amount: 426.5,
      direction: "out",
      category: "差旅",
      projectId: "p-core",
      ownerId: "me",
      date: "2026-11-29",
      createdAt: "2026-11-29T09:01:00.000Z",
      updatedAt: "2026-11-29T09:01:00.000Z",
      sourceNoteId: null,
      version: 1,
      deviceId: deviceA.id,
      scope: "project",
      reimbursementStatus: "approving",
      receiptNote: "电子发票已核验",
      payerId: "me",
    };

    await storeA.tasks.save(taskFromA);
    await storeA.bills.save(billFromA);
    await storeA.outbox.enqueue({
      id: "chg-a-task-1",
      workspaceId: sharedWorkspaceId,
      deviceId: deviceA.id,
      entityType: "task",
      entityId: taskFromA.id,
      operation: "upsert",
      version: taskFromA.version,
      payload: taskFromA,
      occurredAt: "2026-11-29T09:00:00.000Z",
    });
    await storeA.outbox.enqueue({
      id: "chg-a-bill-1",
      workspaceId: sharedWorkspaceId,
      deviceId: deviceA.id,
      entityType: "bill",
      entityId: billFromA.id,
      operation: "upsert",
      version: billFromA.version,
      payload: billFromA,
      occurredAt: "2026-11-29T09:01:00.000Z",
    });

    // 4. Client A pushes changes to Fastify /sync/push
    const pushResultA = await syncWorkspace(sharedWorkspaceId, storeA.outbox, clientA, storeA.cursors, storeA.applier);
    expect(pushResultA).toEqual({ sent: 2, failed: 0, received: 2 });

    // 5. Client B pulls changes from Fastify /sync/pull and verifies exact match
    const pullResultB = await syncWorkspace(sharedWorkspaceId, storeB.outbox, clientB, storeB.cursors, storeB.applier);
    expect(pullResultB).toEqual({ sent: 0, failed: 0, received: 2 });
    expect(await storeB.tasks.list()).toEqual([taskFromA]);
    expect(await storeB.bills.list()).toEqual([billFromA]);

    // 6. Second sync on both clients must be strictly idempotent with zero duplicates
    const secondSyncB = await syncWorkspace(sharedWorkspaceId, storeB.outbox, clientB, storeB.cursors, storeB.applier);
    const secondSyncA = await syncWorkspace(sharedWorkspaceId, storeA.outbox, clientA, storeA.cursors, storeA.applier);
    expect(secondSyncB).toEqual({ sent: 0, failed: 0, received: 0 });
    expect(secondSyncA).toEqual({ sent: 0, failed: 0, received: 0 });
    expect(await storeB.tasks.list()).toHaveLength(1);
    expect(await storeB.bills.list()).toHaveLength(1);

    // 7. Client B advances reimbursement status & moves task column -> pushes -> Client A pulls
    const updatedTaskFromB: Task = {
      ...taskFromA,
      column: "review",
      updatedAt: "2026-11-29T09:05:00.000Z",
      version: 2,
      deviceId: deviceB.id,
    };
    const updatedBillFromB: Bill = {
      ...billFromA,
      reimbursementStatus: "payout",
      updatedAt: "2026-11-29T09:06:00.000Z",
      version: 2,
      deviceId: deviceB.id,
    };
    await storeB.tasks.save(updatedTaskFromB);
    await storeB.bills.save(updatedBillFromB);
    await storeB.outbox.enqueue({
      id: "chg-b-task-2",
      workspaceId: sharedWorkspaceId,
      deviceId: deviceB.id,
      entityType: "task",
      entityId: updatedTaskFromB.id,
      operation: "upsert",
      version: 2,
      payload: updatedTaskFromB,
      occurredAt: "2026-11-29T09:05:00.000Z",
    });
    await storeB.outbox.enqueue({
      id: "chg-b-bill-2",
      workspaceId: sharedWorkspaceId,
      deviceId: deviceB.id,
      entityType: "bill",
      entityId: updatedBillFromB.id,
      operation: "upsert",
      version: 2,
      payload: updatedBillFromB,
      occurredAt: "2026-11-29T09:06:00.000Z",
    });

    const pushResultB = await syncWorkspace(sharedWorkspaceId, storeB.outbox, clientB, storeB.cursors, storeB.applier);
    expect(pushResultB).toEqual({ sent: 2, failed: 0, received: 2 });

    const pullResultA = await syncWorkspace(sharedWorkspaceId, storeA.outbox, clientA, storeA.cursors, storeA.applier);
    expect(pullResultA).toEqual({ sent: 0, failed: 0, received: 2 });
    expect(await storeA.tasks.getById(taskFromA.id)).toEqual(updatedTaskFromB);
    expect(await storeA.bills.getById(billFromA.id)).toEqual(updatedBillFromB);
  });
});
