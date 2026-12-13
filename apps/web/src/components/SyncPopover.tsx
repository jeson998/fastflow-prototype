import { AI_PROVIDER_PRESETS, type AiEnhancementConfig } from "@fastflow/ai";
import type { WorkspaceFinanceRole } from "@fastflow/domain";
import type { AuthSession, WorkspaceSummary } from "@fastflow/sync";
import type { ThemeMode } from "@fastflow/ui";
import {
  Bot,
  Cloud,
  Cpu,
  Download,
  EyeOff,
  Link2,
  LogOut,
  Maximize2,
  Moon,
  PictureInPicture2,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Sun,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import type { FormEvent, RefObject } from "react";
import type { SyncIndicatorState } from "../bridge/tauri";
import type { HostMode } from "../types/workspace";

interface SyncPopoverProps {
  open: boolean;
  theme: ThemeMode;
  hostMode: HostMode;
  isNativePanel?: boolean;
  autoHideOnBlur?: boolean;
  activeRole: WorkspaceFinanceRole;
  isServerRoleLocked: boolean;
  aiConfig: AiEnhancementConfig;
  session: AuthSession | null;
  syncState: SyncIndicatorState;
  syncStatus: string;
  storageBackend: "sqlite" | "indexeddb";
  apiUrl: string;
  connectionCheckStatus: string;
  connectionChecking: boolean;
  workspaces: WorkspaceSummary[];
  inviteEmail: string;
  inviteStatus: string;
  authEmail: string;
  authPassword: string;
  displayName: string;
  authBusy: boolean;
  authError: string;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onToggleTheme: () => void;
  onToggleHost: () => void;
  onToggleAutoHideOnBlur?: (next: boolean) => void;
  onRoleChange: (role: WorkspaceFinanceRole) => void;
  onAiConfigChange: (next: AiEnhancementConfig) => void;
  onApiUrlChange: (value: string) => void;
  onTestConnection: () => void;
  onSwitchWorkspace: (workspaceId: string) => void;
  onInviteEmailChange: (value: string) => void;
  onInviteMember: (event: FormEvent<HTMLFormElement>) => void;
  onAuthEmailChange: (value: string) => void;
  onAuthPasswordChange: (value: string) => void;
  onDisplayNameChange: (value: string) => void;
  onAuthenticate: (event: FormEvent<HTMLFormElement>, action: "login" | "register") => void;
  onSyncNow: () => void;
  onLogout: () => void;
  onExport: () => void;
  onImport: (file: File | undefined) => void;
  onResetDemo: () => void;
  onBeforeFileDialog?: () => void;
  onAfterFileDialog?: () => void;
  onOpenOrchestration?: () => void;
  onOpenAgentRoster?: () => void;
  loopbackBindAddr?: string;
}

export function SyncPopover({
  open,
  theme,
  hostMode,
  isNativePanel = false,
  autoHideOnBlur = false,
  activeRole,
  isServerRoleLocked,
  aiConfig,
  session,
  syncState,
  syncStatus,
  storageBackend,
  apiUrl,
  connectionCheckStatus,
  connectionChecking,
  workspaces,
  inviteEmail,
  inviteStatus,
  authEmail,
  authPassword,
  displayName,
  authBusy,
  authError,
  fileInputRef,
  onClose,
  onToggleTheme,
  onToggleHost,
  onToggleAutoHideOnBlur,
  onRoleChange,
  onAiConfigChange,
  onApiUrlChange,
  onTestConnection,
  onSwitchWorkspace,
  onInviteEmailChange,
  onInviteMember,
  onAuthEmailChange,
  onAuthPasswordChange,
  onDisplayNameChange,
  onAuthenticate,
  onSyncNow,
  onLogout,
  onExport,
  onImport,
  onResetDemo,
  onBeforeFileDialog,
  onAfterFileDialog,
  onOpenOrchestration,
  onOpenAgentRoster,
  loopbackBindAddr,
}: SyncPopoverProps) {
  if (!open) return null;

  return (
    <div className="ff-popover-anchor" role="dialog" aria-label="云同步与数据管理">
      <div className="ff-sync-popover">
        <div className="ff-popover-head">
          <div className="ff-popover-title-row">
            <Cloud size={16} strokeWidth={1.5} />
            <h2>快流设置 · v0.3.0</h2>
          </div>
          <button type="button" className="ff-icon-btn-sm" onClick={onClose} aria-label="关闭同步面板">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-popover-section ff-quick-prefs">
          <div className="ff-pref-row">
            <span className="ff-pref-label">外观主题</span>
            <button
              type="button"
              className="ff-btn-secondary ff-pref-btn"
              onClick={onToggleTheme}
              aria-label="切换双主题"
            >
              {theme === "light" ? <Moon size={14} strokeWidth={1.5} /> : <Sun size={14} strokeWidth={1.5} />}
              <span>{theme === "light" ? "暖纸浅色" : "石墨深色"}</span>
            </button>
          </div>

          {!isNativePanel ? (
            <div className="ff-pref-row">
              <span className="ff-pref-label">窗口形态</span>
              <button
                type="button"
                className="ff-btn-secondary ff-pref-btn"
                onClick={onToggleHost}
                aria-label="切换宿主形态"
              >
                {hostMode === "desktop-panel" ? (
                  <Maximize2 size={14} strokeWidth={1.5} />
                ) : (
                  <PictureInPicture2 size={14} strokeWidth={1.5} />
                )}
                <span>{hostMode === "desktop-panel" ? "桌面浮窗态" : "Web 全屏态"}</span>
              </button>
            </div>
          ) : (
            <div className="ff-pref-row">
              <span className="ff-pref-label">
                <EyeOff size={13} strokeWidth={1.5} />
                <span>失焦自动收起主面板</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoHideOnBlur}
                aria-label="失焦自动收起面板开关"
                className={`ff-switch-pill ${autoHideOnBlur ? "is-on" : ""}`}
                onClick={() => onToggleAutoHideOnBlur?.(!autoHideOnBlur)}
              >
                <span>{autoHideOnBlur ? "已开启" : "默认关闭"}</span>
              </button>
            </div>
          )}

          <div className="ff-pref-row">
            <span className="ff-pref-label">
              <Shield size={13} strokeWidth={1.5} />
              <span>账本权限视角</span>
            </span>
            <div className="ff-role-pills" role="group" aria-label="切换财务权限角色">
              {(
                [
                  { id: "owner", label: "Owner" },
                  { id: "member", label: "Member" },
                  { id: "viewer", label: "Viewer" },
                ] as const
              ).map((roleOption) => (
                <button
                  key={roleOption.id}
                  type="button"
                  disabled={isServerRoleLocked}
                  className={`ff-role-pill ${activeRole === roleOption.id ? "is-active" : ""}`}
                  onClick={() => onRoleChange(roleOption.id)}
                >
                  {roleOption.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ff-pref-row">
            <span className="ff-pref-label">
              <Sliders size={13} strokeWidth={1.5} />
              <span>智能编排中台（模型与提示词）</span>
            </span>
            <button
              type="button"
              className="ff-btn-secondary ff-pref-btn"
              onClick={() => {
                onClose();
                onOpenOrchestration?.();
              }}
            >
              <span>配置</span>
            </button>
          </div>

          <div className="ff-pref-row">
            <span className="ff-pref-label">
              <Bot size={13} strokeWidth={1.5} />
              <span>Agent 名册与接入</span>
            </span>
            <button
              type="button"
              className="ff-btn-secondary ff-pref-btn"
              onClick={() => {
                onClose();
                onOpenAgentRoster?.();
              }}
            >
              <span className="ff-mono">{loopbackBindAddr ? `:${loopbackBindAddr.split(":").pop()}` : "管理"}</span>
            </button>
          </div>

          <div className="ff-ai-pref-box">
            <div className="ff-pref-row">
              <span className="ff-pref-label">
                <Cpu size={13} strokeWidth={1.5} />
                <span>AI 识图与口语增强（可选）</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={aiConfig.enabled}
                aria-label="AI 识图增强开关"
                className={`ff-switch-pill ${aiConfig.enabled ? "is-on" : ""}`}
                onClick={() => onAiConfigChange({ ...aiConfig, enabled: !aiConfig.enabled })}
              >
                <span>{aiConfig.enabled ? "已开启" : "默认关闭"}</span>
              </button>
            </div>
            <p className="ff-ai-pref-desc">
              关闭时使用 0ms 本地离线快判引擎；开启后支持发票/账单截图自动识图填单与复杂口语推理。
            </p>

            {aiConfig.enabled ? (
              <div className="ff-ai-config-panel">
                <div className="ff-segmented" role="group" aria-label="AI 调用模式">
                  <button
                    type="button"
                    className={`ff-seg-btn ${aiConfig.mode === "direct-byok" ? "is-active" : ""}`}
                    onClick={() => onAiConfigChange({ ...aiConfig, mode: "direct-byok" })}
                  >
                    本地直连 BYOK
                  </button>
                  <button
                    type="button"
                    className={`ff-seg-btn ${aiConfig.mode === "server-proxy" ? "is-active" : ""}`}
                    onClick={() => onAiConfigChange({ ...aiConfig, mode: "server-proxy" })}
                  >
                    服务端代理
                  </button>
                </div>

                {aiConfig.mode === "direct-byok" ? (
                  <>
                    <div className="ff-chip-wrap">
                      {AI_PROVIDER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`ff-option-chip ${aiConfig.preset === preset.id ? "is-active" : ""}`}
                          onClick={() =>
                            onAiConfigChange({
                              ...aiConfig,
                              preset: preset.id,
                              baseUrl: preset.baseUrl,
                              model: preset.model,
                            })
                          }
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <input
                      className="ff-field-input ff-mono"
                      aria-label="AI 模型接口地址"
                      value={aiConfig.baseUrl}
                      onChange={(event) => onAiConfigChange({ ...aiConfig, baseUrl: event.target.value })}
                      placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
                    />
                    <div className="ff-quick-bill-grid-2">
                      <input
                        className="ff-field-input ff-mono"
                        aria-label="AI 模型名称"
                        value={aiConfig.model}
                        onChange={(event) => onAiConfigChange({ ...aiConfig, model: event.target.value })}
                        placeholder="qwen-vl-max-latest"
                      />
                      <input
                        className="ff-field-input ff-mono"
                        type="password"
                        aria-label="AI API Key"
                        value={aiConfig.apiKey}
                        onChange={(event) => onAiConfigChange({ ...aiConfig, apiKey: event.target.value })}
                        placeholder="API Key（Ollama 可留空）"
                      />
                    </div>
                  </>
                ) : (
                  <span className="ff-sync-sub">
                    将通过上方同步服务地址的 POST /ai/parse-ledger 代理调用团队共享视觉模型。
                  </span>
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="ff-popover-divider" />

        <div className="ff-sync-summary" data-sync={syncState}>
          <div className="ff-sync-summary-head">
            <span className="ff-sync-user">{session ? session.user.displayName : "本地工作区（未登录）"}</span>
            <span className="ff-sync-badge ff-mono">{storageBackend === "sqlite" ? "SQLite" : "IndexedDB"}</span>
          </div>
          <span className="ff-sync-sub">{syncStatus}</span>
        </div>

        <div className="ff-popover-section">
          <span className="ff-popover-section-label">同步服务地址</span>
          <div className="ff-sync-endpoint-row">
            <input
              className="ff-field-input ff-mono"
              aria-label="同步服务地址"
              type="url"
              value={apiUrl}
              onChange={(event) => onApiUrlChange(event.target.value)}
              placeholder="http://127.0.0.1:8787"
            />
            <button
              type="button"
              className="ff-btn-secondary ff-sync-test-btn"
              disabled={connectionChecking}
              onClick={onTestConnection}
            >
              <Link2 size={14} strokeWidth={1.5} />
              <span>{connectionChecking ? "检测中" : "测试连接"}</span>
            </button>
          </div>
          {connectionCheckStatus ? <span className="ff-sync-sub">{connectionCheckStatus}</span> : null}
        </div>

        {session ? (
          <div className="ff-popover-section">
            {workspaces.length > 0 ? (
              <div className="ff-sync-workspaces" role="group" aria-label="切换团队工作区">
                <span className="ff-popover-section-label">所属工作区</span>
                <div className="ff-sync-workspace-list">
                  {workspaces.map((ws) => {
                    const active = ws.id === session.workspaceId;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        className={`ff-sync-ws-item ${active ? "is-active" : ""}`}
                        onClick={() => onSwitchWorkspace(ws.id)}
                        aria-pressed={active}
                      >
                        <span className="ff-sync-ws-name">{ws.name}</span>
                        <span className="ff-sync-ws-role ff-mono">{ws.role}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <form className="ff-sync-endpoint-row" onSubmit={onInviteMember}>
              <input
                className="ff-field-input"
                aria-label="邀请成员邮箱"
                type="email"
                value={inviteEmail}
                onChange={(event) => onInviteEmailChange(event.target.value)}
                placeholder="成员邮箱加入当前工作区"
              />
              <button type="submit" className="ff-btn-secondary ff-sync-test-btn">
                <UserPlus size={14} strokeWidth={1.5} />
                <span>共享</span>
              </button>
            </form>
            {inviteStatus ? <span className="ff-sync-sub">{inviteStatus}</span> : null}

            {authError ? (
              <p className="ff-field-error" role="alert">
                {authError}
              </p>
            ) : null}

            <div className="ff-sync-btn-row">
              <button type="button" className="ff-btn-primary" onClick={onSyncNow} disabled={syncState === "syncing"}>
                <RefreshCw size={16} strokeWidth={1.5} />
                <span>{syncState === "syncing" ? "同步中…" : "立即同步"}</span>
              </button>
              <button type="button" className="ff-btn-secondary" onClick={onLogout}>
                <LogOut size={16} strokeWidth={1.5} />
                <span>退出登录</span>
              </button>
            </div>
          </div>
        ) : (
          <form className="ff-sync-form" onSubmit={(event) => onAuthenticate(event, "login")}>
            <input
              className="ff-field-input"
              aria-label="邮箱"
              type="email"
              value={authEmail}
              onChange={(event) => onAuthEmailChange(event.target.value)}
              placeholder="团队邮箱"
              required
            />
            <input
              className="ff-field-input"
              aria-label="密码"
              type="password"
              value={authPassword}
              onChange={(event) => onAuthPasswordChange(event.target.value)}
              placeholder="密码（至少 8 位）"
              minLength={8}
              required
            />
            <input
              className="ff-field-input"
              aria-label="显示名称"
              value={displayName}
              onChange={(event) => onDisplayNameChange(event.target.value)}
              placeholder="显示名称（注册选填）"
            />
            {authError ? (
              <p className="ff-field-error" role="alert">
                {authError}
              </p>
            ) : null}
            <div className="ff-sync-btn-row">
              <button disabled={authBusy} type="submit" className="ff-btn-primary">
                登录同步
              </button>
              <button
                disabled={authBusy}
                type="button"
                className="ff-btn-secondary"
                onClick={(event) => onAuthenticate(event as unknown as FormEvent<HTMLFormElement>, "register")}
              >
                注册账号
              </button>
            </div>
          </form>
        )}

        <div className="ff-popover-divider" />

        <div className="ff-popover-section">
          <span className="ff-popover-section-label">工作区备份与演示数据</span>
          <div className="ff-sync-btn-row">
            <button type="button" className="ff-btn-secondary" onClick={onExport}>
              <Download size={16} strokeWidth={1.5} />
              <span>导出 JSON</span>
            </button>
            <button
              type="button"
              className="ff-btn-secondary"
              onClick={() => {
                onBeforeFileDialog?.();
                const release = () => onAfterFileDialog?.();
                window.addEventListener("focus", release, { once: true });
                fileInputRef.current?.click();
              }}
            >
              <Upload size={16} strokeWidth={1.5} />
              <span>导入 JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(event) => {
                onImport(event.target.files?.[0]);
                onAfterFileDialog?.();
              }}
            />
          </div>
          <button type="button" className="ff-btn-ghost ff-reset-demo-btn" onClick={onResetDemo}>
            <RotateCcw size={16} strokeWidth={1.5} />
            <span>重置小团队演示数据</span>
          </button>
        </div>
      </div>
    </div>
  );
}
