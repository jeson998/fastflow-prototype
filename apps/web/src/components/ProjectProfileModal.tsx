import type { ProjectDevRule, ProjectDispatchPolicy } from "@fastflow/domain";
import { FolderGit2, Plus, Save, ShieldCheck, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { TeamMember, WorkspaceProject } from "../types/workspace";

interface ProjectProfileModalProps {
  open: boolean;
  projects: WorkspaceProject[];
  initialProjectId: string | null;
  members: TeamMember[];
  projectRules: ProjectDevRule[];
  onClose: () => void;
  onSaveProject: (project: WorkspaceProject) => void;
  onAddProjectRule: (projectId: string, content: string) => void;
  onDeleteProjectRule: (ruleId: string) => void;
}

const DISPATCH_POLICIES: { id: ProjectDispatchPolicy; label: string }[] = [
  { id: "any", label: "人机皆可" },
  { id: "agent_preferred", label: "Agent 优先" },
  { id: "assigned_agent", label: "指定 Agent" },
  { id: "human_only", label: "仅真人" },
];

export function ProjectProfileModal({
  open,
  projects,
  initialProjectId,
  members,
  projectRules,
  onClose,
  onSaveProject,
  onAddProjectRule,
  onDeleteProjectRule,
}: ProjectProfileModalProps) {
  const [selectedId, setSelectedId] = useState<string>(initialProjectId ?? projects[0]?.id ?? "");
  const [draft, setDraft] = useState<WorkspaceProject | null>(null);
  const [newRule, setNewRule] = useState("");

  useEffect(() => {
    if (!open) return;
    const pid = initialProjectId ?? projects[0]?.id ?? "";
    setSelectedId(pid);
    const found = projects.find((p) => p.id === pid) ?? projects[0] ?? null;
    setDraft(found ? { ...found } : null);
    setNewRule("");
  }, [open, initialProjectId, projects]);

  if (!open || !draft) return null;

  const agents = members.filter((m) => m.actorType === "agent");
  const rulesForProject = projectRules.filter((r) => r.projectId === draft.id && r.status !== "archived");

  function selectProject(pid: string) {
    setSelectedId(pid);
    const found = projects.find((p) => p.id === pid);
    if (found) setDraft({ ...found });
  }

  function handleSave() {
    if (!draft) return;
    onSaveProject(draft);
    onClose();
  }

  return (
    <div className="ff-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ff-modal ff-project-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-label="项目研发档案"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ff-modal-head">
          <div className="ff-modal-title-row">
            <FolderGit2 size={16} strokeWidth={1.6} />
            <h2>项目研发档案与沉淀规范</h2>
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭项目档案" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-modal-scroll-body">
          <div className="ff-chip-wrap">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`ff-option-chip ${selectedId === p.id ? "is-active" : ""}`}
                onClick={() => selectProject(p.id)}
              >
                <span className="ff-project-dot" style={{ backgroundColor: p.dotColor }} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>

          <div className="ff-orch-grid-2">
            <div className="ff-orch-field">
              <label className="ff-field-label" htmlFor="ff-proj-repo-path">
                本地仓库路径 (repoPath)
              </label>
              <input
                id="ff-proj-repo-path"
                className="ff-field-input ff-mono"
                value={draft.repoPath ?? ""}
                onChange={(e) => setDraft({ ...draft, repoPath: e.target.value })}
                placeholder="D:/code/todo-kanban"
              />
            </div>
            <div className="ff-orch-field">
              <label className="ff-field-label" htmlFor="ff-proj-branch">
                默认主分支
              </label>
              <input
                id="ff-proj-branch"
                className="ff-field-input ff-mono"
                value={draft.defaultBranch ?? "main"}
                onChange={(e) => setDraft({ ...draft, defaultBranch: e.target.value })}
                placeholder="main"
              />
            </div>
          </div>

          <div className="ff-orch-field">
            <label className="ff-field-label" htmlFor="ff-proj-verify">
              确定性验收门禁命令 (verifyCommand)
            </label>
            <input
              id="ff-proj-verify"
              className="ff-field-input ff-mono"
              value={draft.verifyCommand ?? ""}
              onChange={(e) => setDraft({ ...draft, verifyCommand: e.target.value })}
              placeholder="npm run typecheck && npm run test"
            />
          </div>

          <div className="ff-orch-grid-2">
            <div className="ff-orch-field">
              <span className="ff-field-label">默认分单策略</span>
              <div className="ff-chip-wrap">
                {DISPATCH_POLICIES.map((pol) => (
                  <button
                    key={pol.id}
                    type="button"
                    className={`ff-option-chip ${(draft.dispatchPolicy ?? "any") === pol.id ? "is-active" : ""}`}
                    onClick={() => setDraft({ ...draft, dispatchPolicy: pol.id })}
                  >
                    {pol.label}
                  </button>
                ))}
              </div>
              {draft.dispatchPolicy === "assigned_agent" && agents.length > 0 ? (
                <div className="ff-chip-wrap ff-orch-preset-row">
                  {agents.map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      className={`ff-option-chip ${draft.preferredAgentId === ag.id ? "is-active" : ""}`}
                      onClick={() => setDraft({ ...draft, preferredAgentId: ag.id })}
                    >
                      {ag.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="ff-orch-field">
              <span className="ff-field-label">同仓并发写码上限 & 低风险放行</span>
              <div className="ff-orch-inline-controls">
                <div className="ff-stepper">
                  <span className="ff-muted-text">并发</span>
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label="减少并发上限"
                    onClick={() => setDraft({ ...draft, maxConcurrency: Math.max(1, (draft.maxConcurrency ?? 1) - 1) })}
                  >
                    -
                  </button>
                  <span className="ff-mono">{draft.maxConcurrency ?? 1}</span>
                  <button
                    type="button"
                    className="ff-icon-btn-xs"
                    aria-label="增加并发上限"
                    onClick={() => setDraft({ ...draft, maxConcurrency: Math.min(4, (draft.maxConcurrency ?? 1) + 1) })}
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(draft.autoApproveLowRisk)}
                  aria-label="低风险自动放行开关"
                  className={`ff-switch-pill ${draft.autoApproveLowRisk ? "is-on" : ""}`}
                  onClick={() => setDraft({ ...draft, autoApproveLowRisk: !draft.autoApproveLowRisk })}
                >
                  <span>{draft.autoApproveLowRisk ? "低风险自动放行" : "全部需人类复核"}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="ff-orch-field">
            <label className="ff-field-label" htmlFor="ff-proj-addendum">
              项目级额外提示词补充（自动叠加至所有环节的 System Prompt）
            </label>
            <textarea
              id="ff-proj-addendum"
              aria-label="项目级额外提示词补充"
              className="ff-field-textarea"
              rows={3}
              value={draft.promptAddendum ?? ""}
              onChange={(e) => setDraft({ ...draft, promptAddendum: e.target.value })}
              placeholder="如：遵循 Warm Paper 极简风格；严禁触碰账本财务表结构…"
            />
          </div>

          <div className="ff-orch-section">
            <div className="ff-orch-section-title">
              <ShieldCheck size={14} strokeWidth={1.5} />
              <span>已沉淀的项目长期规范 ({rulesForProject.length})</span>
            </div>
            <div className="ff-rule-add-row">
              <input
                aria-label="新增项目长期规范"
                className="ff-field-input"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                placeholder="手动补充一条避坑规范，回车或点击添加…"
              />
              <button
                type="button"
                className="ff-btn-secondary"
                disabled={!newRule.trim()}
                onClick={() => {
                  onAddProjectRule(draft.id, newRule.trim());
                  setNewRule("");
                }}
              >
                <Plus size={14} strokeWidth={1.5} />
                <span>添加</span>
              </button>
            </div>
            {rulesForProject.length === 0 ? (
              <p className="ff-muted-text">暂无沉淀规范；在待复核抽屉打回任务时勾选「沉淀为该项目规范」将自动入池。</p>
            ) : (
              <ul className="ff-rule-list">
                {rulesForProject.map((rule) => (
                  <li key={rule.id} className="ff-rule-item">
                    <span>{rule.content}</span>
                    <button
                      type="button"
                      className="ff-icon-btn-xs ff-danger-icon"
                      aria-label={`删除规范 ${rule.content.slice(0, 12)}`}
                      onClick={() => onDeleteProjectRule(rule.id)}
                    >
                      <Trash2 size={13} strokeWidth={1.5} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="ff-modal-foot">
          <div className="ff-modal-foot-left" />
          <div className="ff-modal-foot-right">
            <button type="button" className="ff-btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="button" className="ff-btn-primary" onClick={handleSave}>
              <Save size={14} strokeWidth={1.5} />
              <span>保存项目档案</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
