import { randomUUID } from "node:crypto";
import type {
  AgentSafeProjectView,
  OrchestrationConfigSet,
  Project,
  ProjectDevRule,
  Task,
  TaskAuditEvent,
  TaskClaimLease,
  WorkspaceMember,
} from "@fastflow/domain";
import {
  createDefaultOrchestrationConfigSet,
  mergeOrchestrationConfigSet,
  sanitizeProjectForAgent,
} from "@fastflow/domain";
import type { SyncChange, SyncPullResponse } from "@fastflow/sync";
import type { Pool } from "pg";

export interface AgentTokenRecord {
  id: string;
  workspaceId: string;
  agentId: string;
  agentName?: string;
  label: string;
  tokenPrefix: string;
  tokenHash: string;
  scopes: string[];
  allowedProjectIds: string[] | null;
  createdBy: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface TaskLeaseRecord {
  workspaceId: string;
  taskId: string;
  projectId: string | null;
  lease: TaskClaimLease & { leaseToken: string };
}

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
  createAgentToken(input: AgentTokenRecord): Promise<void>;
  listAgentTokens(workspaceId: string): Promise<AgentTokenRecord[]>;
  revokeAgentToken(workspaceId: string, tokenId: string, revokedAt: string): Promise<boolean>;
  findActiveAgentTokenByHash(tokenHash: string): Promise<AgentTokenRecord | null>;
  touchAgentTokenLastUsed(tokenId: string, atIso: string): Promise<void>;
  upsertProjectDevProfile(workspaceId: string, project: Project & Record<string, unknown>): Promise<void>;
  getProjectDevProfile(workspaceId: string, projectId: string): Promise<AgentSafeProjectView | null>;
  listProjectDevProfiles(workspaceId: string): Promise<AgentSafeProjectView[]>;
  upsertTaskState(workspaceId: string, task: Task): Promise<void>;
  getTaskState(workspaceId: string, taskId: string): Promise<Task | null>;
  listWorkspaceTasks(workspaceId: string): Promise<Task[]>;
  getWorkspaceMember(workspaceId: string, memberId: string): Promise<WorkspaceMember | null>;
  upsertWorkspaceMemberRecord(workspaceId: string, member: WorkspaceMember): Promise<void>;
  getOrchestrationConfig(workspaceId: string): Promise<OrchestrationConfigSet>;
  saveOrchestrationConfig(workspaceId: string, config: OrchestrationConfigSet): Promise<void>;
  listProjectRules(workspaceId: string, projectId: string): Promise<ProjectDevRule[]>;
  saveProjectRule(workspaceId: string, rule: ProjectDevRule): Promise<void>;
  ackProjectRules(workspaceId: string, projectId: string, ruleIds: string[]): Promise<number>;
  appendTaskAuditEvent(workspaceId: string, event: TaskAuditEvent): Promise<TaskAuditEvent>;
  listTaskAuditEvents(workspaceId: string, sinceSeq: number, projectId?: string | null): Promise<TaskAuditEvent[]>;
  listTaskAuditEventsByTask(workspaceId: string, taskId: string): Promise<TaskAuditEvent[]>;
  getLatestAuditSeq(workspaceId: string): Promise<number>;
  getTaskLease(workspaceId: string, taskId: string): Promise<TaskLeaseRecord | null>;
  listActiveLeasesByProject(workspaceId: string, projectId: string, nowIso: string): Promise<TaskLeaseRecord[]>;
  saveTaskLease(record: TaskLeaseRecord): Promise<void>;
  deleteTaskLease(workspaceId: string, taskId: string): Promise<void>;
  listExpiredLeases(workspaceId: string, nowIso: string): Promise<TaskLeaseRecord[]>;
  recordSystemSyncChange(
    workspaceId: string,
    entityType: SyncChange["entityType"],
    entityId: string,
    version: number,
    payload: unknown,
    occurredAt: string,
  ): Promise<void>;
}

export class InMemoryApiRepository implements ApiRepository {
  private readonly users = new Map<string, UserRecord>();
  private readonly workspaces = new Map<string, Map<string, WorkspaceRole>>();
  private readonly devices = new Map<string, DeviceRecord>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly changes: SyncChange[] = [];
  private readonly agentTokens = new Map<string, AgentTokenRecord>();
  private readonly projects = new Map<string, Map<string, AgentSafeProjectView>>();
  private readonly tasks = new Map<string, Map<string, Task>>();
  private readonly members = new Map<string, Map<string, WorkspaceMember>>();
  private readonly orchestrationConfigs = new Map<string, OrchestrationConfigSet>();
  private readonly projectRules = new Map<string, Map<string, ProjectDevRule>>();
  private readonly leases = new Map<string, Map<string, TaskLeaseRecord>>();
  private readonly auditEvents = new Map<string, TaskAuditEvent[]>();
  private auditSeq = 0;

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
      await this.materializeSyncChange(change);
      accepted.push(change.id);
    }
    return accepted;
  }

  private async materializeSyncChange(change: SyncChange): Promise<void> {
    if (change.operation === "delete") {
      if (change.entityType === "task") this.tasks.get(change.workspaceId)?.delete(change.entityId);
      if (change.entityType === "project") this.projects.get(change.workspaceId)?.delete(change.entityId);
      if (change.entityType === "project_rule") this.projectRules.get(change.workspaceId)?.delete(change.entityId);
      return;
    }
    if (!change.payload || typeof change.payload !== "object") return;
    if (change.entityType === "task") {
      await this.upsertTaskState(change.workspaceId, {
        ...(change.payload as Task),
        id: (change.payload as Partial<Task>).id ?? change.entityId,
        version: change.version,
      });
    } else if (change.entityType === "project") {
      await this.upsertProjectDevProfile(change.workspaceId, {
        ...(change.payload as Project & Record<string, unknown>),
        id: (change.payload as Partial<Project>).id ?? change.entityId,
      });
    } else if (change.entityType === "member") {
      await this.upsertWorkspaceMemberRecord(change.workspaceId, change.payload as WorkspaceMember);
    } else if (change.entityType === "project_rule") {
      await this.saveProjectRule(change.workspaceId, change.payload as ProjectDevRule);
    } else if (change.entityType === "orchestration_config") {
      await this.saveOrchestrationConfig(
        change.workspaceId,
        mergeOrchestrationConfigSet(change.payload as Partial<OrchestrationConfigSet>),
      );
    } else if (change.entityType === "task_event") {
      await this.appendTaskAuditEvent(change.workspaceId, change.payload as TaskAuditEvent);
    }
  }

  async createAgentToken(input: AgentTokenRecord): Promise<void> {
    this.agentTokens.set(input.id, { ...input });
  }
  async listAgentTokens(workspaceId: string): Promise<AgentTokenRecord[]> {
    return [...this.agentTokens.values()].filter((item) => item.workspaceId === workspaceId);
  }
  async revokeAgentToken(workspaceId: string, tokenId: string, revokedAt: string): Promise<boolean> {
    const rec = this.agentTokens.get(tokenId);
    if (!rec || rec.workspaceId !== workspaceId) return false;
    rec.revokedAt = revokedAt;
    return true;
  }
  async findActiveAgentTokenByHash(tokenHash: string): Promise<AgentTokenRecord | null> {
    for (const rec of this.agentTokens.values()) {
      if (rec.tokenHash === tokenHash && !rec.revokedAt) return { ...rec };
    }
    return null;
  }
  async touchAgentTokenLastUsed(tokenId: string, atIso: string): Promise<void> {
    const rec = this.agentTokens.get(tokenId);
    if (rec) rec.lastUsedAt = atIso;
  }
  async upsertProjectDevProfile(workspaceId: string, project: Project & Record<string, unknown>): Promise<void> {
    let map = this.projects.get(workspaceId);
    if (!map) {
      map = new Map();
      this.projects.set(workspaceId, map);
    }
    map.set(project.id, sanitizeProjectForAgent(project));
  }
  async getProjectDevProfile(workspaceId: string, projectId: string): Promise<AgentSafeProjectView | null> {
    return this.projects.get(workspaceId)?.get(projectId) ?? null;
  }
  async listProjectDevProfiles(workspaceId: string): Promise<AgentSafeProjectView[]> {
    return [...(this.projects.get(workspaceId)?.values() ?? [])];
  }
  async upsertTaskState(workspaceId: string, task: Task): Promise<void> {
    let map = this.tasks.get(workspaceId);
    if (!map) {
      map = new Map();
      this.tasks.set(workspaceId, map);
    }
    map.set(task.id, structuredClone(task));
  }
  async getTaskState(workspaceId: string, taskId: string): Promise<Task | null> {
    const item = this.tasks.get(workspaceId)?.get(taskId);
    return item ? structuredClone(item) : null;
  }
  async listWorkspaceTasks(workspaceId: string): Promise<Task[]> {
    return [...(this.tasks.get(workspaceId)?.values() ?? [])].map((t) => structuredClone(t));
  }
  async getWorkspaceMember(workspaceId: string, memberId: string): Promise<WorkspaceMember | null> {
    return this.members.get(workspaceId)?.get(memberId) ?? null;
  }
  async upsertWorkspaceMemberRecord(workspaceId: string, member: WorkspaceMember): Promise<void> {
    let map = this.members.get(workspaceId);
    if (!map) {
      map = new Map();
      this.members.set(workspaceId, map);
    }
    map.set(member.id, { ...member });
  }
  async getOrchestrationConfig(workspaceId: string): Promise<OrchestrationConfigSet> {
    const stored = this.orchestrationConfigs.get(workspaceId);
    return stored ? mergeOrchestrationConfigSet(structuredClone(stored)) : createDefaultOrchestrationConfigSet();
  }
  async saveOrchestrationConfig(workspaceId: string, config: OrchestrationConfigSet): Promise<void> {
    this.orchestrationConfigs.set(workspaceId, mergeOrchestrationConfigSet(structuredClone(config)));
  }
  async listProjectRules(workspaceId: string, projectId: string): Promise<ProjectDevRule[]> {
    return [...(this.projectRules.get(workspaceId)?.values() ?? [])].filter(
      (r) => r.projectId === projectId && r.status !== "archived",
    );
  }
  async saveProjectRule(workspaceId: string, rule: ProjectDevRule): Promise<void> {
    let map = this.projectRules.get(workspaceId);
    if (!map) {
      map = new Map();
      this.projectRules.set(workspaceId, map);
    }
    map.set(rule.id, { ...rule });
  }
  async ackProjectRules(workspaceId: string, projectId: string, ruleIds: string[]): Promise<number> {
    const map = this.projectRules.get(workspaceId);
    if (!map) return 0;
    let count = 0;
    for (const id of ruleIds) {
      const rule = map.get(id);
      if (rule && rule.projectId === projectId) {
        rule.status = "synced_to_repo";
        rule.updatedAt = new Date().toISOString();
        rule.version += 1;
        count += 1;
      }
    }
    return count;
  }
  async appendTaskAuditEvent(workspaceId: string, event: TaskAuditEvent): Promise<TaskAuditEvent> {
    let list = this.auditEvents.get(workspaceId);
    if (!list) {
      list = [];
      this.auditEvents.set(workspaceId, list);
    }
    const existing = list.find((e) => e.id === event.id);
    if (existing) return existing;
    this.auditSeq += 1;
    const saved: TaskAuditEvent = { ...event, seq: this.auditSeq };
    list.push(saved);
    return saved;
  }
  async listTaskAuditEvents(
    workspaceId: string,
    sinceSeq: number,
    projectId?: string | null,
  ): Promise<TaskAuditEvent[]> {
    const list = this.auditEvents.get(workspaceId) ?? [];
    return list.filter((e) => (e.seq ?? 0) > sinceSeq && (!projectId || e.projectId === projectId));
  }
  async listTaskAuditEventsByTask(workspaceId: string, taskId: string): Promise<TaskAuditEvent[]> {
    const list = this.auditEvents.get(workspaceId) ?? [];
    return list.filter((e) => e.taskId === taskId).sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
  }
  async getLatestAuditSeq(workspaceId: string): Promise<number> {
    const list = this.auditEvents.get(workspaceId) ?? [];
    return list.at(-1)?.seq ?? 0;
  }
  async getTaskLease(workspaceId: string, taskId: string): Promise<TaskLeaseRecord | null> {
    const rec = this.leases.get(workspaceId)?.get(taskId);
    return rec ? structuredClone(rec) : null;
  }
  async listActiveLeasesByProject(workspaceId: string, projectId: string, nowIso: string): Promise<TaskLeaseRecord[]> {
    return [...(this.leases.get(workspaceId)?.values() ?? [])].filter(
      (item) => item.projectId === projectId && item.lease.leaseExpiresAt > nowIso,
    );
  }
  async saveTaskLease(record: TaskLeaseRecord): Promise<void> {
    let map = this.leases.get(record.workspaceId);
    if (!map) {
      map = new Map();
      this.leases.set(record.workspaceId, map);
    }
    map.set(record.taskId, structuredClone(record));
  }
  async deleteTaskLease(workspaceId: string, taskId: string): Promise<void> {
    this.leases.get(workspaceId)?.delete(taskId);
  }
  async listExpiredLeases(workspaceId: string, nowIso: string): Promise<TaskLeaseRecord[]> {
    return [...(this.leases.get(workspaceId)?.values() ?? [])].filter((item) => item.lease.leaseExpiresAt <= nowIso);
  }
  async recordSystemSyncChange(
    workspaceId: string,
    entityType: SyncChange["entityType"],
    entityId: string,
    version: number,
    payload: unknown,
    occurredAt: string,
  ): Promise<void> {
    this.changes.push({
      id: randomUUID(),
      workspaceId,
      deviceId: "agent-gateway",
      entityType,
      entityId,
      operation: "upsert",
      version,
      payload,
      occurredAt,
    });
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

  async createAgentToken(input: AgentTokenRecord): Promise<void> {
    await this.pool.query(
      "INSERT INTO agent_tokens (id,workspace_id,agent_id,label,token_prefix,token_hash,scopes,allowed_project_ids,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        input.id,
        input.workspaceId,
        input.agentId,
        input.label,
        input.tokenPrefix,
        input.tokenHash,
        input.scopes,
        input.allowedProjectIds,
        input.createdBy,
        input.createdAt,
      ],
    );
  }
  async listAgentTokens(workspaceId: string): Promise<AgentTokenRecord[]> {
    const res = await this.pool.query<AgentTokenRecord>(
      'SELECT id, workspace_id AS "workspaceId", agent_id AS "agentId", label, token_prefix AS "tokenPrefix", token_hash AS "tokenHash", scopes, allowed_project_ids AS "allowedProjectIds", created_by AS "createdBy", revoked_at::text AS "revokedAt", last_used_at::text AS "lastUsedAt", created_at::text AS "createdAt" FROM agent_tokens WHERE workspace_id=$1 ORDER BY created_at DESC',
      [workspaceId],
    );
    return res.rows;
  }
  async revokeAgentToken(workspaceId: string, tokenId: string, revokedAt: string): Promise<boolean> {
    const res = await this.pool.query("UPDATE agent_tokens SET revoked_at=$3 WHERE workspace_id=$1 AND id=$2", [
      workspaceId,
      tokenId,
      revokedAt,
    ]);
    return (res.rowCount ?? 0) > 0;
  }
  async findActiveAgentTokenByHash(tokenHash: string): Promise<AgentTokenRecord | null> {
    const res = await this.pool.query<AgentTokenRecord>(
      'SELECT id, workspace_id AS "workspaceId", agent_id AS "agentId", label, token_prefix AS "tokenPrefix", token_hash AS "tokenHash", scopes, allowed_project_ids AS "allowedProjectIds", created_by AS "createdBy", revoked_at::text AS "revokedAt", last_used_at::text AS "lastUsedAt", created_at::text AS "createdAt" FROM agent_tokens WHERE token_hash=$1 AND revoked_at IS NULL',
      [tokenHash],
    );
    return res.rows[0] ?? null;
  }
  async touchAgentTokenLastUsed(tokenId: string, atIso: string): Promise<void> {
    await this.pool.query("UPDATE agent_tokens SET last_used_at=$2 WHERE id=$1", [tokenId, atIso]);
  }
  async upsertProjectDevProfile(workspaceId: string, project: Project & Record<string, unknown>): Promise<void> {
    const safe = sanitizeProjectForAgent(project);
    await this.pool.query(
      `INSERT INTO project_dev_profiles (workspace_id,project_id,name,repo_path,repo_url,default_branch,verify_command,dispatch_policy,preferred_agent_id,max_concurrency,auto_approve_low_risk,prompt_addendum,stage_model_overrides,version,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())
       ON CONFLICT (workspace_id,project_id) DO UPDATE SET name=EXCLUDED.name,repo_path=EXCLUDED.repo_path,repo_url=EXCLUDED.repo_url,default_branch=EXCLUDED.default_branch,verify_command=EXCLUDED.verify_command,dispatch_policy=EXCLUDED.dispatch_policy,preferred_agent_id=EXCLUDED.preferred_agent_id,max_concurrency=EXCLUDED.max_concurrency,auto_approve_low_risk=EXCLUDED.auto_approve_low_risk,prompt_addendum=EXCLUDED.prompt_addendum,stage_model_overrides=EXCLUDED.stage_model_overrides,version=EXCLUDED.version,updated_at=now()`,
      [
        workspaceId,
        safe.id,
        safe.name,
        safe.repoPath,
        safe.repoUrl,
        safe.defaultBranch,
        safe.verifyCommand,
        safe.dispatchPolicy,
        safe.preferredAgentId,
        safe.maxConcurrency,
        safe.autoApproveLowRisk,
        safe.promptAddendum,
        safe.stageModelOverrides ? JSON.stringify(safe.stageModelOverrides) : null,
        project.version ?? 1,
      ],
    );
  }
  async getProjectDevProfile(workspaceId: string, projectId: string): Promise<AgentSafeProjectView | null> {
    const res = await this.pool.query<{
      project_id: string;
      name: string;
      repo_path: string | null;
      repo_url: string | null;
      default_branch: string;
      verify_command: string | null;
      dispatch_policy: AgentSafeProjectView["dispatchPolicy"];
      preferred_agent_id: string | null;
      max_concurrency: number;
      auto_approve_low_risk: boolean;
      prompt_addendum: string | null;
      stage_model_overrides: AgentSafeProjectView["stageModelOverrides"];
    }>("SELECT * FROM project_dev_profiles WHERE workspace_id=$1 AND project_id=$2", [workspaceId, projectId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.project_id,
      name: row.name,
      color: "#C65338",
      isTeam: true,
      archived: false,
      repoPath: row.repo_path,
      repoUrl: row.repo_url,
      defaultBranch: row.default_branch,
      verifyCommand: row.verify_command,
      dispatchPolicy: row.dispatch_policy,
      preferredAgentId: row.preferred_agent_id,
      maxConcurrency: row.max_concurrency,
      autoApproveLowRisk: row.auto_approve_low_risk,
      promptAddendum: row.prompt_addendum,
      stageModelOverrides: row.stage_model_overrides,
    };
  }
  async listProjectDevProfiles(workspaceId: string): Promise<AgentSafeProjectView[]> {
    const res = await this.pool.query<{ project_id: string }>(
      "SELECT project_id FROM project_dev_profiles WHERE workspace_id=$1",
      [workspaceId],
    );
    const items: AgentSafeProjectView[] = [];
    for (const row of res.rows) {
      const profile = await this.getProjectDevProfile(workspaceId, row.project_id);
      if (profile) items.push(profile);
    }
    return items;
  }
  async upsertTaskState(workspaceId: string, task: Task): Promise<void> {
    await this.pool.query(
      `INSERT INTO task_current_state (workspace_id,task_id,project_id,assignee_id,column_name,execution_state,stage_slot,target_actor_type,completed,retry_count,max_retries,version,payload,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
       ON CONFLICT (workspace_id,task_id) DO UPDATE SET project_id=EXCLUDED.project_id,assignee_id=EXCLUDED.assignee_id,column_name=EXCLUDED.column_name,execution_state=EXCLUDED.execution_state,stage_slot=EXCLUDED.stage_slot,target_actor_type=EXCLUDED.target_actor_type,completed=EXCLUDED.completed,retry_count=EXCLUDED.retry_count,max_retries=EXCLUDED.max_retries,version=EXCLUDED.version,payload=EXCLUDED.payload,updated_at=now()`,
      [
        workspaceId,
        task.id,
        task.projectId,
        task.assigneeId,
        task.column,
        task.executionState ?? "idle",
        task.stageSlot ?? null,
        task.targetActorType ?? "any",
        task.completed,
        task.retryCount ?? 0,
        task.maxRetries ?? 3,
        task.version,
        JSON.stringify(task),
      ],
    );
  }
  async getTaskState(workspaceId: string, taskId: string): Promise<Task | null> {
    const res = await this.pool.query<{ payload: Task }>(
      "SELECT payload FROM task_current_state WHERE workspace_id=$1 AND task_id=$2",
      [workspaceId, taskId],
    );
    return res.rows[0]?.payload ?? null;
  }
  async listWorkspaceTasks(workspaceId: string): Promise<Task[]> {
    const res = await this.pool.query<{ payload: Task }>(
      "SELECT payload FROM task_current_state WHERE workspace_id=$1 ORDER BY updated_at DESC",
      [workspaceId],
    );
    return res.rows.map((r) => r.payload);
  }
  async getWorkspaceMember(): Promise<WorkspaceMember | null> {
    return null;
  }
  async upsertWorkspaceMemberRecord(): Promise<void> {}
  async getOrchestrationConfig(workspaceId: string): Promise<OrchestrationConfigSet> {
    const res = await this.pool.query<{ stage_key: string; payload: unknown; version: number; updated_at: string }>(
      "SELECT stage_key, payload, version, updated_at::text FROM orchestration_stage_configs WHERE workspace_id=$1",
      [workspaceId],
    );
    if (res.rows.length === 0) return createDefaultOrchestrationConfigSet();
    const stages: Record<string, unknown> = {};
    let maxVersion = 1;
    let latest = "";
    for (const r of res.rows) {
      stages[r.stage_key] = r.payload;
      if (Number(r.version) > maxVersion) maxVersion = Number(r.version);
      if (r.updated_at > latest) latest = r.updated_at;
    }
    return mergeOrchestrationConfigSet({
      stages: stages as OrchestrationConfigSet["stages"],
      version: maxVersion,
      updatedAt: latest || new Date().toISOString(),
    });
  }
  async saveOrchestrationConfig(workspaceId: string, config: OrchestrationConfigSet): Promise<void> {
    const normalized = mergeOrchestrationConfigSet(config);
    for (const stage of Object.values(normalized.stages)) {
      await this.pool.query(
        `INSERT INTO orchestration_stage_configs (workspace_id,stage_key,payload,version,updated_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (workspace_id,stage_key) DO UPDATE SET payload=EXCLUDED.payload,version=EXCLUDED.version,updated_at=EXCLUDED.updated_at`,
        [workspaceId, stage.stageKey, JSON.stringify(stage), normalized.version, normalized.updatedAt],
      );
    }
  }
  async listProjectRules(workspaceId: string, projectId: string): Promise<ProjectDevRule[]> {
    const res = await this.pool.query<ProjectDevRule>(
      'SELECT id, project_id AS "projectId", content, source_task_id AS "sourceTaskId", created_by AS "createdBy", status, version, created_at::text AS "createdAt", updated_at::text AS "updatedAt" FROM project_rules WHERE workspace_id=$1 AND project_id=$2 AND status <> \'archived\' ORDER BY created_at DESC',
      [workspaceId, projectId],
    );
    return res.rows;
  }
  async saveProjectRule(workspaceId: string, rule: ProjectDevRule): Promise<void> {
    await this.pool.query(
      `INSERT INTO project_rules (id,workspace_id,project_id,content,source_task_id,created_by,status,version,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (workspace_id,id) DO UPDATE SET content=EXCLUDED.content,status=EXCLUDED.status,version=EXCLUDED.version,updated_at=EXCLUDED.updated_at`,
      [
        rule.id,
        workspaceId,
        rule.projectId,
        rule.content,
        rule.sourceTaskId ?? null,
        rule.createdBy,
        rule.status,
        rule.version,
        rule.createdAt,
        rule.updatedAt,
      ],
    );
  }
  async ackProjectRules(workspaceId: string, projectId: string, ruleIds: string[]): Promise<number> {
    if (ruleIds.length === 0) return 0;
    const res = await this.pool.query(
      "UPDATE project_rules SET status='synced_to_repo', version=version+1, updated_at=now() WHERE workspace_id=$1 AND project_id=$2 AND id = ANY($3::text[])",
      [workspaceId, projectId, ruleIds],
    );
    return res.rowCount ?? 0;
  }
  async appendTaskAuditEvent(workspaceId: string, event: TaskAuditEvent): Promise<TaskAuditEvent> {
    const res = await this.pool.query<{ seq: string }>(
      `INSERT INTO task_audit_events (id,workspace_id,task_id,project_id,event_type,actor_id,actor_name,actor_type,summary,meta,occurred_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET summary=task_audit_events.summary
       RETURNING seq`,
      [
        event.id,
        workspaceId,
        event.taskId,
        event.projectId,
        event.eventType,
        event.actorId,
        event.actorName,
        event.actorType,
        event.summary,
        JSON.stringify(event.meta ?? {}),
        event.occurredAt,
      ],
    );
    return { ...event, seq: Number(res.rows[0]?.seq ?? 0) };
  }
  async listTaskAuditEvents(
    workspaceId: string,
    sinceSeq: number,
    projectId?: string | null,
  ): Promise<TaskAuditEvent[]> {
    const res = await this.pool.query<TaskAuditEvent>(
      'SELECT seq::int AS seq, id, task_id AS "taskId", project_id AS "projectId", event_type AS "eventType", actor_id AS "actorId", actor_name AS "actorName", actor_type AS "actorType", summary, meta, occurred_at::text AS "occurredAt" FROM task_audit_events WHERE workspace_id=$1 AND seq > $2 AND ($3::text IS NULL OR project_id=$3) ORDER BY seq ASC LIMIT 100',
      [workspaceId, sinceSeq, projectId ?? null],
    );
    return res.rows;
  }
  async listTaskAuditEventsByTask(workspaceId: string, taskId: string): Promise<TaskAuditEvent[]> {
    const res = await this.pool.query<TaskAuditEvent>(
      'SELECT seq::int AS seq, id, task_id AS "taskId", project_id AS "projectId", event_type AS "eventType", actor_id AS "actorId", actor_name AS "actorName", actor_type AS "actorType", summary, meta, occurred_at::text AS "occurredAt" FROM task_audit_events WHERE workspace_id=$1 AND task_id=$2 ORDER BY seq DESC LIMIT 100',
      [workspaceId, taskId],
    );
    return res.rows;
  }
  async getLatestAuditSeq(workspaceId: string): Promise<number> {
    const res = await this.pool.query<{ max_seq: string | null }>(
      "SELECT MAX(seq) AS max_seq FROM task_audit_events WHERE workspace_id=$1",
      [workspaceId],
    );
    return Number(res.rows[0]?.max_seq ?? 0);
  }
  async getTaskLease(workspaceId: string, taskId: string): Promise<TaskLeaseRecord | null> {
    const res = await this.pool.query<{
      project_id: string | null;
      actor_id: string;
      actor_name: string;
      actor_type: "human" | "agent";
      lease_token: string;
      session_ref: string | null;
      assigned_model_id: string | null;
      assigned_provider: TaskClaimLease["assignedProvider"];
      escalated_from_model_id: string | null;
      claimed_at: string;
      last_heartbeat_at: string;
      expires_at: string;
    }>(
      "SELECT project_id,actor_id,actor_name,actor_type,lease_token,session_ref,assigned_model_id,assigned_provider,escalated_from_model_id,claimed_at::text,last_heartbeat_at::text,expires_at::text FROM task_leases WHERE workspace_id=$1 AND task_id=$2",
      [workspaceId, taskId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      workspaceId,
      taskId,
      projectId: r.project_id,
      lease: {
        actorId: r.actor_id,
        actorName: r.actor_name,
        actorType: r.actor_type,
        leaseToken: r.lease_token,
        claimedAt: r.claimed_at,
        leaseExpiresAt: r.expires_at,
        lastHeartbeatAt: r.last_heartbeat_at,
        sessionRef: r.session_ref,
        assignedModelId: r.assigned_model_id,
        assignedProvider: r.assigned_provider,
        escalatedFromModelId: r.escalated_from_model_id,
      },
    };
  }
  async listActiveLeasesByProject(workspaceId: string, projectId: string, nowIso: string): Promise<TaskLeaseRecord[]> {
    const res = await this.pool.query<{ task_id: string }>(
      "SELECT task_id FROM task_leases WHERE workspace_id=$1 AND project_id=$2 AND expires_at > $3",
      [workspaceId, projectId, nowIso],
    );
    const results: TaskLeaseRecord[] = [];
    for (const r of res.rows) {
      const lease = await this.getTaskLease(workspaceId, r.task_id);
      if (lease) results.push(lease);
    }
    return results;
  }
  async saveTaskLease(record: TaskLeaseRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO task_leases (workspace_id,task_id,project_id,actor_id,actor_name,actor_type,lease_token,session_ref,assigned_model_id,assigned_provider,escalated_from_model_id,claimed_at,last_heartbeat_at,expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (workspace_id,task_id) DO UPDATE SET actor_id=EXCLUDED.actor_id,actor_name=EXCLUDED.actor_name,actor_type=EXCLUDED.actor_type,lease_token=EXCLUDED.lease_token,session_ref=EXCLUDED.session_ref,assigned_model_id=EXCLUDED.assigned_model_id,assigned_provider=EXCLUDED.assigned_provider,escalated_from_model_id=EXCLUDED.escalated_from_model_id,claimed_at=EXCLUDED.claimed_at,last_heartbeat_at=EXCLUDED.last_heartbeat_at,expires_at=EXCLUDED.expires_at`,
      [
        record.workspaceId,
        record.taskId,
        record.projectId,
        record.lease.actorId,
        record.lease.actorName,
        record.lease.actorType,
        record.lease.leaseToken,
        record.lease.sessionRef ?? null,
        record.lease.assignedModelId ?? null,
        record.lease.assignedProvider ?? null,
        record.lease.escalatedFromModelId ?? null,
        record.lease.claimedAt,
        record.lease.lastHeartbeatAt,
        record.lease.leaseExpiresAt,
      ],
    );
  }
  async deleteTaskLease(workspaceId: string, taskId: string): Promise<void> {
    await this.pool.query("DELETE FROM task_leases WHERE workspace_id=$1 AND task_id=$2", [workspaceId, taskId]);
  }
  async listExpiredLeases(workspaceId: string, nowIso: string): Promise<TaskLeaseRecord[]> {
    const res = await this.pool.query<{ task_id: string }>(
      "SELECT task_id FROM task_leases WHERE workspace_id=$1 AND expires_at <= $2",
      [workspaceId, nowIso],
    );
    const items: TaskLeaseRecord[] = [];
    for (const r of res.rows) {
      const lease = await this.getTaskLease(workspaceId, r.task_id);
      if (lease) items.push(lease);
    }
    return items;
  }
  async recordSystemSyncChange(): Promise<void> {}
}
