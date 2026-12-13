import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createDefaultOrchestrationConfigSet } from "@fastflow/domain";
import { buildApp } from "./app";
import { InMemoryApiRepository } from "./repository";

const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setupWorkspaceWithAgent(nowRef: { current: Date }) {
  const repo = new InMemoryApiRepository();
  const api = buildApp(repo, { now: () => nowRef.current });
  apps.push(api);

  const reg = await api.inject({
    method: "POST",
    url: "/auth/register",
    payload: { email: "lead@fastflow.dev", password: "safe-password", displayName: "林致远" },
  });
  const owner = reg.json<{ token: string; workspaceId: string }>();

  const dev = await api.inject({
    method: "POST",
    url: "/devices",
    headers: { authorization: `Bearer ${owner.token}` },
    payload: { name: "Desktop", platform: "windows" },
  });
  const deviceId = dev.json<{ id: string }>().id;

  const agent1Res = await api.inject({
    method: "POST",
    url: `/workspaces/${owner.workspaceId}/agent-tokens`,
    headers: { authorization: `Bearer ${owner.token}` },
    payload: { agentId: "ag-coder", agentName: "全栈Agent", label: "全栈Agent" },
  });
  const agent1 = agent1Res.json<{ id: string; token: string }>();

  const agent2Res = await api.inject({
    method: "POST",
    url: `/workspaces/${owner.workspaceId}/agent-tokens`,
    headers: { authorization: `Bearer ${owner.token}` },
    payload: { agentId: "ag-ui", agentName: "前端Agent", label: "前端Agent" },
  });
  const agent2 = agent2Res.json<{ id: string; token: string }>();

  // Push a project (intentionally containing financial budget fields to verify isolation!) + 2 tasks (DAG)
  await api.inject({
    method: "POST",
    url: "/sync/push",
    headers: { authorization: `Bearer ${owner.token}` },
    payload: {
      changes: [
        {
          id: "chg-proj-1",
          workspaceId: owner.workspaceId,
          deviceId,
          entityType: "project",
          entityId: "p-core",
          operation: "upsert",
          version: 1,
          payload: {
            id: "p-core",
            name: "快流核心",
            color: "#C65338",
            isTeam: true,
            archived: false,
            repoPath: "D:/code/todo-kanban",
            verifyCommand: "npm run typecheck && npm run test",
            maxConcurrency: 1,
            promptAddendum: "遵循 Warm Paper 极简风格",
            monthlyBudget: 88888,
            quarterlyBudget: 250000,
            createdAt: "2026-12-13T00:00:00.000Z",
            updatedAt: "2026-12-13T00:00:00.000Z",
          },
          occurredAt: "2026-12-13T00:00:00.000Z",
        },
        {
          id: "chg-task-1",
          workspaceId: owner.workspaceId,
          deviceId,
          entityType: "task",
          entityId: "t-1",
          operation: "upsert",
          version: 1,
          payload: {
            id: "t-1",
            title: "实现后台编排配置",
            projectId: "p-core",
            assigneeId: "ag-coder",
            collaboratorIds: [],
            priority: "high",
            dueDate: null,
            column: "week",
            completed: false,
            stageSlot: "fast_sprint",
            writeScope: ["packages/domain/"],
            acceptanceCriteria: "支持6环节编辑与持久化",
            createdAt: "2026-12-13T00:01:00.000Z",
            updatedAt: "2026-12-13T00:01:00.000Z",
            version: 1,
            deviceId,
          },
          occurredAt: "2026-12-13T00:01:00.000Z",
        },
        {
          id: "chg-task-2",
          workspaceId: owner.workspaceId,
          deviceId,
          entityType: "task",
          entityId: "t-2",
          operation: "upsert",
          version: 1,
          payload: {
            id: "t-2",
            title: "前端渲染编排工作台",
            projectId: "p-core",
            assigneeId: "ag-ui",
            collaboratorIds: [],
            priority: "mid",
            dueDate: null,
            column: "week",
            completed: false,
            stageSlot: "ui_craft",
            blockedByIds: ["t-1"],
            writeScope: ["apps/web/src/"],
            createdAt: "2026-12-13T00:02:00.000Z",
            updatedAt: "2026-12-13T00:02:00.000Z",
            version: 1,
            deviceId,
          },
          occurredAt: "2026-12-13T00:02:00.000Z",
        },
      ],
    },
  });

  // Save orchestration config with a secret apiKey to verify it is NEVER leaked to agents
  const cfg = createDefaultOrchestrationConfigSet("2026-12-13T00:00:00.000Z");
  cfg.stages.fast_sprint.apiKey = "sk-secret-do-not-leak";
  cfg.stages.fast_sprint.systemPromptTemplate =
    "自定义冲刺模板 项目={{project_name}} 任务={{task_title}} 规范={{project_rules}}";
  await api.inject({
    method: "PUT",
    url: `/workspaces/${owner.workspaceId}/orchestration-config`,
    headers: { authorization: `Bearer ${owner.token}` },
    payload: cfg,
  });

  return { api, owner, agent1, agent2, deviceId };
}

describe("FastFlow v0.3.0 /agent/v1/* protocol & 4-layer finance isolation", () => {
  it("enforces 4-layer finance isolation and never leaks budgets or LLM apiKeys", async () => {
    const nowRef = { current: new Date("2026-12-13T10:00:00.000Z") };
    const { api, owner, agent1 } = await setupWorkspaceWithAgent(nowRef);

    // Layer 1: ff_ag_ token hard-rejected on /sync/*, /ai/parse-ledger, /workspaces/*
    const pullBlocked = await api.inject({
      method: "GET",
      url: `/sync/pull?workspaceId=${owner.workspaceId}`,
      headers: { authorization: `Bearer ${agent1.token}` },
    });
    expect(pullBlocked.statusCode).toBe(403);
    expect(pullBlocked.json<{ code: string }>().code).toBe("AGENT_FINANCE_FORBIDDEN");

    const pushBlocked = await api.inject({
      method: "POST",
      url: "/sync/push",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { changes: [] },
    });
    expect(pushBlocked.statusCode).toBe(403);

    const ledgerBlocked = await api.inject({
      method: "POST",
      url: "/ai/parse-ledger",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { text: "吃饭200" },
    });
    expect(ledgerBlocked.statusCode).toBe(403);

    // Layer 3: /agent/v1/tasks/:id/context must NEVER expose monthlyBudget or apiKey
    const ctxRes = await api.inject({
      method: "GET",
      url: "/agent/v1/tasks/t-1/context",
      headers: { authorization: `Bearer ${agent1.token}` },
    });
    expect(ctxRes.statusCode).toBe(200);
    const rawJson = ctxRes.body;
    expect(rawJson).not.toContain("88888");
    expect(rawJson).not.toContain("monthlyBudget");
    expect(rawJson).not.toContain("sk-secret-do-not-leak");
    expect(rawJson).toContain("自定义冲刺模板");
    expect(rawJson).toContain("遵循 Warm Paper 极简风格");
  });

  it("handles poll, concurrent CAS claim (409), concurrency cap (429), preflight ask_human, steer piggyback, rule promotion & DAG unlock", async () => {
    const nowRef = { current: new Date("2026-12-13T10:00:00.000Z") };
    const { api, owner, agent1, agent2, deviceId } = await setupWorkspaceWithAgent(nowRef);

    // 1. Poll filters out blocked task t-2 and only exposes t-1
    const poll1 = await api.inject({
      method: "GET",
      url: "/agent/v1/poll?cursor=0",
      headers: { authorization: `Bearer ${agent1.token}` },
    });
    expect(poll1.statusCode).toBe(200);
    expect(poll1.json<{ claimableTasks: { taskId: string }[] }>().claimableTasks.map((t) => t.taskId)).toEqual(["t-1"]);

    // 2. Agent 1 claims t-1 -> 200; Agent 2 concurrent claim -> 409 ALREADY_CLAIMED
    const claim1 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { actorName: "全栈Agent" },
    });
    expect(claim1.statusCode).toBe(200);
    const { leaseToken: lease1 } = claim1.json<{ leaseToken: string }>();

    const claimConflict = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent2.token}` },
      payload: {},
    });
    expect(claimConflict.statusCode).toBe(409);
    expect(claimConflict.json<{ code: string }>().code).toBe("ALREADY_CLAIMED");

    // 3. Project concurrency cap (maxConcurrency = 1): add independent t-3 -> 429 PROJECT_CONCURRENCY_LIMIT
    await api.inject({
      method: "POST",
      url: "/sync/push",
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        changes: [
          {
            id: "chg-task-3",
            workspaceId: owner.workspaceId,
            deviceId,
            entityType: "task",
            entityId: "t-3",
            operation: "upsert",
            version: 1,
            payload: {
              id: "t-3",
              title: "同项目并发测试单",
              projectId: "p-core",
              assigneeId: "ag-ui",
              collaboratorIds: [],
              priority: "low",
              dueDate: null,
              column: "week",
              completed: false,
              createdAt: "2026-12-13T00:03:00.000Z",
              updatedAt: "2026-12-13T00:03:00.000Z",
              version: 1,
              deviceId,
            },
            occurredAt: "2026-12-13T00:03:00.000Z",
          },
        ],
      },
    });
    const capRes = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-3/claim",
      headers: { authorization: `Bearer ${agent2.token}` },
      payload: {},
    });
    expect(capRes.statusCode).toBe(429);
    expect(capRes.json<{ code: string }>().code).toBe("PROJECT_CONCURRENCY_LIMIT");

    // 4. Preflight ask_human releases concurrency slot and pushes task into needs_decision
    const askRes = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/preflight",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {
        leaseToken: lease1,
        mode: "ask_human",
        question: "配置存储优先落 SQLite 表还是 meta JSON？",
        options: ["独立表+meta镜像（推荐）", "仅 meta JSON"],
        recommendedIndex: 0,
      },
    });
    expect(askRes.statusCode).toBe(200);
    expect(askRes.json<{ task: { executionState: string } }>().task.executionState).toBe("needs_decision");

    // Human answers decision -> resumes queued state
    const decRes = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/decision`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { answer: "独立表+meta镜像（推荐）", action: "resume", actorName: "林致远" },
    });
    expect(decRes.statusCode).toBe(200);

    // Re-claim, send human mid-flight steer, and verify heartbeat/progress piggybacks humanSteer!
    const claim2 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {},
    });
    const lease2 = claim2.json<{ leaseToken: string }>().leaseToken;

    await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/steer`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { instruction: "弹窗高度不要超过 600px", authorName: "林致远" },
    });

    const progressRes = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/progress",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { leaseToken: lease2, stage: 2, detail: "正在编写配置仓储" },
    });
    expect(progressRes.statusCode).toBe(200);
    expect(progressRes.json<{ humanSteer: { instruction: string } }>().humanSteer.instruction).toBe(
      "弹窗高度不要超过 600px",
    );

    // 5. Deliver -> Human rejects with promoteToRule=true -> Next claim escalates model & injects rule into prompt!
    const deliver1 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/deliver",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {
        leaseToken: lease2,
        summary: "首轮交付",
        commitSha: "abc1234",
        verifyCommand: "npm test",
        verifyExitCode: 0,
      },
    });
    expect(deliver1.statusCode).toBe(200);
    expect(deliver1.json<{ nextColumn: string }>().nextColumn).toBe("review");

    const rejectRes = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/review`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        decision: "reject",
        reason: "禁止使用原生 select 下拉框",
        promoteToRule: true,
        reviewerName: "林致远",
      },
    });
    expect(rejectRes.statusCode).toBe(200);

    // Next claim should auto-escalate fast_sprint -> core_build and inject promoted rule into renderedSystemPrompt!
    const claim3 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {},
    });
    expect(claim3.statusCode).toBe(200);
    const claim3Body = claim3.json<{
      leaseToken: string;
      dispatchBrief: {
        assignedModel: { escalated: boolean; effectiveStageKey: string; modelId: string };
        renderedSystemPrompt: string;
      };
    }>();
    expect(claim3Body.dispatchBrief.assignedModel.escalated).toBe(true);
    expect(claim3Body.dispatchBrief.assignedModel.effectiveStageKey).toBe("core_build");
    expect(claim3Body.dispatchBrief.renderedSystemPrompt).toContain("禁止使用原生 select 下拉框");

    // Re-deliver and human approve -> automatically unlocks downstream DAG task t-2!
    await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/deliver",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { leaseToken: claim3Body.leaseToken, summary: "已改用芯片选择器", verifyExitCode: 0 },
    });
    const approveRes = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/review`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { decision: "approve", reviewerName: "林致远" },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json<{ unlockedTaskIds: string[] }>().unlockedTaskIds).toContain("t-2");
  });

  it("reaps expired 20-minute leases and trips circuit breaker (423) after 3 consecutive gate failures", async () => {
    const nowRef = { current: new Date("2026-12-13T10:00:00.000Z") };
    const { api, agent1 } = await setupWorkspaceWithAgent(nowRef);

    // Claim then advance clock 25 minutes -> poll lazily reaps expired lease
    const claim1 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { leaseSeconds: 1200 },
    });
    expect(claim1.statusCode).toBe(200);

    nowRef.current = new Date("2026-12-13T10:25:00.000Z");
    const pollAfterExpiry = await api.inject({
      method: "GET",
      url: "/agent/v1/poll?cursor=0",
      headers: { authorization: `Bearer ${agent1.token}` },
    });
    expect(pollAfterExpiry.json<{ reapedCount: number }>().reapedCount).toBe(1);

    // 2 more gate failures reach retryCount = 3 -> circuit breaker trips!
    for (let round = 0; round < 2; round += 1) {
      const c = await api.inject({
        method: "POST",
        url: "/agent/v1/tasks/t-1/claim",
        headers: { authorization: `Bearer ${agent1.token}` },
        payload: {},
      });
      expect(c.statusCode).toBe(200);
      const lt = c.json<{ leaseToken: string }>().leaseToken;
      const failDeliver = await api.inject({
        method: "POST",
        url: "/agent/v1/tasks/t-1/deliver",
        headers: { authorization: `Bearer ${agent1.token}` },
        payload: {
          leaseToken: lt,
          outcome: "gate_failed",
          summary: "单测失败",
          verifyExitCode: 1,
        },
      });
      expect(failDeliver.statusCode).toBe(200);
    }

    // 4th attempt is locked with 423 CIRCUIT_BROKEN
    const lockedClaim = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {},
    });
    expect(lockedClaim.statusCode).toBe(423);
    expect(lockedClaim.json<{ code: string }>().code).toBe("CIRCUIT_BROKEN");
  });

  it("supports v0.3.1 multi-round clarification with mid-coding checkpoint, zero retry penalty, reaper immunity, and multi-round delivery diffs", async () => {
    const nowRef = { current: new Date("2026-12-13T10:00:00.000Z") };
    const { api, owner, agent1 } = await setupWorkspaceWithAgent(nowRef);

    // Claim 1 -> Round 1 preflight ask_human
    const claim1 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { actorName: "全栈Agent" },
    });
    expect(claim1.statusCode).toBe(200);
    const lease1 = claim1.json<{ leaseToken: string }>().leaseToken;

    const askRound1 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/preflight",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {
        leaseToken: lease1,
        mode: "ask_human",
        question: "是否需要保留旧版 v0.3.0 兼容字段？",
        options: ["保留平滑兼容", "直接废弃旧字段"],
        recommendedIndex: 0,
      },
    });
    expect(askRound1.statusCode).toBe(200);
    const askRound1Body = askRound1.json<{
      round: number;
      retryCount: number;
      task: { clarificationThread: unknown[] };
    }>();
    expect(askRound1Body.round).toBe(1);
    expect(askRound1Body.retryCount).toBe(0);
    expect(askRound1Body.task.clarificationThread).toHaveLength(1);

    // Human answers Round 1 with selectedOption + freeText combined reply
    const reply1 = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/decision`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        selectedOption: "保留平滑兼容",
        freeText: "并在注释中标明向后兼容",
        action: "resume",
        actorName: "林致远",
      },
    });
    expect(reply1.statusCode).toBe(200);
    const reply1Task = reply1.json<{
      task: { pendingDecision: unknown; clarificationThread: { humanAnswer: { combinedReply: string } }[] };
    }>().task;
    expect(reply1Task.pendingDecision).toBeNull();
    expect(reply1Task.clarificationThread[0]?.humanAnswer.combinedReply).toContain("保留平滑兼容");
    expect(reply1Task.clarificationThread[0]?.humanAnswer.combinedReply).toContain("并在注释中标明向后兼容");

    // Re-claim -> verify {{clarification_history}} automatically injected even into custom prompt without placeholder!
    const claim2 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { actorName: "全栈Agent" },
    });
    expect(claim2.statusCode).toBe(200);
    const claim2Body = claim2.json<{
      leaseToken: string;
      dispatchBrief: { renderedSystemPrompt: string; clarificationThread: unknown[] };
    }>();
    expect(claim2Body.dispatchBrief.clarificationThread).toHaveLength(1);
    expect(claim2Body.dispatchBrief.renderedSystemPrompt).toContain("保留平滑兼容");
    expect(claim2Body.dispatchBrief.renderedSystemPrompt).toContain("并在注释中标明向后兼容");

    // Progress to stage 2 (coding), then invoke /ask for Round 2 mid_coding with checkpoint!
    await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/progress",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { leaseToken: claim2Body.leaseToken, stage: 2, detail: "已完成 domain 与 storage 修改" },
    });

    const askRound2 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/ask",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {
        leaseToken: claim2Body.leaseToken,
        phase: "mid_coding",
        question: "MCP 桥接是否需要同时支持 Content-Length 与 NDJSON 两种分帧？",
        options: ["双分帧自动兼容", "仅 Content-Length"],
        recommendedIndex: 0,
        checkpoint: {
          workBranch: "feat/v031-multi-round",
          worktreePath: "D:/code/todo-kanban",
          completedSummary: "已完成领域模型与 Fastify 路由",
          progressStage: 2,
        },
      },
    });
    expect(askRound2.statusCode).toBe(200);
    const askRound2Body = askRound2.json<{ round: number; phase: string; retryCount: number }>();
    expect(askRound2Body.round).toBe(2);
    expect(askRound2Body.phase).toBe("mid_coding");
    expect(askRound2Body.retryCount).toBe(0);

    // Advance clock 30 minutes -> poll Reaper must NOT reap waiting task or increment retryCount!
    nowRef.current = new Date("2026-12-13T10:35:00.000Z");
    const pollWaiting = await api.inject({
      method: "GET",
      url: "/agent/v1/poll?cursor=0",
      headers: { authorization: `Bearer ${agent1.token}` },
    });
    expect(pollWaiting.statusCode).toBe(200);
    expect(pollWaiting.json<{ reapedCount: number; claimableTasks: { taskId: string }[] }>().reapedCount).toBe(0);
    expect(
      pollWaiting.json<{ claimableTasks: { taskId: string }[] }>().claimableTasks.map((t) => t.taskId),
    ).not.toContain("t-1");

    // Human answers Round 2 with pure freeText
    const reply2 = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/decision`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        freeText: "必须双分帧自动兼容，回复与客户端分帧保持一致",
        action: "resume",
        actorName: "林致远",
      },
    });
    expect(reply2.statusCode).toBe(200);
    expect(reply2.json<{ task: { retryCount: number } }>().task.retryCount).toBe(0);

    // Re-claim -> verify BOTH rounds + original workBranch checkpoint are restored intact!
    const claim3 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { actorName: "全栈Agent" },
    });
    expect(claim3.statusCode).toBe(200);
    const claim3Body = claim3.json<{
      leaseToken: string;
      task: { retryCount: number };
      dispatchBrief: {
        clarificationThread: unknown[];
        latestCheckpoint: { workBranch: string; completedSummary: string };
        renderedSystemPrompt: string;
      };
    }>();
    expect(claim3Body.task.retryCount).toBe(0);
    expect(claim3Body.dispatchBrief.clarificationThread).toHaveLength(2);
    expect(claim3Body.dispatchBrief.latestCheckpoint.workBranch).toBe("feat/v031-multi-round");
    expect(claim3Body.dispatchBrief.latestCheckpoint.completedSummary).toBe("已完成领域模型与 Fastify 路由");
    expect(claim3Body.dispatchBrief.renderedSystemPrompt).toContain("feat/v031-multi-round");
    expect(claim3Body.dispatchBrief.renderedSystemPrompt).toContain("必须双分帧自动兼容");

    // Round 1 delivery -> human rejects -> re-claim sees {{rejection_history}} -> Round 2 delivery with changesSinceLastReject
    const del1 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/deliver",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {
        leaseToken: claim3Body.leaseToken,
        summary: "第 1 版完成多轮问答与检查点",
        branch: "feat/v031-multi-round",
        commitSha: "111aaaa",
        verifyExitCode: 0,
      },
    });
    expect(del1.statusCode).toBe(200);
    expect(del1.json<{ round: number }>().round).toBe(1);

    const rej1 = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/review`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {
        decision: "reject",
        reason: "抽屉折叠历史记录需默认收起以保首屏高度",
        promoteToRule: false,
        reviewerName: "林致远",
      },
    });
    expect(rej1.statusCode).toBe(200);

    const claim4 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/claim",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: { actorName: "全栈Agent" },
    });
    expect(claim4.statusCode).toBe(200);
    const claim4Body = claim4.json<{
      leaseToken: string;
      dispatchBrief: { renderedSystemPrompt: string; rejectionHistory: string; deliveryHistory: unknown[] };
    }>();
    expect(claim4Body.dispatchBrief.deliveryHistory).toHaveLength(1);
    expect(claim4Body.dispatchBrief.rejectionHistory).toContain("抽屉折叠历史记录需默认收起");
    expect(claim4Body.dispatchBrief.renderedSystemPrompt).toContain("抽屉折叠历史记录需默认收起");

    const del2 = await api.inject({
      method: "POST",
      url: "/agent/v1/tasks/t-1/deliver",
      headers: { authorization: `Bearer ${agent1.token}` },
      payload: {
        leaseToken: claim4Body.leaseToken,
        summary: "第 2 版已按批注收起历史记录并补全测试",
        changesSinceLastReject: "已将前序问答与历史交付改为默认折叠的轻量展开项，首屏零增高",
        branch: "feat/v031-multi-round",
        commitSha: "222bbbb",
        verifyExitCode: 0,
      },
    });
    expect(del2.statusCode).toBe(200);
    const del2Body = del2.json<{
      round: number;
      receipt: { changesSinceLastReject: string; previousRejectReason: string };
    }>();
    expect(del2Body.round).toBe(2);
    expect(del2Body.receipt.changesSinceLastReject).toContain("默认折叠");
    expect(del2Body.receipt.previousRejectReason).toContain("抽屉折叠历史记录");

    const ctxAfter = await api.inject({
      method: "GET",
      url: "/agent/v1/tasks/t-1/context",
      headers: { authorization: `Bearer ${agent1.token}` },
    });
    expect(ctxAfter.json<{ task: { deliveryHistory: unknown[] } }>().task.deliveryHistory).toHaveLength(2);

    const approve = await api.inject({
      method: "POST",
      url: `/workspaces/${owner.workspaceId}/tasks/t-1/review`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { decision: "approve", reviewerName: "林致远" },
    });
    expect(approve.statusCode).toBe(200);
    expect(approve.json<{ task: { completed: boolean } }>().task.completed).toBe(true);
  });

  it("spawns real scripts/fastflow-mcp.mjs stdio server end-to-end (Content-Length & NDJSON) with strict finance isolation", async () => {
    const nowRef = { current: new Date("2026-12-13T11:00:00.000Z") };
    const { api, owner, agent1 } = await setupWorkspaceWithAgent(nowRef);
    const address = await api.listen({ host: "127.0.0.1", port: 0 });

    const mcpScriptPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../scripts/fastflow-mcp.mjs",
    );
    const child = spawn(process.execPath, [mcpScriptPath], {
      env: {
        ...process.env,
        FASTFLOW_API_URL: address,
        FASTFLOW_AGENT_TOKEN: agent1.token,
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdoutBuf = Buffer.alloc(0);
    const pendingWaiters: Array<{
      mode: "content-length" | "ndjson";
      resolve: (val: Record<string, unknown>) => void;
    }> = [];

    const flushMessages = () => {
      while (pendingWaiters.length > 0 && stdoutBuf.length > 0) {
        const waiter = pendingWaiters[0]!;
        if (waiter.mode === "content-length") {
          const sep = stdoutBuf.indexOf("\r\n\r\n");
          if (sep === -1) return;
          const header = stdoutBuf.subarray(0, sep).toString("utf8");
          const m = header.match(/content-length:\s*(\d+)/i);
          if (!m) return;
          const len = Number(m[1]);
          const bodyStart = sep + 4;
          if (stdoutBuf.length < bodyStart + len) return;
          const jsonStr = stdoutBuf.subarray(bodyStart, bodyStart + len).toString("utf8");
          stdoutBuf = stdoutBuf.subarray(bodyStart + len);
          pendingWaiters.shift();
          waiter.resolve(JSON.parse(jsonStr) as Record<string, unknown>);
        } else {
          const nl = stdoutBuf.indexOf(0x0a);
          if (nl === -1) return;
          const line = stdoutBuf.subarray(0, nl).toString("utf8").trim();
          stdoutBuf = stdoutBuf.subarray(nl + 1);
          if (!line) continue;
          pendingWaiters.shift();
          waiter.resolve(JSON.parse(line) as Record<string, unknown>);
        }
      }
    };

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBuf = Buffer.concat([stdoutBuf, chunk]);
      flushMessages();
    });

    const rpcCall = (payload: Record<string, unknown>, mode: "content-length" | "ndjson" = "content-length") =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`MCP RPC timeout for ${String(payload.method)}`)), 8000);
        pendingWaiters.push({
          mode,
          resolve: (val) => {
            clearTimeout(timer);
            resolve(val);
          },
        });
        const raw = JSON.stringify(payload);
        if (mode === "content-length") {
          child.stdin.write(`Content-Length: ${Buffer.byteLength(raw, "utf8")}\r\n\r\n${raw}`);
        } else {
          child.stdin.write(`${raw}\n`);
        }
        flushMessages();
      });

    try {
      // 1. Initialize & list tools using Content-Length framing
      const initRes = await rpcCall({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "vitest", version: "1.0" } },
      });
      expect((initRes.result as { serverInfo: { name: string; version: string } }).serverInfo).toEqual({
        name: "fastflow-mcp",
        version: "0.3.3",
      });

      // Send notification (no response expected)
      const notif = JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" });
      child.stdin.write(`Content-Length: ${Buffer.byteLength(notif, "utf8")}\r\n\r\n${notif}`);

      const listRes = await rpcCall({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
      const tools = (listRes.result as { tools: { name: string }[] }).tools;
      expect(tools.map((t) => t.name)).toEqual([
        "fastflow_poll_tasks",
        "fastflow_claim_task",
        "fastflow_preflight_handshake",
        "fastflow_ask_human",
        "fastflow_report_progress",
        "fastflow_submit_delivery",
      ]);

      // 2. Poll via NDJSON framing (verifying dual framing in the same process!)
      const pollRes = await rpcCall(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "fastflow_poll_tasks", arguments: { cursor: 0 } },
        },
        "ndjson",
      );
      const pollData = JSON.parse((pollRes.result as { content: { text: string }[] }).content[0]?.text ?? "{}") as {
        claimableTasks: { taskId: string }[];
      };
      expect(pollData.claimableTasks.map((t) => t.taskId)).toContain("t-1");

      // 3. Claim -> verifies finance isolation (no monthlyBudget, no apiKey)
      const claimRes1 = await rpcCall({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "fastflow_claim_task", arguments: { taskId: "t-1", actorName: "MCP全栈Agent" } },
      });
      const claimText1 = (claimRes1.result as { content: { text: string }[] }).content[0]?.text ?? "";
      expect(claimText1).not.toContain("88888");
      expect(claimText1).not.toContain("monthlyBudget");
      expect(claimText1).not.toContain("sk-secret-do-not-leak");
      const claimData1 = JSON.parse(claimText1) as { leaseToken: string };

      // 4. Mid-coding ask_human with checkpoint
      const askRes = await rpcCall({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "fastflow_ask_human",
          arguments: {
            taskId: "t-1",
            leaseToken: claimData1.leaseToken,
            phase: "mid_coding",
            question: "MCP 直连是否默认监听 18787？",
            options: ["默认 18787", "自定义环境变量"],
            checkpoint: { workBranch: "feat/mcp-bridge", completedSummary: "已通过 tools/list", progressStage: 2 },
          },
        },
      });
      const askData = JSON.parse((askRes.result as { content: { text: string }[] }).content[0]?.text ?? "{}") as {
        round: number;
        retryCount: number;
      };
      expect(askData.round).toBe(1);
      expect(askData.retryCount).toBe(0);

      // 5. Simulate human reply via Fastify human endpoint
      const humanReply = await api.inject({
        method: "POST",
        url: `/workspaces/${owner.workspaceId}/tasks/t-1/decision`,
        headers: { authorization: `Bearer ${owner.token}` },
        payload: { selectedOption: "默认 18787", freeText: "支持 FASTFLOW_API_URL 覆盖", actorName: "林致远" },
      });
      expect(humanReply.statusCode).toBe(200);

      // 6. Re-claim via MCP -> verify checkpoint & human answer are restored
      const claimRes2 = await rpcCall({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "fastflow_claim_task", arguments: { taskId: "t-1", actorName: "MCP全栈Agent" } },
      });
      const claimData2 = JSON.parse((claimRes2.result as { content: { text: string }[] }).content[0]?.text ?? "{}") as {
        leaseToken: string;
        dispatchBrief: { latestCheckpoint: { workBranch: string }; renderedSystemPrompt: string };
      };
      expect(claimData2.dispatchBrief.latestCheckpoint.workBranch).toBe("feat/mcp-bridge");
      expect(claimData2.dispatchBrief.renderedSystemPrompt).toContain("支持 FASTFLOW_API_URL 覆盖");

      // 7. Report progress & submit delivery via MCP
      const progRes = await rpcCall({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: {
          name: "fastflow_report_progress",
          arguments: { taskId: "t-1", leaseToken: claimData2.leaseToken, stage: 3, detail: "执行门禁验证" },
        },
      });
      expect((progRes.result as { isError: boolean }).isError).toBe(false);

      const delRes = await rpcCall({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: {
          name: "fastflow_submit_delivery",
          arguments: {
            taskId: "t-1",
            leaseToken: claimData2.leaseToken,
            summary: "MCP 端到端闭环交付",
            changesSinceLastReject: "已补齐双分帧校验",
            branch: "feat/mcp-bridge",
            verifyExitCode: 0,
          },
        },
      });
      const delData = JSON.parse((delRes.result as { content: { text: string }[] }).content[0]?.text ?? "{}") as {
        ok: boolean;
        round: number;
        nextColumn: string;
      };
      expect(delData.ok).toBe(true);
      expect(delData.round).toBe(1);
      expect(delData.nextColumn).toBe("review");

      // 8. Verify the same ff_ag_ token is still strictly blocked from finance/sync endpoints
      const financeBlocked = await fetch(`${address}/sync/pull?workspaceId=${owner.workspaceId}`, {
        headers: { authorization: `Bearer ${agent1.token}` },
      });
      expect(financeBlocked.status).toBe(403);
    } finally {
      child.stdin.end();
      child.kill();
    }
  });
});
