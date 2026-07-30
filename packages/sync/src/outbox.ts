import type { OutboxItem, SyncChange } from "./protocol";

export interface OutboxRepository {
  listPending(limit: number): Promise<OutboxItem[]>;
  enqueue(change: SyncChange): Promise<void>;
  markSent(ids: string[]): Promise<void>;
  markFailed(id: string, message: string): Promise<void>;
}

export interface SyncTransport {
  push(changes: SyncChange[]): Promise<{ acceptedIds: string[] }>;
}

export async function flushOutbox(
  repository: OutboxRepository,
  transport: SyncTransport,
  batchSize = 50,
): Promise<{ sent: number; failed: number }> {
  const pending = await repository.listPending(batchSize);
  if (pending.length === 0) return { sent: 0, failed: 0 };

  try {
    const response = await transport.push(pending);
    const accepted = new Set(response.acceptedIds);
    const rejected = pending.filter((item) => !accepted.has(item.id));
    if (response.acceptedIds.length > 0) await repository.markSent(response.acceptedIds);
    await Promise.all(rejected.map((item) => repository.markFailed(item.id, "服务端未接受该变更")));
    return { sent: response.acceptedIds.length, failed: rejected.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "同步请求失败";
    await Promise.all(pending.map((item) => repository.markFailed(item.id, message)));
    return { sent: 0, failed: pending.length };
  }
}
