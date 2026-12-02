import type { Bill, Note, Task } from "@fastflow/domain";
import type { ThemeMode } from "@fastflow/ui";
import {
  CheckSquare,
  Columns3,
  Feather,
  Folder,
  LayoutTemplate,
  Maximize2,
  Moon,
  RotateCcw,
  Search,
  Sun,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HostMode, InspectorSelection, WorkspaceProject, WorkspaceView } from "../types/workspace";
import { formatSignedMoney } from "../utils/format";

interface CommandPaletteProps {
  open: boolean;
  tasks: Task[];
  notes: Note[];
  bills: Bill[];
  projects: WorkspaceProject[];
  theme: ThemeMode;
  hostMode: HostMode;
  onClose: () => void;
  onNavigate: (view: WorkspaceView, selection?: InspectorSelection) => void;
  onToggleTheme: () => void;
  onToggleHost: () => void;
  onOpenTemplates: () => void;
  onResetDemo: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  meta: string;
  icon: typeof Search;
  action: () => void;
}

export function CommandPalette({
  open,
  tasks,
  notes,
  bills,
  projects,
  theme,
  hostMode,
  onClose,
  onNavigate,
  onToggleTheme,
  onToggleHost,
  onOpenTemplates,
  onResetDemo,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    const commands: PaletteItem[] = [
      {
        id: "cmd-tasks",
        group: "视图与指令",
        title: "前往待办列表",
        meta: "Tasks",
        icon: CheckSquare,
        action: () => onNavigate("tasks"),
      },
      {
        id: "cmd-board",
        group: "视图与指令",
        title: "前往团队看板（含本周 7 天视图）",
        meta: "Kanban",
        icon: Columns3,
        action: () => onNavigate("board"),
      },
      {
        id: "cmd-templates",
        group: "视图与指令",
        title: "打开任务编排模板库",
        meta: "Templates",
        icon: LayoutTemplate,
        action: () => onOpenTemplates(),
      },
      {
        id: "cmd-ledger",
        group: "视图与指令",
        title: "前往三层财务账本",
        meta: "Ledger",
        icon: Wallet,
        action: () => onNavigate("ledger"),
      },
      {
        id: "cmd-notes",
        group: "视图与指令",
        title: "前往闪念箱",
        meta: "Notes",
        icon: Feather,
        action: () => onNavigate("notes"),
      },
      {
        id: "cmd-theme",
        group: "视图与指令",
        title: theme === "light" ? "切换至 Warm Graphite 深色主题" : "切换至 Warm Paper 暖纸主题",
        meta: "主题",
        icon: theme === "light" ? Moon : Sun,
        action: () => onToggleTheme(),
      },
      {
        id: "cmd-host",
        group: "视图与指令",
        title: hostMode === "desktop-panel" ? "切换至 Web 全屏工作台态" : "切换至桌面随呼随隐浮窗态",
        meta: "宿主",
        icon: Maximize2,
        action: () => onToggleHost(),
      },
      {
        id: "cmd-reset",
        group: "视图与指令",
        title: "重置小团队演示数据",
        meta: "演示库",
        icon: RotateCcw,
        action: () => onResetDemo(),
      },
    ];

    const matchedCommands = q
      ? commands.filter((item) => `${item.title} ${item.meta}`.toLowerCase().includes(q))
      : commands.slice(0, 7);
    list.push(...matchedCommands);

    const matchedTasks = tasks
      .filter((task) => !q || task.title.toLowerCase().includes(q))
      .slice(0, q ? 8 : 4)
      .map<PaletteItem>((task) => ({
        id: `task-${task.id}`,
        group: "任务",
        title: task.title,
        meta: task.completed ? "已完成" : (task.dueDate ?? "待排期"),
        icon: CheckSquare,
        action: () => onNavigate("tasks", { type: "task", id: task.id }),
      }));
    list.push(...matchedTasks);

    const matchedBills = bills
      .filter((bill) => !q || `${bill.title} ${bill.category}`.toLowerCase().includes(q))
      .slice(0, q ? 8 : 4)
      .map<PaletteItem>((bill) => ({
        id: `bill-${bill.id}`,
        group: "财务流水",
        title: bill.title,
        meta: formatSignedMoney(bill.amount, bill.direction),
        icon: Wallet,
        action: () => onNavigate("ledger", { type: "bill", id: bill.id }),
      }));
    list.push(...matchedBills);

    const matchedNotes = notes
      .filter((note) => !q || `${note.content} ${note.tags.join(" ")}`.toLowerCase().includes(q))
      .slice(0, q ? 6 : 2)
      .map<PaletteItem>((note) => ({
        id: `note-${note.id}`,
        group: "闪念",
        title: note.content,
        meta: note.tags[0] ? `#${note.tags[0]}` : "闪念",
        icon: Feather,
        action: () => onNavigate("notes", { type: "note", id: note.id }),
      }));
    list.push(...matchedNotes);

    if (q) {
      const matchedProjects = projects
        .filter((project) => project.name.toLowerCase().includes(q))
        .map<PaletteItem>((project) => ({
          id: `proj-${project.id}`,
          group: "项目",
          title: project.name,
          meta: "团队项目",
          icon: Folder,
          action: () => onNavigate("board"),
        }));
      list.push(...matchedProjects);
    }

    return list;
  }, [
    bills,
    hostMode,
    notes,
    onNavigate,
    onOpenTemplates,
    onResetDemo,
    onToggleHost,
    onToggleTheme,
    projects,
    query,
    tasks,
    theme,
  ]);

  if (!open) return null;

  const safeIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  return (
    <div
      className="ff-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="全局命令与搜索面板"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ff-command-palette">
        <div className="ff-command-head">
          <Search size={16} strokeWidth={1.5} className="ff-muted-icon" />
          <input
            ref={inputRef}
            className="ff-command-input"
            aria-label="搜索任务、闪念、账单或指令"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIndex((prev) => (prev + 1) % Math.max(1, items.length));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIndex((prev) => (prev - 1 + Math.max(1, items.length)) % Math.max(1, items.length));
              } else if (event.key === "Enter") {
                event.preventDefault();
                const picked = items[safeIndex];
                if (picked) {
                  picked.action();
                  onClose();
                }
              } else if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder="搜索任务、账单、闪念或输入指令"
          />
          <kbd className="ff-kbd">Esc</kbd>
        </div>

        <div className="ff-command-list">
          {items.length === 0 ? (
            <p className="ff-empty-state">没有匹配的记录</p>
          ) : (
            items.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === safeIndex;
              const prevGroup = index > 0 ? items[index - 1]?.group : null;
              return (
                <div key={item.id}>
                  {item.group !== prevGroup ? <div className="ff-command-group-label">{item.group}</div> : null}
                  <button
                    type="button"
                    className={`ff-command-row ${isSelected ? "is-selected" : ""}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      item.action();
                      onClose();
                    }}
                  >
                    <span className="ff-icon-slot">
                      <Icon size={16} strokeWidth={1.5} />
                    </span>
                    <span className="ff-command-title">{item.title}</span>
                    <span className="ff-command-meta ff-mono">{item.meta}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <footer className="ff-command-footer" aria-label="快捷键参考">
          <span className="ff-keycap-item">
            <kbd className="ff-kbd">Ctrl+Shift+Space</kbd>
            <span>极速浮条</span>
          </span>
          <span className="ff-keycap-item">
            <kbd className="ff-kbd">N</kbd>
            <span>聚焦捕捉</span>
          </span>
          <span className="ff-keycap-item">
            <kbd className="ff-kbd">Ctrl+K</kbd>
            <span>命令检索</span>
          </span>
          <span className="ff-keycap-item">
            <kbd className="ff-kbd">Ctrl+Z</kbd>
            <span>撤销</span>
          </span>
          <span className="ff-keycap-item">
            <kbd className="ff-kbd">Esc</kbd>
            <span>收起</span>
          </span>
        </footer>
      </div>
    </div>
  );
}
