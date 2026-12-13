import { CheckSquare, Columns3, Feather, PanelLeft, Plus, Wallet } from "lucide-react";
import type { SyncIndicatorState } from "../bridge/tauri";
import type { HostMode, TeamMember, WorkspaceProject, WorkspaceView } from "../types/workspace";
import { BrandMark } from "./BrandMark";

interface DockProps {
  hostMode: HostMode;
  panelOpen: boolean;
  sidebarExpanded: boolean;
  activeView: WorkspaceView;
  currentMember: TeamMember;
  projects: WorkspaceProject[];
  selectedProjectFilter: string | null;
  syncState: SyncIndicatorState;
  syncOpen: boolean;
  taskCount: number;
  noteCount: number;
  pendingLedgerCount: number;
  pendingBoardCount?: number;
  onQuickCapture: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onToggleSidebar: () => void;
  onToggleSync: () => void;
  onSelectProjectFilter: (projectId: string | null) => void;
}

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: typeof CheckSquare }[] = [
  { id: "tasks", label: "待办", icon: CheckSquare },
  { id: "board", label: "看板", icon: Columns3 },
  { id: "ledger", label: "账本", icon: Wallet },
  { id: "notes", label: "闪念", icon: Feather },
];

export function Dock({
  hostMode,
  panelOpen,
  sidebarExpanded,
  activeView,
  currentMember,
  projects,
  selectedProjectFilter,
  syncState,
  syncOpen,
  taskCount,
  noteCount,
  pendingLedgerCount,
  pendingBoardCount = 0,
  onQuickCapture,
  onSelectView,
  onToggleSidebar,
  onToggleSync,
  onSelectProjectFilter,
}: DockProps) {
  const isDesktop = hostMode === "desktop-panel";
  const expanded = !isDesktop && sidebarExpanded;

  function badgeFor(view: WorkspaceView): number | null {
    if (view === "tasks" && taskCount > 0) return taskCount;
    if (view === "board" && pendingBoardCount > 0) return pendingBoardCount;
    if (view === "notes" && noteCount > 0) return noteCount;
    if (view === "ledger" && pendingLedgerCount > 0) return pendingLedgerCount;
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
                <span className="ff-brand-sub">v0.3.0 研发控制台</span>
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
          title="极速捕捉 (Ctrl+Shift+Space / N)"
          aria-label="极速捕捉"
        >
          <Plus size={18} strokeWidth={1.75} />
          {expanded ? <span>极速捕捉</span> : null}
          {expanded ? <kbd className="ff-kbd ff-kbd-on-cta">N</kbd> : null}
        </button>
      </div>

      <div className="ff-dock-divider" aria-hidden="true" />

      <nav className="ff-dock-group" aria-label="核心视图">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id && (!isDesktop || panelOpen);
          const count = badgeFor(item.id);
          const hasLedgerDot = !expanded && item.id === "ledger" && pendingLedgerCount > 0;
          const hasBoardDot = !expanded && item.id === "board" && pendingBoardCount > 0;
          return (
            <button
              key={item.id}
              type="button"
              className={`ff-dock-nav-btn ${isActive ? "is-active" : ""} ${expanded ? "is-expanded" : ""}`}
              onClick={() => onSelectView(item.id)}
              title={
                hasLedgerDot
                  ? `${item.label}（${pendingLedgerCount} 笔待确认/待审批）`
                  : hasBoardDot
                    ? `${item.label}（${pendingBoardCount} 项待复核/待拍板）`
                    : isDesktop && isActive
                      ? `${item.label}（再点收起面板）`
                      : item.label
              }
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
            >
              <span className="ff-icon-slot">
                <Icon size={isDesktop ? 18 : 16} strokeWidth={1.5} />
              </span>
              {expanded ? <span className="ff-dock-label">{item.label}</span> : null}
              {expanded && count !== null ? <span className="ff-dock-count ff-mono">{count}</span> : null}
              {hasLedgerDot || hasBoardDot ? <span className="ff-dock-badge-dot" aria-hidden="true" /> : null}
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

      {!isDesktop ? <div className="ff-dock-spacer" /> : null}
      <div className="ff-dock-divider" aria-hidden="true" />

      <div className="ff-dock-bottom">
        <button
          type="button"
          className={`ff-avatar-trigger ${syncOpen ? "is-open" : ""} ${expanded ? "is-expanded" : ""}`}
          onClick={onToggleSync}
          title={
            syncState === "synced"
              ? "账号、主题、AI 与同步设置（已同步）"
              : syncState === "syncing"
                ? "正在同步团队工作区…"
                : syncState === "error"
                  ? "云同步异常（点击查看设置）"
                  : "账号、主题、AI 与同步设置"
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
