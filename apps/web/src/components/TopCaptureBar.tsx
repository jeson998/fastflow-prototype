import { BILL_FLOW_LABELS } from "@fastflow/domain";
import type { CaptureResult } from "@fastflow/ai";
import type { ThemeMode } from "@fastflow/ui";
import {
  ArrowRight,
  CornerDownLeft,
  Maximize2,
  Moon,
  PanelLeftClose,
  PictureInPicture2,
  Pin,
  PinOff,
  Search,
  Sun,
} from "lucide-react";
import type { FormEvent, MouseEvent, RefObject } from "react";
import { startWindowDragging } from "../bridge/tauri";
import type { HostMode, WorkspaceView } from "../types/workspace";
import { formatEstimateHours, formatRecurrenceLabel, formatSignedMoney } from "../utils/format";

export type CaptureOverride = "auto" | "task" | "note" | "bill";

interface TopCaptureBarProps {
  hostMode: HostMode;
  isNativePanel?: boolean;
  pinned?: boolean;
  activeView: WorkspaceView;
  theme: ThemeMode;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  overrideKind: CaptureOverride;
  parsed: CaptureResult | null;
  error: string;
  captureToast: string;
  onSelectView: (view: WorkspaceView) => void;
  onChange: (value: string) => void;
  onOverrideChange: (kind: CaptureOverride) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onOpenCommand: () => void;
  onToggleTheme: () => void;
  onToggleHost: () => void;
  onTogglePin?: () => void;
  onCollapsePanel: () => void;
}

const VIEW_TABS: readonly { id: WorkspaceView; label: string }[] = [
  { id: "tasks", label: "待办" },
  { id: "board", label: "看板" },
  { id: "schedule", label: "排期" },
  { id: "notes", label: "闪念" },
  { id: "ledger", label: "账本" },
];

const PRIORITY_LABEL: Record<string, string> = {
  high: "高优",
  mid: "中优",
  low: "低优",
};

export function TopCaptureBar({
  hostMode,
  isNativePanel = false,
  pinned = false,
  activeView,
  theme,
  inputRef,
  value,
  overrideKind,
  parsed,
  error,
  captureToast,
  onSelectView,
  onChange,
  onOverrideChange,
  onSubmit,
  onOpenCommand,
  onToggleTheme,
  onToggleHost,
  onTogglePin,
  onCollapsePanel,
}: TopCaptureBarProps) {
  const effectiveKind =
    overrideKind !== "auto"
      ? overrideKind
      : parsed?.kind === "bill" || parsed?.kind === "note" || parsed?.kind === "task"
        ? parsed.kind
        : parsed?.kind === "mixed"
          ? "mixed"
          : "task";

  const showRunway = Boolean(value.trim() && parsed) || Boolean(error);

  function handleTopbarMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (!isNativePanel || event.button !== 0 || event.detail !== 1) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, a, form")) return;
    event.preventDefault();
    startWindowDragging();
  }

  return (
    <header className="ff-topbar-wrap">
      <div className={`ff-topbar ${isNativePanel ? "is-draggable" : ""}`} onMouseDown={handleTopbarMouseDown}>
        <nav className="ff-topbar-nav" aria-label="主视图切换">
          {VIEW_TABS.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`ff-topbar-tab ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectView(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <form className="ff-capture-form" onSubmit={onSubmit}>
          <div className="ff-capture-input-shell">
            <input
              ref={inputRef}
              id="ff-global-capture-input"
              className="ff-capture-input"
              aria-label="全局自然语言捕获"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              placeholder="捕获任务、闪念或账单（#项目 @成员 !高 ~2h 每周 分号拆多条）"
              autoComplete="off"
            />
            {value.trim() ? (
              <button type="submit" className="ff-capture-submit" aria-label="提交捕获">
                <span>创建</span>
                <CornerDownLeft size={14} strokeWidth={1.5} />
              </button>
            ) : (
              <kbd className="ff-kbd ff-capture-hint-kbd">N</kbd>
            )}
          </div>
        </form>

        {captureToast ? (
          <span className="ff-capture-toast" role="status">
            <span className="ff-flow-rule-inline" aria-hidden="true" />
            {captureToast}
          </span>
        ) : null}

        <div className="ff-topbar-actions">
          <button
            type="button"
            className="ff-topbar-pill-btn"
            onClick={onToggleTheme}
            title={theme === "light" ? "切换为 Warm Graphite 深色" : "切换为 Warm Paper 浅色"}
            aria-label="切换双主题"
          >
            {theme === "light" ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}
            <span className="ff-topbar-btn-label">{theme === "light" ? "暖纸" : "石墨"}</span>
          </button>

          {!isNativePanel ? (
            <button
              type="button"
              className="ff-topbar-pill-btn"
              onClick={onToggleHost}
              title={hostMode === "desktop-panel" ? "切换为 Web 全屏工作台" : "切换为桌面随呼随隐浮窗"}
              aria-label="切换宿主形态"
            >
              {hostMode === "desktop-panel" ? (
                <Maximize2 size={16} strokeWidth={1.5} />
              ) : (
                <PictureInPicture2 size={16} strokeWidth={1.5} />
              )}
              <span className="ff-topbar-btn-label">{hostMode === "desktop-panel" ? "全屏" : "浮窗"}</span>
            </button>
          ) : null}

          <button
            type="button"
            className="ff-icon-btn-sm"
            onClick={onOpenCommand}
            title="全局搜索 (Ctrl+K)"
            aria-label="搜索"
          >
            <Search size={16} strokeWidth={1.5} />
          </button>

          {isNativePanel && onTogglePin ? (
            <button
              type="button"
              className={`ff-icon-btn-sm ${pinned ? "is-pinned" : ""}`}
              onClick={onTogglePin}
              title={pinned ? "已置顶锁定（失焦不自动隐藏）" : "置顶锁定窗口"}
              aria-label={pinned ? "取消置顶锁定" : "置顶锁定"}
              aria-pressed={pinned}
            >
              {pinned ? <PinOff size={16} strokeWidth={1.5} /> : <Pin size={16} strokeWidth={1.5} />}
            </button>
          ) : null}

          {hostMode === "desktop-panel" || isNativePanel ? (
            <button
              type="button"
              className="ff-icon-btn-sm"
              onClick={onCollapsePanel}
              title="收起桌面浮窗 (Esc)"
              aria-label="收起面板"
            >
              <PanelLeftClose size={16} strokeWidth={1.5} />
            </button>
          ) : null}
        </div>
      </div>

      {showRunway ? (
        <div className="ff-capture-runway" role="region" aria-label="捕获解析预览">
          <div className="ff-runway-tokens">
            <span className="ff-flow-rule-inline" aria-hidden="true" />
            {parsed?.kind === "command" ? (
              <span className="ff-runway-chip is-accent">命令 /{parsed.command}</span>
            ) : parsed?.kind === "mixed" && overrideKind === "auto" ? (
              <span className="ff-runway-chip is-accent">批量拆分为 {parsed.components.length} 条记录</span>
            ) : (
              <span className="ff-runway-route">
                <span>识别为</span>
                <ArrowRight size={14} strokeWidth={1.5} />
              </span>
            )}

            {parsed?.kind !== "command" ? (
              <div className="ff-runway-override" role="group" aria-label="一键纠偏类型">
                {(
                  [
                    { id: "task", label: "任务" },
                    { id: "note", label: "闪念" },
                    { id: "bill", label: "账单" },
                  ] as const
                ).map((option) => {
                  const selected = effectiveKind === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`ff-override-chip ${selected ? "is-selected" : ""}`}
                      onClick={() => onOverrideChange(option.id)}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {parsed?.amount !== null && parsed?.amount !== undefined && effectiveKind === "bill" ? (
              <span className="ff-runway-meta ff-mono">
                {formatSignedMoney(parsed.amount, parsed.direction ?? "out", parsed.flowType)}
              </span>
            ) : null}
            {parsed?.flowType && parsed.flowType !== "expense" && effectiveKind === "bill" ? (
              <span className={`ff-runway-meta ${parsed.flowType === "reimbursement" ? "is-warning" : ""}`}>
                {BILL_FLOW_LABELS[parsed.flowType]}
              </span>
            ) : null}
            {parsed?.account && effectiveKind === "bill" ? (
              <span className="ff-runway-meta">
                {parsed.targetAccount ? `${parsed.account} → ${parsed.targetAccount}` : parsed.account}
              </span>
            ) : null}
            {parsed?.invoiceNo && effectiveKind === "bill" ? (
              <span className="ff-runway-meta ff-mono">#{parsed.invoiceNo}</span>
            ) : null}
            {parsed?.reimbursable && effectiveKind === "bill" ? (
              <span className="ff-runway-meta is-warning">待报销</span>
            ) : null}
            {parsed?.projectQuery ? <span className="ff-runway-meta">#{parsed.projectQuery}</span> : null}
            {parsed?.assigneeQuery ? <span className="ff-runway-meta">@{parsed.assigneeQuery}</span> : null}
            {parsed?.priority ? <span className="ff-runway-meta">{PRIORITY_LABEL[parsed.priority]}</span> : null}
            {parsed?.startDateText && parsed?.dueText ? (
              <span className="ff-runway-meta ff-mono">
                {parsed.startDateText}~{parsed.dueText}
              </span>
            ) : parsed?.dueText ? (
              <span className="ff-runway-meta ff-mono">{parsed.dueText}</span>
            ) : null}
            {formatEstimateHours(parsed?.estimateHours) ? (
              <span className="ff-runway-meta ff-mono">~{formatEstimateHours(parsed?.estimateHours)}</span>
            ) : null}
            {formatRecurrenceLabel(parsed?.recurrence) ? (
              <span className="ff-runway-meta">{formatRecurrenceLabel(parsed?.recurrence)}</span>
            ) : null}
            {parsed?.isMilestone ? <span className="ff-runway-meta is-accent">里程碑</span> : null}
            {error ? (
              <span className="ff-runway-error" role="alert">
                {error}
              </span>
            ) : null}
          </div>

          <span className="ff-runway-hint">回车写入</span>
        </div>
      ) : null}
    </header>
  );
}
