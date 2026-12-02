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

  it("validates POST /ai/parse-ledger, returns 503 without VLM key, and proxies OpenAI-compatible VLM response", async () => {
    const apiNoKey = app();
    const emptyRes = await apiNoKey.inject({
      method: "POST",
      url: "/ai/parse-ledger",
      payload: {
        text: "",
        images: [],
        workspaceContext: {
          todayDate: "2026-11-28",
          currentMember: { id: "me", name: "林致远" },
          members: [],
          projects: [],
        },
      },
    });
    expect(emptyRes.statusCode).toBe(400);

    const noKeyRes = await apiNoKey.inject({
      method: "POST",
      url: "/ai/parse-ledger",
      payload: {
        text: "昨天吃饭420",
        images: [],
        workspaceContext: {
          todayDate: "2026-11-28",
          currentMember: { id: "me", name: "林致远" },
          members: [],
          projects: [],
        },
      },
    });
    expect(noKeyRes.statusCode).toBe(503);

    const apiWithMock = buildApp(new InMemoryApiRepository(), {
      vlmApiKey: "test-server-key",
      vlmBaseUrl: "https://mock-vlm.local/v1",
      vlmModel: "qwen-vl-max-latest",
      fetchImpl: (async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  bills: [{ title: "客户晚餐", amount: 420, flowType: "reimbursement", occurredOn: "2026-11-27" }],
                }),
              },
            },
          ],
        }),
      })) as unknown as typeof fetch,
    });
    apps.push(apiWithMock);

    const okRes = await apiWithMock.inject({
      method: "POST",
      url: "/ai/parse-ledger",
      payload: {
        text: "昨天吃饭420老陈垫的",
        images: ["data:image/png;base64,iVBORw0KGgo="],
        workspaceContext: {
          todayDate: "2026-11-28",
          currentMember: { id: "me", name: "林致远" },
          members: [{ id: "m-chen", name: "陈明" }],
          projects: [{ id: "p-core", name: "快流核心" }],
        },
      },
    });
    expect(okRes.statusCode).toBe(200);
    const body = okRes.json<{ bills: { title: string; amount: number }[]; model: string }>();
    expect(body.model).toBe("qwen-vl-max-latest");
    expect(body.bills[0]).toMatchObject({ title: "客户晚餐", amount: 420 });
  });
});
