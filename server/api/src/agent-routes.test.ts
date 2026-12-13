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
});
