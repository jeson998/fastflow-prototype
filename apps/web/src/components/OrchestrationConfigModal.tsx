import {
  MODEL_PRESETS_BY_PROVIDER,
  ORCHESTRATION_STAGE_KEYS,
  PROMPT_TEMPLATE_VARIABLES,
  mergeOrchestrationConfigSet,
  renderStagePrompt,
  resetStageToDefault,
  type OrchestrationConfigSet,
  type OrchestrationModelProvider,
  type OrchestrationStageConfig,
  type OrchestrationStageKey,
  type ProjectDevRule,
  type ReasoningEffort,
} from "@fastflow/domain";
import { Check, Cpu, Eye, PencilLine, RotateCcw, Save, Sliders, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TeamMember, WorkspaceProject } from "../types/workspace";

interface OrchestrationConfigModalProps {
  open: boolean;
  config: OrchestrationConfigSet;
  activeProject: WorkspaceProject | null;
  projectRules: ProjectDevRule[];
  members: TeamMember[];
  readOnly?: boolean;
  onClose: () => void;
  onSave: (next: OrchestrationConfigSet) => void;
}

const PROVIDERS: { id: OrchestrationModelProvider; label: string }[] = [
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Gemini" },
  { id: "openai_compatible", label: "OpenAI 兼容" },
  { id: "ollama", label: "Ollama 本地" },
  { id: "cli_agent", label: "CLI Agent" },
];

const EFFORTS: { id: ReasoningEffort; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

const ESCALATION_TARGETS: { id: OrchestrationStageKey | null; label: string }[] = [
  { id: null, label: "不自动升档" },
  { id: "core_build", label: "升至主力工程" },
  { id: "ui_craft", label: "升至视觉精修" },
  { id: "triage_decompose", label: "升至架构决策" },
];

const STAGE_NUM: Record<OrchestrationStageKey, string> = {
  triage_decompose: "01",
  preflight_handshake: "02",
  core_build: "03",
  ui_craft: "04",
  fast_sprint: "05",
  cross_review: "06",
};

export function OrchestrationConfigModal({
  open,
  config,
  activeProject,
  projectRules,
  members,
  readOnly = false,
  onClose,
  onSave,
}: OrchestrationConfigModalProps) {
  const [draft, setDraft] = useState<OrchestrationConfigSet>(() => mergeOrchestrationConfigSet(config));
  const [selectedKey, setSelectedKey] = useState<OrchestrationStageKey>("triage_decompose");
  const [promptTab, setPromptTab] = useState<"edit" | "preview">("edit");
  const [savedHint, setSavedHint] = useState(false);
  const promptAreaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(mergeOrchestrationConfigSet(config));
      setPromptTab("edit");
      setSavedHint(false);
    }
  }, [open, config]);

  const currentStage = draft.stages[selectedKey];
  const presets = MODEL_PRESETS_BY_PROVIDER[currentStage.provider] ?? [];

  const previewText = useMemo(() => {
    const project = activeProject;
    const rules = projectRules
      .filter((r) => (!project || r.projectId === project.id) && r.status !== "archived")
      .map((r) => `- ${r.content}`)
      .join("\n");
    const agents = members
      .filter((m) => m.actorType === "agent" && m.agent?.isActive !== false)
      .map((m) => `${m.name}(${m.agent?.defaultStageSlot ?? "core_build"})`)
      .join(", ");

    const vars = {
      project_name: project?.name ?? "快流核心",
      repo_path: project?.repoPath ?? "D:/code/todo-kanban",
      verify_command: project?.verifyCommand ?? "npm run typecheck && npm run test",
      parent_goal: "新增审批流与看板实时进度脉冲",
      task_title: "实现后台编排配置弹窗与持久化",
      acceptance_criteria: "6 个环节模型与提示词均可自由编辑并保存生效",
      write_scope: "apps/web/src/components/OrchestrationConfigModal.tsx",
      upstream_handoffs: "- [契约定义] 已新增 OrchestrationStageConfig (commit a0f0115)",
      project_rules: rules || "（暂无历史项目规范）",
      project_prompt_addendum: project?.promptAddendum ?? "",
      available_agents: agents || "全栈Agent(core_build), 前端Agent(ui_craft)",
      clarification_history:
        "[第1轮 · 探路阶段] 全栈Agent提问: 是否保留旧库兼容? -> 人类拍板回复(林致远): 保留平滑升级\n[最新挂起检查点] 分支=feat/v031-thread | 阶段=2(编码实现)",
      rejection_history: "[第1版交付] 完成初版实现 -> 人类打回(林致远): 补齐 940x640 视口 E2E 断言",
      git_diff: "4 files changed, +240 -12",
    };

    const sys = renderStagePrompt(currentStage.systemPromptTemplate, vars, project?.promptAddendum);
    const brief = renderStagePrompt(currentStage.taskBriefTemplate, vars);
    return `${sys}\n\n--- 任务简报 ---\n${brief}`;
  }, [activeProject, projectRules, members, currentStage]);

  if (!open) return null;

  function patchStage(patch: Partial<OrchestrationStageConfig>, bumpTemplateVersion = false) {
    if (readOnly) return;
    const now = new Date().toISOString();
    setDraft((prev) => {
      const target = prev.stages[selectedKey];
      return {
        ...prev,
        updatedAt: now,
        stages: {
          ...prev.stages,
          [selectedKey]: {
            ...target,
            ...patch,
            templateVersion: bumpTemplateVersion ? target.templateVersion + 1 : target.templateVersion,
            updatedAt: now,
          },
        },
      };
    });
  }

  function insertVariable(token: string) {
    if (readOnly) return;
    setPromptTab("edit");
    const el = promptAreaRef.current;
    const prev = currentStage.systemPromptTemplate;
    if (el && typeof el.selectionStart === "number") {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const nextText = `${prev.slice(0, start)}${token}${prev.slice(end)}`;
      patchStage({ systemPromptTemplate: nextText }, true);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    } else {
      patchStage({ systemPromptTemplate: `${prev}${prev.endsWith("\n") ? "" : " "}${token}` }, true);
    }
  }

  function handleResetStage() {
    if (readOnly) return;
    const now = new Date().toISOString();
    setDraft((prev) => ({
      ...prev,
      updatedAt: now,
      stages: {
        ...prev.stages,
        [selectedKey]: resetStageToDefault(selectedKey, now),
      },
    }));
  }

  function handleSaveAll() {
    if (readOnly) return;
    const now = new Date().toISOString();
    const next: OrchestrationConfigSet = {
      ...draft,
      version: draft.version + 1,
      updatedAt: now,
    };
    onSave(next);
    setSavedHint(true);
    setTimeout(() => onClose(), 180);
  }

  return (
    <div className="ff-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ff-modal ff-orch-modal"
        role="dialog"
        aria-modal="true"
        aria-label="编排配置工作台"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ff-modal-head">
          <div className="ff-modal-title-row">
            <Sliders size={16} strokeWidth={1.6} />
            <h2>智能编排配置 · 模型与细节提示词</h2>
            {readOnly ? <span className="ff-tag-pill">只读（仅管理员可编辑）</span> : null}
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭编排配置" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-orch-body">
          <aside className="ff-orch-nav" aria-label="编排环节列表">
            {ORCHESTRATION_STAGE_KEYS.map((key) => {
              const stage = draft.stages[key];
              const active = key === selectedKey;
              return (
                <button
                  key={key}
                  type="button"
                  data-stage-nav={key}
                  className={`ff-orch-nav-item ${active ? "is-active" : ""}`}
                  aria-current={active ? "step" : undefined}
                  onClick={() => setSelectedKey(key)}
                >
                  <div className="ff-orch-nav-top">
                    <span className="ff-orch-nav-num ff-mono">{STAGE_NUM[key]}</span>
                    <span className="ff-orch-nav-title">{stage.label}</span>
                  </div>
                  <div className="ff-orch-nav-meta">
                    <span>{stage.tierLabel}</span>
                    <span className="ff-mono">{stage.modelId}</span>
                  </div>
                </button>
              );
            })}
          </aside>

          <div className="ff-orch-editor">
            <div className="ff-orch-stage-head">
              <div>
                <div className="ff-orch-stage-name">{currentStage.label}</div>
                <p className="ff-orch-stage-desc">{currentStage.description}</p>
              </div>
              <span className="ff-tag-pill ff-mono">模板 v{currentStage.templateVersion}</span>
            </div>

            <section className="ff-orch-section" aria-label="本环节模型配置">
              <div className="ff-orch-section-title">
                <Cpu size={14} strokeWidth={1.5} />
                <span>模型路由与参数</span>
              </div>

              <div className="ff-orch-field">
                <span className="ff-field-label">Provider</span>
                <div className="ff-chip-wrap">
                  {PROVIDERS.map((prov) => (
                    <button
                      key={prov.id}
                      type="button"
                      disabled={readOnly}
                      className={`ff-option-chip ${currentStage.provider === prov.id ? "is-active" : ""}`}
                      onClick={() =>
                        patchStage({
                          provider: prov.id,
                          modelId: MODEL_PRESETS_BY_PROVIDER[prov.id][0] ?? currentStage.modelId,
                        })
                      }
                    >
                      {prov.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ff-orch-grid-2">
                <div className="ff-orch-field">
                  <label className="ff-field-label" htmlFor="ff-orch-model-id">
                    Model ID（自由输入或点选预设）
                  </label>
                  <input
                    id="ff-orch-model-id"
                    aria-label="环节模型 ID"
                    disabled={readOnly}
                    className="ff-field-input ff-mono"
                    value={currentStage.modelId}
                    onChange={(event) => patchStage({ modelId: event.target.value })}
                    placeholder="如 claude-sonnet-4-6 / gpt-5.4"
                  />
                  <div className="ff-chip-wrap ff-orch-preset-row">
                    {presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={readOnly}
                        className={`ff-option-chip ff-mono ${currentStage.modelId === preset ? "is-active" : ""}`}
                        onClick={() => patchStage({ modelId: preset })}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ff-orch-field">
                  <span className="ff-field-label">推理强度 & 最大自动重试</span>
                  <div className="ff-orch-inline-controls">
                    <div className="ff-chip-wrap">
                      {EFFORTS.map((eff) => (
                        <button
                          key={eff.id}
                          type="button"
                          disabled={readOnly}
                          className={`ff-option-chip ff-mono ${currentStage.reasoningEffort === eff.id ? "is-active" : ""}`}
                          onClick={() => patchStage({ reasoningEffort: eff.id })}
                        >
                          {eff.label}
                        </button>
                      ))}
                    </div>
                    <div className="ff-stepper">
                      <span className="ff-muted-text">熔断轮次</span>
                      <button
                        type="button"
                        disabled={readOnly || currentStage.maxAutoRetries <= 1}
                        className="ff-icon-btn-xs"
                        aria-label="减少重试上限"
                        onClick={() => patchStage({ maxAutoRetries: Math.max(1, currentStage.maxAutoRetries - 1) })}
                      >
                        -
                      </button>
                      <span className="ff-mono">{currentStage.maxAutoRetries}</span>
                      <button
                        type="button"
                        disabled={readOnly || currentStage.maxAutoRetries >= 6}
                        className="ff-icon-btn-xs"
                        aria-label="增加重试上限"
                        onClick={() => patchStage({ maxAutoRetries: Math.min(6, currentStage.maxAutoRetries + 1) })}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="ff-orch-grid-2">
                <div className="ff-orch-field">
                  <label className="ff-field-label" htmlFor="ff-orch-base-url">
                    Base URL
                  </label>
                  <input
                    id="ff-orch-base-url"
                    aria-label="模型接口 Base URL"
                    disabled={readOnly}
                    className="ff-field-input ff-mono"
                    value={currentStage.baseUrl}
                    onChange={(event) => patchStage({ baseUrl: event.target.value })}
                    placeholder="https://api.openai.com/v1"
                  />
                </div>
                <div className="ff-orch-field">
                  <label className="ff-field-label" htmlFor="ff-orch-api-key">
                    API Key（仅本地/服务端安全保存，永不下发给 Agent）
                  </label>
                  <input
                    id="ff-orch-api-key"
                    aria-label="模型 API Key"
                    type="password"
                    disabled={readOnly}
                    className="ff-field-input ff-mono"
                    value={currentStage.apiKey}
                    onChange={(event) => patchStage({ apiKey: event.target.value })}
                    placeholder="留空则使用本地规则或 CLI 自身凭证"
                  />
                </div>
              </div>

              {selectedKey === "cross_review" ? (
                <div className="ff-orch-policy-box">
                  <div className="ff-pref-row">
                    <span className="ff-field-label">强制与写码模型异构校验（严禁同源模型自审）</span>
                    <button
                      type="button"
                      role="switch"
                      disabled={readOnly}
                      aria-checked={currentStage.enforceHeterogeneous}
                      aria-label="强制异构审查开关"
                      className={`ff-switch-pill ${currentStage.enforceHeterogeneous ? "is-on" : ""}`}
                      onClick={() => patchStage({ enforceHeterogeneous: !currentStage.enforceHeterogeneous })}
                    >
                      <span>{currentStage.enforceHeterogeneous ? "已强制开启" : "已关闭"}</span>
                    </button>
                  </div>
                  <div className="ff-orch-grid-2">
                    <div className="ff-orch-field">
                      <span className="ff-field-label">冲突时备选异构 Provider</span>
                      <div className="ff-chip-wrap">
                        {(["gemini", "openai", "anthropic"] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            disabled={readOnly}
                            className={`ff-option-chip ${currentStage.fallbackProvider === p ? "is-active" : ""}`}
                            onClick={() => patchStage({ fallbackProvider: p })}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="ff-orch-field">
                      <label className="ff-field-label" htmlFor="ff-orch-fallback-model">
                        备选异构 Model ID
                      </label>
                      <input
                        id="ff-orch-fallback-model"
                        aria-label="备选异构模型 ID"
                        disabled={readOnly}
                        className="ff-field-input ff-mono"
                        value={currentStage.fallbackModelId ?? ""}
                        onChange={(event) => patchStage({ fallbackModelId: event.target.value })}
                        placeholder="gemini-2.5-pro"
                      />
                    </div>
                  </div>
                </div>
              ) : selectedKey !== "triage_decompose" ? (
                <div className="ff-orch-field">
                  <span className="ff-field-label">失败/打回后自动升档策略</span>
                  <div className="ff-chip-wrap">
                    {ESCALATION_TARGETS.filter((t) => t.id !== selectedKey).map((target) => (
                      <button
                        key={String(target.id)}
                        type="button"
                        disabled={readOnly}
                        className={`ff-option-chip ${currentStage.escalateToStage === target.id ? "is-active" : ""}`}
                        onClick={() => patchStage({ escalateToStage: target.id })}
                      >
                        {target.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="ff-orch-section" aria-label="本环节细节提示词配置">
              <div className="ff-orch-section-head">
                <div className="ff-orch-section-title">
                  <PencilLine size={14} strokeWidth={1.5} />
                  <span>系统与细节提示词模板</span>
                </div>
                <div className="ff-segmented" role="tablist" aria-label="提示词编辑与预览切换">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={promptTab === "edit"}
                    className={`ff-seg-btn ${promptTab === "edit" ? "is-active" : ""}`}
                    onClick={() => setPromptTab("edit")}
                  >
                    编辑模板
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={promptTab === "preview"}
                    className={`ff-seg-btn ${promptTab === "preview" ? "is-active" : ""}`}
                    onClick={() => setPromptTab("preview")}
                  >
                    <Eye size={12} strokeWidth={1.5} />
                    <span>渲染预览</span>
                  </button>
                </div>
              </div>

              {promptTab === "edit" ? (
                <>
                  <div className="ff-var-chips" aria-label="点击插入提示词变量">
                    {PROMPT_TEMPLATE_VARIABLES.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        disabled={readOnly}
                        className="ff-var-chip ff-mono"
                        title={`${v.label}（示例：${v.example}）`}
                        onClick={() => insertVariable(v.token)}
                      >
                        {v.token}
                      </button>
                    ))}
                  </div>
                  <textarea
                    ref={promptAreaRef}
                    aria-label="系统提示词模板"
                    disabled={readOnly}
                    className="ff-prompt-textarea ff-mono"
                    rows={7}
                    value={currentStage.systemPromptTemplate}
                    onChange={(event) => patchStage({ systemPromptTemplate: event.target.value }, true)}
                  />
                  <div className="ff-orch-field">
                    <label className="ff-field-label" htmlFor="ff-orch-brief-tpl">
                      任务简报补充模板（Task Brief Template）
                    </label>
                    <textarea
                      id="ff-orch-brief-tpl"
                      aria-label="任务简报模板"
                      disabled={readOnly}
                      className="ff-prompt-textarea is-compact ff-mono"
                      rows={3}
                      value={currentStage.taskBriefTemplate}
                      onChange={(event) => patchStage({ taskBriefTemplate: event.target.value }, true)}
                    />
                  </div>
                </>
              ) : (
                <pre className="ff-prompt-preview ff-mono" aria-label="提示词渲染预览结果">
                  {previewText}
                </pre>
              )}
            </section>
          </div>
        </div>

        <div className="ff-modal-foot">
          <div className="ff-modal-foot-left">
            <button type="button" disabled={readOnly} className="ff-btn-secondary" onClick={handleResetStage}>
              <RotateCcw size={14} strokeWidth={1.5} />
              <span>恢复本环节出厂默认</span>
            </button>
          </div>
          <div className="ff-modal-foot-right">
            <button type="button" className="ff-btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="button" disabled={readOnly} className="ff-btn-primary" onClick={handleSaveAll}>
              {savedHint ? <Check size={14} strokeWidth={1.7} /> : <Save size={14} strokeWidth={1.5} />}
              <span>{savedHint ? "已保存" : "保存全部配置"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
