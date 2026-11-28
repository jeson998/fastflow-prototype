import { CheckSquare, Columns3, Feather, Moon, Plus, Search, Sun, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import {
  dockOpenSearch,
  dockSelectView,
  dockToggleSync,
  dockToggleTheme,
  dockTriggerCapture,
  getPanelState,
  listenPanelStateChanged,
  type NativePanelState,
} from "../bridge/tauri";
import type { WorkspaceView } from "../types/workspace";

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: typeof CheckSquare }[] = [
  { id: "notes", label: "闪念", icon: Feather },
  { id: "tasks", label: "待办", icon: CheckSquare },
  { id: "board", label: "看板", icon: Columns3 },
  { id: "ledger", label: "账本", icon: Wallet },
];

export function DockWindow() {
  const [state, setState] = useState<NativePanelState>({
    view: "tasks",
    theme: "light",
    panelVisible: true,
    pinned: false,
  });

  useEffect(() => {
    document.documentElement.dataset.window = "dock";
    document.documentElement.dataset.host = "desktop-panel";
    return () => {
      delete document.documentElement.dataset.window;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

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

  return (
    <div className="ff-native-dock-canvas">
      <aside className="ff-dock is-floating is-native-dock" aria-label="FastFlow 桌面常驻 Dock">
        <div
          className="ff-dock-drag-handle"
          data-tauri-drag-region
          title="拖动调整 Dock 位置"
          aria-label="拖动调整 Dock 位置"
        >
          <span className="ff-dock-drag-bar" data-tauri-drag-region />
        </div>

        <button
          type="button"
          className="ff-dock-capture-btn"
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
            onClick={() => void dockToggleTheme()}
            title={state.theme === "light" ? "切换至 Warm Graphite 深色" : "切换至 Warm Paper 浅色"}
            aria-label="切换双主题"
          >
            <span className="ff-icon-slot">
              {state.theme === "light" ? <Moon size={18} strokeWidth={1.5} /> : <Sun size={18} strokeWidth={1.5} />}
            </span>
          </button>
        </div>

        <div className="ff-dock-divider" aria-hidden="true" />

        <div className="ff-dock-bottom">
          <button
            type="button"
            className="ff-avatar-trigger"
            onClick={() => void dockToggleSync()}
            title="账号同步、备份与演示数据"
            aria-label="账号与同步设置"
          >
            <span className="ff-avatar-circle" data-sync={state.pinned ? "online" : "local"}>
              林
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}
