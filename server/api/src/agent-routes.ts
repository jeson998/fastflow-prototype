import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type {
  ClarificationPhase,
  ClarificationRound,
  OrchestrationConfigSet,
  OrchestrationStageKey,
  ProjectDevRule,
  Task,
  TaskCheckpoint,
  TaskDeliveryReceipt,
  TaskProgressPulseStage,
  TaskReviewFeedback,
} from "@fastflow/domain";
import {
  composeClarificationReply,
  evaluateEffectiveRiskLevel,
  formatClarificationHistory,
  formatRejectionHistory,
  getLatestTaskCheckpoint,
  getProgressPulseLabel,
  getUnblockedDownstreamTasks,
  isTaskBlocked,
  mergeOrchestrationConfigSet,
  renderStagePrompt,
  resolveStageModelAssignment,
  resolveTaskExecutionState,
} from "@fastflow/domain";
import { createAgentAccessToken, hashAccessToken, isAgentAccessToken } from "./auth";
import type { AgentTokenRecord, ApiRepository } from "./repository";

const DEFAULT_LEASE_SECONDS = 1200; // 20 minutes
const DEFAULT_MAX_RETRIES = 3;

const stageKeyEnum = z.enum([
  "triage_decompose",
  "preflight_handshake",
  "core_build",
  "ui_craft",
  "fast_sprint",
  "cross_review",
]);

const claimBodySchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  leaseSeconds: z.number().int().min(60).max(3600).optional(),
  sessionRef: z.string().max(200).optional(),
  actorName: z.string().max(80).optional(),
});

const checkpointSchema = z.object({
  workBranch: z.string().max(160).nullable().optional(),
  worktreePath: z.string().max(400).nullable().optional(),
  completedSummary: z.string().max(1000).nullable().optional(),
  progressStage: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
    .nullable()
    .optional(),
});

const preflightBodySchema = z.object({
  leaseToken: z.string().min(1),
  mode: z.enum(["ack_plan", "request_reassign", "ask_human"]),
  summary: z.string().max(500).optional(),
  plannedFiles: z.array(z.string().max(260)).max(50).optional(),
  suggestedStageSlot: stageKeyEnum.optional(),
  reason: z.string().max(500).optional(),
  question: z.string().max(600).optional(),
  options: z.array(z.string().max(200)).max(6).optional(),
  recommendedIndex: z.number().int().min(0).max(5).optional(),
  context: z.string().max(1000).optional(),
  checkpoint: checkpointSchema.optional(),
});

const progressBodySchema = z.object({
  leaseToken: z.string().min(1),
  stage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
  label: z.string().max(80).optional(),
  detail: z.string().max(300).optional(),
  extendSeconds: z.number().int().min(60).max(3600).optional(),
});

const deliverBodySchema = z.object({
  leaseToken: z.string().min(1),
  outcome: z.enum(["delivered", "gate_failed"]).optional().default("delivered"),
  summary: z.string().min(1).max(2000),
  changesSinceLastReject: z.string().max(2000).optional(),
  commitSha: z.string().max(64).optional(),
  prUrl: z.string().max(500).optional(),
  branch: z.string().max(160).optional(),
  changedFiles: z.array(z.string().max(260)).max(200).optional(),
  verifyCommand: z.string().max(500).optional(),
  verifyExitCode: z.number().int().optional(),
  verifySummary: z.string().max(1000).optional(),
  reviewerModelId: z.string().max(120).optional(),
  reviewerVerdict: z.enum(["approved", "changes_requested", "skipped"]).optional(),
  reviewerNotes: z.string().max(1000).optional(),
  failureReason: z.string().max(1000).optional(),
});

const askBodySchema = z.object({
  leaseToken: z.string().min(1),
  question: z.string().min(1).max(600),
  options: z.array(z.string().max(200)).max(6).optional().default([]),
  recommendedIndex: z.number().int().min(0).max(5).optional(),
  context: z.string().max(1000).optional(),
  phase: z.enum(["preflight", "mid_coding"]).optional(),
  checkpoint: checkpointSchema.optional(),
});

const releaseBodySchema = z.object({
  leaseToken: z.string().min(1),
  reason: z.string().max(400).optional(),
});

const createAgentTokenBodySchema = z.object({
  agentId: z.string().min(1).max(80),
  agentName: z.string().max(80).optional(),
  label: z.string().min(1).max(120),
  allowedProjectIds: z.array(z.string().min(1)).max(50).nullable().optional(),
});

const humanSteerBodySchema = z.object({
  instruction: z.string().min(1).max(1000),
  authorName: z.string().max(80).optional(),
});

const humanDecisionBodySchema = z
  .object({
    answer: z.string().max(1000).optional(),
    selectedOption: z.string().max(300).nullable().optional(),
    freeText: z.string().max(1000).nullable().optional(),
    action: z.enum(["resume", "takeover"]).optional().default("resume"),
    actorName: z.string().max(80).optional(),
  })
  .refine((data) => Boolean(data.answer?.trim() || data.selectedOption?.trim() || data.freeText?.trim()), {
    message: "请至少选择一个选项或输入回复内容",
  });

const humanReviewBodySchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().max(1000).optional(),
  promoteToRule: z.boolean().optional().default(false),
  reviewerName: z.string().max(80).optional(),
});

export interface RegisterAgentRoutesOptions {
  now?: () => Date;
  authenticateHuman: (request: FastifyRequest, reply: FastifyReply) => Promise<string | unknown>;
}

function stagePulseToExecutionState(stage: TaskProgressPulseStage): Task["executionState"] {
  if (stage === 1) return "preflight";
  if (stage === 2) return "coding";
  if (stage === 3) return "verifying";
  if (stage === 4) return "cross_reviewing";
  return "awaiting_human_review";
}

export function registerAgentAndOrchestrationRoutes(
  app: FastifyInstance,
  repository: ApiRepository,
  options: RegisterAgentRoutesOptions,
): void {
  const nowDate = () => (options.now ? options.now() : new Date());

  const authenticateAgent = async (request: FastifyRequest, reply: FastifyReply): Promise<AgentTokenRecord | null> => {
    const rawToken = request.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
    if (!rawToken || !isAgentAccessToken(rawToken)) {
      reply.code(401).send({ code: "INVALID_AGENT_TOKEN", error: "缺少有效的 ff_ag_ Agent Token" });
      return null;
    }
    const tokenRecord = await repository.findActiveAgentTokenByHash(hashAccessToken(rawToken));
    if (!tokenRecord) {
      reply.code(401).send({ code: "INVALID_AGENT_TOKEN", error: "Agent Token 无效或已吊销" });
      return null;
    }
    const member = await repository.getWorkspaceMember(tokenRecord.workspaceId, tokenRecord.agentId);
    if (member && member.agent && !member.agent.isActive) {
      reply.code(403).send({ code: "AGENT_DISABLED", error: "该 Agent 已在名册中暂停" });
      return null;
    }
    await repository.touchAgentTokenLastUsed(tokenRecord.id, nowDate().toISOString());
    return tokenRecord;
  };

  const isProjectAllowed = (token: AgentTokenRecord, projectId: string | null): boolean => {
    if (!token.allowedProjectIds || token.allowedProjectIds.length === 0) return true;
    if (!projectId) return false;
    return token.allowedProjectIds.includes(projectId);
  };

  const reapExpiredLeases = async (workspaceId: string): Promise<number> => {
    const nowIso = nowDate().toISOString();
    const expired = await repository.listExpiredLeases(workspaceId, nowIso);
    let reaped = 0;
    for (const rec of expired) {
      await repository.deleteTaskLease(workspaceId, rec.taskId);
      const task = await repository.getTaskState(workspaceId, rec.taskId);
      if (!task || task.completed || task.executionState === "needs_decision") continue;
      const retryCount = (task.retryCount ?? 0) + 1;
      const maxRetries = task.maxRetries ?? DEFAULT_MAX_RETRIES;
      const circuitBroken = retryCount >= maxRetries;
      const updated: Task = {
        ...task,
        column: "week",
        executionState: circuitBroken ? "needs_decision" : "queued",
        retryCount,
        claimLease: null,
        pendingDecision: circuitBroken
          ? {
              id: randomUUID(),
              kind: "circuit_breaker",
              question: `任务连续 ${retryCount} 轮失败或租约超时已触发熔断，请指示下一步处理方案`,
              options: ["附提示解锁重试", "转交真人处理"],
              recommendedIndex: 0,
              createdAt: nowIso,
            }
          : (task.pendingDecision ?? null),
        version: task.version + 1,
        updatedAt: nowIso,
      };
      await repository.upsertTaskState(workspaceId, updated);
      await repository.appendTaskAuditEvent(workspaceId, {
        id: randomUUID(),
        taskId: updated.id,
        projectId: updated.projectId,
        eventType: circuitBroken ? "circuit_broken" : "lease_expired",
        actorId: "system",
        actorName: "快流调度器",
        actorType: "system",
        summary: circuitBroken
          ? `租约超时累计第 ${retryCount} 轮，触发自动熔断进入待拍板`
          : `租约超时（原持有者：${rec.lease.actorName}），自动回收退回待领取`,
        meta: { previousActorId: rec.lease.actorId, retryCount },
        occurredAt: nowIso,
      });
      await repository.recordSystemSyncChange(workspaceId, "task", updated.id, updated.version, updated, nowIso);
      reaped += 1;
    }
    return reaped;
  };

  const buildDispatchBrief = async (workspaceId: string, task: Task, allTasks: Task[], codingRetryCount: number) => {
    const project = task.projectId ? await repository.getProjectDevProfile(workspaceId, task.projectId) : null;
    const projectRules = task.projectId ? await repository.listProjectRules(workspaceId, task.projectId) : [];
    const configSet = await repository.getOrchestrationConfig(workspaceId);
    const stageSlot: OrchestrationStageKey = task.stageSlot ?? "core_build";

    const assignedModel = resolveStageModelAssignment(configSet, stageSlot, {
      retryCount: codingRetryCount,
      projectOverrides: project?.stageModelOverrides ?? null,
    });
    const crossReviewModel = resolveStageModelAssignment(configSet, "cross_review", {
      projectOverrides: project?.stageModelOverrides ?? null,
      codingModelId: assignedModel.modelId,
      codingProvider: assignedModel.provider,
    });

    const parentTask = task.parentTaskId ? allTasks.find((t) => t.id === task.parentTaskId) : null;
    const upstreamHandoffs = (task.blockedByIds ?? [])
      .map((depId) => allTasks.find((t) => t.id === depId))
      .filter((t): t is Task => Boolean(t))
      .map((dep) => ({
        taskId: dep.id,
        title: dep.title,
        completed: dep.completed,
        summary: dep.deliveryReceipt?.summary ?? dep.summary ?? "",
        commitSha: dep.deliveryReceipt?.commitSha ?? null,
        branch: dep.deliveryReceipt?.branch ?? dep.workBranch ?? null,
        changedFiles: dep.deliveryReceipt?.changedFiles ?? [],
      }));

    const upstreamText =
      upstreamHandoffs.length > 0
        ? upstreamHandoffs
            .map(
              (h) =>
                `- [${h.title}] ${h.summary}${h.commitSha ? ` (commit ${h.commitSha})` : ""}${
                  h.changedFiles.length > 0 ? ` 改动: ${h.changedFiles.join(", ")}` : ""
                }`,
            )
            .join("\n")
        : "（无前置上游依赖）";

    const rulesText =
      projectRules.length > 0 ? projectRules.map((r) => `- ${r.content}`).join("\n") : "（暂无历史项目避坑规范）";

    const verifyCommand = task.verifyCommandOverride ?? project?.verifyCommand ?? "npm run typecheck && npm run test";
    const latestCheckpoint = getLatestTaskCheckpoint(task);
    const clarificationThread = task.clarificationThread ?? [];
    const deliveryHistory = task.deliveryHistory ?? [];
    const clarificationHistoryText = formatClarificationHistory(clarificationThread, latestCheckpoint);
    const rejectionHistoryText = formatRejectionHistory(task);

    const vars = {
      project_name: project?.name ?? "默认项目",
      repo_path: project?.repoPath ?? "",
      verify_command: verifyCommand,
      parent_goal: parentTask
        ? `${parentTask.title}\n${parentTask.summary ?? ""}`.trim()
        : (task.summary ?? task.title),
      task_title: task.title,
      acceptance_criteria: task.acceptanceCriteria ?? `完成「${task.title}」并通过门禁验证`,
      write_scope: (task.writeScope ?? []).join(", ") || "（未限制，遵守最小改动原则）",
      upstream_handoffs: upstreamText,
      project_rules: rulesText,
      project_prompt_addendum: project?.promptAddendum ?? "",
      clarification_history: clarificationHistoryText,
      rejection_history: rejectionHistoryText,
    };

    const effectiveStageConfig = configSet.stages[assignedModel.effectiveStageKey];
    const preflightStageConfig = configSet.stages.preflight_handshake;
    const renderedSystemPrompt = renderStagePrompt(
      effectiveStageConfig.systemPromptTemplate,
      vars,
      project?.promptAddendum,
    );
    const renderedTaskBrief = renderStagePrompt(effectiveStageConfig.taskBriefTemplate, vars);
    const renderedPreflightPrompt = renderStagePrompt(
      preflightStageConfig.systemPromptTemplate,
      vars,
      project?.promptAddendum,
    );

    const latestAnsweredRound = [...clarificationThread].reverse().find((r) => Boolean(r.humanAnswer)) ?? null;

    return {
      parentGoal: vars.parent_goal,
      upstreamHandoffs,
      project,
      projectRules,
      writeScope: task.writeScope ?? [],
      verifyCommand,
      lastFeedback: task.lastFeedback ?? null,
      reviewFeedbackHistory: task.reviewFeedbackHistory ?? [],
      clarificationThread,
      latestCheckpoint,
      deliveryHistory,
      clarificationHistory: clarificationHistoryText,
      rejectionHistory: rejectionHistoryText,
      pendingDecisionAnswer: task.pendingDecision?.answeredAt
        ? task.pendingDecision
        : latestAnsweredRound?.humanAnswer
          ? {
              id: latestAnsweredRound.id,
              kind: "clarification" as const,
              question: latestAnsweredRound.question,
              options: latestAnsweredRound.options,
              createdAt: latestAnsweredRound.askedAt,
              answer: latestAnsweredRound.humanAnswer.combinedReply,
              answeredBy: latestAnsweredRound.humanAnswer.answeredBy,
              answeredAt: latestAnsweredRound.humanAnswer.answeredAt,
            }
          : null,
      renderedSystemPrompt,
      renderedTaskBrief,
      renderedPreflightPrompt,
      assignedModel,
      crossReviewModel,
    };
  };

  const applyClarificationAsk = async (params: {
    token: AgentTokenRecord;
    task: Task;
    actorName: string;
    nowIso: string;
    question: string;
    options?: string[];
    recommendedIndex?: number;
    context?: string;
    phase?: ClarificationPhase;
    checkpoint?: z.infer<typeof checkpointSchema>;
  }) => {
    const { token, task, actorName, nowIso } = params;
    await repository.deleteTaskLease(token.workspaceId, task.id);

    const decisionId = randomUUID();
    const question = params.question.trim() || "需求存在业务歧义，请拍板确认";
    const options = (params.options ?? []).map((o) => o.trim()).filter(Boolean);
    const inferredPhase: ClarificationPhase =
      params.phase ??
      (params.checkpoint ||
      (task.progressPulse?.stage ?? 1) >= 2 ||
      task.executionState === "coding" ||
      task.executionState === "verifying" ||
      task.executionState === "cross_reviewing"
        ? "mid_coding"
        : "preflight");

    const rawCp = params.checkpoint;
    const normalizedCheckpoint: TaskCheckpoint | null =
      rawCp && (rawCp.workBranch || rawCp.worktreePath || rawCp.completedSummary || rawCp.progressStage)
        ? {
            workBranch: rawCp.workBranch?.trim() || task.workBranch || null,
            worktreePath: rawCp.worktreePath?.trim() || null,
            completedSummary: rawCp.completedSummary?.trim() || null,
            progressStage: rawCp.progressStage ?? task.progressPulse?.stage ?? null,
            savedAt: nowIso,
          }
        : inferredPhase === "mid_coding" && (task.workBranch || task.progressPulse?.stage)
          ? {
              workBranch: task.workBranch ?? null,
              worktreePath: task.latestCheckpoint?.worktreePath ?? null,
              completedSummary: task.progressPulse?.detail ?? task.latestCheckpoint?.completedSummary ?? null,
              progressStage: task.progressPulse?.stage ?? null,
              savedAt: nowIso,
            }
          : null;

    const existingThread = task.clarificationThread ?? [];
    const round = existingThread.length + 1;
    const newRound: ClarificationRound = {
      id: decisionId,
      round,
      phase: inferredPhase,
      actorId: token.agentId,
      actorName,
      question,
      options,
      recommendedIndex: params.recommendedIndex,
      context: params.context?.trim() || null,
      checkpoint: normalizedCheckpoint,
      askedAt: nowIso,
      humanAnswer: null,
    };

    const updated: Task = {
      ...task,
      executionState: "needs_decision",
      claimLease: null,
      retryCount: task.retryCount ?? 0,
      workBranch: normalizedCheckpoint?.workBranch ?? task.workBranch ?? null,
      latestCheckpoint: normalizedCheckpoint ?? task.latestCheckpoint ?? null,
      clarificationThread: [...existingThread, newRound],
      pendingDecision: {
        id: decisionId,
        round,
        phase: inferredPhase,
        kind: "clarification",
        question,
        options,
        recommendedIndex: params.recommendedIndex,
        context: params.context?.trim() || null,
        checkpoint: normalizedCheckpoint,
        createdAt: nowIso,
      },
      version: task.version + 1,
      updatedAt: nowIso,
    };

    await repository.upsertTaskState(token.workspaceId, updated);
    const branchBadge = normalizedCheckpoint?.workBranch ? ` · 分支 ${normalizedCheckpoint.workBranch}` : "";
    const auditSummary =
      inferredPhase === "mid_coding"
        ? `第 ${round} 轮追问（写码中途挂起${branchBadge}）：${question}`
        : `第 ${round} 轮探路提问：${question}`;

    await repository.appendTaskAuditEvent(token.workspaceId, {
      id: randomUUID(),
      taskId: task.id,
      projectId: task.projectId,
      eventType: "decision_requested",
      actorId: token.agentId,
      actorName,
      actorType: "agent",
      summary: auditSummary,
      meta: {
        decisionId,
        round,
        phase: inferredPhase,
        options,
        checkpoint: normalizedCheckpoint,
      },
      occurredAt: nowIso,
    });
    await repository.recordSystemSyncChange(token.workspaceId, "task", updated.id, updated.version, updated, nowIso);
    return { decisionId, round, phase: inferredPhase, checkpoint: normalizedCheckpoint, task: updated };
  };

  // ==================== /agent/v1/* ENDPOINTS ====================

  app.get("/agent/v1/health", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    return {
      ok: true,
      mode: "server",
      agentId: token.agentId,
      agentName: token.agentName ?? token.label,
      workspaceId: token.workspaceId,
      serverTime: nowDate().toISOString(),
    };
  });

  app.get("/agent/v1/poll", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const query = z
      .object({
        cursor: z.coerce.number().int().min(0).optional(),
        since_seq: z.coerce.number().int().min(0).optional(),
        projectId: z.string().optional(),
        project_id: z.string().optional(),
      })
      .parse(request.query);

    const sinceSeq = query.cursor ?? query.since_seq ?? 0;
    const projectFilter = query.projectId ?? query.project_id ?? null;

    if (projectFilter && !isProjectAllowed(token, projectFilter)) {
      return reply.code(403).send({ code: "PROJECT_SCOPE_DENIED", error: "该 Agent Token 无权访问此项目" });
    }

    const reapedCount = await reapExpiredLeases(token.workspaceId);
    const nowIso = nowDate().toISOString();
    const [allTasks, events, latestSeq, projects] = await Promise.all([
      repository.listWorkspaceTasks(token.workspaceId),
      repository.listTaskAuditEvents(token.workspaceId, sinceSeq, projectFilter),
      repository.getLatestAuditSeq(token.workspaceId),
      repository.listProjectDevProfiles(token.workspaceId),
    ]);

    const projectMap = new Map(projects.map((p) => [p.id, p]));
    const throttledProjects = new Set<string>();
    const activeLeaseCountByProject = new Map<string, number>();

    for (const p of projects) {
      const activeLeases = await repository.listActiveLeasesByProject(token.workspaceId, p.id, nowIso);
      activeLeaseCountByProject.set(p.id, activeLeases.length);
      if (activeLeases.length >= p.maxConcurrency) {
        throttledProjects.add(p.id);
      }
    }

    const claimableTasks: Array<{
      taskId: string;
      projectId: string | null;
      title: string;
      priority: Task["priority"];
      stageSlot: OrchestrationStageKey;
      complexityTier: Task["complexityTier"];
      retryCount: number;
      version: number;
    }> = [];

    for (const task of allTasks) {
      if (task.completed || task.column !== "week") continue;
      if (projectFilter && task.projectId !== projectFilter) continue;
      if (!isProjectAllowed(token, task.projectId)) continue;
      if (task.targetActorType === "human") continue;

      const state = resolveTaskExecutionState(task);
      if (state === "needs_decision" || state === "completed" || state === "awaiting_human_review") continue;
      if ((task.retryCount ?? 0) >= (task.maxRetries ?? DEFAULT_MAX_RETRIES)) continue;
      if (isTaskBlocked(task, allTasks)) continue;

      const project = task.projectId ? projectMap.get(task.projectId) : null;
      if (project?.dispatchPolicy === "human_only") continue;
      if (
        project?.dispatchPolicy === "assigned_agent" &&
        project.preferredAgentId &&
        project.preferredAgentId !== token.agentId
      ) {
        continue;
      }
      if (task.projectId && throttledProjects.has(task.projectId)) continue;

      const existingLease = await repository.getTaskLease(token.workspaceId, task.id);
      if (existingLease && existingLease.lease.leaseExpiresAt > nowIso) continue;

      claimableTasks.push({
        taskId: task.id,
        projectId: task.projectId,
        title: task.title,
        priority: task.priority,
        stageSlot: task.stageSlot ?? "core_build",
        complexityTier: task.complexityTier ?? "S",
        retryCount: task.retryCount ?? 0,
        version: task.version,
      });
    }

    return {
      cursor: latestSeq,
      nextSeq: latestSeq,
      serverTime: nowIso,
      reapedCount,
      claimableTasks,
      wakeups: events.map((e) => ({
        seq: e.seq ?? 0,
        eventType: e.eventType,
        taskId: e.taskId,
        projectId: e.projectId,
        summary: e.summary,
        occurredAt: e.occurredAt,
      })),
      throttledProjects: [...throttledProjects],
    };
  });

  app.get("/agent/v1/tasks/:id/context", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });
    if (!isProjectAllowed(token, task.projectId)) {
      return reply.code(403).send({ code: "PROJECT_SCOPE_DENIED", error: "无权访问该项目任务" });
    }
    const allTasks = await repository.listWorkspaceTasks(token.workspaceId);
    const dispatchBrief = await buildDispatchBrief(token.workspaceId, task, allTasks, task.retryCount ?? 0);
    const auditEvents = await repository.listTaskAuditEventsByTask(token.workspaceId, task.id);
    return {
      task,
      dispatchBrief,
      auditEvents,
    };
  });

  app.post("/agent/v1/tasks/:id/claim", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = claimBodySchema.parse(request.body ?? {});

    await reapExpiredLeases(token.workspaceId);
    const now = nowDate();
    const nowIso = now.toISOString();

    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });
    if (!isProjectAllowed(token, task.projectId)) {
      return reply.code(403).send({ code: "PROJECT_SCOPE_DENIED", error: "无权认领该项目任务" });
    }
    if (body.expectedVersion !== undefined && task.version !== body.expectedVersion) {
      return reply.code(409).send({ code: "VERSION_CONFLICT", error: "任务版本已变化，请刷新上下文" });
    }
    if (task.completed) {
      return reply.code(409).send({ code: "TASK_ALREADY_COMPLETED", error: "任务已完成" });
    }

    const retryCount = task.retryCount ?? 0;
    const maxRetries = task.maxRetries ?? DEFAULT_MAX_RETRIES;
    if (retryCount >= maxRetries || task.pendingDecision?.kind === "circuit_breaker") {
      return reply.code(423).send({ code: "CIRCUIT_BROKEN", error: "任务已触发熔断保护，需人类拍板解锁" });
    }
    if (task.executionState === "needs_decision") {
      return reply.code(423).send({ code: "AWAITING_DECISION", error: "任务正在等待人类拍板" });
    }

    const allTasks = await repository.listWorkspaceTasks(token.workspaceId);
    if (isTaskBlocked(task, allTasks)) {
      return reply.code(409).send({ code: "DEPENDENCY_BLOCKED", error: "存在未完成前置依赖任务" });
    }

    if (task.targetActorType === "human") {
      return reply.code(403).send({ code: "DISPATCH_POLICY_DENIED", error: "该任务指定仅由真人执行" });
    }

    const project = task.projectId ? await repository.getProjectDevProfile(token.workspaceId, task.projectId) : null;
    if (project?.dispatchPolicy === "human_only") {
      return reply.code(403).send({ code: "DISPATCH_POLICY_DENIED", error: "该项目配置为仅真人执行" });
    }
    if (
      project?.dispatchPolicy === "assigned_agent" &&
      project.preferredAgentId &&
      project.preferredAgentId !== token.agentId
    ) {
      return reply.code(403).send({ code: "DISPATCH_POLICY_DENIED", error: "该项目指定由其他 Agent 承接" });
    }

    const existingLease = await repository.getTaskLease(token.workspaceId, task.id);
    if (existingLease && existingLease.lease.leaseExpiresAt > nowIso) {
      return reply.code(409).send({
        code: "ALREADY_CLAIMED",
        error: `任务已被 ${existingLease.lease.actorName} 认领`,
        holderId: existingLease.lease.actorId,
        holderName: existingLease.lease.actorName,
      });
    }

    if (task.projectId) {
      const activeInProject = await repository.listActiveLeasesByProject(token.workspaceId, task.projectId, nowIso);
      const limit = project?.maxConcurrency ?? 1;
      if (activeInProject.length >= limit) {
        return reply.code(429).send({
          code: "PROJECT_CONCURRENCY_LIMIT",
          error: `该项目当前在制并发数已达上限 (${limit})`,
          retryAfterSeconds: 30,
        });
      }
    }

    const dispatchBrief = await buildDispatchBrief(token.workspaceId, task, allTasks, retryCount);
    const leaseSeconds = body.leaseSeconds ?? DEFAULT_LEASE_SECONDS;
    const expiresAt = new Date(now.getTime() + leaseSeconds * 1000).toISOString();
    const leaseToken = `ff_ls_${randomBytes(18).toString("base64url")}`;
    const actorName = body.actorName?.trim() || token.agentName || token.label;

    const claimLease = {
      actorId: token.agentId,
      actorName,
      actorType: "agent" as const,
      leaseToken,
      claimedAt: nowIso,
      leaseExpiresAt: expiresAt,
      lastHeartbeatAt: nowIso,
      sessionRef: body.sessionRef ?? null,
      assignedModelId: dispatchBrief.assignedModel.modelId,
      assignedProvider: dispatchBrief.assignedModel.provider,
      escalatedFromModelId: dispatchBrief.assignedModel.escalatedFromModelId,
    };

    const updatedTask: Task = {
      ...task,
      column: "doing",
      assigneeId: token.agentId,
      executionState: "claimed",
      claimLease,
      progressPulse: {
        stage: 1,
        label: getProgressPulseLabel(1),
        detail: `已认领 (${dispatchBrief.assignedModel.modelId})`,
        updatedAt: nowIso,
      },
      version: task.version + 1,
      updatedAt: nowIso,
    };

    await repository.saveTaskLease({
      workspaceId: token.workspaceId,
      taskId: task.id,
      projectId: task.projectId,
      lease: claimLease,
    });
    await repository.upsertTaskState(token.workspaceId, updatedTask);
    await repository.appendTaskAuditEvent(token.workspaceId, {
      id: randomUUID(),
      taskId: task.id,
      projectId: task.projectId,
      eventType: "claimed",
      actorId: token.agentId,
      actorName,
      actorType: "agent",
      summary: `${actorName} 认领任务（模型：${dispatchBrief.assignedModel.modelId}）`,
      meta: { modelId: dispatchBrief.assignedModel.modelId, retryCount },
      occurredAt: nowIso,
    });

    if (dispatchBrief.assignedModel.escalated) {
      await repository.appendTaskAuditEvent(token.workspaceId, {
        id: randomUUID(),
        taskId: task.id,
        projectId: task.projectId,
        eventType: "model_escalated",
        actorId: "system",
        actorName: "智能编排引擎",
        actorType: "system",
        summary: `第 ${retryCount + 1} 轮重试自动升档模型：${dispatchBrief.assignedModel.escalatedFromModelId} → ${dispatchBrief.assignedModel.modelId}`,
        meta: {
          fromModel: dispatchBrief.assignedModel.escalatedFromModelId,
          toModel: dispatchBrief.assignedModel.modelId,
          retryCount,
        },
        occurredAt: nowIso,
      });
    }

    await repository.recordSystemSyncChange(
      token.workspaceId,
      "task",
      updatedTask.id,
      updatedTask.version,
      updatedTask,
      nowIso,
    );

    return {
      leaseToken,
      expiresAt,
      task: updatedTask,
      dispatchBrief,
    };
  });

  app.post("/agent/v1/tasks/:id/preflight", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = preflightBodySchema.parse(request.body);
    const nowIso = nowDate().toISOString();

    const lease = await repository.getTaskLease(token.workspaceId, id);
    if (!lease || lease.lease.leaseToken !== body.leaseToken || lease.lease.actorId !== token.agentId) {
      return reply.code(409).send({ code: "LEASE_INVALID_OR_PREEMPTED", error: "租约无效、已过期或已被真人接手" });
    }
    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });

    if (body.mode === "ack_plan") {
      const summary = body.summary?.trim() || "已完成代码上下文探路，准备开始编码";
      const updated: Task = {
        ...task,
        executionState: "preflight",
        preflightPlan: {
          summary,
          plannedFiles: body.plannedFiles ?? [],
          submittedAt: nowIso,
        },
        progressPulse: {
          stage: 1,
          label: getProgressPulseLabel(1),
          detail: summary,
          updatedAt: nowIso,
        },
        version: task.version + 1,
        updatedAt: nowIso,
      };
      await repository.upsertTaskState(token.workspaceId, updated);
      await repository.appendTaskAuditEvent(token.workspaceId, {
        id: randomUUID(),
        taskId: task.id,
        projectId: task.projectId,
        eventType: "preflight_ack",
        actorId: token.agentId,
        actorName: lease.lease.actorName,
        actorType: "agent",
        summary: `30s 探路确认：${summary}`,
        meta: { plannedFiles: body.plannedFiles ?? [] },
        occurredAt: nowIso,
      });
      await repository.recordSystemSyncChange(token.workspaceId, "task", updated.id, updated.version, updated, nowIso);
      return { ok: true, mode: "ack_plan", task: updated };
    }

    if (body.mode === "request_reassign") {
      await repository.deleteTaskLease(token.workspaceId, id);
      const updated: Task = {
        ...task,
        column: "week",
        executionState: "queued",
        stageSlot: body.suggestedStageSlot ?? task.stageSlot,
        claimLease: null,
        version: task.version + 1,
        updatedAt: nowIso,
      };
      await repository.upsertTaskState(token.workspaceId, updated);
      await repository.appendTaskAuditEvent(token.workspaceId, {
        id: randomUUID(),
        taskId: task.id,
        projectId: task.projectId,
        eventType: "reassign_requested",
        actorId: token.agentId,
        actorName: lease.lease.actorName,
        actorType: "agent",
        summary: `申请改派（建议槽位：${body.suggestedStageSlot ?? "默认"}）：${body.reason ?? "更适合其他专长槽位"}`,
        occurredAt: nowIso,
      });
      await repository.recordSystemSyncChange(token.workspaceId, "task", updated.id, updated.version, updated, nowIso);
      return { ok: true, mode: "request_reassign", task: updated };
    }

    // mode === "ask_human" -> unified multi-round clarification stack
    const askResult = await applyClarificationAsk({
      token,
      task,
      actorName: lease.lease.actorName,
      nowIso,
      question: body.question ?? "需求存在业务歧义，请拍板确认",
      options: body.options,
      recommendedIndex: body.recommendedIndex,
      context: body.context,
      phase: "preflight",
      checkpoint: body.checkpoint,
    });
    return {
      ok: true,
      mode: "ask_human",
      decisionId: askResult.decisionId,
      round: askResult.round,
      phase: askResult.phase,
      checkpoint: askResult.checkpoint,
      retryCount: askResult.task.retryCount ?? 0,
      task: askResult.task,
    };
  });

  const handleProgressOrHeartbeat = async (request: FastifyRequest, reply: FastifyReply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = progressBodySchema.parse(request.body);
    const now = nowDate();
    const nowIso = now.toISOString();

    const lease = await repository.getTaskLease(token.workspaceId, id);
    if (!lease || lease.lease.leaseToken !== body.leaseToken || lease.lease.actorId !== token.agentId) {
      return reply.code(409).send({ code: "LEASE_INVALID_OR_PREEMPTED", error: "租约无效、已过期或已被真人接手" });
    }
    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });

    const extendSeconds = body.extendSeconds ?? DEFAULT_LEASE_SECONDS;
    const nextExpiresAt = new Date(now.getTime() + extendSeconds * 1000).toISOString();
    lease.lease.lastHeartbeatAt = nowIso;
    lease.lease.leaseExpiresAt = nextExpiresAt;
    await repository.saveTaskLease(lease);

    let deliveredSteer: Task["pendingHumanSteer"] = null;
    let nextPendingSteer = task.pendingHumanSteer ?? null;
    if (nextPendingSteer && !nextPendingSteer.deliveredAt) {
      deliveredSteer = { ...nextPendingSteer, deliveredAt: nowIso };
      nextPendingSteer = deliveredSteer;
    }

    const pulseStage: TaskProgressPulseStage = body.stage ?? task.progressPulse?.stage ?? 2;
    const pulseLabel = body.label?.trim() || getProgressPulseLabel(pulseStage);
    const updatedTask: Task = {
      ...task,
      executionState: stagePulseToExecutionState(pulseStage),
      claimLease: lease.lease,
      progressPulse: {
        stage: pulseStage,
        label: pulseLabel,
        detail: body.detail ?? task.progressPulse?.detail ?? null,
        updatedAt: nowIso,
      },
      pendingHumanSteer: nextPendingSteer,
      updatedAt: nowIso,
    };

    await repository.upsertTaskState(token.workspaceId, updatedTask);
    if (deliveredSteer) {
      await repository.appendTaskAuditEvent(token.workspaceId, {
        id: randomUUID(),
        taskId: task.id,
        projectId: task.projectId,
        eventType: "human_steer_delivered",
        actorId: token.agentId,
        actorName: lease.lease.actorName,
        actorType: "agent",
        summary: `已接收人类中途叮嘱：${deliveredSteer.instruction}`,
        occurredAt: nowIso,
      });
    }

    return {
      ok: true,
      expiresAt: nextExpiresAt,
      progressPulse: updatedTask.progressPulse,
      humanSteer: deliveredSteer,
    };
  };

  app.post("/agent/v1/tasks/:id/progress", handleProgressOrHeartbeat);
  app.post("/agent/v1/tasks/:id/heartbeat", handleProgressOrHeartbeat);

  app.post("/agent/v1/tasks/:id/ask", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = askBodySchema.parse(request.body);
    const nowIso = nowDate().toISOString();

    const lease = await repository.getTaskLease(token.workspaceId, id);
    if (!lease || lease.lease.leaseToken !== body.leaseToken || lease.lease.actorId !== token.agentId) {
      return reply.code(409).send({ code: "LEASE_INVALID_OR_PREEMPTED", error: "租约无效、已过期或已被真人接手" });
    }
    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });

    const askResult = await applyClarificationAsk({
      token,
      task,
      actorName: lease.lease.actorName,
      nowIso,
      question: body.question,
      options: body.options,
      recommendedIndex: body.recommendedIndex,
      context: body.context,
      phase: body.phase,
      checkpoint: body.checkpoint,
    });
    return {
      ok: true,
      executionState: "needs_decision",
      decisionId: askResult.decisionId,
      round: askResult.round,
      phase: askResult.phase,
      checkpoint: askResult.checkpoint,
      retryCount: askResult.task.retryCount ?? 0,
      task: askResult.task,
    };
  });

  app.post("/agent/v1/tasks/:id/release", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = releaseBodySchema.parse(request.body);
    const nowIso = nowDate().toISOString();

    const lease = await repository.getTaskLease(token.workspaceId, id);
    if (!lease || lease.lease.leaseToken !== body.leaseToken || lease.lease.actorId !== token.agentId) {
      return reply.code(409).send({ code: "LEASE_INVALID_OR_PREEMPTED", error: "租约无效或已释放" });
    }
    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });

    await repository.deleteTaskLease(token.workspaceId, id);
    const updated: Task = {
      ...task,
      column: "week",
      executionState: "queued",
      claimLease: null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await repository.upsertTaskState(token.workspaceId, updated);
    await repository.recordSystemSyncChange(token.workspaceId, "task", updated.id, updated.version, updated, nowIso);
    return { ok: true, nextColumn: "week", executionState: "queued" };
  });

  app.post("/agent/v1/tasks/:id/deliver", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = deliverBodySchema.parse(request.body);
    const now = nowDate();
    const nowIso = now.toISOString();

    const lease = await repository.getTaskLease(token.workspaceId, id);
    if (!lease || lease.lease.leaseToken !== body.leaseToken || lease.lease.actorId !== token.agentId) {
      return reply.code(409).send({ code: "LEASE_INVALID_OR_PREEMPTED", error: "租约无效、已过期或已被真人接手" });
    }
    const task = await repository.getTaskState(token.workspaceId, id);
    if (!task) return reply.code(404).send({ code: "TASK_NOT_FOUND", error: "任务不存在" });

    await repository.deleteTaskLease(token.workspaceId, id);

    const isGateFailed =
      body.outcome === "gate_failed" || (body.verifyExitCode !== undefined && body.verifyExitCode !== 0);

    if (isGateFailed) {
      const retryCount = (task.retryCount ?? 0) + 1;
      const maxRetries = task.maxRetries ?? DEFAULT_MAX_RETRIES;
      const circuitBroken = retryCount >= maxRetries;
      const reason = body.failureReason || body.verifySummary || body.summary;

      const updated: Task = {
        ...task,
        column: "week",
        executionState: circuitBroken ? "needs_decision" : "queued",
        retryCount,
        claimLease: null,
        pendingDecision: circuitBroken
          ? {
              id: randomUUID(),
              kind: "circuit_breaker",
              question: `门禁连续失败第 ${retryCount} 轮已触发熔断：${reason}`,
              options: ["附提示解锁重试", "转交真人处理"],
              recommendedIndex: 0,
              context: reason,
              createdAt: nowIso,
            }
          : (task.pendingDecision ?? null),
        version: task.version + 1,
        updatedAt: nowIso,
      };
      await repository.upsertTaskState(token.workspaceId, updated);
      await repository.appendTaskAuditEvent(token.workspaceId, {
        id: randomUUID(),
        taskId: task.id,
        projectId: task.projectId,
        eventType: circuitBroken ? "circuit_broken" : "gate_failed",
        actorId: token.agentId,
        actorName: lease.lease.actorName,
        actorType: "agent",
        summary: circuitBroken
          ? `第 ${retryCount} 轮门禁失败触发熔断，推入待拍板：${reason}`
          : `第 ${retryCount} 轮门禁未通过，退回待领取等待升档重试：${reason}`,
        meta: { retryCount, verifyExitCode: body.verifyExitCode ?? 1 },
        occurredAt: nowIso,
      });
      await repository.recordSystemSyncChange(token.workspaceId, "task", updated.id, updated.version, updated, nowIso);
      return {
        ok: true,
        circuitBroken,
        retryCount,
        nextColumn: "week",
        executionState: updated.executionState,
      };
    }

    const claimedMs = Date.parse(lease.lease.claimedAt);
    const durationSec = Number.isFinite(claimedMs) ? Math.max(1, Math.round((now.getTime() - claimedMs) / 1000)) : null;
    const round = (task.deliveryHistory?.length ?? 0) + 1;
    const receipt: TaskDeliveryReceipt = {
      id: randomUUID(),
      round,
      actorId: token.agentId,
      actorName: lease.lease.actorName,
      actorType: "agent",
      summary: body.summary,
      changesSinceLastReject: body.changesSinceLastReject?.trim() || null,
      previousRejectReason: task.lastFeedback?.reason ?? null,
      commitSha: body.commitSha ?? null,
      prUrl: body.prUrl ?? null,
      branch: body.branch ?? null,
      changedFiles: body.changedFiles ?? [],
      verifyCommand: body.verifyCommand ?? null,
      verifyExitCode: body.verifyExitCode ?? 0,
      verifySummary: body.verifySummary ?? null,
      reviewerModelId: body.reviewerModelId ?? null,
      reviewerVerdict: body.reviewerVerdict ?? null,
      reviewerNotes: body.reviewerNotes ?? null,
      durationSec,
      deliveredAt: nowIso,
    };

    const project = task.projectId ? await repository.getProjectDevProfile(token.workspaceId, task.projectId) : null;
    const effectiveRisk = evaluateEffectiveRiskLevel(task.riskLevel, body.changedFiles, body.reviewerVerdict);
    const autoApprove =
      Boolean(project?.autoApproveLowRisk) &&
      effectiveRisk === "low" &&
      receipt.verifyExitCode === 0 &&
      receipt.reviewerVerdict === "approved";

    const updated: Task = {
      ...task,
      column: autoApprove ? "done" : "review",
      completed: autoApprove,
      executionState: autoApprove ? "completed" : "awaiting_human_review",
      riskLevel: effectiveRisk,
      workBranch: body.branch ?? task.workBranch ?? null,
      prUrl: body.prUrl ?? task.prUrl ?? null,
      claimLease: null,
      progressPulse: {
        stage: 5,
        label: autoApprove ? "已自动归档" : getProgressPulseLabel(5),
        detail: body.summary.slice(0, 80),
        updatedAt: nowIso,
      },
      deliveryReceipt: receipt,
      deliveryHistory: [...(task.deliveryHistory ?? []), receipt].slice(-20),
      version: task.version + 1,
      updatedAt: nowIso,
    };

    await repository.upsertTaskState(token.workspaceId, updated);
    await repository.appendTaskAuditEvent(token.workspaceId, {
      id: randomUUID(),
      taskId: task.id,
      projectId: task.projectId,
      eventType: autoApprove ? "auto_approved" : "delivered",
      actorId: token.agentId,
      actorName: lease.lease.actorName,
      actorType: "agent",
      summary: autoApprove
        ? `低风险且门禁与异构审查全绿，自动归档已完成 (${body.commitSha ?? "local"})`
        : `${lease.lease.actorName} 提交第 ${round} 轮交付，等待人类复核`,
      meta: { commitSha: body.commitSha ?? null, round, autoApprove },
      occurredAt: nowIso,
    });
    await repository.recordSystemSyncChange(token.workspaceId, "task", updated.id, updated.version, updated, nowIso);

    const unlockedTaskIds: string[] = [];
    if (autoApprove) {
      const allTasks = await repository.listWorkspaceTasks(token.workspaceId);
      const downstream = getUnblockedDownstreamTasks(updated.id, allTasks);
      for (const down of downstream) {
        const unlocked: Task = {
          ...down,
          executionState: "queued",
          version: down.version + 1,
          updatedAt: nowIso,
        };
        await repository.upsertTaskState(token.workspaceId, unlocked);
        await repository.appendTaskAuditEvent(token.workspaceId, {
          id: randomUUID(),
          taskId: down.id,
          projectId: down.projectId,
          eventType: "dependency_unblocked",
          actorId: "system",
          actorName: "DAG 调度器",
          actorType: "system",
          summary: `前置任务「${updated.title}」已完成，本任务已自动解锁进入可领队列`,
          occurredAt: nowIso,
        });
        unlockedTaskIds.push(down.id);
      }
    }

    return {
      ok: true,
      receiptId: receipt.id,
      round,
      autoApproved: autoApprove,
      nextColumn: updated.column,
      executionState: updated.executionState,
      unlockedTaskIds,
      receipt,
    };
  });

  app.get("/agent/v1/projects/:id/rules", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    if (!isProjectAllowed(token, id)) {
      return reply.code(403).send({ code: "PROJECT_SCOPE_DENIED", error: "无权访问该项目规范" });
    }
    const rules = await repository.listProjectRules(token.workspaceId, id);
    return { projectId: id, rules };
  });

  app.post("/agent/v1/projects/:id/rules/ack", async (request, reply) => {
    const token = await authenticateAgent(request, reply);
    if (!token) return;
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    if (!isProjectAllowed(token, id)) {
      return reply.code(403).send({ code: "PROJECT_SCOPE_DENIED", error: "无权操作该项目规范" });
    }
    const body = z.object({ ruleIds: z.array(z.string().min(1)).max(100) }).parse(request.body);
    const ackedCount = await repository.ackProjectRules(token.workspaceId, id, body.ruleIds);
    return { ok: true, ackedCount };
  });

  // ==================== HUMAN ADMIN & CONTROL ENDPOINTS ====================

  app.post("/workspaces/:workspaceId/agent-tokens", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId } = z.object({ workspaceId: z.string().min(1) }).parse(request.params);
    const role = await repository.getWorkspaceRole(userId, workspaceId);
    if (role !== "owner" && role !== "admin") {
      return reply.code(403).send({ error: "仅管理员可签发 Agent Token" });
    }
    const body = createAgentTokenBodySchema.parse(request.body);
    const generated = createAgentAccessToken();
    const record: AgentTokenRecord = {
      id: randomUUID(),
      workspaceId,
      agentId: body.agentId,
      agentName: body.agentName ?? body.label,
      label: body.label,
      tokenPrefix: generated.tokenPrefix,
      tokenHash: generated.tokenHash,
      scopes: ["tasks:read", "tasks:work", "projects:dev_read", "rules:read", "orchestration:read_rendered"],
      allowedProjectIds: body.allowedProjectIds ?? null,
      createdBy: userId,
      revokedAt: null,
      lastUsedAt: null,
      createdAt: nowDate().toISOString(),
    };
    await repository.createAgentToken(record);
    return reply.code(201).send({
      id: record.id,
      agentId: record.agentId,
      label: record.label,
      tokenPrefix: record.tokenPrefix,
      token: generated.token,
      createdAt: record.createdAt,
    });
  });

  app.get("/workspaces/:workspaceId/agent-tokens", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId } = z.object({ workspaceId: z.string().min(1) }).parse(request.params);
    const role = await repository.getWorkspaceRole(userId, workspaceId);
    if (role !== "owner" && role !== "admin") {
      return reply.code(403).send({ error: "仅管理员可查看 Agent Token 列表" });
    }
    const list = await repository.listAgentTokens(workspaceId);
    return {
      tokens: list.map(({ tokenHash: _ignored, ...safe }) => {
        void _ignored;
        return safe;
      }),
    };
  });

  app.post("/workspaces/:workspaceId/agent-tokens/:tokenId/revoke", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId, tokenId } = z
      .object({ workspaceId: z.string().min(1), tokenId: z.string().min(1) })
      .parse(request.params);
    const role = await repository.getWorkspaceRole(userId, workspaceId);
    if (role !== "owner" && role !== "admin") {
      return reply.code(403).send({ error: "仅管理员可吊销 Agent Token" });
    }
    const ok = await repository.revokeAgentToken(workspaceId, tokenId, nowDate().toISOString());
    if (!ok) return reply.code(404).send({ error: "Token 不存在" });
    return { ok: true };
  });

  app.get("/workspaces/:workspaceId/orchestration-config", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId } = z.object({ workspaceId: z.string().min(1) }).parse(request.params);
    const member = await repository.isWorkspaceMember(userId, workspaceId);
    if (!member) return reply.code(403).send({ error: "非工作区成员" });
    return repository.getOrchestrationConfig(workspaceId);
  });

  app.put("/workspaces/:workspaceId/orchestration-config", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId } = z.object({ workspaceId: z.string().min(1) }).parse(request.params);
    const role = await repository.getWorkspaceRole(userId, workspaceId);
    if (role !== "owner" && role !== "admin") {
      return reply.code(403).send({ error: "仅工作区管理员可编辑编排提示词与模型配置" });
    }
    const merged = mergeOrchestrationConfigSet(
      request.body as Partial<OrchestrationConfigSet>,
      nowDate().toISOString(),
    );
    await repository.saveOrchestrationConfig(workspaceId, merged);
    return merged;
  });

  app.post("/workspaces/:workspaceId/tasks/:taskId/steer", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId, taskId } = z
      .object({ workspaceId: z.string().min(1), taskId: z.string().min(1) })
      .parse(request.params);
    if (!(await repository.isWorkspaceMember(userId, workspaceId))) {
      return reply.code(403).send({ error: "非工作区成员" });
    }
    const body = humanSteerBodySchema.parse(request.body);
    const task = await repository.getTaskState(workspaceId, taskId);
    if (!task) return reply.code(404).send({ error: "任务不存在" });
    const nowIso = nowDate().toISOString();
    const steer = {
      id: randomUUID(),
      instruction: body.instruction.trim(),
      createdAt: nowIso,
      authorName: body.authorName?.trim() || "负责人",
      deliveredAt: null,
    };
    const updated: Task = {
      ...task,
      pendingHumanSteer: steer,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await repository.upsertTaskState(workspaceId, updated);
    await repository.appendTaskAuditEvent(workspaceId, {
      id: randomUUID(),
      taskId: task.id,
      projectId: task.projectId,
      eventType: "human_steer_sent",
      actorId: userId,
      actorName: steer.authorName,
      actorType: "human",
      summary: `发送中途叮嘱：${steer.instruction}`,
      occurredAt: nowIso,
    });
    return { ok: true, pendingHumanSteer: steer };
  });

  app.post("/workspaces/:workspaceId/tasks/:taskId/decision", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId, taskId } = z
      .object({ workspaceId: z.string().min(1), taskId: z.string().min(1) })
      .parse(request.params);
    if (!(await repository.isWorkspaceMember(userId, workspaceId))) {
      return reply.code(403).send({ error: "非工作区成员" });
    }
    const body = humanDecisionBodySchema.parse(request.body);
    const task = await repository.getTaskState(workspaceId, taskId);
    if (!task) return reply.code(404).send({ error: "任务不存在" });
    const nowIso = nowDate().toISOString();
    const actorName = body.actorName?.trim() || "负责人";
    const wasCircuitBreaker = task.pendingDecision?.kind === "circuit_breaker";
    const selectedOption = body.selectedOption?.trim() || null;
    const freeText = body.freeText?.trim() || null;
    const combinedReply =
      selectedOption || freeText
        ? composeClarificationReply(selectedOption, freeText, body.answer?.trim() || "已确认，继续执行")
        : body.answer?.trim() || "已确认，继续执行";

    const existingThread = task.clarificationThread ?? [];
    let nextThread = existingThread;
    let answeredRoundNum: number | null = null;
    if (!wasCircuitBreaker && existingThread.length > 0) {
      const lastIndex = existingThread.length - 1;
      const lastRound = existingThread[lastIndex];
      if (lastRound && !lastRound.humanAnswer) {
        answeredRoundNum = lastRound.round;
        nextThread = existingThread.map((item, idx) =>
          idx === lastIndex
            ? {
                ...item,
                humanAnswer: {
                  selectedOption,
                  freeText,
                  combinedReply,
                  answeredBy: actorName,
                  answeredAt: nowIso,
                },
              }
            : item,
        );
      }
    }

    const updated: Task = {
      ...task,
      column: body.action === "takeover" ? "doing" : "week",
      targetActorType: body.action === "takeover" ? "human" : task.targetActorType,
      executionState: body.action === "takeover" ? "coding" : "queued",
      retryCount: wasCircuitBreaker ? 0 : (task.retryCount ?? 0),
      clarificationThread: nextThread,
      pendingDecision: null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await repository.upsertTaskState(workspaceId, updated);
    await repository.appendTaskAuditEvent(workspaceId, {
      id: randomUUID(),
      taskId: task.id,
      projectId: task.projectId,
      eventType: wasCircuitBreaker ? "circuit_reset" : "decision_answered",
      actorId: userId,
      actorName,
      actorType: "human",
      summary:
        body.action === "takeover"
          ? `${actorName} 拍板并转交真人接手：${combinedReply}`
          : `${actorName} 回复${answeredRoundNum ? `第 ${answeredRoundNum} 轮提问` : "拍板"}并唤醒续跑：${combinedReply}`,
      meta: { round: answeredRoundNum, selectedOption, freeText },
      occurredAt: nowIso,
    });
    await repository.recordSystemSyncChange(workspaceId, "task", updated.id, updated.version, updated, nowIso);
    return { ok: true, task: updated };
  });

  app.post("/workspaces/:workspaceId/tasks/:taskId/review", async (request, reply) => {
    const userId = await options.authenticateHuman(request, reply);
    if (typeof userId !== "string") return;
    const { workspaceId, taskId } = z
      .object({ workspaceId: z.string().min(1), taskId: z.string().min(1) })
      .parse(request.params);
    if (!(await repository.isWorkspaceMember(userId, workspaceId))) {
      return reply.code(403).send({ error: "非工作区成员" });
    }
    const body = humanReviewBodySchema.parse(request.body);
    const task = await repository.getTaskState(workspaceId, taskId);
    if (!task) return reply.code(404).send({ error: "任务不存在" });
    const nowIso = nowDate().toISOString();
    const reviewerName = body.reviewerName?.trim() || "负责人";

    if (body.decision === "approve") {
      const updated: Task = {
        ...task,
        column: "done",
        completed: true,
        executionState: "completed",
        version: task.version + 1,
        updatedAt: nowIso,
      };
      await repository.upsertTaskState(workspaceId, updated);
      await repository.appendTaskAuditEvent(workspaceId, {
        id: randomUUID(),
        taskId: task.id,
        projectId: task.projectId,
        eventType: "approved",
        actorId: userId,
        actorName: reviewerName,
        actorType: "human",
        summary: `${reviewerName} 验收通过`,
        occurredAt: nowIso,
      });

      const allTasks = await repository.listWorkspaceTasks(workspaceId);
      const unlockedTaskIds: string[] = [];
      for (const down of getUnblockedDownstreamTasks(updated.id, allTasks)) {
        const unlocked: Task = {
          ...down,
          executionState: "queued",
          version: down.version + 1,
          updatedAt: nowIso,
        };
        await repository.upsertTaskState(workspaceId, unlocked);
        await repository.appendTaskAuditEvent(workspaceId, {
          id: randomUUID(),
          taskId: down.id,
          projectId: down.projectId,
          eventType: "dependency_unblocked",
          actorId: "system",
          actorName: "DAG 调度器",
          actorType: "system",
          summary: `上游任务「${updated.title}」验收通过，自动解锁下游任务`,
          occurredAt: nowIso,
        });
        unlockedTaskIds.push(down.id);
      }
      return { ok: true, task: updated, unlockedTaskIds };
    }

    // reject -> increment retryCount, optionally promote to project rule, check circuit breaker
    const reason = body.reason?.trim() || "需按批注补充修改";
    const retryCount = (task.retryCount ?? 0) + 1;
    const maxRetries = task.maxRetries ?? DEFAULT_MAX_RETRIES;
    const circuitBroken = retryCount >= maxRetries;
    let promotedRule: ProjectDevRule | null = null;

    if (body.promoteToRule && task.projectId) {
      promotedRule = {
        id: randomUUID(),
        projectId: task.projectId,
        content: reason,
        sourceTaskId: task.id,
        createdBy: reviewerName,
        status: "active",
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await repository.saveProjectRule(workspaceId, promotedRule);
    }

    const feedback: TaskReviewFeedback = {
      round: retryCount,
      reason,
      reviewerId: userId,
      reviewerName,
      promotedRuleId: promotedRule?.id ?? null,
      createdAt: nowIso,
    };

    const updated: Task = {
      ...task,
      column: "week",
      completed: false,
      executionState: circuitBroken ? "needs_decision" : "queued",
      retryCount,
      lastFeedback: feedback,
      reviewFeedbackHistory: [...(task.reviewFeedbackHistory ?? []), feedback].slice(-20),
      pendingDecision: circuitBroken
        ? {
            id: randomUUID(),
            kind: "circuit_breaker",
            question: `任务已被打回第 ${retryCount} 轮触发熔断：${reason}`,
            options: ["附提示解锁重试", "转交真人处理"],
            recommendedIndex: 0,
            createdAt: nowIso,
          }
        : null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await repository.upsertTaskState(workspaceId, updated);
    await repository.appendTaskAuditEvent(workspaceId, {
      id: randomUUID(),
      taskId: task.id,
      projectId: task.projectId,
      eventType: circuitBroken ? "circuit_broken" : "changes_requested",
      actorId: userId,
      actorName: reviewerName,
      actorType: "human",
      summary: `${reviewerName} 打回第 ${retryCount} 轮${promotedRule ? "（规范已沉淀）" : ""}：${reason}`,
      meta: { promotedRuleId: promotedRule?.id ?? null },
      occurredAt: nowIso,
    });
    return { ok: true, task: updated, promotedRule, circuitBroken };
  });
}
