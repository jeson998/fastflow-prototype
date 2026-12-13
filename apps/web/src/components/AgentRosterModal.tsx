import type { AgentTokenMetadata, OrchestrationStageKey } from "@fastflow/domain";
import { Bot, Check, Copy, KeyRound, Plus, ShieldAlert, Trash2, User, X } from "lucide-react";
import { useState } from "react";
import type { AgentServerInfo } from "../bridge/tauri";
import type { TeamMember } from "../types/workspace";

interface AgentRosterModalProps {
  open: boolean;
  members: TeamMember[];
  agentTokens: AgentTokenMetadata[];
  loopbackInfo: AgentServerInfo | null;
  apiUrl: string;
  defaultRepoPath?: string | null;
  onClose: () => void;
  onAddAgent: (agent: TeamMember) => void;
  onToggleAgentActive: (memberId: string) => void;
  onCreateToken: (agent: TeamMember) => Promise<{ token: string; meta: AgentTokenMetadata } | null>;
  onRevokeToken: (tokenId: string) => Promise<void>;
}

const DEFAULT_SLOTS: { id: OrchestrationStageKey; label: string }[] = [
  { id: "core_build", label: "主力工程" },
  { id: "ui_craft", label: "视觉精修" },
  { id: "fast_sprint", label: "轻量冲刺" },
  { id: "cross_review", label: "异构审查" },
];

export function AgentRosterModal({
  open,
  members,
  agentTokens,
  loopbackInfo,
  apiUrl,
  defaultRepoPath,
  onClose,
  onAddAgent,
  onToggleAgentActive,
  onCreateToken,
  onRevokeToken,
}: AgentRosterModalProps) {
  const [name, setName] = useState("");
  const [skills, setSkills] = useState("typescript, react");
  const [slot, setSlot] = useState<OrchestrationStageKey>("core_build");
  const [revealedToken, setRevealedToken] = useState<{ agentName: string; token: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [connectTab, setConnectTab] = useState<"mcp" | "cli">("mcp");

  if (!open) return null;

  const endpoint = loopbackInfo?.running && loopbackInfo.baseUrl ? loopbackInfo.baseUrl : apiUrl;
  const humans = members.filter((m) => m.actorType !== "agent");
  const agents = members.filter((m) => m.actorType === "agent");

  function copyText(id: string, text: string) {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  }

  function handleCreateAgent() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onAddAgent({
      id: `ag-${Date.now().toString(36)}`,
      name: trimmed,
      short: trimmed.slice(0, 1),
      role: `${DEFAULT_SLOTS.find((s) => s.id === slot)?.label ?? "工程"} Agent`,
      dotColor: "#3D5A80",
      actorType: "agent",
      agent: {
        capabilities: skills
          .split(/[,，\s]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        defaultStageSlot: slot,
        isActive: true,
        runtimeHint: "orca",
      },
    });
    setName("");
  }

  async function handleGenerateToken(agent: TeamMember) {
    const res = await onCreateToken(agent);
    if (res) {
      setRevealedToken({ agentName: agent.name, token: res.token });
    }
  }

  const tokenPlaceholder = revealedToken?.token ?? "ff_ag_<YOUR_TOKEN>";
  const normalizedRepo = (defaultRepoPath?.trim() || "D:/code/todo-kanban").replace(/\\/g, "/").replace(/\/+$/, "");
  const mcpScriptPath = `${normalizedRepo}/scripts/fastflow-mcp.mjs`;
  const cliSnippet = `node scripts/fastflow-agent.mjs poll --url ${endpoint} --token ${tokenPlaceholder}`;
  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        fastflow: {
          command: "node",
          args: [mcpScriptPath],
          env: {
            FASTFLOW_API_URL: endpoint,
            FASTFLOW_AGENT_TOKEN: tokenPlaceholder,
          },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="ff-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ff-modal ff-agent-roster-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Agent 接入与名册管理"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ff-modal-head">
          <div className="ff-modal-title-row">
            <Bot size={16} strokeWidth={1.6} />
            <h2>人机名册与 Agent 接入中心</h2>
            <span className="ff-tag-pill ff-mono">
              {loopbackInfo?.running ? `本地回环 ${loopbackInfo.bindAddr}` : `端点 ${endpoint}`}
            </span>
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭 Agent 名册" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-modal-scroll-body">
          <div className="ff-isolation-note">
            <ShieldAlert size={14} strokeWidth={1.5} />
            <span>
              四重财务隔离已生效：ff_ag_ 凭证仅可访问 /agent/v1/* 研发协议，严禁访问账本、票据、预算与 LLM API Key
              明文。
            </span>
          </div>

          {revealedToken ? (
            <div className="ff-token-reveal-box" role="status">
              <div className="ff-token-reveal-head">
                <span>为「{revealedToken.agentName}」生成的一次性 Agent Token（仅显示一次）：</span>
                <button
                  type="button"
                  className="ff-btn-secondary ff-btn-xs"
                  onClick={() => copyText("tok", revealedToken.token)}
                >
                  {copiedId === "tok" ? <Check size={12} strokeWidth={1.6} /> : <Copy size={12} strokeWidth={1.5} />}
                  <span>{copiedId === "tok" ? "已复制" : "复制 Token"}</span>
                </button>
              </div>
              <code className="ff-mono ff-token-code">{revealedToken.token}</code>
            </div>
          ) : null}

          <section className="ff-orch-section">
            <div className="ff-orch-section-title">
              <Bot size={14} strokeWidth={1.5} />
              <span>VibeCoding Agent 席位 ({agents.length})</span>
            </div>

            <div className="ff-roster-list">
              {agents.map((ag) => {
                const active = ag.agent?.isActive !== false;
                return (
                  <div key={ag.id} className="ff-roster-row">
                    <div className="ff-roster-left">
                      <span className="ff-mini-dot-avatar is-agent">{ag.short}</span>
                      <div>
                        <div className="ff-roster-name">
                          <span>{ag.name}</span>
                          <span className="ff-tag-pill ff-mono">{ag.agent?.defaultStageSlot ?? "core_build"}</span>
                        </div>
                        <div className="ff-muted-text">{(ag.agent?.capabilities ?? []).join(" · ") || ag.role}</div>
                      </div>
                    </div>
                    <div className="ff-roster-actions">
                      <button
                        type="button"
                        className="ff-btn-secondary ff-btn-xs"
                        onClick={() => void handleGenerateToken(ag)}
                      >
                        <KeyRound size={12} strokeWidth={1.5} />
                        <span>签发 Token</span>
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={active}
                        aria-label={`启停 ${ag.name}`}
                        className={`ff-switch-pill ${active ? "is-on" : ""}`}
                        onClick={() => onToggleAgentActive(ag.id)}
                      >
                        <span>{active ? "在线" : "暂停"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="ff-roster-add-box">
              <div className="ff-orch-grid-2">
                <input
                  aria-label="新增 Agent 名称"
                  className="ff-field-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="新 Agent 名称（如 审查Agent / 测试Agent）"
                />
                <input
                  aria-label="Agent 专长标签"
                  className="ff-field-input"
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="专长标签，逗号分隔"
                />
              </div>
              <div className="ff-roster-add-foot">
                <div className="ff-chip-wrap">
                  {DEFAULT_SLOTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`ff-option-chip ${slot === s.id ? "is-active" : ""}`}
                      onClick={() => setSlot(s.id)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button type="button" className="ff-btn-secondary" disabled={!name.trim()} onClick={handleCreateAgent}>
                  <Plus size={14} strokeWidth={1.5} />
                  <span>添加 Agent</span>
                </button>
              </div>
            </div>
          </section>

          <section className="ff-orch-section">
            <div className="ff-orch-section-head">
              <div className="ff-segmented" role="tablist" aria-label="Agent 接入方式切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={connectTab === "mcp"}
                  className={`ff-seg-btn ${connectTab === "mcp" ? "is-active" : ""}`}
                  onClick={() => setConnectTab("mcp")}
                >
                  MCP 直连配置
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={connectTab === "cli"}
                  className={`ff-seg-btn ${connectTab === "cli" ? "is-active" : ""}`}
                  onClick={() => setConnectTab("cli")}
                >
                  CLI 巡检命令
                </button>
              </div>
              <div className="ff-connect-actions">
                <button
                  type="button"
                  className="ff-btn-secondary ff-btn-xs"
                  onClick={() => copyText("cli", cliSnippet)}
                >
                  {copiedId === "cli" ? <Check size={12} strokeWidth={1.6} /> : <Copy size={12} strokeWidth={1.5} />}
                  <span>{copiedId === "cli" ? "已复制 CLI" : "复制 CLI 命令"}</span>
                </button>
                <button
                  type="button"
                  className="ff-btn-primary ff-btn-xs"
                  onClick={() => copyText("mcp", mcpConfigJson)}
                >
                  {copiedId === "mcp" ? <Check size={12} strokeWidth={1.6} /> : <Copy size={12} strokeWidth={1.5} />}
                  <span>{copiedId === "mcp" ? "已复制 MCP 配置" : "复制 MCP 配置 JSON"}</span>
                </button>
              </div>
            </div>
            <pre
              className="ff-cli-snippet ff-mono"
              aria-label={connectTab === "mcp" ? "MCP 配置 JSON" : "CLI 接入命令"}
            >
              {connectTab === "mcp" ? mcpConfigJson : cliSnippet}
            </pre>
          </section>

          {agentTokens.length > 0 ? (
            <section className="ff-orch-section">
              <span className="ff-field-label">已签发凭证 ({agentTokens.filter((t) => !t.revokedAt).length} 有效)</span>
              <ul className="ff-rule-list">
                {agentTokens.map((tok) => (
                  <li key={tok.id} className="ff-rule-item">
                    <span className="ff-mono">
                      {tok.label} · {tok.tokenPrefix} {tok.revokedAt ? "（已吊销）" : ""}
                    </span>
                    {!tok.revokedAt ? (
                      <button
                        type="button"
                        className="ff-icon-btn-xs ff-danger-icon"
                        aria-label={`吊销 ${tok.label} 凭证`}
                        onClick={() => void onRevokeToken(tok.id)}
                      >
                        <Trash2 size={13} strokeWidth={1.5} />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="ff-orch-section">
            <div className="ff-orch-section-title">
              <User size={14} strokeWidth={1.5} />
              <span>真人员工 ({humans.length})</span>
            </div>
            <div className="ff-chip-wrap">
              {humans.map((h) => (
                <span key={h.id} className="ff-tag-pill">
                  {h.name} · {h.role}
                </span>
              ))}
            </div>
          </section>
        </div>

        <div className="ff-modal-foot">
          <div className="ff-modal-foot-left" />
          <div className="ff-modal-foot-right">
            <button type="button" className="ff-btn-primary" onClick={onClose}>
              完成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
