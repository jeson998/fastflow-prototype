import type { AuthSession } from "@fastflow/sync";
import { Cloud, Download, LogOut, RefreshCw, RotateCcw, Upload, X } from "lucide-react";
import type { FormEvent, RefObject } from "react";

interface SyncPopoverProps {
  open: boolean;
  session: AuthSession | null;
  syncStatus: string;
  authEmail: string;
  authPassword: string;
  displayName: string;
  authBusy: boolean;
  authError: string;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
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
  syncStatus,
  authEmail,
  authPassword,
  displayName,
  authBusy,
  authError,
  fileInputRef,
  onClose,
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
            <h2>账号与本地存储</h2>
          </div>
          <button type="button" className="ff-icon-btn-sm" onClick={onClose} aria-label="关闭同步面板">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-sync-summary">
          <span className="ff-sync-user">{session ? session.user.displayName : "本地工作区（未登录）"}</span>
          <span className="ff-sync-sub">{syncStatus}</span>
        </div>

        {session ? (
          <div className="ff-sync-btn-row">
            <button type="button" className="ff-btn-primary" onClick={onSyncNow}>
              <RefreshCw size={16} strokeWidth={1.5} />
              <span>立即同步</span>
            </button>
            <button type="button" className="ff-btn-secondary" onClick={onLogout}>
              <LogOut size={16} strokeWidth={1.5} />
              <span>退出登录</span>
            </button>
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
