import {
  decomposeRequirement,
  enforceDisjointWriteScopeDependencies,
  type DecomposeRequirementResult,
  type DecomposeSubtaskDraft,
} from "@fastflow/ai";
import type {
  OrchestrationConfigSet,
  OrchestrationStageKey,
  ProjectDevRule,
  TaskTargetActorType,
} from "@fastflow/domain";
import { Bot, GitBranch, Lock, Plus, RefreshCw, Trash2, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { TeamMember, WorkspaceProject } from "../types/workspace";

interface DecompositionPreviewModalProps {
  open: boolean;
  initialRequirement: string;
  projects: WorkspaceProject[];
  initialProjectId: string | null;
  projectRules: ProjectDevRule[];
  members: TeamMember[];
  orchestrationConfig: OrchestrationConfigSet;
  onClose: () => void;
  onConfirmDispatch: (payload: {
    projectId: string | null;
    requirement: string;
    subtasks: DecomposeSubtaskDraft[];
  }) => Promise<void>;
}

const STAGE_SLOTS: { id: OrchestrationStageKey; label: string }[] = [
  { id: "core_build", label: "主力工程" },
  { id: "ui_craft", label: "视觉精修" },
  { id: "fast_sprint", label: "轻量冲刺" },
];

export function DecompositionPreviewModal({
  open,
  initialRequirement,
  projects,
  initialProjectId,
  projectRules,
  members,
  orchestrationConfig,
  onClose,
  onConfirmDispatch,
}: DecompositionPreviewModalProps) {
  const [requirement, setRequirement] = useState(initialRequirement);
  const [projectId, setProjectId] = useState<string | null>(initialProjectId ?? projects[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DecomposeRequirementResult | null>(null);
  const [subtasks, setSubtasks] = useState<DecomposeSubtaskDraft[]>([]);

  async function runDecompose(reqText: string, projId: string | null) {
    const trimmed = reqText.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const project = projects.find((p) => p.id === projId) ?? null;
      const res = await decomposeRequirement({
        requirement: trimmed,
        project: project
          ? {
              id: project.id,
              name: project.name,
              repoPath: project.repoPath,
              verifyCommand: project.verifyCommand,
              promptAddendum: project.promptAddendum,
            }
          : null,
        projectRules: projectRules.filter((r) => !project || r.projectId === project.id),
        availableAgents: members
          .filter((m) => m.actorType === "agent")
          .map((m) => ({
            ...m,
            actorType: "agent" as const,
            agent: m.agent ?? null,
          })),
        orchestrationConfig,
      });
      setResult(res);
      setSubtasks(res.subtasks);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const targetProj = initialProjectId ?? projects[0]?.id ?? null;
    setRequirement(initialRequirement);
    setProjectId(targetProj);
    if (initialRequirement.trim()) {
      void runDecompose(initialRequirement, targetProj);
    } else {
      setResult(null);
      setSubtasks([]);
    }
  }, [open, initialRequirement, initialProjectId]);

  if (!open) return null;

  function updateSubtask(index: number, patch: Partial<DecomposeSubtaskDraft>) {
    setSubtasks((prev) => {
      const next = prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
      return enforceDisjointWriteScopeDependencies(next).subtasks;
    });
  }

  function addManualSubtask() {
    setSubtasks((prev) => [
      ...prev,
      {
        tempId: `sub-${prev.length + 1}`,
        title: `补充子任务 #${prev.length + 1}`,
        summary: "",
        stageSlot: "core_build",
        targetActorType: "agent",
        complexityTier: "S",
        riskLevel: "low",
        writeScope: ["apps/web/src/"],
        acceptanceCriteria: "完成并通过门禁校验",
        blockedByTempIds: [],
      },
    ]);
  }

  function removeSubtask(index: number) {
    setSubtasks((prev) => {
      const removed = prev[index];
      const remaining = prev
        .filter((_, idx) => idx !== index)
        .map((item) => ({
          ...item,
          blockedByTempIds: item.blockedByTempIds.filter((dep) => dep !== removed?.tempId),
        }));
      return remaining;
    });
  }

  async function handleConfirm() {
    if (subtasks.length === 0) return;
    setBusy(true);
    try {
      await onConfirmDispatch({
        projectId,
        requirement: requirement.trim() || subtasks[0]?.title || "智能拆单需求",
        subtasks,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ff-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ff-modal ff-decompose-modal"
        role="dialog"
        aria-modal="true"
        aria-label="智能拆单预览确认卡"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ff-modal-head">
          <div className="ff-modal-title-row">
            <GitBranch size={16} strokeWidth={1.6} />
            <h2>智能拆单预览确认卡</h2>
            <span className="ff-tag-pill ff-mono">模型：{orchestrationConfig.stages.triage_decompose.modelId}</span>
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭拆单预览" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-modal-scroll-body">
          <div className="ff-decompose-input-block">
            <div className="ff-chip-wrap">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ff-option-chip ${projectId === p.id ? "is-active" : ""}`}
                  onClick={() => setProjectId(p.id)}
                >
                  <span className="ff-project-dot" style={{ backgroundColor: p.dotColor }} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            <div className="ff-decompose-req-row">
              <textarea
                aria-label="待拆解需求描述"
                className="ff-field-textarea"
                rows={2}
                value={requirement}
                onChange={(event) => setRequirement(event.target.value)}
                placeholder="输入研发需求（如：新增团队审批流，扩展领域模型与服务端 API，开发前端审批抽屉并补充 E2E 测试）…"
              />
              <button
                type="button"
                disabled={busy || !requirement.trim()}
                className="ff-btn-secondary"
                onClick={() => void runDecompose(requirement, projectId)}
              >
                <RefreshCw size={14} strokeWidth={1.5} />
                <span>{busy ? "拆单中…" : "生成拆单方案"}</span>
              </button>
            </div>
          </div>

          {result ? (
            <div className="ff-decompose-banner">
              <span className="ff-tag-pill ff-mono">{result.complexityTier} 级</span>
              <span>{result.summary}</span>
              {result.writeScopeLocksAdded > 0 ? (
                <span className="ff-tag-pill is-warning">
                  <Lock size={12} strokeWidth={1.5} />
                  <span>自动加写范围锁 {result.writeScopeLocksAdded} 处</span>
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="ff-decompose-list">
            {subtasks.map((sub, index) => {
              const stageModel = orchestrationConfig.stages[sub.stageSlot]?.modelId ?? "";
              return (
                <div key={sub.tempId} className="ff-decompose-card" data-subtask-idx={index}>
                  <div className="ff-decompose-card-top">
                    <span className="ff-orch-nav-num ff-mono">#{index + 1}</span>
                    <input
                      aria-label={`子任务 ${index + 1} 标题`}
                      className="ff-field-input"
                      value={sub.title}
                      onChange={(event) => updateSubtask(index, { title: event.target.value })}
                    />
                    <button
                      type="button"
                      className="ff-icon-btn-sm ff-danger-icon"
                      aria-label={`删除子任务 ${index + 1}`}
                      onClick={() => removeSubtask(index)}
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                    </button>
                  </div>

                  <div className="ff-decompose-card-controls">
                    <div className="ff-chip-wrap">
                      {(
                        [
                          { id: "agent", label: "Agent", icon: Bot },
                          { id: "human", label: "真人", icon: User },
                        ] as { id: TaskTargetActorType; label: string; icon: typeof Bot }[]
                      ).map((actor) => {
                        const Icon = actor.icon;
                        const active = sub.targetActorType === actor.id;
                        return (
                          <button
                            key={actor.id}
                            type="button"
                            className={`ff-option-chip ${active ? "is-active" : ""}`}
                            onClick={() => updateSubtask(index, { targetActorType: actor.id })}
                          >
                            <Icon size={12} strokeWidth={1.5} />
                            <span>{actor.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {sub.targetActorType !== "human" ? (
                      <div className="ff-chip-wrap">
                        {STAGE_SLOTS.map((slot) => (
                          <button
                            key={slot.id}
                            type="button"
                            className={`ff-option-chip ${sub.stageSlot === slot.id ? "is-active" : ""}`}
                            onClick={() => updateSubtask(index, { stageSlot: slot.id })}
                          >
                            <span>{slot.label}</span>
                          </button>
                        ))}
                        <span className="ff-mono ff-muted-text">{stageModel}</span>
                      </div>
                    ) : null}
                  </div>

                  <div className="ff-decompose-card-meta">
                    <span className="ff-mono ff-muted-text">
                      写范围：{sub.writeScope.length > 0 ? sub.writeScope.join(", ") : "最小改动"}
                    </span>
                    {sub.blockedByTempIds.length > 0 ? (
                      <span className="ff-tag-pill is-warning ff-mono">
                        依赖{" "}
                        {sub.blockedByTempIds
                          .map((depId) => {
                            const depIdx = subtasks.findIndex((s) => s.tempId === depId);
                            return depIdx >= 0 ? `#${depIdx + 1}` : depId;
                          })
                          .join(", ")}
                      </span>
                    ) : (
                      <span className="ff-muted-text">可立即并行认领</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="ff-modal-foot">
          <div className="ff-modal-foot-left">
            <button type="button" className="ff-btn-secondary" onClick={addManualSubtask}>
              <Plus size={14} strokeWidth={1.5} />
              <span>新增子卡</span>
            </button>
          </div>
          <div className="ff-modal-foot-right">
            <button type="button" className="ff-btn-ghost" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              disabled={busy || subtasks.length === 0}
              className="ff-btn-primary"
              onClick={() => void handleConfirm()}
            >
              确认排入看板 ({subtasks.length} 张)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
