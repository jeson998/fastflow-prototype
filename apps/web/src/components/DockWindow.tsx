import type { ThemeMode } from "@fastflow/ui";
import { CalendarRange, CheckSquare, Columns3, Feather, Moon, Plus, Search, Sun, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import {
  dockHoldBlurGuard,
  dockOpenSearch,
  dockSelectView,
  dockToggleSync,
  dockToggleTheme,
  dockTriggerCapture,
  getPanelState,
  getSystemTheme,
  listenPanelStateChanged,
  resolveTheme,
  startWindowDragging,
  type NativePanelState,
} from "../bridge/tauri";
import type { WorkspaceView } from "../types/workspace";

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: typeof CheckSquare }[] = [
  { id: "notes", label: "闪念", icon: Feather },
  { id: "tasks", label: "待办", icon: CheckSquare },
  { id: "board", label: "看板", icon: Columns3 },
  { id: "schedule", label: "排期", icon: CalendarRange },
  { id: "ledger", label: "账本", icon: Wallet },
];

export function DockWindow() {
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(getSystemTheme);
  const [state, setState] = useState<NativePanelState>(() => {
    const saved = window.localStorage.getItem("fastflow.theme.v1");
    const themePref = saved === "light" || saved === "dark" ? saved : "system";
    return {
      view: "tasks",
      theme: themePref,
      panelVisible: true,
      pinned: false,
      syncConnected: false,
      syncState: "offline",
    };
  });

  const effectiveTheme: ThemeMode = state.theme === "system" ? systemTheme : state.theme;
  const effectiveSyncState = state.syncState ?? (state.syncConnected ? "synced" : "offline");

  useEffect(() => {
    document.documentElement.dataset.window = "dock";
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
      if (active && initial) setState(initial);
    });

    void listenPanelStateChanged((next) => {
      if (active) setState(next);
    }).then((dispose) => {
      if (active) unlisten = dispose;
      else dispose();
    });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  function handleSurfaceMouseDown(event: MouseEvent<HTMLElement>) {
    if (event.button !== 0 || event.detail !== 1) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button")) return;
    event.preventDefault();
    void dockHoldBlurGuard();
    startWindowDragging();
  }

  function handleButtonMouseDown(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    void dockHoldBlurGuard();
  }

  return (
    <div className="ff-native-dock-canvas" onMouseDown={handleSurfaceMouseDown}>
      <aside
        className="ff-dock is-floating is-native-dock"
        aria-label="FastFlow 桌面常驻 Dock"
        onMouseDown={handleSurfaceMouseDown}
      >
        <div className="ff-dock-drag-handle" title="拖动任意边缘调整 Dock 位置" aria-label="拖动调整 Dock 位置">
          <span className="ff-dock-drag-bar" />
        </div>

        <button
          type="button"
          className="ff-dock-capture-btn"
          onMouseDown={handleButtonMouseDown}
          onClick={() => void dockTriggerCapture()}
          title="快速捕获 (Ctrl+Shift+Space / N)"
          aria-label="快速捕获"
        >
          <Plus size={18} strokeWidth={1.5} />
        </button>

        <div className="ff-dock-divider" aria-hidden="true" />

        <nav className="ff-dock-group" aria-label="核心视图">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = state.panelVisible && state.view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`ff-dock-nav-btn ${isActive ? "is-active" : ""}`}
                onMouseDown={handleButtonMouseDown}
                onClick={() => void dockSelectView(item.id)}
                title={isActive ? `${item.label}（再点收起面板）` : item.label}
                aria-label={item.label}
                aria-current={isActive ? "page" : undefined}
              >
                <span className="ff-icon-slot">
                  <Icon size={18} strokeWidth={1.5} />
                </span>
              </button>
            );
          })}
        </nav>

        <div className="ff-dock-divider" aria-hidden="true" />

        <div className="ff-dock-group" aria-label="快捷工具">
          <button
            type="button"
            className="ff-dock-icon-btn"
            onMouseDown={handleButtonMouseDown}
            onClick={() => void dockOpenSearch()}
            title="全局搜索 (Ctrl+K)"
            aria-label="打开命令面板"
          >
            <span className="ff-icon-slot">
              <Search size={18} strokeWidth={1.5} />
            </span>
          </button>

          <button
            type="button"
            className="ff-dock-icon-btn"
            onMouseDown={handleButtonMouseDown}
            onClick={() => void dockToggleTheme(resolveTheme(state.theme))}
            title={effectiveTheme === "light" ? "切换至 Warm Graphite 深色" : "切换至 Warm Paper 浅色"}
            aria-label="切换双主题"
          >
            <span className="ff-icon-slot">
              {effectiveTheme === "light" ? <Moon size={18} strokeWidth={1.5} /> : <Sun size={18} strokeWidth={1.5} />}
            </span>
          </button>
        </div>

        <div className="ff-dock-divider" aria-hidden="true" />

        <div className="ff-dock-bottom">
          <button
            type="button"
            className="ff-avatar-trigger"
            onMouseDown={handleButtonMouseDown}
            onClick={() => void dockToggleSync()}
            title={
              effectiveSyncState === "synced"
                ? "云同步已就绪"
                : effectiveSyncState === "syncing"
                  ? "正在同步团队工作区…"
                  : effectiveSyncState === "error"
                    ? "云同步异常（点击查看）"
                    : "账号同步、备份与演示数据"
            }
            aria-label="账号与同步设置"
          >
            <span className="ff-avatar-circle" data-sync={effectiveSyncState}>
              林
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}
