import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { InMemoryApiRepository } from "./repository";

const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});
const app = () => {
  const instance = buildApp(new InMemoryApiRepository());
  apps.push(instance);
  return instance;
};

describe("FastFlow API", () => {
  it("returns a client error for invalid input", async () => {
    const api = app();
    const response = await api.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email: "invalid", password: "short", displayName: "" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: string }>().error).toBe("Invalid request");
  });

  it("注册、登录、注册设备并提交同步变更", async () => {
    const api = app();
    const registered = await api.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email: "demo@fastflow.dev", password: "safe-password", displayName: "Demo" },
    });
    expect(registered.statusCode).toBe(201);
    const auth = registered.json<{ token: string; workspaceId: string }>();
    const loggedIn = await api.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "demo@fastflow.dev", password: "safe-password" },
    });
    expect(loggedIn.statusCode).toBe(200);
    expect(loggedIn.json<{ workspaceId: string }>().workspaceId).toBe(auth.workspaceId);
    const device = await api.inject({
      method: "POST",
      url: "/devices",
      headers: { authorization: `Bearer ${auth.token}` },
      payload: { name: "Web", platform: "web" },
    });
    const deviceId = device.json<{ id: string }>().id;
    const pushed = await api.inject({
      method: "POST",
      url: "/sync/push",
      headers: { authorization: `Bearer ${auth.token}` },
      payload: {
        changes: [
          {
            id: "change_1",
            workspaceId: auth.workspaceId,
            deviceId,
            entityType: "task",
            entityId: "task_1",
            operation: "upsert",
            version: 1,
            payload: { title: "同步任务" },
            occurredAt: "2026-07-29T08:00:00.000Z",
          },
        ],
      },
    });
    expect(pushed.json()).toEqual({ acceptedIds: ["change_1"] });
    const pulled = await api.inject({
      method: "GET",
      url: `/sync/pull?workspaceId=${auth.workspaceId}`,
      headers: { authorization: `Bearer ${auth.token}` },
    });
    expect(pulled.json<{ changes: { id: string }[] }>().changes).toEqual([
      {
        id: "change_1",
        workspaceId: auth.workspaceId,
        deviceId,
        entityType: "task",
        entityId: "task_1",
        operation: "upsert",
        version: 1,
        payload: { title: "同步任务" },
        occurredAt: "2026-07-29T08:00:00.000Z",
      },
    ]);
    const loggedOut = await api.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { authorization: `Bearer ${auth.token}` },
    });
    expect(loggedOut.statusCode).toBe(204);
    const afterLogout = await api.inject({
      method: "GET",
      url: `/sync/pull?workspaceId=${auth.workspaceId}`,
      headers: { authorization: `Bearer ${auth.token}` },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it("allows an owner to add a member but prevents members from granting roles", async () => {
    const api = app();
    const owner = await api.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email: "owner@fastflow.dev", password: "safe-password", displayName: "Owner" },
    });
    const member = await api.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email: "member@fastflow.dev", password: "safe-password", displayName: "Member" },
    });
    const ownerAuth = owner.json<{ token: string; workspaceId: string }>();
    const memberAuth = member.json<{ token: string }>();
    const invited = await api.inject({
      method: "POST",
      url: `/workspaces/${ownerAuth.workspaceId}/members`,
      headers: { authorization: `Bearer ${ownerAuth.token}` },
      payload: { email: "member@fastflow.dev", role: "member" },
    });
    expect(invited.statusCode).toBe(201);
    const visible = await api.inject({
      method: "GET",
      url: "/workspaces",
      headers: { authorization: `Bearer ${memberAuth.token}` },
    });
    expect(visible.json<{ workspaces: { id: string; role: string }[] }>().workspaces).toContainEqual({
      id: ownerAuth.workspaceId,
      name: "Personal Workspace",
      role: "member",
    });
    const blocked = await api.inject({
      method: "POST",
      url: `/workspaces/${ownerAuth.workspaceId}/members`,
      headers: { authorization: `Bearer ${memberAuth.token}` },
      payload: { email: "owner@fastflow.dev", role: "viewer" },
    });
    expect(blocked.statusCode).toBe(403);
  });
});
