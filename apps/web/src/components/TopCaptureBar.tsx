import { BILL_FLOW_LABELS } from "@fastflow/domain";
import type { CaptureResult } from "@fastflow/ai";
import { ArrowRight, CornerDownLeft, ImagePlus, PanelLeftClose, Pin, PinOff, Search } from "lucide-react";
import { useRef } from "react";
import type { ClipboardEvent, FormEvent, MouseEvent, ReactNode, RefObject } from "react";
import { startWindowDragging } from "../bridge/tauri";
import type { HostMode, WorkspaceView } from "../types/workspace";
import { formatEstimateHours, formatRecurrenceLabel, formatSignedMoney } from "../utils/format";

export type CaptureOverride = "auto" | "task" | "note" | "bill";

interface TopCaptureBarProps {
  hostMode: HostMode;
  isNativePanel?: boolean;
  pinned?: boolean;
  activeView: WorkspaceView;
  headerControls?: ReactNode;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  overrideKind: CaptureOverride;
  parsed: CaptureResult | null;
  error: string;
  captureToast: string;
  onChange: (value: string) => void;
  onOverrideChange: (kind: CaptureOverride) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onAttachImages?: (files: FileList | File[]) => void;
  onOpenCommand: () => void;
  onTogglePin?: () => void;
  onCollapsePanel: () => void;
}

const VIEW_TITLES: Record<WorkspaceView, string> = {
  tasks: "待办",
  board: "看板",
  ledger: "账本",
  notes: "闪念",
};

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
  headerControls,
  inputRef,
  value,
  overrideKind,
  parsed,
  error,
  captureToast,
  onChange,
  onOverrideChange,
  onSubmit,
  onAttachImages,
  onOpenCommand,
  onTogglePin,
  onCollapsePanel,
}: TopCaptureBarProps) {
  const imageFileRef = useRef<HTMLInputElement>(null);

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
    if (target?.closest("button, input, textarea, a, form, [role='menu'], [role='dialog']")) return;
    event.preventDefault();
    startWindowDragging();
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    if (!onAttachImages) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      onAttachImages(files);
    }
  }

  return (
    <header className="ff-topbar-wrap">
      <div className={`ff-topbar ${isNativePanel ? "is-draggable" : ""}`} onMouseDown={handleTopbarMouseDown}>
        <div className="ff-topbar-left">
          <h1 className="ff-header-title">{VIEW_TITLES[activeView]}</h1>
          {headerControls ? <div className="ff-header-controls">{headerControls}</div> : null}
        </div>

        <form className="ff-capture-form" onSubmit={onSubmit}>
          <div className="ff-capture-input-shell">
            <input
              ref={inputRef}
              id="ff-global-capture-input"
              className="ff-capture-input"
              aria-label="全局自然语言捕获"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              onPaste={handlePaste}
              placeholder="记一件事、贴张票据截图，或直接说“昨天吃饭420老张垫的”…"
              autoComplete="off"
            />
            {onAttachImages ? (
              <>
                <button
                  type="button"
                  className="ff-capture-attach-btn"
                  title="贴图或选择票据图片 (Ctrl+V)"
                  aria-label="选择票据图片"
                  onClick={() => imageFileRef.current?.click()}
                >
                  <ImagePlus size={14} strokeWidth={1.5} />
                </button>
                <input
                  ref={imageFileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(event) => {
                    if (event.target.files?.length) {
                      onAttachImages(event.target.files);
                      event.target.value = "";
                    }
                  }}
                />
              </>
            ) : null}
            {value.trim() ? (
              <button type="submit" className="ff-capture-submit" aria-label="提交捕获">
                <span>{effectiveKind === "bill" ? "预览" : "写入"}</span>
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
            className="ff-icon-btn-sm"
            onClick={onOpenCommand}
            title="全局搜索与命令 (Ctrl+K)"
            aria-label="搜索"
          >
            <Search size={16} strokeWidth={1.5} />
          </button>

          {isNativePanel && onTogglePin ? (
            <button
              type="button"
              className={`ff-icon-btn-sm ${pinned ? "is-pinned" : ""}`}
              onClick={onTogglePin}
              title={pinned ? "已置顶悬浮 (Always-on-Top)" : "置顶悬浮 (Always-on-Top)"}
              aria-label={pinned ? "取消置顶悬浮" : "置顶悬浮"}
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
              title="收起桌面面板 (Esc)"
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

          <span className="ff-runway-hint">{effectiveKind === "bill" ? "回车进入确认预览" : "回车写入"}</span>
        </div>
      ) : null}
    </header>
  );
}
