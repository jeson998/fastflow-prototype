import { describe, expect, it } from "vitest";
import { InMemoryOutboxRepository } from "./in-memory-outbox";
import { flushOutbox } from "./outbox";

const change = (id: string) => ({
  id,
  workspaceId: "personal",
  deviceId: "device_1",
  entityType: "task" as const,
  entityId: id,
  operation: "upsert" as const,
  version: 1,
  payload: { id },
  occurredAt: `2026-07-29T08:00:0${id}.000Z`,
});

describe("flushOutbox", () => {
  it("确认的变更会被标记为已发送", async () => {
    const outbox = new InMemoryOutboxRepository();
    await outbox.enqueue(change("1"));
    await outbox.enqueue(change("2"));

    const result = await flushOutbox(outbox, {
      push: async (changes) => ({ acceptedIds: changes.map((item) => item.id) }),
    });

    expect(result).toEqual({ sent: 2, failed: 0 });
    expect(await outbox.listPending(10)).toEqual([]);
  });

  it("网络失败保留 outbox 并记录重试错误", async () => {
    const outbox = new InMemoryOutboxRepository();
    await outbox.enqueue(change("3"));

    const result = await flushOutbox(outbox, {
      push: async () => {
        throw new Error("离线");
      },
    });

    expect(result).toEqual({ sent: 0, failed: 1 });
    expect((await outbox.listPending(10))[0]).toMatchObject({ attempts: 1, lastError: "离线" });
  });
});
