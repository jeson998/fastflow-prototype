import { describe, expect, it } from "vitest";
import { InMemoryOutboxRepository } from "./in-memory-outbox";
import { syncWorkspace, type RemoteChangeApplier, type SyncCursorStore } from "./workspace-sync";
import type { SyncChange } from "./protocol";

const change: SyncChange = {
  id: "c1",
  workspaceId: "w1",
  deviceId: "d1",
  entityType: "task",
  entityId: "t1",
  operation: "upsert",
  version: 1,
  payload: { title: "Sync" },
  occurredAt: "2026-07-29T08:00:00.000Z",
};

describe("syncWorkspace", () => {
  it("pushes local changes, applies pulled changes, and advances the cursor", async () => {
    const outbox = new InMemoryOutboxRepository();
    await outbox.enqueue(change);
    let cursor: string | null = null;
    const applied: SyncChange[] = [];
    const transport = {
      push: async () => ({ acceptedIds: ["c1"] }),
      pull: async () => ({ changes: [{ ...change, id: "c2", entityId: "t2" }], nextCursor: "c2" }),
    };
    const cursors: SyncCursorStore = {
      get: async () => cursor,
      set: async (_workspaceId, next) => {
        cursor = next;
      },
    };
    const applier: RemoteChangeApplier = {
      apply: async (next) => {
        applied.push(next);
      },
    };
    await expect(syncWorkspace("w1", outbox, transport, cursors, applier)).resolves.toEqual({
      sent: 1,
      failed: 0,
      received: 1,
    });
    expect(applied.map((item) => item.id)).toEqual(["c2"]);
    expect(cursor).toBe("c2");
  });
});
