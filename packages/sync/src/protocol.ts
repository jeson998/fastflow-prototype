export type SyncEntityType =
  "task" | "note" | "bill" | "project" | "member" | "task_event" | "project_rule" | "orchestration_config";
export type SyncOperation = "upsert" | "delete";

export interface SyncChange {
  id: string;
  workspaceId: string;
  deviceId: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  version: number;
  payload: unknown;
  occurredAt: string;
}

export interface OutboxItem extends SyncChange {
  attempts: number;
  lastError: string | null;
  status: "pending" | "sent";
}

export interface SyncPullResponse {
  changes: SyncChange[];
  nextCursor: string | null;
}
