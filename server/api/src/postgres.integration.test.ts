import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { buildApp } from "./app";
import { PostgresApiRepository } from "./repository";

const databaseUrl = process.env.DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres("PostgreSQL API integration", () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const app = buildApp(new PostgresApiRepository(pool));
  const email = `integration-${randomUUID()}@fastflow.test`;
  const memberEmail = `member-${randomUUID()}@fastflow.test`;

  afterAll(async () => {
    await app.close();
    await pool.query(
      "DELETE FROM sync_changes WHERE workspace_id IN (SELECT id FROM workspaces WHERE owner_id IN (SELECT id FROM users WHERE email = ANY($1)))",
      [[email, memberEmail]],
    );
    await pool.query("DELETE FROM devices WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1))", [
      [email, memberEmail],
    ]);
    await pool.query("DELETE FROM workspaces WHERE owner_id IN (SELECT id FROM users WHERE email = ANY($1))", [
      [email, memberEmail],
    ]);
    await pool.query("DELETE FROM users WHERE email = ANY($1)", [[email, memberEmail]]);
    await pool.end();
  });

  it("persists registration, device, and sync changes", async () => {
    const registered = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email, password: "safe-password", displayName: "Integration" },
    });
    expect(registered.statusCode, registered.body).toBe(201);
    const auth = registered.json<{ token: string; workspaceId: string }>();
    const restartedApp = buildApp(new PostgresApiRepository(pool));
    const sessionAfterRestart = await restartedApp.inject({
      method: "GET",
      url: `/sync/pull?workspaceId=${auth.workspaceId}`,
      headers: { authorization: `Bearer ${auth.token}` },
    });
    await restartedApp.close();
    expect(sessionAfterRestart.statusCode).toBe(200);
    const member = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email: memberEmail, password: "safe-password", displayName: "Member" },
    });
    const memberAuth = member.json<{ token: string }>();
    const invited = await app.inject({
      method: "POST",
      url: `/workspaces/${auth.workspaceId}/members`,
      headers: { authorization: `Bearer ${auth.token}` },
      payload: { email: memberEmail, role: "member" },
    });
    expect(invited.statusCode).toBe(201);
    const workspaces = await app.inject({
      method: "GET",
      url: "/workspaces",
      headers: { authorization: `Bearer ${memberAuth.token}` },
    });
    expect(workspaces.json<{ workspaces: { id: string }[] }>().workspaces.map((workspace) => workspace.id)).toContain(
      auth.workspaceId,
    );
    const device = await app.inject({
      method: "POST",
      url: "/devices",
      headers: { authorization: `Bearer ${auth.token}` },
      payload: { name: "Integration", platform: "test" },
    });
    const deviceId = device.json<{ id: string }>().id;
    const pushed = await app.inject({
      method: "POST",
      url: "/sync/push",
      headers: { authorization: `Bearer ${auth.token}` },
      payload: {
        changes: [
          {
            id: randomUUID(),
            workspaceId: auth.workspaceId,
            deviceId,
            entityType: "task",
            entityId: "integration-task",
            operation: "upsert",
            version: 1,
            payload: { id: "integration-task" },
            occurredAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(pushed.statusCode).toBe(200);
    const pulled = await app.inject({
      method: "GET",
      url: `/sync/pull?workspaceId=${auth.workspaceId}`,
      headers: { authorization: `Bearer ${auth.token}` },
    });
    expect(pulled.json<{ changes: unknown[] }>().changes).toHaveLength(1);
  });
});
