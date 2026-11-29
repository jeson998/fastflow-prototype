import type { HostMode } from "../types/workspace";

interface KeycapBarProps {
  hostMode: HostMode;
  syncStatus: string;
}

export function KeycapBar({ hostMode, syncStatus }: KeycapBarProps) {
  return (
    <footer className="ff-keycap-bar" aria-label="快捷键与状态">
      <div className="ff-keycap-group">
        <span className="ff-keycap-item">
          <kbd className="ff-kbd">N</kbd>
          <span>捕获</span>
        </span>
        <span className="ff-keycap-item">
          <kbd className="ff-kbd">Ctrl+K</kbd>
          <span>检索</span>
        </span>
        <span className="ff-keycap-item">
          <kbd className="ff-kbd">Ctrl+Z</kbd>
          <span>撤销</span>
        </span>
        <span className="ff-keycap-item">
          <kbd className="ff-kbd">Esc</kbd>
          <span>{hostMode === "desktop-panel" ? "收起浮窗" : "关闭抽屉"}</span>
        </span>
      </div>
      <span className="ff-keycap-status">{syncStatus}</span>
    </footer>
  );
}
