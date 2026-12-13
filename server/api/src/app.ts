import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError, z } from "zod";
import type { SyncChange } from "@fastflow/sync";
import { createAccessToken, hashAccessToken, hashPassword, isAgentAccessToken, verifyPassword } from "./auth";
import { registerAgentAndOrchestrationRoutes } from "./agent-routes";
import type { ApiRepository, WorkspaceRole } from "./repository";

const registerInput = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().min(1).max(80),
});
const deviceInput = z.object({ name: z.string().min(1).max(80), platform: z.string().min(1).max(40) });
const memberInput = z.object({ email: z.string().email(), role: z.enum(["admin", "member", "viewer"]) });
const changeInput = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  deviceId: z.string().min(1),
  entityType: z.enum([
    "task",
    "note",
    "bill",
    "project",
    "member",
    "task_event",
    "project_rule",
    "orchestration_config",
  ]),
  entityId: z.string().min(1),
  operation: z.enum(["upsert", "delete"]),
  version: z.number().int().positive(),
  payload: z.unknown(),
  occurredAt: z.string().datetime(),
});
const parseLedgerInput = z.object({
  text: z.string().max(4000).optional().default(""),
  images: z.array(z.string().max(1_500_000)).max(5).optional().default([]),
  workspaceContext: z.object({
    todayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    currentMember: z.object({ id: z.string(), name: z.string() }),
    members: z.array(z.object({ id: z.string(), name: z.string() })).max(100),
    projects: z.array(z.object({ id: z.string(), name: z.string() })).max(100),
  }),
});

export interface BuildAppOptions {
  vlmApiKey?: string;
  vlmBaseUrl?: string;
  vlmModel?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export function buildApp(repository: ApiRepository, options?: BuildAppOptions): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 4 * 1024 * 1024 });
  void app.register(cors, { origin: process.env.CORS_ORIGIN?.split(",") ?? true, methods: ["GET", "POST", "PUT"] });

  // Layer 1 of 4-Layer Finance Isolation:
  // Any ff_ag_ Agent Token hitting non-/agent/v1/* endpoints (including /sync/*, /bills*, /ai/parse-ledger, /workspaces*)
  // is immediately hard-rejected with 403 AGENT_FINANCE_FORBIDDEN.
  app.addHook("onRequest", async (request, reply) => {
    const bearer = request.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
    if (isAgentAccessToken(bearer) && !request.url.startsWith("/agent/v1/")) {
      return reply.code(403).send({
        code: "AGENT_FINANCE_FORBIDDEN",
        error: "Agent Token 严禁访问财务账本、票据解析或全量工作区同步接口",
      });
    }
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) return reply.code(400).send({ error: "Invalid request", details: error.issues });
    const fastifyError = error as { statusCode?: number; message?: string };
    return reply.code(fastifyError.statusCode ?? 500).send({ error: fastifyError.message || "Internal server error" });
  });
  const sessionExpiry = () => new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);
  const authenticate = async (
    request: { headers: { authorization?: string } },
    reply: { code: (status: number) => { send: (payload: unknown) => unknown } },
  ) => {
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    const userId = token ? await repository.getSessionUserId(hashAccessToken(token)) : null;
    if (!userId) return reply.code(401).send({ error: "未认证" });
    return userId;
  };

  app.get("/health", async () => ({ status: "ok" }));
  app.post("/auth/register", async (request, reply) => {
    const input = registerInput.parse(request.body);
    if (await repository.findUserByEmail(input.email.toLowerCase()))
      return reply.code(409).send({ error: "邮箱已注册" });
    const user = {
      id: randomUUID(),
      email: input.email.toLowerCase(),
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
    };
    await repository.createUser(user);
    const workspaceId = await repository.createPersonalWorkspace(user.id);
    const token = createAccessToken();
    await repository.createSession({ tokenHash: hashAccessToken(token), userId: user.id, expiresAt: sessionExpiry() });
    return reply
      .code(201)
      .send({ token, user: { id: user.id, email: user.email, displayName: user.displayName }, workspaceId });
  });
  app.post("/auth/login", async (request, reply) => {
    const input = registerInput.pick({ email: true, password: true }).parse(request.body);
    const user = await repository.findUserByEmail(input.email.toLowerCase());
    if (!user || !(await verifyPassword(input.password, user.passwordHash)))
      return reply.code(401).send({ error: "邮箱或密码错误" });
    const token = createAccessToken();
    await repository.createSession({ tokenHash: hashAccessToken(token), userId: user.id, expiresAt: sessionExpiry() });
    const workspaceId = await repository.getPersonalWorkspace(user.id);
    if (!workspaceId) return reply.code(500).send({ error: "Personal workspace is missing" });
    return { token, user: { id: user.id, email: user.email, displayName: user.displayName }, workspaceId };
  });
  app.post("/auth/logout", async (request, reply) => {
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (token) await repository.deleteSession(hashAccessToken(token));
    return reply.code(204).send();
  });
  app.post("/devices", async (request, reply) => {
    const userId = await authenticate(request, reply);
    if (typeof userId !== "string") return;
    const input = deviceInput.parse(request.body);
    const device = { id: randomUUID(), userId, ...input };
    await repository.createDevice(device);
    return reply.code(201).send(device);
  });
  app.get("/workspaces", async (request, reply) => {
    const userId = await authenticate(request, reply);
    if (typeof userId !== "string") return;
    return { workspaces: await repository.listWorkspaces(userId) };
  });
  app.post("/workspaces/:workspaceId/members", async (request, reply) => {
    const userId = await authenticate(request, reply);
    if (typeof userId !== "string") return;
    const params = z.object({ workspaceId: z.string().min(1) }).parse(request.params);
    const input = memberInput.parse(request.body);
    const actorRole = await repository.getWorkspaceRole(userId, params.workspaceId);
    if (actorRole !== "owner" && actorRole !== "admin")
      return reply.code(403).send({ error: "Insufficient workspace role" });
    if (input.role === "admin" && actorRole !== "owner")
      return reply.code(403).send({ error: "Only an owner can grant admin" });
    const member = await repository.findUserByEmail(input.email.toLowerCase());
    if (!member) return reply.code(404).send({ error: "User not found" });
    await repository.addWorkspaceMember(params.workspaceId, member.id, input.role);
    return reply
      .code(201)
      .send({ workspaceId: params.workspaceId, userId: member.id, role: input.role as WorkspaceRole });
  });
  app.post("/sync/push", async (request, reply) => {
    const userId = await authenticate(request, reply);
    if (typeof userId !== "string") return;
    const body = z.object({ changes: z.array(changeInput).max(100) }).parse(request.body);
    return { acceptedIds: await repository.appendChanges(userId, body.changes as SyncChange[]) };
  });
  app.get("/sync/pull", async (request, reply) => {
    const userId = await authenticate(request, reply);
    if (typeof userId !== "string") return;
    const query = z.object({ workspaceId: z.string().min(1), cursor: z.string().optional() }).parse(request.query);
    return repository.pullChanges(userId, query.workspaceId, query.cursor ?? null);
  });

  // Rate limit map for /ai/parse-ledger (20 requests per minute per client key)
  const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

  app.post("/ai/parse-ledger", async (request, reply) => {
    const input = parseLedgerInput.parse(request.body);
    if (!input.text.trim() && input.images.length === 0) {
      return reply.code(400).send({ error: "请提供待解析文字或至少一张票据图片" });
    }
    const totalPayloadLen = input.text.length + input.images.reduce((sum, img) => sum + img.length, 0);
    if (totalPayloadLen > 4 * 1024 * 1024) {
      return reply.code(413).send({ error: "单次票据解析请求超过 4MB 上限" });
    }

    const bucketKey = request.headers.authorization ?? request.ip ?? "anon";
    const now = Date.now();
    const bucket = aiRateBuckets.get(bucketKey);
    if (!bucket || now > bucket.resetAt) {
      aiRateBuckets.set(bucketKey, { count: 1, resetAt: now + 60_000 });
    } else if (bucket.count >= 20) {
      return reply.code(429).send({ error: "请求过于频繁，请稍后再试" });
    } else {
      bucket.count += 1;
    }

    const apiKey = options?.vlmApiKey ?? process.env.VLM_API_KEY ?? "";
    const baseUrl = (
      options?.vlmBaseUrl ??
      process.env.VLM_BASE_URL ??
      "https://dashscope.aliyuncs.com/compatible-mode/v1"
    ).replace(/\/+$/, "");
    const model = options?.vlmModel ?? process.env.VLM_MODEL ?? "qwen-vl-max-latest";
    if (!apiKey) {
      return reply.code(503).send({ error: "服务端未配置 VLM_API_KEY，请在客户端配置本地 BYOK 或使用本地极速模式" });
    }

    const startedAt = Date.now();
    const membersJson = JSON.stringify(input.workspaceContext.members);
    const projectsJson = JSON.stringify(input.workspaceContext.projects);
    const systemPrompt = [
      "你是 FastFlow 轻量团队账本的多模态票据与模糊口语记账解析器。",
      `今天日期：${input.workspaceContext.todayDate}；当前成员：${input.workspaceContext.currentMember.name} (${input.workspaceContext.currentMember.id})。`,
      `成员列表：${membersJson}`,
      `项目列表：${projectsJson}`,
      '仅输出纯 JSON {"bills":[...]}。',
    ].join("\n");

    const userParts: unknown[] = [
      { type: "text", text: input.text.trim() || "请识别票据截图并输出结构化账单 JSON。" },
      ...input.images.map((url) => ({ type: "image_url", image_url: { url } })),
    ];

    const fetchFn = options?.fetchImpl ?? globalThis.fetch;
    const upstream = await fetchFn(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userParts },
        ],
      }),
    });
    if (!upstream.ok) {
      return reply.code(502).send({ error: `上游视觉模型服务返回 ${upstream.status}` });
    }
    const payload = (await upstream.json()) as { choices?: { message?: { content?: string } }[] };
    const content = payload.choices?.[0]?.message?.content ?? "";
    const fenced = content.trim().match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse(fenced?.[1]?.trim() ?? content.trim()) as { bills?: unknown[] };
    if (!parsed || !Array.isArray(parsed.bills)) {
      return reply.code(502).send({ error: "视觉模型输出缺少 bills 数组" });
    }
    return {
      bills: parsed.bills,
      model,
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  });

  registerAgentAndOrchestrationRoutes(app, repository, {
    now: options?.now,
    authenticateHuman: authenticate,
  });

  return app;
}
