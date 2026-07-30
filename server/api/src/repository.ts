import type { SyncChange, SyncPullResponse } from "@fastflow/sync";
import type { Pool } from "pg";

export interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
}
export interface DeviceRecord {
  id: string;
  userId: string;
  name: string;
  platform: string;
}
export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
}
export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";
export interface WorkspaceRecord {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface ApiRepository {
  createUser(input: UserRecord): Promise<void>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  createPersonalWorkspace(userId: string): Promise<string>;
  getPersonalWorkspace(userId: string): Promise<string | null>;
  listWorkspaces(userId: string): Promise<WorkspaceRecord[]>;
  getWorkspaceRole(userId: string, workspaceId: string): Promise<WorkspaceRole | null>;
  addWorkspaceMember(workspaceId: string, userId: string, role: Exclude<WorkspaceRole, "owner">): Promise<void>;
  createDevice(input: DeviceRecord): Promise<void>;
  createSession(input: SessionRecord): Promise<void>;
  getSessionUserId(tokenHash: string): Promise<string | null>;
  deleteSession(tokenHash: string): Promise<void>;
  isWorkspaceMember(userId: string, workspaceId: string): Promise<boolean>;
  appendChanges(userId: string, changes: SyncChange[]): Promise<string[]>;
  pullChanges(userId: string, workspaceId: string, cursor: string | null): Promise<SyncPullResponse>;
}

export class InMemoryApiRepository implements ApiRepository {
  private readonly users = new Map<string, UserRecord>();
  private readonly workspaces = new Map<string, Map<string, WorkspaceRole>>();
  private readonly devices = new Map<string, DeviceRecord>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly changes: SyncChange[] = [];

  async createUser(input: UserRecord): Promise<void> {
    this.users.set(input.email, input);
  }
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return this.users.get(email) ?? null;
  }
  async createPersonalWorkspace(userId: string): Promise<string> {
    const workspaceId = `personal_${userId}`;
    this.workspaces.set(workspaceId, new Map([[userId, "owner"]]));
    return workspaceId;
  }
  async getPersonalWorkspace(userId: string): Promise<string | null> {
    const workspaceId = `personal_${userId}`;
    return this.workspaces.has(workspaceId) ? workspaceId : null;
  }
  async listWorkspaces(userId: string): Promise<WorkspaceRecord[]> {
    return [...this.workspaces.entries()]
      .filter(([, members]) => members.has(userId))
      .map(([id, members]) => ({
        id,
        name: id.startsWith("personal_") ? "Personal Workspace" : id,
        role: members.get(userId)!,
      }));
  }
  async getWorkspaceRole(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
    return this.workspaces.get(workspaceId)?.get(userId) ?? null;
  }
  async addWorkspaceMember(workspaceId: string, userId: string, role: Exclude<WorkspaceRole, "owner">): Promise<void> {
    const members = this.workspaces.get(workspaceId);
    if (!members) throw new Error("Workspace not found");
    members.set(userId, role);
  }
  async createDevice(input: DeviceRecord): Promise<void> {
    this.devices.set(input.id, input);
  }
  async createSession(input: SessionRecord): Promise<void> {
    this.sessions.set(input.tokenHash, input);
  }
  async getSessionUserId(tokenHash: string): Promise<string | null> {
    const session = this.sessions.get(tokenHash);
    if (!session || session.expiresAt <= new Date()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    return session.userId;
  }
  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }
  async isWorkspaceMember(userId: string, workspaceId: string): Promise<boolean> {
    return (await this.getWorkspaceRole(userId, workspaceId)) !== null;
  }
  async appendChanges(userId: string, changes: SyncChange[]): Promise<string[]> {
    const accepted: string[] = [];
    for (const change of changes) {
      if (!(await this.isWorkspaceMember(userId, change.workspaceId))) continue;
      if (!this.devices.get(change.deviceId) || this.devices.get(change.deviceId)?.userId !== userId) continue;
      if (!this.changes.some((item) => item.id === change.id)) this.changes.push(change);
      accepted.push(change.id);
    }
    return accepted;
  }
  async pullChanges(userId: string, workspaceId: string, cursor: string | null): Promise<SyncPullResponse> {
    if (!(await this.isWorkspaceMember(userId, workspaceId))) return { changes: [], nextCursor: cursor };
    const workspaceChanges = this.changes
      .filter((change) => change.workspaceId === workspaceId)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    const start = cursor ? Math.max(0, workspaceChanges.findIndex((change) => change.id === cursor) + 1) : 0;
    const changes = workspaceChanges.slice(start, start + 100);
    return { changes, nextCursor: changes.at(-1)?.id ?? cursor };
  }
}

export class PostgresApiRepository implements ApiRepository {
  constructor(private readonly pool: Pool) {}
  async createUser(input: UserRecord): Promise<void> {
    await this.pool.query("INSERT INTO users (id,email,display_name,password_hash) VALUES ($1,$2,$3,$4)", [
      input.id,
      input.email,
      input.displayName,
      input.passwordHash,
    ]);
  }
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const result = await this.pool.query<UserRecord>(
      'SELECT id,email,display_name AS "displayName",password_hash AS "passwordHash" FROM users WHERE email=$1',
      [email],
    );
    return result.rows[0] ?? null;
  }
  async createPersonalWorkspace(userId: string): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<{ id: string }>(
        "INSERT INTO workspaces (name,owner_id) VALUES ('Personal Workspace',$1) RETURNING id",
        [userId],
      );
      const id = result.rows[0]?.id;
      if (!id) throw new Error("Workspace was not created");
      await client.query("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'owner')", [
        id,
        userId,
      ]);
      await client.query("COMMIT");
      return id;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async getPersonalWorkspace(userId: string): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      "SELECT id FROM workspaces WHERE owner_id=$1 ORDER BY created_at LIMIT 1",
      [userId],
    );
    return result.rows[0]?.id ?? null;
  }
  async listWorkspaces(userId: string): Promise<WorkspaceRecord[]> {
    const result = await this.pool.query<WorkspaceRecord>(
      "SELECT w.id,w.name,m.role FROM workspace_members m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=$1 ORDER BY w.created_at",
      [userId],
    );
    return result.rows;
  }
  async getWorkspaceRole(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
    const result = await this.pool.query<{ role: WorkspaceRole }>(
      "SELECT role FROM workspace_members WHERE workspace_id=$1 AND user_id=$2",
      [workspaceId, userId],
    );
    return result.rows[0]?.role ?? null;
  }
  async addWorkspaceMember(workspaceId: string, userId: string, role: Exclude<WorkspaceRole, "owner">): Promise<void> {
    await this.pool.query(
      "INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ($1,$2,$3) ON CONFLICT (workspace_id,user_id) DO UPDATE SET role=EXCLUDED.role",
      [workspaceId, userId, role],
    );
  }
  async createDevice(input: DeviceRecord): Promise<void> {
    await this.pool.query("INSERT INTO devices (id,user_id,name,platform) VALUES ($1,$2,$3,$4)", [
      input.id,
      input.userId,
      input.name,
      input.platform,
    ]);
  }
  async createSession(input: SessionRecord): Promise<void> {
    await this.pool.query("INSERT INTO auth_sessions (token_hash,user_id,expires_at) VALUES ($1,$2,$3)", [
      input.tokenHash,
      input.userId,
      input.expiresAt,
    ]);
  }
  async getSessionUserId(tokenHash: string): Promise<string | null> {
    const result = await this.pool.query<{ userId: string }>(
      'DELETE FROM auth_sessions WHERE token_hash=$1 AND expires_at <= now() RETURNING user_id AS "userId"',
      [tokenHash],
    );
    if (result.rowCount) return null;
    const active = await this.pool.query<{ userId: string }>(
      'SELECT user_id AS "userId" FROM auth_sessions WHERE token_hash=$1 AND expires_at > now()',
      [tokenHash],
    );
    return active.rows[0]?.userId ?? null;
  }
  async deleteSession(tokenHash: string): Promise<void> {
    await this.pool.query("DELETE FROM auth_sessions WHERE token_hash=$1", [tokenHash]);
  }
  async isWorkspaceMember(userId: string, workspaceId: string): Promise<boolean> {
    return (await this.getWorkspaceRole(userId, workspaceId)) !== null;
  }
  async appendChanges(userId: string, changes: SyncChange[]): Promise<string[]> {
    const accepted: string[] = [];
    for (const change of changes) {
      if (!(await this.isWorkspaceMember(userId, change.workspaceId))) continue;
      const device = await this.pool.query("SELECT 1 FROM devices WHERE id=$1 AND user_id=$2", [
        change.deviceId,
        userId,
      ]);
      if (device.rowCount === 0) continue;
      await this.pool.query(
        "INSERT INTO sync_changes (id,workspace_id,device_id,entity_type,entity_id,operation,version,payload,occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING",
        [
          change.id,
          change.workspaceId,
          change.deviceId,
          change.entityType,
          change.entityId,
          change.operation,
          change.version,
          change.payload,
          change.occurredAt,
        ],
      );
      accepted.push(change.id);
    }
    return accepted;
  }
  async pullChanges(userId: string, workspaceId: string, cursor: string | null): Promise<SyncPullResponse> {
    if (!(await this.isWorkspaceMember(userId, workspaceId))) return { changes: [], nextCursor: cursor };
    const result = await this.pool.query<SyncChange>(
      'SELECT id,workspace_id AS "workspaceId",device_id AS "deviceId",entity_type AS "entityType",entity_id AS "entityId",operation,version,payload,occurred_at AS "occurredAt" FROM sync_changes WHERE workspace_id=$1 AND ($2::uuid IS NULL OR (accepted_at,id) > (SELECT accepted_at,id FROM sync_changes WHERE id=$2::uuid AND workspace_id=$1)) ORDER BY accepted_at,id LIMIT 100',
      [workspaceId, cursor],
    );
    const changes = result.rows;
    return { changes, nextCursor: changes.at(-1)?.id ?? cursor };
  }
}
