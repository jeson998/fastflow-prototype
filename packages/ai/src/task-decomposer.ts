import type {
  OrchestrationConfigSet,
  OrchestrationStageKey,
  Project,
  ProjectDevRule,
  TaskComplexityTier,
  TaskRiskLevel,
  TaskTargetActorType,
  WorkspaceMember,
} from "@fastflow/domain";
import { createDefaultOrchestrationConfigSet, mergeOrchestrationConfigSet, renderStagePrompt } from "@fastflow/domain";

export interface DecomposeSubtaskDraft {
  tempId: string;
  title: string;
  summary: string;
  stageSlot: OrchestrationStageKey;
  targetActorType: TaskTargetActorType;
  complexityTier: TaskComplexityTier;
  riskLevel: TaskRiskLevel;
  writeScope: string[];
  acceptanceCriteria: string;
  verifyCommandOverride?: string | null;
  blockedByTempIds: string[];
  rationale?: string;
}

export interface DecomposeRequirementInput {
  requirement: string;
  project?: Partial<Project> | null;
  projectRules?: readonly ProjectDevRule[];
  availableAgents?: readonly WorkspaceMember[];
  orchestrationConfig?: OrchestrationConfigSet | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface DecomposeRequirementResult {
  mode: "llm" | "local_rules";
  complexityTier: TaskComplexityTier;
  summary: string;
  modelUsed: string | null;
  renderedPrompt: string;
  subtasks: DecomposeSubtaskDraft[];
  writeScopeLocksAdded: number;
  fallbackReason?: string | null;
}

function normalizeScopePath(raw: string): string {
  return raw.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "").toLowerCase();
}

export function writeScopesOverlap(scopeA: readonly string[], scopeB: readonly string[]): boolean {
  const normA = scopeA.map(normalizeScopePath).filter(Boolean);
  const normB = scopeB.map(normalizeScopePath).filter(Boolean);
  if (normA.length === 0 || normB.length === 0) return false;

  for (const a of normA) {
    for (const b of normB) {
      if (a === "*" || b === "*") return true;
      if (a === b) return true;
      if (a.startsWith(`${b}/`) || b.startsWith(`${a}/`)) return true;
    }
  }
  return false;
}

function hasTransitivePath(subtasks: readonly DecomposeSubtaskDraft[], fromTempId: string, toTempId: string): boolean {
  const map = new Map<string, readonly string[]>();
  for (const task of subtasks) {
    map.set(task.tempId, task.blockedByTempIds);
  }
  const visited = new Set<string>();
  const stack: string[] = [fromTempId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    visited.add(current);
    const deps = map.get(current) ?? [];
    for (const dep of deps) {
      if (dep === toTempId) return true;
      if (!visited.has(dep)) stack.push(dep);
    }
  }
  return false;
}

/**
 * Enforces disjoint write scopes across parallel subtasks:
 * whenever two subtasks without a dependency order have overlapping `writeScope`,
 * automatically appends a serial `blockedByTempIds` lock so parallel agents never collide.
 */
export function enforceDisjointWriteScopeDependencies(subtasks: DecomposeSubtaskDraft[]): {
  subtasks: DecomposeSubtaskDraft[];
  locksAdded: number;
} {
  const cloned: DecomposeSubtaskDraft[] = subtasks.map((item) => ({
    ...item,
    writeScope: [...item.writeScope],
    blockedByTempIds: Array.from(new Set(item.blockedByTempIds.filter((id) => id !== item.tempId))),
  }));

  let locksAdded = 0;
  for (let i = 0; i < cloned.length; i += 1) {
    const earlier = cloned[i];
    if (!earlier) continue;
    for (let j = i + 1; j < cloned.length; j += 1) {
      const later = cloned[j];
      if (!later) continue;
      if (!writeScopesOverlap(earlier.writeScope, later.writeScope)) continue;
      if (hasTransitivePath(cloned, later.tempId, earlier.tempId)) continue;
      if (hasTransitivePath(cloned, earlier.tempId, later.tempId)) continue;
      later.blockedByTempIds.push(earlier.tempId);
      locksAdded += 1;
    }
  }

  return { subtasks: cloned, locksAdded };
}

const HUMAN_ONLY_PATTERN =
  /(申请|审批|密钥|证书|真机|硬件|采购|合同|商务|法务|财务打款|线下|客户确认|账号开通|备案|app\s*store|上架审核)/i;
const UI_PATTERN = /(前端|页面|界面|组件|弹窗|抽屉|看板|样式|配色|布局|按钮|动效|视觉|交互|css|react|ui|ux|modal)/i;
const BACKEND_PATTERN = /(接口|api|服务端|后端|协议|鉴权|隔离|路由|数据库|迁移|sql|sqlite|postgres|rust|tauri|回环)/i;
const DOMAIN_PATTERN = /(领域|模型|schema|契约|类型|数据结构|状态机|持久化|存储|同步|outbox)/i;
const TEST_PATTERN = /(测试|单测|e2e|playwright|vitest|cargo|验收|门禁|回归)/i;
const LIGHTWEIGHT_PATTERN = /(文案|错别字|改名|配置|图标|颜色微调|注释|文档|readme|单测补齐|小修)/i;

function inferStageAndActor(text: string): {
  stageSlot: OrchestrationStageKey;
  targetActorType: TaskTargetActorType;
  riskLevel: TaskRiskLevel;
  writeScope: string[];
} {
  if (HUMAN_ONLY_PATTERN.test(text)) {
    return {
      stageSlot: "core_build",
      targetActorType: "human",
      riskLevel: "medium",
      writeScope: ["docs/"],
    };
  }
  const hasUi = UI_PATTERN.test(text);
  const hasBackend = BACKEND_PATTERN.test(text);
  const hasDomain = DOMAIN_PATTERN.test(text);
  const hasTest = TEST_PATTERN.test(text);
  const isLight = LIGHTWEIGHT_PATTERN.test(text) && !hasBackend && !hasDomain;

  if (isLight) {
    return {
      stageSlot: "fast_sprint",
      targetActorType: "agent",
      riskLevel: "low",
      writeScope: hasTest ? ["tests/"] : hasUi ? ["apps/web/src/"] : ["docs/"],
    };
  }
  if (hasUi && !hasBackend && !hasDomain) {
    return {
      stageSlot: "ui_craft",
      targetActorType: "agent",
      riskLevel: "low",
      writeScope: ["apps/web/src/components/", "apps/web/src/styles.css"],
    };
  }
  if (hasDomain && !hasBackend) {
    return {
      stageSlot: "core_build",
      targetActorType: "agent",
      riskLevel: "medium",
      writeScope: ["packages/domain/src/", "packages/storage/src/"],
    };
  }
  if (hasBackend) {
    return {
      stageSlot: "core_build",
      targetActorType: "agent",
      riskLevel: /(隔离|鉴权|迁移|sql|财务)/i.test(text) ? "high" : "medium",
      writeScope: /rust|tauri|桌面|回环/i.test(text)
        ? ["apps/desktop/src-tauri/src/"]
        : ["server/api/src/", "server/migrations/"],
    };
  }
  if (hasTest) {
    return {
      stageSlot: "fast_sprint",
      targetActorType: "agent",
      riskLevel: "low",
      writeScope: ["tests/e2e/"],
    };
  }
  return {
    stageSlot: "core_build",
    targetActorType: "agent",
    riskLevel: "medium",
    writeScope: ["apps/web/src/"],
  };
}

function splitExplicitClauses(requirement: string): string[] {
  const normalized = requirement.replace(/\r\n/g, "\n").trim();
  const byLines = normalized
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, "").trim())
    .filter((line) => line.length >= 4);
  if (byLines.length >= 2) return byLines.slice(0, 6);

  const byPunct = normalized
    .split(/[;；]|\s+并且\s+|\s+同时\s+|\s+以及\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 4);
  if (byPunct.length >= 2) return byPunct.slice(0, 6);
  return [];
}

function decomposeLocally(
  requirement: string,
  project?: Partial<Project> | null,
): { complexityTier: TaskComplexityTier; summary: string; subtasks: DecomposeSubtaskDraft[] } {
  const trimmed = requirement.trim();
  const verifyCmd = project?.verifyCommand?.trim() || "npm run typecheck && npm run test";
  const explicitClauses = splitExplicitClauses(trimmed);

  // Case 1: Explicit multi-clause requirement -> preserve user's sub-items with inferred slots & writeScope locks
  if (explicitClauses.length >= 2) {
    const rawSubtasks: DecomposeSubtaskDraft[] = explicitClauses.map((clause, index) => {
      const inferred = inferStageAndActor(clause);
      return {
        tempId: `sub-${index + 1}`,
        title: clause.length > 48 ? `${clause.slice(0, 46)}…` : clause,
        summary: clause,
        stageSlot: inferred.stageSlot,
        targetActorType: inferred.targetActorType,
        complexityTier: explicitClauses.length >= 4 ? "M" : "S",
        riskLevel: inferred.riskLevel,
        writeScope: inferred.writeScope,
        acceptanceCriteria: `完成「${clause.slice(0, 32)}」并通过门禁命令校验`,
        verifyCommandOverride: inferred.targetActorType === "human" ? null : verifyCmd,
        blockedByTempIds: [],
        rationale:
          inferred.targetActorType === "human"
            ? "涉及外部确认/密钥或人工审批，自动分配给真人处理"
            : `按任务语义分配至 ${inferred.stageSlot}`,
      };
    });
    const tier: TaskComplexityTier = rawSubtasks.length >= 4 ? "L" : "M";
    return {
      complexityTier: tier,
      summary: `已识别为 ${tier} 级多步骤需求，拆分为 ${rawSubtasks.length} 张子卡并自动校验写范围冲突锁。`,
      subtasks: rawSubtasks,
    };
  }

  // Case 2: Cross-layer requirement detection
  const hasDomain = DOMAIN_PATTERN.test(trimmed);
  const hasBackend = BACKEND_PATTERN.test(trimmed);
  const hasUi = UI_PATTERN.test(trimmed);
  const hasHuman = HUMAN_ONLY_PATTERN.test(trimmed);
  const hasTest = TEST_PATTERN.test(trimmed);
  const layerCount = [hasDomain, hasBackend, hasUi, hasHuman].filter(Boolean).length;

  // S-tier single-module direct pass-through (no over-splitting!)
  if (layerCount <= 1 && trimmed.length <= 80) {
    const inferred = inferStageAndActor(trimmed);
    return {
      complexityTier: "S",
      summary: "判定为 S 级单模块清晰需求，直通单卡不过度拆分。",
      subtasks: [
        {
          tempId: "sub-1",
          title: trimmed.length > 52 ? `${trimmed.slice(0, 50)}…` : trimmed,
          summary: trimmed,
          stageSlot: inferred.stageSlot,
          targetActorType: inferred.targetActorType,
          complexityTier: "S",
          riskLevel: inferred.riskLevel,
          writeScope: inferred.writeScope,
          acceptanceCriteria: `实现「${trimmed.slice(0, 36)}」并确保 ${verifyCmd} 全部通过`,
          verifyCommandOverride: inferred.targetActorType === "human" ? null : verifyCmd,
          blockedByTempIds: [],
          rationale: "S 级单模块直通执行，保留完整上下文",
        },
      ],
    };
  }

  // M/L tier: contract-first DAG decomposition
  const subtasks: DecomposeSubtaskDraft[] = [];
  let seq = 1;
  let contractId: string | null = null;
  let backendId: string | null = null;
  let uiId: string | null = null;

  if (hasDomain || (hasBackend && hasUi)) {
    contractId = `sub-${seq++}`;
    subtasks.push({
      tempId: contractId,
      title: `契约与数据模型定义：${trimmed.slice(0, 26)}`,
      summary: `为「${trimmed}」定义领域类型、存储 Schema 与向后兼容迁移契约。`,
      stageSlot: "core_build",
      targetActorType: "agent",
      complexityTier: "M",
      riskLevel: "medium",
      writeScope: ["packages/domain/src/", "packages/storage/src/"],
      acceptanceCriteria: "新增类型与持久化结构通过 typecheck 与存储迁移单测",
      verifyCommandOverride: verifyCmd,
      blockedByTempIds: [],
      rationale: "契约先行，为上下游提供稳定接口边界",
    });
  }

  if (hasBackend) {
    backendId = `sub-${seq++}`;
    subtasks.push({
      tempId: backendId,
      title: `服务端/协议逻辑实现：${trimmed.slice(0, 26)}`,
      summary: `实现「${trimmed}」对应的 API 路由、权限边界与核心状态流转。`,
      stageSlot: "core_build",
      targetActorType: "agent",
      complexityTier: "M",
      riskLevel: /(隔离|鉴权|财务|迁移)/i.test(trimmed) ? "high" : "medium",
      writeScope: /rust|tauri|桌面|回环/i.test(trimmed)
        ? ["apps/desktop/src-tauri/src/"]
        : ["server/api/src/", "server/migrations/"],
      acceptanceCriteria: "接口契约、并发锁与权限边界单测 100% 通过",
      verifyCommandOverride: verifyCmd,
      blockedByTempIds: contractId ? [contractId] : [],
      rationale: "主力工程模型承接核心协议与状态机",
    });
  }

  if (hasUi) {
    uiId = `sub-${seq++}`;
    const upstream = backendId ? [backendId] : contractId ? [contractId] : [];
    subtasks.push({
      tempId: uiId,
      title: `前端交互与视觉精修：${trimmed.slice(0, 26)}`,
      summary: `在前端工作台落地「${trimmed}」交互界面，严守设计 Token 与紧凑视口规范。`,
      stageSlot: "ui_craft",
      targetActorType: "agent",
      complexityTier: "M",
      riskLevel: "low",
      writeScope: ["apps/web/src/components/", "apps/web/src/styles.css"],
      acceptanceCriteria: "界面交互闭环、无截断溢出且通过视觉规范校验",
      verifyCommandOverride: verifyCmd,
      blockedByTempIds: upstream,
      rationale: "前端审美模型精修组件排版与交互细节",
    });
  }

  if (hasHuman) {
    subtasks.push({
      tempId: `sub-${seq++}`,
      title: `人工确认与外部依赖办理：${trimmed.slice(0, 24)}`,
      summary: `处理「${trimmed}」中需人工拍板、外部密钥/证书或真机确认的环节。`,
      stageSlot: "core_build",
      targetActorType: "human",
      complexityTier: "S",
      riskLevel: "medium",
      writeScope: ["docs/"],
      acceptanceCriteria: "完成人工确认并在看板记录最终拍板结论",
      verifyCommandOverride: null,
      blockedByTempIds: [],
      rationale: "识别到人工办理关键词，自动分配真人节点",
    });
  }

  if (hasTest || subtasks.length >= 2) {
    const implIds = [contractId, backendId, uiId].filter((id): id is string => Boolean(id));
    subtasks.push({
      tempId: `sub-${seq++}`,
      title: `端到端验证与回归补测：${trimmed.slice(0, 24)}`,
      summary: `补齐「${trimmed}」核心路径单测与 E2E 回归验证。`,
      stageSlot: "fast_sprint",
      targetActorType: "agent",
      complexityTier: "S",
      riskLevel: "low",
      writeScope: ["tests/e2e/"],
      acceptanceCriteria: `全量测试与 ${verifyCmd} 零报错通过`,
      verifyCommandOverride: verifyCmd,
      blockedByTempIds: implIds,
      rationale: "轻量冲刺模型快速补齐自动化验证，失败自动升档",
    });
  }

  if (subtasks.length === 0) {
    const inferred = inferStageAndActor(trimmed);
    subtasks.push({
      tempId: "sub-1",
      title: trimmed.length > 52 ? `${trimmed.slice(0, 50)}…` : trimmed,
      summary: trimmed,
      stageSlot: inferred.stageSlot,
      targetActorType: inferred.targetActorType,
      complexityTier: "M",
      riskLevel: inferred.riskLevel,
      writeScope: inferred.writeScope,
      acceptanceCriteria: `完成目标并通过 ${verifyCmd}`,
      verifyCommandOverride: verifyCmd,
      blockedByTempIds: [],
    });
  }

  const tier: TaskComplexityTier = subtasks.length >= 4 ? "L" : subtasks.length >= 2 ? "M" : "S";
  return {
    complexityTier: tier,
    summary: `判定为 ${tier} 级跨模块需求，按「契约先行 + 写范围隔离」拆解为 ${subtasks.length} 张 DAG 子卡。`,
    subtasks,
  };
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(candidate.slice(start, end + 1));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function callOnlineDecomposer(
  stage: OrchestrationConfigSet["stages"]["triage_decompose"],
  systemPrompt: string,
  userPrompt: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const baseUrl = stage.baseUrl.replace(/\/+$/, "");
    let rawText = "";

    if (stage.provider === "anthropic") {
      const response = await fetchImpl(`${baseUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": stage.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: stage.modelId,
          max_tokens: 2048,
          temperature: stage.temperature,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Anthropic HTTP ${response.status}`);
      const json = (await response.json()) as { content?: Array<{ text?: string }> };
      rawText = json.content?.map((block) => block.text ?? "").join("\n") ?? "";
    } else if (stage.provider === "gemini") {
      const url = `${baseUrl}/v1beta/models/${encodeURIComponent(stage.modelId)}:generateContent?key=${encodeURIComponent(stage.apiKey)}`;
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: stage.temperature, responseMimeType: "application/json" },
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
      const json = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
    } else {
      // openai, openai_compatible, ollama
      const endpoint =
        stage.provider === "ollama"
          ? `${baseUrl}/v1/chat/completions`
          : baseUrl.endsWith("/v1")
            ? `${baseUrl}/chat/completions`
            : `${baseUrl}/v1/chat/completions`;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (stage.apiKey.trim()) headers.authorization = `Bearer ${stage.apiKey.trim()}`;
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: stage.modelId,
          temperature: stage.temperature,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
      const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      rawText = json.choices?.[0]?.message?.content ?? "";
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed || !Array.isArray(parsed.subtasks) || parsed.subtasks.length === 0) {
      throw new Error("模型未返回有效 subtasks JSON");
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

const VALID_STAGES = new Set<OrchestrationStageKey>([
  "triage_decompose",
  "preflight_handshake",
  "core_build",
  "ui_craft",
  "fast_sprint",
  "cross_review",
]);

function normalizeLlmSubtasks(rawList: unknown[], fallbackVerify: string | null): DecomposeSubtaskDraft[] {
  return rawList.slice(0, 8).map((item, idx) => {
    const rec = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const tempId = typeof rec.tempId === "string" && rec.tempId.trim() ? rec.tempId.trim() : `sub-${idx + 1}`;
    const title = typeof rec.title === "string" && rec.title.trim() ? rec.title.trim() : `子任务 #${idx + 1}`;
    const stageCandidate = typeof rec.stageSlot === "string" ? (rec.stageSlot as OrchestrationStageKey) : "core_build";
    const stageSlot: OrchestrationStageKey = VALID_STAGES.has(stageCandidate) ? stageCandidate : "core_build";
    const targetActorType: TaskTargetActorType =
      rec.targetActorType === "human" || rec.targetActorType === "agent" || rec.targetActorType === "any"
        ? rec.targetActorType
        : "agent";
    const complexityTier: TaskComplexityTier =
      rec.complexityTier === "S" || rec.complexityTier === "M" || rec.complexityTier === "L" ? rec.complexityTier : "M";
    const riskLevel: TaskRiskLevel =
      rec.riskLevel === "low" || rec.riskLevel === "medium" || rec.riskLevel === "high" ? rec.riskLevel : "medium";
    const writeScope = Array.isArray(rec.writeScope)
      ? rec.writeScope.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : [];
    const blockedByTempIds = Array.isArray(rec.blockedByTempIds)
      ? rec.blockedByTempIds.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : [];
    return {
      tempId,
      title,
      summary: typeof rec.summary === "string" ? rec.summary : title,
      stageSlot,
      targetActorType,
      complexityTier,
      riskLevel,
      writeScope,
      acceptanceCriteria:
        typeof rec.acceptanceCriteria === "string" && rec.acceptanceCriteria.trim()
          ? rec.acceptanceCriteria.trim()
          : `完成 ${title} 并通过门禁校验`,
      verifyCommandOverride: typeof rec.verifyCommandOverride === "string" ? rec.verifyCommandOverride : fallbackVerify,
      blockedByTempIds,
      ...(typeof rec.rationale === "string" ? { rationale: rec.rationale } : {}),
    };
  });
}

export async function decomposeRequirement(input: DecomposeRequirementInput): Promise<DecomposeRequirementResult> {
  const requirement = input.requirement.trim();
  const configSet = input.orchestrationConfig
    ? mergeOrchestrationConfigSet(input.orchestrationConfig)
    : createDefaultOrchestrationConfigSet();
  const stage = configSet.stages.triage_decompose;

  const projectRulesText =
    (input.projectRules ?? [])
      .filter((r) => r.status !== "archived")
      .map((r) => `- ${r.content}`)
      .join("\n") || "（暂无历史项目规范）";

  const agentsText =
    (input.availableAgents ?? [])
      .filter((m) => m.actorType === "agent" && m.agent?.isActive !== false)
      .map((m) => `${m.name}(${m.agent?.defaultStageSlot ?? "core_build"})`)
      .join(", ") || "全栈Agent(core_build), 前端Agent(ui_craft)";

  const vars = {
    project_name: input.project?.name ?? "默认项目",
    repo_path: input.project?.repoPath ?? "",
    verify_command: input.project?.verifyCommand ?? "npm run typecheck && npm run test",
    parent_goal: requirement,
    project_rules: projectRulesText,
    project_prompt_addendum: input.project?.promptAddendum ?? "",
    available_agents: agentsText,
  };

  const renderedSystemPrompt = renderStagePrompt(stage.systemPromptTemplate, vars, input.project?.promptAddendum);
  const renderedUserPrompt = renderStagePrompt(stage.taskBriefTemplate, vars);
  const combinedPreview = `${renderedSystemPrompt}\n\n---\n${renderedUserPrompt}`;

  const canCallOnline =
    (stage.provider === "ollama" && Boolean(stage.baseUrl.trim())) ||
    (stage.provider !== "cli_agent" && Boolean(stage.apiKey.trim()) && Boolean(stage.baseUrl.trim()));

  if (canCallOnline && (input.fetchImpl ?? globalThis.fetch)) {
    try {
      const raw = await callOnlineDecomposer(
        stage,
        renderedSystemPrompt,
        renderedUserPrompt,
        input.fetchImpl ?? globalThis.fetch,
        input.timeoutMs ?? 15000,
      );
      const normalized = normalizeLlmSubtasks(raw.subtasks as unknown[], input.project?.verifyCommand ?? null);
      const locked = enforceDisjointWriteScopeDependencies(normalized);
      const tier: TaskComplexityTier =
        raw.complexityTier === "S" || raw.complexityTier === "M" || raw.complexityTier === "L"
          ? raw.complexityTier
          : locked.subtasks.length >= 4
            ? "L"
            : locked.subtasks.length >= 2
              ? "M"
              : "S";
      return {
        mode: "llm",
        complexityTier: tier,
        summary: typeof raw.summary === "string" ? raw.summary : `由 ${stage.modelId} 完成智能拆单`,
        modelUsed: stage.modelId,
        renderedPrompt: combinedPreview,
        subtasks: locked.subtasks,
        writeScopeLocksAdded: locked.locksAdded,
      };
    } catch (error) {
      const local = decomposeLocally(requirement, input.project);
      const locked = enforceDisjointWriteScopeDependencies(local.subtasks);
      return {
        mode: "local_rules",
        complexityTier: local.complexityTier,
        summary: local.summary,
        modelUsed: null,
        renderedPrompt: combinedPreview,
        subtasks: locked.subtasks,
        writeScopeLocksAdded: locked.locksAdded,
        fallbackReason: error instanceof Error ? error.message : "在线模型拆单超时，已自动切换本地智能拆单",
      };
    }
  }

  const local = decomposeLocally(requirement, input.project);
  const locked = enforceDisjointWriteScopeDependencies(local.subtasks);
  return {
    mode: "local_rules",
    complexityTier: local.complexityTier,
    summary: local.summary,
    modelUsed: null,
    renderedPrompt: combinedPreview,
    subtasks: locked.subtasks,
    writeScopeLocksAdded: locked.locksAdded,
  };
}
