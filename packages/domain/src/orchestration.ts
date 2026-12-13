export type OrchestrationStageKey =
  "triage_decompose" | "preflight_handshake" | "core_build" | "ui_craft" | "fast_sprint" | "cross_review";

export const ORCHESTRATION_STAGE_KEYS: readonly OrchestrationStageKey[] = [
  "triage_decompose",
  "preflight_handshake",
  "core_build",
  "ui_craft",
  "fast_sprint",
  "cross_review",
] as const;

export type OrchestrationModelProvider =
  "anthropic" | "openai" | "gemini" | "openai_compatible" | "ollama" | "cli_agent";

export type ReasoningEffort = "low" | "medium" | "high";

export interface OrchestrationStageConfig {
  stageKey: OrchestrationStageKey;
  label: string;
  tierLabel: string;
  description: string;
  provider: OrchestrationModelProvider;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  reasoningEffort: ReasoningEffort;
  temperature: number;
  escalateToStage: OrchestrationStageKey | null;
  enforceHeterogeneous: boolean;
  fallbackProvider: OrchestrationModelProvider | null;
  fallbackModelId: string | null;
  maxAutoRetries: number;
  systemPromptTemplate: string;
  taskBriefTemplate: string;
  templateVersion: number;
  updatedAt: string;
}

export type OrchestrationConfigMap = Record<OrchestrationStageKey, OrchestrationStageConfig>;

export interface OrchestrationConfigSet {
  stages: OrchestrationConfigMap;
  version: number;
  updatedAt: string;
}

export type ProjectStageModelOverride = Partial<
  Pick<OrchestrationStageConfig, "provider" | "baseUrl" | "modelId" | "reasoningEffort">
>;

export interface PromptTemplateVariableSpec {
  key: string;
  token: string;
  label: string;
  example: string;
}

export const PROMPT_TEMPLATE_VARIABLES: readonly PromptTemplateVariableSpec[] = [
  { key: "project_name", token: "{{project_name}}", label: "项目名称", example: "快流核心" },
  { key: "repo_path", token: "{{repo_path}}", label: "仓库路径", example: "D:/code/todo-kanban" },
  {
    key: "verify_command",
    token: "{{verify_command}}",
    label: "门禁验收命令",
    example: "npm run typecheck && npm run test",
  },
  { key: "parent_goal", token: "{{parent_goal}}", label: "父需求全景", example: "升级人机协同研发控制台" },
  { key: "task_title", token: "{{task_title}}", label: "当前任务标题", example: "实现后台编排配置弹窗" },
  {
    key: "acceptance_criteria",
    token: "{{acceptance_criteria}}",
    label: "验收标准",
    example: "支持编辑6环节模型与提示词，保存后持久化生效",
  },
  { key: "write_scope", token: "{{write_scope}}", label: "允许写入范围", example: "apps/web/src/components/" },
  {
    key: "upstream_handoffs",
    token: "{{upstream_handoffs}}",
    label: "上游交付接力",
    example: "#1 已完成领域类型定义 (commit a1b2c3d)",
  },
  {
    key: "project_rules",
    token: "{{project_rules}}",
    label: "项目沉淀规范",
    example: "- 严禁使用原生 select，统一采用主题芯片选择器",
  },
  {
    key: "project_prompt_addendum",
    token: "{{project_prompt_addendum}}",
    label: "项目级补充提示词",
    example: "遵循 Warm Paper 极简风格，保持 48px 单行页头",
  },
  {
    key: "available_agents",
    token: "{{available_agents}}",
    label: "在线 Agent 列表",
    example: "全栈Agent(core_build), 前端Agent(ui_craft)",
  },
  {
    key: "clarification_history",
    token: "{{clarification_history}}",
    label: "多轮问答与检查点历史",
    example: "[第1轮 · 探路阶段] 全栈Agent提问: 是否兼容旧表? -> 人类拍板回复: 是，平滑升级",
  },
  {
    key: "rejection_history",
    token: "{{rejection_history}}",
    label: "历史交付与打回批注",
    example: "[第1版交付] 完成初版实现 -> 人类打回: 补齐 940x640 视口 E2E 断言",
  },
  { key: "git_diff", token: "{{git_diff}}", label: "变更 Diff 摘要", example: "4 files changed, +180 -22" },
] as const;

export const MODEL_PRESETS_BY_PROVIDER: Record<OrchestrationModelProvider, readonly string[]> = {
  anthropic: ["claude-opus-4-6", "claude-sonnet-4-6", "claude-haiku-4-5"],
  openai: ["gpt-5.4", "gpt-5.4-mini", "o3", "gpt-4.1"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-3-pro-preview"],
  openai_compatible: ["deepseek-r1", "deepseek-chat", "qwen3-coder-plus", "glm-4.6"],
  ollama: ["qwen2.5-coder:32b", "deepseek-r1:32b", "llama3.3:70b"],
  cli_agent: ["claude-code-sonnet", "codex-gpt-5.4", "opencode-default"],
};

const DEFAULT_TIMESTAMP = "2026-01-01T00:00:00.000Z";

export const DEFAULT_ORCHESTRATION_STAGE_CONFIGS: OrchestrationConfigMap = {
  triage_decompose: {
    stageKey: "triage_decompose",
    label: "需求分级与智能拆单",
    tierLabel: "L1 架构决策",
    description: "判断需求复杂度（S/M/L），按契约先行与写范围无冲突原则拆解 DAG 子卡并区分真人/Agent 任务。",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com",
    apiKey: "",
    modelId: "claude-opus-4-6",
    reasoningEffort: "high",
    temperature: 0.2,
    escalateToStage: null,
    enforceHeterogeneous: false,
    fallbackProvider: "openai",
    fallbackModelId: "gpt-5.4",
    maxAutoRetries: 3,
    systemPromptTemplate: [
      "你是 FastFlow 研发中台的资深技术架构师，负责代码感知的分级智能拆单。",
      "项目：{{project_name}}（仓库：{{repo_path}}，默认门禁：{{verify_command}}）",
      "可用执行角色：{{available_agents}}",
      "历史项目规范：",
      "{{project_rules}}",
      "项目级补充要求：{{project_prompt_addendum}}",
      "",
      "拆单铁律：",
      "1. S 级单模块清晰需求严禁过度拆分，保持 1 张直通卡；M/L 级跨层需求按「契约/数据层 → 接口/核心逻辑 → 前端交互 → 自动化验证」拆分为 2~5 张独立子卡。",
      "2. 每张子卡必须给出精确的 writeScope 目录范围；若两张子卡 writeScope 存在交集，必须通过 blockedBy 建立串行依赖锁，杜绝并行改坏同一文件。",
      "3. 涉及申请外部密钥、硬件真机调试、商务/法务确认或线上审批的环节，必须标为 targetActorType=human。",
      "4. 每张子卡需匹配最合适的 stageSlot（core_build / ui_craft / fast_sprint）与可验证的 acceptanceCriteria。",
    ].join("\n"),
    taskBriefTemplate: ["请分析并拆解以下研发需求，输出严格 JSON：", "{{parent_goal}}"].join("\n"),
    templateVersion: 1,
    updatedAt: DEFAULT_TIMESTAMP,
  },
  preflight_handshake: {
    stageKey: "preflight_handshake",
    label: "派单与 30s 探路握手",
    tierLabel: "L4 轻量预检",
    description: "在 Agent 正式改代码前 30 秒内完成上下文核对：回传拟改方案、协商改派或向人类提选择题。",
    provider: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    apiKey: "",
    modelId: "gemini-2.5-flash",
    reasoningEffort: "low",
    temperature: 0.1,
    escalateToStage: "core_build",
    enforceHeterogeneous: false,
    fallbackProvider: "openai",
    fallbackModelId: "gpt-5.4-mini",
    maxAutoRetries: 3,
    systemPromptTemplate: [
      "你是 FastFlow 派单探路协同助手，负责在 30 秒内完成动刀前预检握手。",
      "项目：{{project_name}}（{{repo_path}}）",
      "当前任务：{{task_title}}",
      "允许写入范围：{{write_scope}}",
      "上游已完成交付接力：",
      "{{upstream_handoffs}}",
      "历史多轮问答与检查点：",
      "{{clarification_history}}",
      "项目规范：{{project_rules}}",
      "项目补充说明：{{project_prompt_addendum}}",
      "",
      "请只选择以下 3 种动作之一返回：",
      "- ack_plan：需求清晰且具备条件，给出 50 字内拟改方案与 plannedFiles 列表；",
      "- request_reassign：当前槽位不匹配，给出建议改派的目标环节与原因；",
      "- ask_human：存在业务歧义，给出 1 句核心问题与 2~3 个可选答案（标注推荐项）。",
    ].join("\n"),
    taskBriefTemplate: [
      "父需求背景：{{parent_goal}}",
      "本卡验收标准：{{acceptance_criteria}}",
      "验收命令：{{verify_command}}",
    ].join("\n"),
    templateVersion: 1,
    updatedAt: DEFAULT_TIMESTAMP,
  },
  core_build: {
    stageKey: "core_build",
    label: "主力硬核工程编码",
    tierLabel: "L2 主力工程",
    description: "承担领域模型、协议接口、数据库迁移、Rust 回环与核心状态机实现，失败可升档至架构模型。",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com",
    apiKey: "",
    modelId: "claude-sonnet-4-6",
    reasoningEffort: "medium",
    temperature: 0.15,
    escalateToStage: "triage_decompose",
    enforceHeterogeneous: false,
    fallbackProvider: "openai",
    fallbackModelId: "gpt-5.4",
    maxAutoRetries: 3,
    systemPromptTemplate: [
      "你是 FastFlow 主力研发工程师，专注高质量、可测试、零回归的工程实现。",
      "项目：{{project_name}} | 仓库：{{repo_path}} | 门禁命令：{{verify_command}}",
      "允许写入范围（严禁越界修改无关文件）：{{write_scope}}",
      "上游任务交付接力单：",
      "{{upstream_handoffs}}",
      "多轮问答与中途检查点：",
      "{{clarification_history}}",
      "历史交付与打回批注：",
      "{{rejection_history}}",
      "必须严格遵守的项目避坑规范：",
      "{{project_rules}}",
      "项目级附加提示词：{{project_prompt_addendum}}",
      "",
      "执行纪律：先读上下文再改动；保持类型安全与向后兼容；提交交付单前必须实际跑通验收命令并如实回传结果。",
    ].join("\n"),
    taskBriefTemplate: [
      "任务：{{task_title}}",
      "父需求目标：{{parent_goal}}",
      "验收标准：{{acceptance_criteria}}",
    ].join("\n"),
    templateVersion: 1,
    updatedAt: DEFAULT_TIMESTAMP,
  },
  ui_craft: {
    stageKey: "ui_craft",
    label: "前端与交互审美精修",
    tierLabel: "L3 视觉交互",
    description: "承担页面排版、组件交互、响应式适配与视觉克制度精修，严守设计 Token 与 Unslop 红线。",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com",
    apiKey: "",
    modelId: "claude-sonnet-4-6",
    reasoningEffort: "medium",
    temperature: 0.25,
    escalateToStage: "triage_decompose",
    enforceHeterogeneous: false,
    fallbackProvider: "gemini",
    fallbackModelId: "gemini-2.5-pro",
    maxAutoRetries: 3,
    systemPromptTemplate: [
      "你是资深产品设计与前端交互工程师，负责交付克制、精准、高质感的人机界面。",
      "项目：{{project_name}} | 仓库：{{repo_path}} | 门禁命令：{{verify_command}}",
      "允许写入范围：{{write_scope}}",
      "上游交付接力：{{upstream_handoffs}}",
      "多轮问答与检查点：{{clarification_history}}",
      "历史打回批注：{{rejection_history}}",
      "必须遵守的设计与避坑规范：",
      "{{project_rules}}",
      "项目级视觉补充说明：{{project_prompt_addendum}}",
      "",
      "设计底线：仅使用系统语义 Token 与 Lucide 线性图标；严禁紫色 AI 渐变、毛玻璃堆叠、原生 select 与字重 >= 700；确保 940x640 桌面视口零截断溢出。",
    ].join("\n"),
    taskBriefTemplate: [
      "界面任务：{{task_title}}",
      "父需求目标：{{parent_goal}}",
      "交互验收标准：{{acceptance_criteria}}",
    ].join("\n"),
    templateVersion: 1,
    updatedAt: DEFAULT_TIMESTAMP,
  },
  fast_sprint: {
    stageKey: "fast_sprint",
    label: "高速轻量冲刺与升档",
    tierLabel: "L4 轻量冲刺",
    description: "承担轻量改动、单测补齐、文案与配置更新；首轮门禁失败或打回后自动升档为主力模型接管。",
    provider: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    apiKey: "",
    modelId: "gemini-2.5-flash",
    reasoningEffort: "low",
    temperature: 0.15,
    escalateToStage: "core_build",
    enforceHeterogeneous: false,
    fallbackProvider: "anthropic",
    fallbackModelId: "claude-sonnet-4-6",
    maxAutoRetries: 3,
    systemPromptTemplate: [
      "你是高效精准的敏捷冲刺工程师，负责以最小改动快速闭环轻量任务。",
      "项目：{{project_name}} | 仓库：{{repo_path}} | 门禁命令：{{verify_command}}",
      "写入范围：{{write_scope}}",
      "多轮问答与检查点：{{clarification_history}}",
      "历史打回批注：{{rejection_history}}",
      "项目规范：{{project_rules}}",
      "补充说明：{{project_prompt_addendum}}",
      "",
      "要求：直奔主题、零多余重构；完成后立即运行验收命令并回传真实 Exit Code 与改动文件清单。",
    ].join("\n"),
    taskBriefTemplate: ["冲刺任务：{{task_title}}", "验收标准：{{acceptance_criteria}}"].join("\n"),
    templateVersion: 1,
    updatedAt: DEFAULT_TIMESTAMP,
  },
  cross_review: {
    stageKey: "cross_review",
    label: "异构交叉审查",
    tierLabel: "L5 异构审查",
    description: "强制采用与写码模型不同源的独立模型审阅 Diff 与安全边界，消灭单模型盲区。",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    modelId: "gpt-5.4",
    reasoningEffort: "high",
    temperature: 0.1,
    escalateToStage: null,
    enforceHeterogeneous: true,
    fallbackProvider: "gemini",
    fallbackModelId: "gemini-2.5-pro",
    maxAutoRetries: 3,
    systemPromptTemplate: [
      "你是独立异构代码审查专家（Gatekeeper Reviewer），只做严格客观的缺陷、回归与安全边界审查。",
      "项目：{{project_name}} | 门禁命令：{{verify_command}}",
      "允许写入范围：{{write_scope}}",
      "项目历史避坑规范：",
      "{{project_rules}}",
      "项目补充要求：{{project_prompt_addendum}}",
      "",
      "重点审查项：1) 是否越界修改 writeScope 外文件；2) 财务隔离/鉴权/数据迁移是否安全无损；3) 是否违背项目沉淀规范；4) 测试与门禁证据是否真实充分。",
      "输出 verdict（approved | changes_requested）与简洁明确的 1~3 条结论。",
    ].join("\n"),
    taskBriefTemplate: [
      "待审查任务：{{task_title}}",
      "验收标准：{{acceptance_criteria}}",
      "变更 Diff 摘要：{{git_diff}}",
    ].join("\n"),
    templateVersion: 1,
    updatedAt: DEFAULT_TIMESTAMP,
  },
};

export function createDefaultOrchestrationConfigSet(nowIso = new Date().toISOString()): OrchestrationConfigSet {
  const stages = {} as OrchestrationConfigMap;
  for (const key of ORCHESTRATION_STAGE_KEYS) {
    stages[key] = { ...DEFAULT_ORCHESTRATION_STAGE_CONFIGS[key], updatedAt: nowIso };
  }
  return {
    stages,
    version: 1,
    updatedAt: nowIso,
  };
}

export function resetStageToDefault(
  stageKey: OrchestrationStageKey,
  nowIso = new Date().toISOString(),
): OrchestrationStageConfig {
  return {
    ...DEFAULT_ORCHESTRATION_STAGE_CONFIGS[stageKey],
    updatedAt: nowIso,
  };
}

export function mergeOrchestrationConfigSet(
  partial?: Partial<OrchestrationConfigSet> | null,
  fallbackNowIso = new Date().toISOString(),
): OrchestrationConfigSet {
  const base = createDefaultOrchestrationConfigSet(fallbackNowIso);
  if (!partial) return base;
  const incomingStages = partial.stages as Partial<OrchestrationConfigMap> | undefined;
  const mergedStages = {} as OrchestrationConfigMap;
  for (const key of ORCHESTRATION_STAGE_KEYS) {
    const def = base.stages[key];
    const custom = incomingStages?.[key];
    mergedStages[key] = custom
      ? {
          ...def,
          ...custom,
          stageKey: key,
          maxAutoRetries:
            typeof custom.maxAutoRetries === "number" && Number.isFinite(custom.maxAutoRetries)
              ? Math.max(1, Math.min(10, Math.floor(custom.maxAutoRetries)))
              : def.maxAutoRetries,
          temperature:
            typeof custom.temperature === "number" && Number.isFinite(custom.temperature)
              ? Math.max(0, Math.min(2, custom.temperature))
              : def.temperature,
          templateVersion:
            typeof custom.templateVersion === "number" && custom.templateVersion >= 1
              ? Math.floor(custom.templateVersion)
              : def.templateVersion,
        }
      : def;
  }
  return {
    stages: mergedStages,
    version: typeof partial.version === "number" && partial.version >= 1 ? Math.floor(partial.version) : base.version,
    updatedAt: typeof partial.updatedAt === "string" && partial.updatedAt ? partial.updatedAt : base.updatedAt,
  };
}

export function renderStagePrompt(
  template: string,
  variables: Record<string, string | readonly string[] | null | undefined>,
  projectAddendum?: string | null,
): string {
  const normalizedVars: Record<string, string> = {};
  for (const [key, raw] of Object.entries(variables)) {
    if (raw === null || raw === undefined) {
      normalizedVars[key] = "";
    } else if (Array.isArray(raw)) {
      normalizedVars[key] = raw.filter(Boolean).join(", ");
    } else {
      normalizedVars[key] = String(raw);
    }
  }
  const trimmedAddendum = (projectAddendum ?? normalizedVars.project_prompt_addendum ?? "").trim();
  if (trimmedAddendum && !normalizedVars.project_prompt_addendum) {
    normalizedVars.project_prompt_addendum = trimmedAddendum;
  }

  const hasAddendumPlaceholder = template.includes("{{project_prompt_addendum}}");
  const hasClarificationPlaceholder = template.includes("{{clarification_history}}");
  const hasRejectionPlaceholder = template.includes("{{rejection_history}}");

  let rendered = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    return key in normalizedVars ? (normalizedVars[key] ?? "") : "";
  });

  if (trimmedAddendum && !hasAddendumPlaceholder) {
    rendered = `${rendered.trimEnd()}\n\n[项目补充提示词]\n${trimmedAddendum}`;
  }
  const trimmedClarification = (normalizedVars.clarification_history ?? "").trim();
  if (trimmedClarification && !hasClarificationPlaceholder) {
    rendered = `${rendered.trimEnd()}\n\n[多轮沟通问答与中途检查点]\n${trimmedClarification}`;
  }
  const trimmedRejection = (normalizedVars.rejection_history ?? "").trim();
  if (trimmedRejection && !hasRejectionPlaceholder) {
    rendered = `${rendered.trimEnd()}\n\n[历史交付与打回批注]\n${trimmedRejection}`;
  }
  return rendered;
}

export interface SafeOrchestrationStageConfig extends Omit<OrchestrationStageConfig, "apiKey"> {
  hasApiKey: boolean;
}

export function sanitizeOrchestrationConfigForAgent(config: OrchestrationStageConfig): SafeOrchestrationStageConfig {
  const { apiKey, ...rest } = config;
  return {
    ...rest,
    hasApiKey: Boolean(apiKey && apiKey.trim().length > 0),
  };
}

export interface ResolveStageModelOptions {
  retryCount?: number;
  projectOverrides?: Partial<Record<OrchestrationStageKey, ProjectStageModelOverride>> | null;
  codingModelId?: string | null;
  codingProvider?: OrchestrationModelProvider | null;
}

export interface ResolvedStageModelAssignment {
  requestedStageKey: OrchestrationStageKey;
  effectiveStageKey: OrchestrationStageKey;
  provider: OrchestrationModelProvider;
  baseUrl: string;
  modelId: string;
  reasoningEffort: ReasoningEffort;
  temperature: number;
  escalated: boolean;
  escalatedFromStage: OrchestrationStageKey | null;
  escalatedFromModelId: string | null;
  heterogeneousSwitched: boolean;
  heterogeneousReason: string | null;
}

function modelFamily(provider: OrchestrationModelProvider, modelId: string): string {
  const lower = modelId.toLowerCase();
  if (lower.includes("claude")) return "anthropic";
  if (lower.includes("gpt") || lower.startsWith("o1") || lower.startsWith("o3") || lower.startsWith("o4")) {
    return "openai";
  }
  if (lower.includes("gemini")) return "gemini";
  if (lower.includes("deepseek")) return "deepseek";
  if (lower.includes("qwen")) return "qwen";
  return provider;
}

export function resolveStageModelAssignment(
  configSet: OrchestrationConfigSet,
  stageKey: OrchestrationStageKey,
  options: ResolveStageModelOptions = {},
): ResolvedStageModelAssignment {
  const merged = mergeOrchestrationConfigSet(configSet);
  const retryCount = Math.max(0, Math.floor(options.retryCount ?? 0));
  const initialStage = merged.stages[stageKey];
  const initialOverride = options.projectOverrides?.[stageKey];
  const initialModelId = initialOverride?.modelId?.trim() || initialStage.modelId;

  let effectiveKey: OrchestrationStageKey = stageKey;
  let escalated = false;
  let stepsLeft = retryCount;
  const visited = new Set<OrchestrationStageKey>([stageKey]);

  while (stepsLeft > 0) {
    const nextStage = merged.stages[effectiveKey].escalateToStage;
    if (!nextStage || visited.has(nextStage)) break;
    visited.add(nextStage);
    effectiveKey = nextStage;
    escalated = true;
    stepsLeft -= 1;
  }

  const stage = merged.stages[effectiveKey];
  const override = options.projectOverrides?.[effectiveKey];
  let provider: OrchestrationModelProvider = override?.provider ?? stage.provider;
  let baseUrl = override?.baseUrl?.trim() || stage.baseUrl;
  let modelId = override?.modelId?.trim() || stage.modelId;
  const reasoningEffort: ReasoningEffort = override?.reasoningEffort ?? stage.reasoningEffort;

  let heterogeneousSwitched = false;
  let heterogeneousReason: string | null = null;

  if (stageKey === "cross_review" && stage.enforceHeterogeneous && options.codingModelId) {
    const codingFamily = modelFamily(options.codingProvider ?? provider, options.codingModelId);
    const reviewFamily = modelFamily(provider, modelId);
    const isSameModel = modelId.trim().toLowerCase() === options.codingModelId.trim().toLowerCase();
    const isSameFamily = codingFamily === reviewFamily;

    if (isSameModel || isSameFamily) {
      const fallbackModel = stage.fallbackModelId?.trim();
      const fallbackProvider = stage.fallbackProvider ?? provider;
      if (
        fallbackModel &&
        fallbackModel.toLowerCase() !== options.codingModelId.trim().toLowerCase() &&
        modelFamily(fallbackProvider, fallbackModel) !== codingFamily
      ) {
        provider = fallbackProvider;
        modelId = fallbackModel;
        baseUrl = DEFAULT_ORCHESTRATION_STAGE_CONFIGS.cross_review.baseUrl;
        heterogeneousSwitched = true;
        heterogeneousReason = `写码模型(${options.codingModelId})与默认审查模型同源，自动切换至异构备选模型 ${fallbackModel}`;
      } else {
        const alternate: { provider: OrchestrationModelProvider; modelId: string } =
          codingFamily === "openai"
            ? { provider: "gemini", modelId: "gemini-2.5-pro" }
            : codingFamily === "gemini"
              ? { provider: "openai", modelId: "gpt-5.4" }
              : { provider: "openai", modelId: "gpt-5.4" };
        provider = alternate.provider;
        modelId = alternate.modelId;
        heterogeneousSwitched = true;
        heterogeneousReason = `写码模型(${options.codingModelId})与审查模型同源，自动切换至异构审查模型 ${alternate.modelId}`;
      }
    }
  }

  return {
    requestedStageKey: stageKey,
    effectiveStageKey: effectiveKey,
    provider,
    baseUrl,
    modelId,
    reasoningEffort,
    temperature: stage.temperature,
    escalated,
    escalatedFromStage: escalated ? stageKey : null,
    escalatedFromModelId: escalated ? initialModelId : null,
    heterogeneousSwitched,
    heterogeneousReason,
  };
}
