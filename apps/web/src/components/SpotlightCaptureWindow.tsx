import { parseCapture } from "@fastflow/ai";
import { BILL_FLOW_LABELS } from "@fastflow/domain";
import type { ThemeMode } from "@fastflow/ui";
import { CornerDownLeft, ImagePlus, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent, FormEvent } from "react";
import {
  captureDispatchToPanel,
  captureHide,
  captureSetDirty,
  getPanelState,
  getSystemTheme,
  listenCaptureOpened,
  listenPanelStateChanged,
  listenTauriDragDrop,
  readDroppedImageFile,
  startWindowDragging,
} from "../bridge/tauri";
import type { CaptureOverride } from "./TopCaptureBar";
import { formatSignedMoney } from "../utils/format";

export interface AttachedCaptureImage {
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
}

function bytesToDataUrl(bytes: number[], mime: string): string {
  const uint8 = new Uint8Array(bytes);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < uint8.length; i += chunk) {
    binary += String.fromCharCode(...uint8.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function fileToAttachedImage(file: File): Promise<AttachedCaptureImage | null> {
  if (!file.type.startsWith("image/")) return null;
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
  if (!dataUrl) return null;
  return {
    id: crypto.randomUUID(),
    name: file.name || "receipt.png",
    mime: file.type || "image/png",
    dataUrl,
  };
}

interface SpotlightCaptureBarProps {
  standalone?: boolean;
  onClose: () => void;
  onSubmitPayload: (payload: {
    text: string;
    overrideKind: CaptureOverride;
    images: AttachedCaptureImage[];
  }) => Promise<void> | void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function SpotlightCaptureBar({
  standalone = false,
  onClose,
  onSubmitPayload,
  onDirtyChange,
}: SpotlightCaptureBarProps) {
  const [text, setText] = useState("");
  const [overrideKind, setOverrideKind] = useState<CaptureOverride>("auto");
  const [images, setImages] = useState<AttachedCaptureImage[]>([]);
  const [draggingFile, setDraggingFile] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseCapture(text), [text]);
  const isDirty = Boolean(text.trim() || images.length > 0);
  const effectiveKind =
    images.length > 0
      ? "bill"
      : overrideKind !== "auto"
        ? overrideKind
        : parsed?.kind === "bill" || parsed?.kind === "note" || parsed?.kind === "task"
          ? parsed.kind
          : parsed?.kind === "mixed"
            ? "mixed"
            : "task";

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!standalone) return;
    let active = true;
    let unlistenOpen: (() => void) | null = null;
    let unlistenDrop: (() => void) | null = null;

    void listenCaptureOpened(() => {
      if (!active) return;
      requestAnimationFrame(() => inputRef.current?.focus());
    }).then((dispose) => {
      if (active) unlistenOpen = dispose;
      else dispose();
    });

    void listenTauriDragDrop((paths) => {
      if (!active) return;
      void (async () => {
        const added: AttachedCaptureImage[] = [];
        for (const p of paths.slice(0, 5)) {
          try {
            const payload = await readDroppedImageFile(p);
            if (payload) {
              added.push({
                id: crypto.randomUUID(),
                name: payload.name,
                mime: payload.mime,
                dataUrl: bytesToDataUrl(payload.bytes, payload.mime),
              });
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : "读取拖入图片失败");
          }
        }
        if (added.length > 0) {
          setImages((prev) => [...prev, ...added].slice(0, 5));
          setError("");
          requestAnimationFrame(() => inputRef.current?.focus());
        }
      })();
    }).then((dispose) => {
      if (active) unlistenDrop = dispose;
      else dispose();
    });

    return () => {
      active = false;
      if (unlistenOpen) unlistenOpen();
      if (unlistenDrop) unlistenDrop();
    };
  }, [standalone]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (text.trim() || images.length > 0) {
          setText("");
          setImages([]);
          setOverrideKind("auto");
          setError("");
        } else {
          onClose();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [text, images.length, onClose]);

  async function appendFiles(files: FileList | File[]) {
    const added: AttachedCaptureImage[] = [];
    for (const file of Array.from(files).slice(0, 5)) {
      const converted = await fileToAttachedImage(file);
      if (converted) added.push(converted);
    }
    if (added.length > 0) {
      setImages((prev) => [...prev, ...added].slice(0, 5));
      setError("");
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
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
      void appendFiles(files);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDraggingFile(true);
  }

  function handleDragLeave() {
    setDraggingFile(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDraggingFile(false);
    if (event.dataTransfer?.files?.length) {
      void appendFiles(event.dataTransfer.files);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = text.trim();
    if (!trimmed && images.length === 0) return;
    setSubmitting(true);
    setError("");
    try {
      await onSubmitPayload({ text: trimmed, overrideKind, images });
      setText("");
      setImages([]);
      setOverrideKind("auto");
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  }

  const showDrawer = Boolean(text.trim() || images.length > 0 || error);

  return (
    <div
      className={`ff-spotlight-card ${draggingFile ? "is-drop-active" : ""}`}
      role="dialog"
      aria-label="极速捕捉浮条"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <form
        className="ff-spotlight-bar"
        onSubmit={(event) => void handleSubmit(event)}
        onMouseDown={(event) => {
          if (!standalone || event.button !== 0 || event.detail !== 1) return;
          const target = event.target as HTMLElement | null;
          if (target?.closest("button, input")) return;
          event.preventDefault();
          startWindowDragging();
        }}
      >
        <span className="ff-spotlight-plus" aria-hidden="true">
          <Plus size={16} strokeWidth={1.75} />
        </span>

        <input
          ref={inputRef}
          className="ff-spotlight-input"
          aria-label="极速捕捉输入框"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOverrideKind("auto");
            setError("");
          }}
          onPaste={handlePaste}
          placeholder="记一件事、贴张票据截图，或直接说“昨天吃饭420老张垫的”…"
          autoComplete="off"
        />

        <button
          type="button"
          className="ff-icon-btn-sm"
          title="选择或粘贴票据截图 (Ctrl+V)"
          aria-label="贴图或选择票据"
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlus size={16} strokeWidth={1.5} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files?.length) {
              void appendFiles(event.target.files);
              event.target.value = "";
            }
          }}
        />

        {isDirty ? (
          <button type="submit" className="ff-capture-submit" disabled={submitting} aria-label="确认提交捕捉">
            <span>{effectiveKind === "bill" ? "预览记账" : "写入"}</span>
            <CornerDownLeft size={14} strokeWidth={1.5} />
          </button>
        ) : (
          <button type="button" className="ff-icon-btn-sm" onClick={onClose} aria-label="关闭极速捕捉">
            <X size={15} strokeWidth={1.5} />
          </button>
        )}
      </form>

      {showDrawer ? (
        <div className="ff-spotlight-drawer">
          {images.length > 0 ? (
            <div className="ff-spotlight-thumbs" aria-label="已附加票据图片">
              {images.map((img) => (
                <div key={img.id} className="ff-spotlight-thumb">
                  <img src={img.dataUrl} alt={img.name} />
                  <button
                    type="button"
                    className="ff-spotlight-thumb-remove"
                    aria-label={`移除 ${img.name}`}
                    onClick={() => setImages((prev) => prev.filter((item) => item.id !== img.id))}
                  >
                    <X size={12} strokeWidth={1.75} />
                  </button>
                </div>
              ))}
              <span className="ff-muted-text">回车进入待确认预览卡（可顺手补充“老张垫的 算快流报销”）</span>
            </div>
          ) : null}

          {parsed ? (
            <div className="ff-spotlight-preview">
              <div className="ff-runway-override" role="group" aria-label="识别类型">
                {(
                  [
                    { id: "task", label: "任务" },
                    { id: "note", label: "闪念" },
                    { id: "bill", label: "记账预览" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`ff-override-chip ${effectiveKind === option.id ? "is-selected" : ""}`}
                    onClick={() => setOverrideKind(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {parsed.amount !== null && parsed.amount !== undefined && effectiveKind === "bill" ? (
                <span className="ff-runway-meta ff-mono">
                  {formatSignedMoney(parsed.amount, parsed.direction ?? "out", parsed.flowType)}
                </span>
              ) : null}
              {parsed.flowType && parsed.flowType !== "expense" && effectiveKind === "bill" ? (
                <span className="ff-runway-meta">{BILL_FLOW_LABELS[parsed.flowType]}</span>
              ) : null}
              {parsed.projectQuery ? <span className="ff-runway-meta">#{parsed.projectQuery}</span> : null}
              {parsed.assigneeQuery ? <span className="ff-runway-meta">@{parsed.assigneeQuery}</span> : null}
              <span className="ff-spotlight-hint">
                {effectiveKind === "bill" ? "Enter 进入预览确认 · Esc 清空" : "Enter 秒写并收起 · Esc 清空"}
              </span>
            </div>
          ) : null}

          {error ? (
            <p className="ff-field-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function SpotlightCaptureWindow() {
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(getSystemTheme);
  const [themePref, setThemePref] = useState<"system" | ThemeMode>(() => {
    const saved = window.localStorage.getItem("fastflow.theme.v1");
    return saved === "light" || saved === "dark" ? saved : "system";
  });

  const effectiveTheme: ThemeMode = themePref === "system" ? systemTheme : themePref;

  useEffect(() => {
    document.documentElement.dataset.window = "capture";
    document.documentElement.dataset.host = "desktop-panel";
    return () => {
      delete document.documentElement.dataset.window;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
  }, [effectiveTheme]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;
    void getPanelState().then((initial) => {
      if (active && initial) setThemePref(initial.theme);
    });
    void listenPanelStateChanged((next) => {
      if (active) setThemePref(next.theme);
    }).then((dispose) => {
      if (active) unlisten = dispose;
      else dispose();
    });
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  return (
    <div className="ff-native-capture-canvas">
      <SpotlightCaptureBar
        standalone
        onDirtyChange={(dirty) => {
          void captureSetDirty(dirty);
        }}
        onClose={() => {
          void captureHide();
        }}
        onSubmitPayload={async ({ text, overrideKind, images }) => {
          const parsed = parseCapture(text);
          const isBillOrImage =
            images.length > 0 || overrideKind === "bill" || (overrideKind === "auto" && parsed?.kind === "bill");
          const isCommand = parsed?.kind === "command";
          if (images.length > 0) {
            await captureDispatchToPanel(
              {
                kind: "capture-images",
                text,
                images: images.map(({ name, mime, dataUrl }) => ({ name, mime, dataUrl })),
              },
              true,
            );
          } else {
            await captureDispatchToPanel(
              {
                kind: "capture-text",
                text,
                overrideKind,
              },
              isBillOrImage || isCommand,
            );
          }
          await captureHide();
        }}
      />
    </div>
  );
}
