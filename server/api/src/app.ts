import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError, z } from "zod";
import type { SyncChange } from "@fastflow/sync";
import { createAccessToken, hashAccessToken, hashPassword, verifyPassword } from "./auth";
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
  entityType: z.enum(["task", "note", "bill", "project"]),
  entityId: z.string().min(1),
  operation: z.enum(["upsert", "delete"]),
  version: z.number().int().positive(),
  payload: z.unknown(),
  occurredAt: z.string().datetime(),
});

export function buildApp(repository: ApiRepository): FastifyInstance {
  const app = Fastify({ logger: false });
  void app.register(cors, { origin: process.env.CORS_ORIGIN?.split(",") ?? true, methods: ["GET", "POST"] });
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
  return app;
}
