import {
  createDefaultOrchestrationConfigSet,
  renderStagePrompt,
  resetStageToDefault,
  resolveStageModelAssignment,
  sanitizeProjectForAgent,
} from "@fastflow/domain";
import { describe, expect, it } from "vitest";
import {
  decomposeRequirement,
  enforceDisjointWriteScopeDependencies,
  writeScopesOverlap,
  type DecomposeSubtaskDraft,
} from "./task-decomposer";

describe("orchestration studio config, prompt rendering & smart model routing", () => {
  it("renders stage prompt variables and appends project promptAddendum safely", () => {
    const defaults = createDefaultOrchestrationConfigSet();
    const customTemplate = "项目: {{project_name}}\n路径: {{repo_path}}\n规范:\n{{project_rules}}";
    const rendered = renderStagePrompt(
      customTemplate,
      {
        project_name: "快流核心",
        repo_path: "D:/code/todo-kanban",
        project_rules: "- 不使用原生 select",
      },
      "保持 48px 单行页头",
    );
    expect(rendered).toContain("项目: 快流核心");
    expect(rendered).toContain("路径: D:/code/todo-kanban");
    expect(rendered).toContain("- 不使用原生 select");
    expect(rendered).toContain("保持 48px 单行页头");

    const reset = resetStageToDefault("triage_decompose");
    expect(reset.modelId).toBe(defaults.stages.triage_decompose.modelId);
    expect(reset.templateVersion).toBe(1);
  });

  it("escalates model on retryCount > 0 and enforces heterogeneous cross-review model", () => {
    const config = createDefaultOrchestrationConfigSet();

    // First attempt on fast_sprint uses gemini-2.5-flash
    const round0 = resolveStageModelAssignment(config, "fast_sprint", { retryCount: 0 });
    expect(round0.effectiveStageKey).toBe("fast_sprint");
    expect(round0.modelId).toBe("gemini-2.5-flash");
    expect(round0.escalated).toBe(false);

    // Retry round 1 escalates fast_sprint -> core_build (claude-sonnet-4-6)
    const round1 = resolveStageModelAssignment(config, "fast_sprint", { retryCount: 1 });
    expect(round1.effectiveStageKey).toBe("core_build");
    expect(round1.modelId).toBe("claude-sonnet-4-6");
    expect(round1.escalated).toBe(true);
    expect(round1.escalatedFromModelId).toBe("gemini-2.5-flash");

    // Retry round 2 escalates further to triage_decompose (claude-opus-4-6)
    const round2 = resolveStageModelAssignment(config, "fast_sprint", { retryCount: 2 });
    expect(round2.effectiveStageKey).toBe("triage_decompose");
    expect(round2.modelId).toBe("claude-opus-4-6");

    // Cross-review switches away when coding model is the same family (openai/gpt-5.4)
    const crossReview = resolveStageModelAssignment(config, "cross_review", {
      codingProvider: "openai",
      codingModelId: "gpt-5.4",
    });
    expect(crossReview.heterogeneousSwitched).toBe(true);
    expect(crossReview.modelId).toBe("gemini-2.5-pro");
    expect(crossReview.provider).toBe("gemini");
  });

  it("strips financial fields in sanitizeProjectForAgent", () => {
    const safe = sanitizeProjectForAgent({
      id: "p-1",
      name: "核心研发",
      color: "#C65338",
      isTeam: true,
      archived: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      repoPath: "D:/code/todo-kanban",
      verifyCommand: "npm test",
      monthlyBudget: 99999,
      quarterlyBudget: 300000,
    });
    expect("monthlyBudget" in safe).toBe(false);
    expect("quarterlyBudget" in safe).toBe(false);
    expect(safe.repoPath).toBe("D:/code/todo-kanban");
  });
});

describe("code-aware smart task decomposer", () => {
  it("keeps S-tier single-module request as 1 direct card without over-splitting", async () => {
    const result = await decomposeRequirement({
      requirement: "修复看板头部按钮颜色微调文案",
      project: { name: "快流核心", verifyCommand: "npm test" },
    });
    expect(result.mode).toBe("local_rules");
    expect(result.complexityTier).toBe("S");
    expect(result.subtasks).toHaveLength(1);
    expect(result.subtasks[0]?.stageSlot).toBe("fast_sprint");
  });

  it("decomposes cross-layer M/L request into contract-first DAG and flags human steps", async () => {
    const result = await decomposeRequirement({
      requirement:
        "新增团队审批流：扩展领域模型与数据库迁移，实现服务端审批 API 接口，开发前端审批抽屉界面，并申请生产微信支付证书",
      project: { name: "快流核心", repoPath: "D:/code/todo-kanban", verifyCommand: "npm run typecheck && npm test" },
    });
    expect(result.mode).toBe("local_rules");
    expect(["M", "L"]).toContain(result.complexityTier);
    expect(result.subtasks.length).toBeGreaterThanOrEqual(4);
    expect(result.subtasks.some((s) => s.targetActorType === "human")).toBe(true);
    expect(result.subtasks.some((s) => s.stageSlot === "ui_craft")).toBe(true);
    expect(result.subtasks.some((s) => s.blockedByTempIds.length > 0)).toBe(true);
  });

  it("detects overlapping writeScope and automatically injects serial blockedBy dependency locks", () => {
    expect(writeScopesOverlap(["apps/web/src/components/"], ["apps/web/src/components/KanbanView.tsx"])).toBe(true);
    expect(writeScopesOverlap(["packages/domain/"], ["apps/web/src/"])).toBe(false);

    const drafts: DecomposeSubtaskDraft[] = [
      {
        tempId: "sub-1",
        title: "卡片微脉冲改造",
        summary: "",
        stageSlot: "ui_craft",
        targetActorType: "agent",
        complexityTier: "S",
        riskLevel: "low",
        writeScope: ["apps/web/src/components/"],
        acceptanceCriteria: "ok",
        blockedByTempIds: [],
      },
      {
        tempId: "sub-2",
        title: "卡片右键菜单改造",
        summary: "",
        stageSlot: "ui_craft",
        targetActorType: "agent",
        complexityTier: "S",
        riskLevel: "low",
        writeScope: ["apps/web/src/components/KanbanView.tsx"],
        acceptanceCriteria: "ok",
        blockedByTempIds: [],
      },
    ];

    const locked = enforceDisjointWriteScopeDependencies(drafts);
    expect(locked.locksAdded).toBe(1);
    expect(locked.subtasks[1]?.blockedByTempIds).toContain("sub-1");
  });
});
