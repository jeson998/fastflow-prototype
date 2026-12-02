import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  IndexedDbOutboxRepository,
  IndexedDbReceiptBlobStore,
  IndexedDbTaskRepository,
  initializeIndexedDbStorage,
} from "./indexeddb-repositories";
import {
  IndexedDbFinanceBudgetStore,
  IndexedDbKeyValueStore,
  IndexedDbRemoteChangeApplier,
} from "./browser-sync-state";
import { exportWorkspace, importWorkspace, WorkspaceSnapshotValidationError } from "./workspace-transfer";

const localValues = new Map<string, string>();

Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => localValues.get(key) ?? null,
    setItem: (key: string, value: string) => localValues.set(key, value),
    removeItem: (key: string) => localValues.delete(key),
    clear: () => localValues.clear(),
  },
  configurable: true,
});

describe("IndexedDB storage", () => {
  beforeEach(async () => {
    localValues.clear();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("fastflow");
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });

  it("一次性迁移 localStorage 中的任务", async () => {
    localStorage.setItem(
      "fastflow.tasks.v1",
      JSON.stringify([{ id: "legacy_1", title: "迁移已有任务", completed: false }]),
    );

    await initializeIndexedDbStorage();
    const repository = new IndexedDbTaskRepository();

    expect(await repository.list()).toEqual([
      { id: "legacy_1", title: "迁移已有任务", completed: false, version: 1, deviceId: null },
    ]);
  });

  it("保存任务后可再次读取", async () => {
    await initializeIndexedDbStorage();
    const repository = new IndexedDbTaskRepository();
    const task = {
      id: "task_1",
      title: "离线保存",
      projectId: null,
      assigneeId: "me",
      collaboratorIds: ["m-chen"],
      priority: "high" as const,
      startDate: "2026-11-28",
      dueDate: "2026-12-01",
      estimateHours: 3.5,
      isMilestone: true,
      recurrence: { frequency: "monthly" as const, interval: 1 },
      comments: [
        {
          id: "c-1",
          authorId: "me",
          authorName: "林致远",
          content: "确认排期无冲突",
          createdAt: "2026-11-28T08:00:00.000Z",
        },
      ],
      column: "doing" as const,
      completed: false,
      createdAt: "2026-07-29T08:00:00.000Z",
      updatedAt: "2026-07-29T08:00:00.000Z",
      version: 2,
      deviceId: null,
    };

    await repository.save(task);

    expect(await repository.getById("task_1")).toEqual(task);
  });

  it("导出并导入备份会替换本地工作区", async () => {
    await importWorkspace({
      format: "fastflow-workspace",
      version: 1,
      exportedAt: "2026-07-29T08:00:00.000Z",
      tasks: [
        {
          id: "imported_task",
          title: "从备份恢复",
          projectId: null,
          assigneeId: "me",
          collaboratorIds: [],
          priority: null,
          dueDate: null,
          column: null,
          completed: false,
          createdAt: "2026-07-29T08:00:00.000Z",
          updatedAt: "2026-07-29T08:00:00.000Z",
        },
      ],
      notes: [],
      bills: [],
    });

    expect((await exportWorkspace()).tasks.map((task) => task.id)).toEqual(["imported_task"]);
  });

  it("拒绝无效备份", async () => {
    await expect(importWorkspace({ format: "unknown" })).rejects.toBeInstanceOf(WorkspaceSnapshotValidationError);
  });

  it("将未同步变更持久化在 outbox", async () => {
    await initializeIndexedDbStorage();
    const outbox = new IndexedDbOutboxRepository();
    await outbox.enqueue({
      id: "change_1",
      workspaceId: "personal",
      deviceId: "device_1",
      entityType: "task",
      entityId: "task_1",
      operation: "upsert",
      version: 1,
      payload: { id: "task_1" },
      occurredAt: "2026-07-29T08:00:00.000Z",
    });

    await outbox.markFailed("change_1", "离线");

    expect(await outbox.listPending(10)).toMatchObject([{ id: "change_1", attempts: 1, lastError: "离线" }]);
  });

  it("持久化会话和游标等元数据", async () => {
    await initializeIndexedDbStorage();
    const store = new IndexedDbKeyValueStore();
    await store.set("test-meta", { cursor: "change-1" });
    await expect(store.get<{ cursor: string }>("test-meta")).resolves.toEqual({ cursor: "change-1" });
    await store.remove("test-meta");
    await expect(store.get("test-meta")).resolves.toBeNull();
  });

  it("应用远端删除变更", async () => {
    await initializeIndexedDbStorage();
    const tasks = new IndexedDbTaskRepository();
    await tasks.save({
      id: "delete_me",
      title: "Delete",
      projectId: null,
      assigneeId: "me",
      collaboratorIds: [],
      priority: null,
      dueDate: null,
      column: null,
      completed: false,
      createdAt: "2026-07-29T08:00:00.000Z",
      updatedAt: "2026-07-29T08:00:00.000Z",
      version: 1,
      deviceId: null,
    });
    await new IndexedDbRemoteChangeApplier().apply({
      id: "delete_change",
      workspaceId: "w",
      deviceId: "d",
      entityType: "task",
      entityId: "delete_me",
      operation: "delete",
      version: 1,
      payload: null,
      occurredAt: "2026-07-29T08:00:00.000Z",
    });
    await expect(tasks.getById("delete_me")).resolves.toBeNull();
  });

  it("uses a tombstone so a stale upsert cannot resurrect a deleted task", async () => {
    await initializeIndexedDbStorage();
    const tasks = new IndexedDbTaskRepository();
    const applier = new IndexedDbRemoteChangeApplier();
    await applier.apply({
      id: "delete_v2",
      workspaceId: "w",
      deviceId: "d",
      entityType: "task",
      entityId: "deleted_task",
      operation: "delete",
      version: 2,
      payload: null,
      occurredAt: "2026-07-30T08:00:00.000Z",
    });
    await applier.apply({
      id: "stale_upsert",
      workspaceId: "w",
      deviceId: "d",
      entityType: "task",
      entityId: "deleted_task",
      operation: "upsert",
      version: 1,
      payload: {
        id: "deleted_task",
        title: "Must stay deleted",
        projectId: null,
        assigneeId: "me",
        collaboratorIds: [],
        priority: null,
        dueDate: null,
        column: null,
        completed: false,
        createdAt: "2026-07-29T08:00:00.000Z",
        updatedAt: "2026-07-29T08:00:00.000Z",
        version: 1,
        deviceId: "d",
      },
      occurredAt: "2026-07-29T08:00:00.000Z",
    });
    await expect(tasks.getById("deleted_task")).resolves.toBeNull();
  });

  it("不用旧版本的远端变更覆盖本地更新", async () => {
    await initializeIndexedDbStorage();
    const tasks = new IndexedDbTaskRepository();
    await tasks.save({
      id: "newer",
      title: "Local",
      projectId: null,
      assigneeId: "me",
      collaboratorIds: [],
      priority: null,
      dueDate: null,
      column: null,
      completed: false,
      createdAt: "2026-07-29T08:00:00.000Z",
      updatedAt: "2026-07-30T08:00:00.000Z",
      version: 2,
      deviceId: "local",
    });
    await new IndexedDbRemoteChangeApplier().apply({
      id: "older_change",
      workspaceId: "w",
      deviceId: "remote",
      entityType: "task",
      entityId: "newer",
      operation: "upsert",
      version: 1,
      payload: {
        id: "newer",
        title: "Remote",
        projectId: null,
        assigneeId: "me",
        collaboratorIds: [],
        priority: null,
        dueDate: null,
        column: null,
        completed: false,
        createdAt: "2026-07-29T08:00:00.000Z",
        updatedAt: "2026-07-29T08:00:00.000Z",
        version: 1,
        deviceId: "remote",
      },
      occurredAt: "2026-07-29T08:00:00.000Z",
    });
    await expect(tasks.getById("newer")).resolves.toMatchObject({ title: "Local", version: 2 });
  });

  it("持久化预算配置并在导出/导入备份中完整保留", async () => {
    await initializeIndexedDbStorage();
    const budgetStore = new IndexedDbFinanceBudgetStore();
    await budgetStore.set({
      monthlyTeamBudget: 18000,
      personalMonthlyBudget: 3500,
      projectBudgets: { "p-core": 11000, "p-client": 9500 },
    });

    const snapshot = await exportWorkspace();
    expect(snapshot.budgets).toMatchObject({
      monthlyTeamBudget: 18000,
      projectBudgets: { "p-core": 11000, "p-client": 9500 },
    });

    await budgetStore.clear();
    expect(await budgetStore.get()).toBeNull();

    await importWorkspace(snapshot);
    expect(await budgetStore.get()).toMatchObject({
      monthlyTeamBudget: 18000,
      projectBudgets: { "p-core": 11000, "p-client": 9500 },
    });
  });

  it("在独立 receipt_blobs store 中读写与删除票据凭证", async () => {
    await initializeIndexedDbStorage();
    const store = new IndexedDbReceiptBlobStore();
    const sha = "c".repeat(64);
    await store.put({
      sha256: sha,
      mime: "image/webp",
      dataUrl: "data:image/webp;base64,UklGRg==",
      sizeBytes: 1234,
      width: 800,
      height: 600,
      createdAt: "2026-11-28T10:00:00.000Z",
    });
    expect(await store.get(sha)).toMatchObject({ sha256: sha, sizeBytes: 1234 });
    await store.remove(sha);
    expect(await store.get(sha)).toBeNull();
  });
});
