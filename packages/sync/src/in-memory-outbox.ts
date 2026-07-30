import type { OutboxRepository } from "./outbox";
import type { OutboxItem, SyncChange } from "./protocol";

export class InMemoryOutboxRepository implements OutboxRepository {
  private readonly items = new Map<string, OutboxItem>();

  async listPending(limit: number): Promise<OutboxItem[]> {
    return [...this.items.values()]
      .filter((item) => item.status === "pending")
      .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt))
      .slice(0, limit);
  }

  async enqueue(change: SyncChange): Promise<void> {
    this.items.set(change.id, { ...change, attempts: 0, lastError: null, status: "pending" });
  }

  async markSent(ids: string[]): Promise<void> {
    ids.forEach((id) => {
      const item = this.items.get(id);
      if (item) this.items.set(id, { ...item, status: "sent" });
    });
  }

  async markFailed(id: string, message: string): Promise<void> {
    const item = this.items.get(id);
    if (item) this.items.set(id, { ...item, attempts: item.attempts + 1, lastError: message });
  }
}
