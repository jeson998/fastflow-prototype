import type { Bill, Note, Project, ProjectDevRule, Task, TaskAuditEvent } from "@fastflow/domain";
import { createDefaultOrchestrationConfigSet } from "@fastflow/domain";
import { beforeEach, describe, expect, it } from "vitest";
import {
  SqliteBillRepository,
  SqliteFinanceBudgetStore,
  SqliteKeyValueStore,
  SqliteMemberRepository,
  SqliteNoteRepository,
  SqliteOrchestrationConfigStore,
  SqliteOutboxRepository,
  SqliteProjectRepository,
  SqliteProjectRuleRepository,
  SqliteReceiptIndexRepository,
  SqliteRemoteChangeApplier,
  SqliteSessionStore,
  SqliteSyncCursorStore,
  SqliteTaskEventRepository,
  SqliteTaskRepository,
  initializeSqliteStorage,
  type SqliteDriver,
  type SqliteStatement,
} from "./sqlite-repositories";
import { exportWorkspace, importWorkspace } from "./workspace-transfer";

class InMemorySqliteDriver implements SqliteDriver {
  readonly tables = new Set<string>();
  private readonly entities = new Map<string, string>();
  private readonly outbox = new Map<string, { payload: string; status: string; occurred_at: string }>();
  private readonly meta = new Map<string, string>();
  private readonly receipts = new Map<
    string,
    {
      id: string;
      bill_id: string | null;
      sha256: string;
      mime: string;
      size_bytes: number;
      thumb_data_url: string;
      local_path: string | null;
      remote_url: string | null;
      created_at: string;
    }
  >();
  private eventSeq = 0;
  private readonly taskEvents: Array<{
    seq: number;
    id: string;
    task_id: string;
    project_id: string | null;
    event_type: string;
    actor_id: string;
    actor_name: string;
    actor_type: string;
    summary: string;
    meta_json: string;
    occurred_at: string;
  }> = [];
  private readonly projectRules = new Map<
    string,
    {
      id: string;
      project_id: string;
      content: string;
      source_task_id: string | null;
      created_by: string;
      status: string;
      version: number;
      created_at: string;
      updated_at: string;
    }
  >();
  private readonly orchestrationConfigs = new Map<
    string,
    { stage_key: string; payload: string; version: number; updated_at: string }
  >();

  async executeBatch(statements: SqliteStatement[]): Promise<void> {
    for (const statement of statements) {
      await this.execute(statement.sql, statement.params);
    }
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (/^CREATE TABLE IF NOT EXISTS fastflow_entities/i.test(normalized)) {
      this.tables.add("fastflow_entities");
      return;
    }
    if (/^CREATE TABLE IF NOT EXISTS fastflow_outbox/i.test(normalized)) {
      this.tables.add("fastflow_outbox");
      return;
    }
    if (/^CREATE INDEX IF NOT EXISTS idx_fastflow_outbox_status_occurred/i.test(normalized)) {
      this.tables.add("idx_fastflow_outbox_status_occurred");
      return;
    }
    if (/^CREATE TABLE IF NOT EXISTS fastflow_meta/i.test(normalized)) {
      this.tables.add("fastflow_meta");
      return;
    }
    if (/^CREATE TABLE IF NOT EXISTS fastflow_receipts/i.test(normalized)) {
      this.tables.add("fastflow_receipts");
      return;
    }
    if (/^CREATE INDEX IF NOT EXISTS idx_fastflow_receipts_sha256/i.test(normalized)) {
      this.tables.add("idx_fastflow_receipts_sha256");
      return;
    }
    if (/^CREATE (?:TABLE|INDEX) IF NOT EXISTS (fastflow_\w+|idx_fastflow_\w+)/i.test(normalized)) {
      const match = normalized.match(/^CREATE (?:TABLE|INDEX) IF NOT EXISTS (\w+)/i);
      if (match?.[1]) this.tables.add(match[1]);
      return;
    }
    if (/^INSERT OR IGNORE INTO fastflow_task_events/i.test(normalized)) {
      const [id, task_id, project_id, event_type, actor_id, actor_name, actor_type, summary, meta_json, occurred_at] =
        params as [string, string, string | null, string, string, string, string, string, string, string];
      if (!this.taskEvents.some((item) => item.id === id)) {
        this.eventSeq += 1;
        this.taskEvents.push({
          seq: this.eventSeq,
          id,
          task_id,
          project_id,
          event_type,
          actor_id,
          actor_name,
          actor_type,
          summary,
          meta_json,
          occurred_at,
        });
      }
      return;
    }
    if (/^DELETE FROM fastflow_task_events$/i.test(normalized)) {
      this.taskEvents.length = 0;
      return;
    }
    if (/^INSERT INTO fastflow_project_rules/i.test(normalized)) {
      const [id, project_id, content, source_task_id, created_by, status, version, created_at, updated_at] = params as [
        string,
        string,
        string,
        string | null,
        string,
        string,
        number,
        string,
        string,
      ];
      this.projectRules.set(id, {
        id,
        project_id,
        content,
        source_task_id,
        created_by,
        status,
        version,
        created_at,
        updated_at,
      });
      return;
    }
    if (/^DELETE FROM fastflow_project_rules WHERE id = \?$/i.test(normalized)) {
      const [id] = params as [string];
      this.projectRules.delete(id);
      return;
    }
    if (/^DELETE FROM fastflow_project_rules$/i.test(normalized)) {
      this.projectRules.clear();
      return;
    }
    if (/^INSERT INTO fastflow_orchestration_configs/i.test(normalized)) {
      const [stage_key, payload, version, updated_at] = params as [string, string, number, string];
      this.orchestrationConfigs.set(stage_key, { stage_key, payload, version, updated_at });
      return;
    }
    if (/^INSERT INTO fastflow_receipts/i.test(normalized)) {
      const [id, bill_id, sha256, mime, size_bytes, thumb_data_url, local_path, remote_url, created_at] = params as [
        string,
        string | null,
        string,
        string,
        number,
        string,
        string | null,
        string | null,
        string,
      ];
      this.receipts.set(id, {
        id,
        bill_id,
        sha256,
        mime,
        size_bytes,
        thumb_data_url,
        local_path,
        remote_url,
        created_at,
      });
      return;
    }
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
    throw new Error(`Unsupported execute SQL in test driver: ${normalized}`);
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
    if (/^SELECT \* FROM fastflow_receipts WHERE bill_id = \? ORDER BY created_at DESC$/i.test(normalized)) {
      const [billId] = params as [string];
      return [...this.receipts.values()].filter((r) => r.bill_id === billId) as T[];
    }
    if (/^SELECT \* FROM fastflow_receipts WHERE sha256 = \? LIMIT 1$/i.test(normalized)) {
      const [sha256] = params as [string];
      const hit = [...this.receipts.values()].find((r) => r.sha256 === sha256);
      return (hit ? [hit] : []) as T[];
    }
    if (/^SELECT \* FROM fastflow_task_events ORDER BY seq DESC LIMIT \?$/i.test(normalized)) {
      const [limit] = params as [number];
      return [...this.taskEvents].sort((a, b) => b.seq - a.seq).slice(0, limit) as T[];
    }
    if (/^SELECT \* FROM fastflow_task_events WHERE task_id = \? ORDER BY seq DESC LIMIT \?$/i.test(normalized)) {
      const [taskId, limit] = params as [string, number];
      return this.taskEvents
        .filter((item) => item.task_id === taskId)
        .sort((a, b) => b.seq - a.seq)
        .slice(0, limit) as T[];
    }
    if (/^SELECT \* FROM fastflow_project_rules ORDER BY created_at DESC$/i.test(normalized)) {
      return [...this.projectRules.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)) as T[];
    }
    if (/^SELECT \* FROM fastflow_project_rules WHERE id = \?$/i.test(normalized)) {
      const [id] = params as [string];
      const hit = this.projectRules.get(id);
      return (hit ? [hit] : []) as T[];
    }
    if (/^SELECT stage_key, payload, version, updated_at FROM fastflow_orchestration_configs$/i.test(normalized)) {
      return [...this.orchestrationConfigs.values()] as T[];
    }
    throw new Error(`Unsupported query SQL in test driver: ${normalized}`);
  }
}

describe("SQLite repositories", () => {
  let driver: InMemorySqliteDriver;

  beforeEach(async () => {
    driver = new InMemorySqliteDriver();
    await initializeSqliteStorage(driver);
  });

  it("initializes required entity, outbox, and metadata tables", () => {
    expect(driver.tables.has("fastflow_entities")).toBe(true);
    expect(driver.tables.has("fastflow_outbox")).toBe(true);
    expect(driver.tables.has("fastflow_meta")).toBe(true);
  });

  it("persists tasks, notes, bills, projects, and members with full extended fields", async () => {
    const tasks = new SqliteTaskRepository(driver);
    const notes = new SqliteNoteRepository(driver);
    const bills = new SqliteBillRepository(driver);
    const projects = new SqliteProjectRepository(driver);
    const members = new SqliteMemberRepository<{ id: string; name: string; role: string }>(driver);

    const task: Task = {
      id: "task-sqlite-1",
      title: "完成 SQLite 仓储直连",
      projectId: "p-core",
      assigneeId: "me",
      collaboratorIds: ["dev-2"],
      priority: "high",
      dueDate: "2026-11-30",
      column: "doing",
      completed: false,
      createdAt: "2026-11-29T01:00:00.000Z",
      updatedAt: "2026-11-29T01:05:00.000Z",
      version: 2,
      deviceId: "dev-win-1",
      subtasks: [{ id: "st-1", title: "开启 WAL 模式", done: true }],
      blockedByIds: ["task-0"],
      startDate: "2026-11-29",
      estimateHours: 6,
      isMilestone: true,
      recurrence: { frequency: "weekly", interval: 1 },
      comments: [
        {
          id: "cmt-1",
          authorId: "me",
          authorName: "林致远",
          content: "已完成桌面端 WAL 验证",
          createdAt: "2026-11-29T01:02:00.000Z",
        },
      ],
      sourceNoteId: "note-1",
      summary: "确保重启后全部看板与扩展字段不丢失",
    };

    const note: Note = {
      id: "note-1",
      content: "把 Tauri 桌面端收口到单一 rusqlite 驱动",
      tags: ["架构", "桌面端"],
      pinned: true,
      status: "converted",
      links: [{ type: "task", id: "task-sqlite-1" }],
      convertedTo: [{ type: "task", id: "task-sqlite-1" }],
      createdAt: "2026-11-29T00:30:00.000Z",
      updatedAt: "2026-11-29T01:05:00.000Z",
      version: 2,
      deviceId: "dev-win-1",
    };

    const bill: Bill = {
      id: "bill-1",
      title: "团队差旅高铁票",
      amount: 553.5,
      direction: "out",
      flowType: "reimbursement",
      type: "expense",
      category: "差旅",
      projectId: "p-core",
      ownerId: "me",
      date: "2026-11-29",
      occurredOn: "2026-11-29",
      createdAt: "2026-11-29T02:00:00.000Z",
      updatedAt: "2026-11-29T02:10:00.000Z",
      sourceNoteId: null,
      version: 2,
      deviceId: "dev-win-1",
      scope: "project",
      account: "个人垫付",
      reimbursementStatus: "pending_payout",
      invoiceNo: "FP-20261129-01",
      receiptNote: "电子发票已上传",
      payerId: "me",
      approvedBy: "周予安",
      approvedAt: "2026-11-29T02:08:00.000Z",
    };

    const project: Project = {
      id: "p-core",
      name: "快流核心",
      color: "#B8472E",
      isTeam: true,
      archived: false,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    };

    await Promise.all([
      tasks.save(task),
      notes.save(note),
      bills.save(bill),
      projects.save(project),
      members.replaceAll([{ id: "me", name: "林致远", role: "负责人" }]),
    ]);

    expect(await tasks.getById("task-sqlite-1")).toEqual(task);
    expect(await notes.getById("note-1")).toEqual(note);
    expect(await bills.getById("bill-1")).toEqual(bill);
    expect(await projects.getById("p-core")).toEqual(project);
    expect(await members.list()).toEqual([{ id: "me", name: "林致远", role: "负责人" }]);

    // Verify replaceAll atomically replaces the collection
    await tasks.replaceAll([{ ...task, id: "task-sqlite-2", title: "替换后的任务" }]);
    expect((await tasks.list()).map((item) => item.id)).toEqual(["task-sqlite-2"]);

    // Verify export & import work directly against SQLite stores including finance budgets
    const kv = new SqliteKeyValueStore(driver);
    const budgets = new SqliteFinanceBudgetStore(kv);
    await budgets.set({
      monthlyTeamBudget: 24000,
      personalMonthlyBudget: 4000,
      projectBudgets: { "p-core": 15000, "p-brand": 8000 },
      updatedAt: "2026-11-29T03:00:00.000Z",
    });

    const snapshot = await exportWorkspace({ tasks, notes, bills, budgets });
    expect(snapshot.tasks).toHaveLength(1);
    expect(snapshot.notes).toHaveLength(1);
    expect(snapshot.bills).toHaveLength(1);
    expect(snapshot.budgets).toMatchObject({
      monthlyTeamBudget: 24000,
      projectBudgets: { "p-core": 15000, "p-brand": 8000 },
    });

    await tasks.remove("task-sqlite-2");
    await budgets.clear();
    expect(await tasks.list()).toHaveLength(0);
    expect(await budgets.get()).toBeNull();

    await importWorkspace(snapshot, { tasks, notes, bills, budgets });
    expect((await tasks.list()).map((item) => item.id)).toEqual(["task-sqlite-2"]);
    expect(await budgets.get()).toMatchObject({
      monthlyTeamBudget: 24000,
      projectBudgets: { "p-core": 15000, "p-brand": 8000 },
    });
  });

  it("persists outbox queue ordering, failure retries, and sent transitions", async () => {
    const outbox = new SqliteOutboxRepository(driver);
    await outbox.enqueue({
      id: "chg-2",
      workspaceId: "ws-1",
      deviceId: "dev-1",
      entityType: "bill",
      entityId: "bill-1",
      operation: "upsert",
      version: 1,
      payload: { id: "bill-1" },
      occurredAt: "2026-11-29T09:02:00.000Z",
    });
    await outbox.enqueue({
      id: "chg-1",
      workspaceId: "ws-1",
      deviceId: "dev-1",
      entityType: "task",
      entityId: "task-1",
      operation: "upsert",
      version: 1,
      payload: { id: "task-1" },
      occurredAt: "2026-11-29T09:01:00.000Z",
    });

    expect((await outbox.listPending(10)).map((item) => item.id)).toEqual(["chg-1", "chg-2"]);

    await outbox.markFailed("chg-1", "网络超时");
    expect(await outbox.listPending(1)).toMatchObject([{ id: "chg-1", attempts: 1, lastError: "网络超时" }]);

    await outbox.markSent(["chg-1"]);
    expect((await outbox.listPending(10)).map((item) => item.id)).toEqual(["chg-2"]);
  });

  it("persists auth sessions and workspace sync cursors", async () => {
    const kv = new SqliteKeyValueStore(driver);
    const sessions = new SqliteSessionStore(kv);
    const cursors = new SqliteSyncCursorStore(kv);

    await sessions.set({
      token: "tok-123",
      user: { id: "u-1", email: "alice@fastflow.dev", displayName: "Alice" },
      workspaceId: "ws-team",
      deviceId: "dev-1",
    });
    expect(await sessions.get()).toMatchObject({ workspaceId: "ws-team", deviceId: "dev-1" });
    await sessions.clear();
    expect(await sessions.get()).toBeNull();

    await cursors.set("ws-team", "cursor-99");
    expect(await cursors.get("ws-team")).toBe("cursor-99");
    await cursors.set("ws-team", null);
    expect(await cursors.get("ws-team")).toBeNull();
  });

  it("resolves version conflicts and enforces delete tombstones in SqliteRemoteChangeApplier", async () => {
    const tasks = new SqliteTaskRepository(driver);
    const applier = new SqliteRemoteChangeApplier(driver);

    await tasks.save({
      id: "t-conflict",
      title: "本地最新版本",
      projectId: "p-core",
      assigneeId: "me",
      collaboratorIds: [],
      priority: "high",
      dueDate: null,
      column: "doing",
      completed: false,
      createdAt: "2026-11-29T01:00:00.000Z",
      updatedAt: "2026-11-29T02:00:00.000Z",
      version: 3,
      deviceId: "dev-local",
    });

    // Stale remote upsert (version 2) must not overwrite local version 3
    await applier.apply({
      id: "chg-stale",
      workspaceId: "ws-1",
      deviceId: "dev-remote",
      entityType: "task",
      entityId: "t-conflict",
      operation: "upsert",
      version: 2,
      payload: {
        id: "t-conflict",
        title: "远端旧版本",
        projectId: null,
        assigneeId: "me",
        collaboratorIds: [],
        priority: null,
        dueDate: null,
        column: "week",
        completed: false,
        createdAt: "2026-11-29T01:00:00.000Z",
        updatedAt: "2026-11-29T01:30:00.000Z",
        version: 2,
        deviceId: "dev-remote",
      },
      occurredAt: "2026-11-29T01:30:00.000Z",
    });
    expect(await tasks.getById("t-conflict")).toMatchObject({ title: "本地最新版本", version: 3 });

    // Remote delete at version 4 removes task and records tombstone
    await applier.apply({
      id: "chg-del",
      workspaceId: "ws-1",
      deviceId: "dev-remote",
      entityType: "task",
      entityId: "t-conflict",
      operation: "delete",
      version: 4,
      payload: null,
      occurredAt: "2026-11-29T03:00:00.000Z",
    });
    expect(await tasks.getById("t-conflict")).toBeNull();

    // Stale upsert at version 3 cannot resurrect tombstoned task
    await applier.apply({
      id: "chg-resurrect-stale",
      workspaceId: "ws-1",
      deviceId: "dev-other",
      entityType: "task",
      entityId: "t-conflict",
      operation: "upsert",
      version: 3,
      payload: {
        id: "t-conflict",
        title: "不应复活",
        projectId: null,
        assigneeId: "me",
        collaboratorIds: [],
        priority: null,
        dueDate: null,
        column: "week",
        completed: false,
        createdAt: "2026-11-29T01:00:00.000Z",
        updatedAt: "2026-11-29T02:30:00.000Z",
        version: 3,
        deviceId: "dev-other",
      },
      occurredAt: "2026-11-29T02:30:00.000Z",
    });
    expect(await tasks.getById("t-conflict")).toBeNull();
  });

  it("persists receipt index rows and staging drafts in SQLite", async () => {
    const receipts = new SqliteReceiptIndexRepository(driver);
    const kv = new SqliteKeyValueStore(driver);
    const sha = "b".repeat(64);
    await receipts.save({
      id: "rcpt-1",
      billId: "bill-1",
      sha256: sha,
      mime: "image/webp",
      sizeBytes: 42000,
      thumbDataUrl: "data:image/webp;base64,AAAA",
      localPath: "/data/receipts/bbb.webp",
      createdAt: "2026-11-28T09:00:00.000Z",
    });

    const byBill = await receipts.listByBillId("bill-1");
    expect(byBill).toHaveLength(1);
    expect(byBill[0]?.sha256).toBe(sha);
    const bySha = await receipts.findBySha256(sha);
    expect(bySha?.id).toBe("rcpt-1");

    await kv.set("staging-bills-v1", [{ id: "draft-1", title: "待确认晚餐", amount: 420 }]);
    expect(await kv.get<{ id: string; amount: number }[]>("staging-bills-v1")).toEqual([
      { id: "draft-1", title: "待确认晚餐", amount: 420 },
    ]);
  });

  it("migrates v0.2.0 SQLite data losslessly to v0.3.0 and persists orchestration configs, rules & audit events", async () => {
    const tasks = new SqliteTaskRepository(driver);
    const events = new SqliteTaskEventRepository(driver);
    const rules = new SqliteProjectRuleRepository(driver);
    const orchestration = new SqliteOrchestrationConfigStore(driver);

    // Pre-existing v0.2.0 task with no v0.3.0 fields
    const legacyTask: Task = {
      id: "task-v020",
      title: "历史 v0.2.0 任务",
      projectId: "p-core",
      assigneeId: "me",
      collaboratorIds: [],
      priority: "mid",
      dueDate: "2026-12-01",
      column: "week",
      completed: false,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
      version: 1,
      deviceId: "dev-legacy",
    };
    await tasks.save(legacyTask);

    // Re-running initializeSqliteStorage must be idempotent and preserve existing rows
    await initializeSqliteStorage(driver);
    expect(await tasks.getById("task-v020")).toEqual(legacyTask);
    expect(driver.tables.has("fastflow_orchestration_configs")).toBe(true);
    expect(driver.tables.has("fastflow_project_rules")).toBe(true);
    expect(driver.tables.has("fastflow_task_events")).toBe(true);

    // Edit & persist orchestration config (models + prompts) and reset a single stage
    const defaults = createDefaultOrchestrationConfigSet("2026-12-13T10:00:00.000Z");
    const customConfig = {
      ...defaults,
      version: 2,
      stages: {
        ...defaults.stages,
        triage_decompose: {
          ...defaults.stages.triage_decompose,
          modelId: "gpt-5.4",
          provider: "openai" as const,
          systemPromptTemplate: "自定义拆单提示词 {{project_name}} {{project_rules}}",
          templateVersion: 2,
        },
      },
    };
    await orchestration.set(customConfig);
    const loadedConfig = await orchestration.get();
    expect(loadedConfig.stages.triage_decompose.modelId).toBe("gpt-5.4");
    expect(loadedConfig.stages.triage_decompose.systemPromptTemplate).toContain("自定义拆单提示词");

    const afterReset = await orchestration.resetStage("triage_decompose");
    expect(afterReset.stages.triage_decompose.modelId).toBe("claude-opus-4-6");
    expect(afterReset.stages.triage_decompose.templateVersion).toBe(1);

    // Persist project dev rule & audit event
    const rule: ProjectDevRule = {
      id: "rule-1",
      projectId: "p-core",
      content: "严禁使用原生 select，必须使用芯片选择器",
      sourceTaskId: "task-v020",
      createdBy: "林致远",
      status: "active",
      version: 1,
      createdAt: "2026-12-13T10:05:00.000Z",
      updatedAt: "2026-12-13T10:05:00.000Z",
    };
    await rules.save(rule);
    expect((await rules.list()).map((r) => r.content)).toContain(rule.content);

    const auditEvent: TaskAuditEvent = {
      id: "evt-1",
      taskId: "task-v020",
      projectId: "p-core",
      eventType: "rule_promoted",
      actorId: "me",
      actorName: "林致远",
      actorType: "human",
      summary: "打回并沉淀项目规范",
      occurredAt: "2026-12-13T10:05:00.000Z",
    };
    await events.append(auditEvent);
    expect(await events.listByTaskId("task-v020")).toHaveLength(1);

    // v0.3.1 lossless persistence for clarificationThread, latestCheckpoint, and deliveryHistory with incremental diffs
    const v031Task: Task = {
      id: "task-v031",
      title: "多轮沟通与增量交付单",
      projectId: "p-core",
      assigneeId: "ag-core",
      collaboratorIds: [],
      priority: "high",
      dueDate: null,
      column: "review",
      completed: false,
      createdAt: "2026-12-13T10:10:00.000Z",
      updatedAt: "2026-12-13T10:50:00.000Z",
      version: 4,
      deviceId: "dev-1",
      clarificationThread: [
        {
          id: "clr-1",
          round: 1,
          phase: "mid_coding",
          actorId: "ag-core",
          actorName: "全栈Agent",
          question: "是否保留旧分支？",
          options: ["保留"],
          checkpoint: {
            workBranch: "feat/v031-test",
            completedSummary: "已完成协议层",
            progressStage: 2,
          },
          askedAt: "2026-12-13T10:20:00.000Z",
          humanAnswer: {
            selectedOption: "保留",
            freeText: "继续推进",
            combinedReply: "已选「保留」；补充说明：继续推进",
            answeredBy: "林致远",
            answeredAt: "2026-12-13T10:22:00.000Z",
          },
        },
      ],
      latestCheckpoint: {
        workBranch: "feat/v031-test",
        completedSummary: "已完成协议层",
        progressStage: 2,
      },
      deliveryHistory: [
        {
          id: "r-1",
          round: 1,
          actorId: "ag-core",
          actorName: "全栈Agent",
          actorType: "agent",
          summary: "第 1 版实现",
          deliveredAt: "2026-12-13T10:30:00.000Z",
        },
        {
          id: "r-2",
          round: 2,
          actorId: "ag-core",
          actorName: "全栈Agent",
          actorType: "agent",
          summary: "第 2 版实现",
          changesSinceLastReject: "已按批注补充空状态处理",
          previousRejectReason: "缺少空状态提示",
          deliveredAt: "2026-12-13T10:50:00.000Z",
        },
      ],
    };
    await tasks.save(v031Task);
    const loadedV031 = await tasks.getById("task-v031");
    expect(loadedV031?.clarificationThread).toHaveLength(1);
    expect(loadedV031?.latestCheckpoint?.workBranch).toBe("feat/v031-test");
    expect(loadedV031?.deliveryHistory).toHaveLength(2);
    expect(loadedV031?.deliveryHistory?.[1]?.changesSinceLastReject).toBe("已按批注补充空状态处理");
  });
});
