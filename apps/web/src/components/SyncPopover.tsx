import type { AuthSession, WorkspaceSummary } from "@fastflow/sync";
import { Cloud, Download, Link2, LogOut, RefreshCw, RotateCcw, Upload, UserPlus, X } from "lucide-react";
import type { FormEvent, RefObject } from "react";
import type { SyncIndicatorState } from "../bridge/tauri";

interface SyncPopoverProps {
  open: boolean;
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
}

export function SyncPopover({
  open,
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
}: SyncPopoverProps) {
  if (!open) return null;

  return (
    <div className="ff-popover-anchor" role="dialog" aria-label="云同步与数据管理">
      <div className="ff-sync-popover">
        <div className="ff-popover-head">
          <div className="ff-popover-title-row">
            <Cloud size={16} strokeWidth={1.5} />
            <h2>团队云同步与本地存储</h2>
          </div>
          <button type="button" className="ff-icon-btn-sm" onClick={onClose} aria-label="关闭同步面板">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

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
