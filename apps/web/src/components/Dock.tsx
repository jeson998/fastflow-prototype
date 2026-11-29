import type { ThemeMode } from "@fastflow/ui";
import {
  CalendarRange,
  CheckSquare,
  Columns3,
  Feather,
  Maximize2,
  Moon,
  PanelLeft,
  PictureInPicture2,
  Plus,
  Search,
  Sun,
  Wallet,
} from "lucide-react";
import type { SyncIndicatorState } from "../bridge/tauri";
import type { HostMode, TeamMember, WorkspaceProject, WorkspaceView } from "../types/workspace";
import { BrandMark } from "./BrandMark";

interface DockProps {
  hostMode: HostMode;
  panelOpen: boolean;
  sidebarExpanded: boolean;
  activeView: WorkspaceView;
  theme: ThemeMode;
  currentMember: TeamMember;
  projects: WorkspaceProject[];
  selectedProjectFilter: string | null;
  syncState: SyncIndicatorState;
  syncOpen: boolean;
  taskCount: number;
  noteCount: number;
  reimburseCount: number;
  onQuickCapture: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onToggleSidebar: () => void;
  onOpenCommand: () => void;
  onToggleTheme: () => void;
  onToggleHost: () => void;
  onToggleSync: () => void;
  onSelectProjectFilter: (projectId: string | null) => void;
}

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: typeof CheckSquare }[] = [
  { id: "notes", label: "闪念", icon: Feather },
  { id: "tasks", label: "待办", icon: CheckSquare },
  { id: "board", label: "看板", icon: Columns3 },
  { id: "schedule", label: "排期", icon: CalendarRange },
  { id: "ledger", label: "账本", icon: Wallet },
];

export function Dock({
  hostMode,
  panelOpen,
  sidebarExpanded,
  activeView,
  theme,
  currentMember,
  projects,
  selectedProjectFilter,
  syncState,
  syncOpen,
  taskCount,
  noteCount,
  reimburseCount,
  onQuickCapture,
  onSelectView,
  onToggleSidebar,
  onOpenCommand,
  onToggleTheme,
  onToggleHost,
  onToggleSync,
  onSelectProjectFilter,
}: DockProps) {
  const isDesktop = hostMode === "desktop-panel";
  const expanded = !isDesktop && sidebarExpanded;

  function badgeFor(view: WorkspaceView): number | null {
    if (view === "tasks" && taskCount > 0) return taskCount;
    if (view === "notes" && noteCount > 0) return noteCount;
    if (view === "ledger" && reimburseCount > 0) return reimburseCount;
    return null;
  }

  return (
    <aside
      className={`ff-dock ${isDesktop ? "is-floating" : "is-rail"} ${expanded ? "is-expanded" : ""}`}
      aria-label="主导航栏"
    >
      <div className="ff-dock-top">
        {!isDesktop ? (
          <div className="ff-rail-brand">
            <button
              type="button"
              className="ff-dock-icon-btn ff-brand-trigger"
              onClick={onToggleSidebar}
              title={expanded ? "收起侧栏" : "展开侧栏"}
              aria-label={expanded ? "收起侧栏" : "展开侧栏"}
            >
              <BrandMark size={20} />
            </button>
            {expanded ? (
              <div className="ff-brand-text">
                <span className="ff-brand-name">快流 FastFlow</span>
                <span className="ff-brand-sub">小型工作室空间</span>
              </div>
            ) : null}
            {expanded ? (
              <button
                type="button"
                className="ff-icon-btn-sm"
                onClick={onToggleSidebar}
                aria-label="折叠侧栏"
                title="折叠侧栏"
              >
                <PanelLeft size={16} strokeWidth={1.5} />
              </button>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          className={`ff-dock-capture-btn ${expanded ? "is-expanded" : ""}`}
          onClick={onQuickCapture}
          title="快速捕获 (N)"
          aria-label="快速捕获"
        >
          <Plus size={18} strokeWidth={1.5} />
          {expanded ? <span>快速捕获</span> : null}
          {expanded ? <kbd className="ff-kbd ff-kbd-on-cta">N</kbd> : null}
        </button>
      </div>

      <div className="ff-dock-divider" aria-hidden="true" />

      <nav className="ff-dock-group" aria-label="核心视图">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id && (!isDesktop || panelOpen);
          const count = badgeFor(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`ff-dock-nav-btn ${isActive ? "is-active" : ""} ${expanded ? "is-expanded" : ""}`}
              onClick={() => onSelectView(item.id)}
              title={isDesktop && isActive ? `${item.label}（再点收起面板）` : item.label}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
            >
              <span className="ff-icon-slot">
                <Icon size={isDesktop ? 18 : 16} strokeWidth={1.5} />
              </span>
              {expanded ? <span className="ff-dock-label">{item.label}</span> : null}
              {expanded && count !== null ? <span className="ff-dock-count ff-mono">{count}</span> : null}
            </button>
          );
        })}
      </nav>

      {expanded ? (
        <>
          <div className="ff-dock-divider" aria-hidden="true" />
          <div className="ff-sidebar-projects" aria-label="项目空间">
            <div className="ff-sidebar-section-head">
              <span>团队项目</span>
              {selectedProjectFilter ? (
                <button type="button" className="ff-text-link" onClick={() => onSelectProjectFilter(null)}>
                  全部
                </button>
              ) : null}
            </div>
            {projects.map((project) => {
              const active = selectedProjectFilter === project.id;
              return (
                <button
                  key={project.id}
                  type="button"
                  className={`ff-sidebar-project-row ${active ? "is-active" : ""}`}
                  onClick={() => onSelectProjectFilter(active ? null : project.id)}
                >
                  <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                  <span className="ff-dock-label">{project.name}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      <div className="ff-dock-spacer" />
      <div className="ff-dock-divider" aria-hidden="true" />

      <div className="ff-dock-group" aria-label="快捷工具">
        <button
          type="button"
          className={`ff-dock-icon-btn ${expanded ? "is-expanded" : ""}`}
          onClick={onOpenCommand}
          title="全局检索与命令 (Ctrl+K)"
          aria-label="打开命令面板"
        >
          <span className="ff-icon-slot">
            <Search size={isDesktop ? 18 : 16} strokeWidth={1.5} />
          </span>
          {expanded ? <span className="ff-dock-label">搜索</span> : null}
          {expanded ? <kbd className="ff-kbd">Ctrl+K</kbd> : null}
        </button>

        <button
          type="button"
          className={`ff-dock-icon-btn ${expanded ? "is-expanded" : ""}`}
          onClick={onToggleTheme}
          title={theme === "light" ? "切换至 Warm Graphite 深色" : "切换至 Warm Paper 浅色"}
          aria-label={theme === "light" ? "切换深色主题" : "切换浅色主题"}
        >
          <span className="ff-icon-slot">
            {theme === "light" ? (
              <Moon size={isDesktop ? 18 : 16} strokeWidth={1.5} />
            ) : (
              <Sun size={isDesktop ? 18 : 16} strokeWidth={1.5} />
            )}
          </span>
          {expanded ? (
            <span className="ff-dock-label">{theme === "light" ? "Warm Paper" : "Warm Graphite"}</span>
          ) : null}
        </button>

        <button
          type="button"
          className={`ff-dock-icon-btn ${expanded ? "is-expanded" : ""}`}
          onClick={onToggleHost}
          title={isDesktop ? "切换至 Web 全屏工作台" : "切换至桌面随呼随隐浮窗"}
          aria-label={isDesktop ? "切换为 Web 全屏态" : "切换为桌面浮窗态"}
        >
          <span className="ff-icon-slot">
            {isDesktop ? <Maximize2 size={18} strokeWidth={1.5} /> : <PictureInPicture2 size={16} strokeWidth={1.5} />}
          </span>
          {expanded ? <span className="ff-dock-label">{isDesktop ? "切全屏态" : "切桌面浮窗"}</span> : null}
        </button>
      </div>

      <div className="ff-dock-divider" aria-hidden="true" />

      <div className="ff-dock-bottom">
        <button
          type="button"
          className={`ff-avatar-trigger ${syncOpen ? "is-open" : ""} ${expanded ? "is-expanded" : ""}`}
          onClick={onToggleSync}
          title={
            syncState === "synced"
              ? "云同步已就绪"
              : syncState === "syncing"
                ? "正在同步团队工作区…"
                : syncState === "error"
                  ? "云同步异常（点击查看）"
                  : "账号同步、备份与演示数据"
          }
          aria-label="账号与同步设置"
          aria-expanded={syncOpen}
        >
          <span className="ff-avatar-circle" data-sync={syncState}>
            {currentMember.short}
          </span>
          {expanded ? (
            <span className="ff-avatar-meta">
              <span className="ff-avatar-name">{currentMember.name}</span>
              <span className="ff-avatar-sub">
                {syncState === "synced"
                  ? "已连接云同步"
                  : syncState === "syncing"
                    ? "正在同步…"
                    : syncState === "error"
                      ? "同步异常"
                      : "本地存储模式"}
              </span>
            </span>
          ) : null}
        </button>
      </div>
    </aside>
  );
}
