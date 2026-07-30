import type { OutboxRepository, SyncTransport } from "./outbox";
import { flushOutbox } from "./outbox";
import type { SyncChange, SyncPullResponse } from "./protocol";

export interface PullTransport extends SyncTransport {
  pull(workspaceId: string, cursor: string | null): Promise<SyncPullResponse>;
}

export interface SyncCursorStore {
  get(workspaceId: string): Promise<string | null>;
  set(workspaceId: string, cursor: string | null): Promise<void>;
}

export interface RemoteChangeApplier {
  apply(change: SyncChange): Promise<void>;
}

export async function syncWorkspace(
  workspaceId: string,
  outbox: OutboxRepository,
  transport: PullTransport,
  cursors: SyncCursorStore,
  applier: RemoteChangeApplier,
): Promise<{ sent: number; failed: number; received: number }> {
  const pushed = await flushOutbox(outbox, transport);
  const cursor = await cursors.get(workspaceId);
  const pulled = await transport.pull(workspaceId, cursor);
  for (const change of pulled.changes) await applier.apply(change);
  await cursors.set(workspaceId, pulled.nextCursor);
  return { ...pushed, received: pulled.changes.length };
}
