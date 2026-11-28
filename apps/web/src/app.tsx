import { parseCapture, type CaptureResult } from "@fastflow/ai";
import { createBill, createNote, createTask } from "@fastflow/application";
import type { Bill, Note, Task, TaskColumn } from "@fastflow/domain";
import {
  IndexedDbBillRepository,
  IndexedDbNoteRepository,
  IndexedDbOutboxRepository,
  IndexedDbRemoteChangeApplier,
  IndexedDbSessionStore,
  IndexedDbSyncCursorStore,
  IndexedDbTaskRepository,
  exportWorkspace,
  importWorkspace,
  initializeIndexedDbStorage,
} from "@fastflow/storage";
import { FastFlowApiClient, syncWorkspace, type AuthSession, type SyncEntityType } from "@fastflow/sync";
import type { ThemeMode } from "@fastflow/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  detectDesktopWindowRole,
  getPanelState,
  getSystemTheme,
  listenPanelCommand,
  listenPanelStateChanged,
  panelHide,
  panelSetBlurLock,
  panelSetSizeGroup,
  panelSyncState,
  panelTogglePin,
  type ThemePreference,
} from "./bridge/tauri";
import { CommandPalette } from "./components/CommandPalette";
import { ContextInspector } from "./components/ContextInspector";
import { Dock } from "./components/Dock";
import { DockWindow } from "./components/DockWindow";
import { KanbanView, type KanbanTaskPatch } from "./components/KanbanView";
import { KeycapBar } from "./components/KeycapBar";
import { LedgerView } from "./components/LedgerView";
import { NotesView } from "./components/NotesView";
import { SyncPopover } from "./components/SyncPopover";
import { TopCaptureBar, type CaptureOverride } from "./components/TopCaptureBar";
import { TasksView } from "./components/TasksView";
import { WindowResizeHandles } from "./components/WindowResizeHandles";
import { createDemoWorkspaceSeed, DEFAULT_MEMBERS, DEFAULT_PROJECTS } from "./data/seed";
import type {
  BillExtra,
  HostMode,
  InspectorSelection,
  LedgerScope,
  LedgerTypeFilter,
  ReimbursementStatus,
  TaskExtra,
  TaskFilterTab,
  WorkspaceMetaStore,
  WorkspaceView,
} from "./types/workspace";
import { DEMO_MONTH, DEMO_TODAY, resolveDueTextToDate } from "./utils/format";

const taskRepository = new IndexedDbTaskRepository();
const noteRepository = new IndexedDbNoteRepository();
const billRepository = new IndexedDbBillRepository();
const outboxRepository = new IndexedDbOutboxRepository();
const sessionStore = new IndexedDbSessionStore();
const cursorStore = new IndexedDbSyncCursorStore();
const remoteChangeApplier = new IndexedDbRemoteChangeApplier();
const apiUrl = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8787";

const META_STORAGE_KEY = "fastflow.workspace.meta.v1";
const THEME_STORAGE_KEY = "fastflow.theme.v1";
const HOST_STORAGE_KEY = "fastflow.host.v1";

function createId(): string {
  return crypto.randomUUID();
}

function readInitialThemePreference(): ThemePreference {
  const param = new URLSearchParams(window.location.search).get("theme");
  if (param === "dark" || param === "light" || param === "system") return param;
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "dark" || saved === "light") return saved;
  return "system";
}

function readInitialHost(): HostMode {
  const param = new URLSearchParams(window.location.search).get("host");
  if (param === "web") return "web";
  if (param === "panel" || param === "desktop-panel") return "desktop-panel";
  const saved = window.localStorage.getItem(HOST_STORAGE_KEY);
  if (saved === "web" || saved === "desktop-panel") return saved;
  return "desktop-panel";
}

function loadMetaStore(): WorkspaceMetaStore {
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceMetaStore>;
      if (parsed && parsed.version === 1) {
        return {
          version: 1,
          seeded: Boolean(parsed.seeded),
          members: parsed.members?.length ? parsed.members : DEFAULT_MEMBERS,
          projects: parsed.projects?.length ? parsed.projects : DEFAULT_PROJECTS,
          taskExtras: parsed.taskExtras ?? {},
          billExtras: parsed.billExtras ?? {},
        };
      }
    }
  } catch {
    /* Fall back to default metadata store */
  }
  return {
    version: 1,
    seeded: false,
    members: DEFAULT_MEMBERS,
    projects: DEFAULT_PROJECTS,
    taskExtras: {},
    billExtras: {},
  };
}

function saveMetaStore(meta: WorkspaceMetaStore): void {
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    /* Storage quota ignore */
  }
}

export function App() {
  const windowRole = detectDesktopWindowRole();
  if (windowRole === "dock") {
    return <DockWindow />;
  }
  return <WorkspaceApp isNativePanel={windowRole === "panel"} />;
}

function WorkspaceApp({ isNativePanel }: { isNativePanel: boolean }) {
  const [themePreference, setThemePreference] = useState<ThemePreference>(readInitialThemePreference);
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(getSystemTheme);
  const theme: ThemeMode = themePreference === "system" ? systemTheme : themePreference;
  const [hostMode, setHostMode] = useState<HostMode>(() => (isNativePanel ? "desktop-panel" : readInitialHost()));
  const [panelOpen, setPanelOpen] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

  const [view, setView] = useState<WorkspaceView>("tasks");
  const [taskFilterTab, setTaskFilterTab] = useState<TaskFilterTab>("today");
  const [onlyMine, setOnlyMine] = useState(false);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string | null>(null);

  const [ledgerScope, setLedgerScope] = useState<LedgerScope>("team");
  const [ledgerProjectId, setLedgerProjectId] = useState<string>("p-core");
  const [ledgerMonth, setLedgerMonth] = useState<string>(DEMO_MONTH);
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<LedgerTypeFilter>("all");

  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [meta, setMeta] = useState<WorkspaceMetaStore>(loadMetaStore);

  const [selection, setSelection] = useState<InspectorSelection>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);

  const [captureText, setCaptureText] = useState("");
  const [captureOverride, setCaptureOverride] = useState<CaptureOverride>("auto");
  const [captureError, setCaptureError] = useState("");
  const [captureToast, setCaptureToast] = useState("");

  const [session, setSession] = useState<AuthSession | null>(null);
  const [syncStatus, setSyncStatus] = useState("本地工作区已就绪");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  const captureInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastSizeGroupRef = useRef<"workspace" | "kanban">("workspace");

  function showToast(message: string) {
    setCaptureToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setCaptureToast(""), 2800);
  }

  function updateMeta(updater: (prev: WorkspaceMetaStore) => WorkspaceMetaStore) {
    setMeta((prev) => {
      const next = updater(prev);
      saveMetaStore(next);
      return next;
    });
  }

  async function seedWorkspace() {
    const demo = createDemoWorkspaceSeed();
    await Promise.all([
      taskRepository.replaceAll(demo.tasks),
      noteRepository.replaceAll(demo.notes),
      billRepository.replaceAll(demo.bills),
    ]);
    saveMetaStore(demo.meta);
    setTasks(demo.tasks);
    setNotes(demo.notes);
    setBills(demo.bills);
    setMeta(demo.meta);
    setSelection(null);
  }

  async function loadWorkspace() {
    await initializeIndexedDbStorage();
    const [loadedTasks, loadedNotes, loadedBills, storedSession] = await Promise.all([
      taskRepository.list(),
      noteRepository.list(),
      billRepository.list(),
      sessionStore.get(),
    ]);
    const currentMeta = loadMetaStore();
    if (loadedTasks.length === 0 && loadedNotes.length === 0 && loadedBills.length === 0 && !currentMeta.seeded) {
      await seedWorkspace();
    } else {
      setTasks(loadedTasks);
      setNotes(loadedNotes);
      setBills(loadedBills);
      setMeta(currentMeta);
    }
    setSession(storedSession);
    setSyncStatus(storedSession ? `已登录 ${storedSession.user.displayName}` : "本地工作区 · 自动保存");
  }

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (themePreference === "system") {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    }
  }, [theme, themePreference]);

  useEffect(() => {
    document.documentElement.dataset.host = isNativePanel ? "desktop-panel" : hostMode;
    if (isNativePanel) {
      document.documentElement.dataset.window = "panel";
      setPanelOpen(true);
    } else {
      delete document.documentElement.dataset.window;
      window.localStorage.setItem(HOST_STORAGE_KEY, hostMode);
      if (hostMode === "web") setPanelOpen(true);
    }
  }, [hostMode, isNativePanel]);

  useEffect(() => {
    if (!isNativePanel) return;
    let active = true;
    let unlistenCmd: (() => void) | null = null;
    let unlistenState: (() => void) | null = null;

    void getPanelState().then((initial) => {
      if (!active || !initial) return;
      setPinned(initial.pinned);
    });

    void listenPanelCommand((cmd) => {
      if (!active) return;
      if (cmd.kind === "select-view") {
        lastSizeGroupRef.current = cmd.view === "board" ? "kanban" : "workspace";
        setView(cmd.view);
        setSelection(null);
      } else if (cmd.kind === "capture") {
        requestAnimationFrame(() => captureInputRef.current?.focus());
      } else if (cmd.kind === "search") {
        setCommandOpen(true);
      } else if (cmd.kind === "set-theme") {
        setThemePreference(cmd.theme);
      } else if (cmd.kind === "toggle-sync") {
        setSyncOpen((prev) => !prev);
      }
    }).then((dispose) => {
      if (active) unlistenCmd = dispose;
      else dispose();
    });

    void listenPanelStateChanged((next) => {
      if (!active) return;
      setPinned(next.pinned);
      if (next.theme === "light" || next.theme === "dark") {
        setThemePreference((prev) => (prev === next.theme ? prev : next.theme));
      }
    }).then((dispose) => {
      if (active) unlistenState = dispose;
      else dispose();
    });

    return () => {
      active = false;
      if (unlistenCmd) unlistenCmd();
      if (unlistenState) unlistenState();
    };
  }, [isNativePanel]);

  useEffect(() => {
    if (!isNativePanel) return;
    void panelSyncState({
      view,
      theme: themePreference === "system" ? "system" : theme,
      pinned,
      syncConnected: Boolean(session),
    });
  }, [isNativePanel, view, theme, themePreference, pinned, session]);

  useEffect(() => {
    if (!isNativePanel) return;
    const nextGroup: "workspace" | "kanban" = view === "board" ? "kanban" : "workspace";
    if (lastSizeGroupRef.current === nextGroup) return;
    lastSizeGroupRef.current = nextGroup;
    void panelSetSizeGroup(nextGroup);
  }, [isNativePanel, view]);

  useEffect(() => {
    void loadWorkspace().catch(() => setCaptureError("本地存储初始化失败，请检查浏览器权限"));
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable === true;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPanelOpen(true);
        setCommandOpen((open) => !open);
        return;
      }

      if (event.key === "Escape") {
        if (commandOpen) {
          setCommandOpen(false);
        } else if (syncOpen) {
          setSyncOpen(false);
        } else if (selection) {
          setSelection(null);
        } else if (captureText) {
          setCaptureText("");
          setCaptureOverride("auto");
          setCaptureError("");
        } else if (isNativePanel) {
          void panelHide();
        } else if (hostMode === "desktop-panel" && panelOpen) {
          setPanelOpen(false);
        }
        return;
      }

      if (!inEditable && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setPanelOpen(true);
        requestAnimationFrame(() => captureInputRef.current?.focus());
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [captureText, commandOpen, hostMode, isNativePanel, panelOpen, selection, syncOpen]);

  async function synchronize(activeSession = session) {
    if (!activeSession) return;
    setSyncStatus("正在同步…");
    try {
      const client = new FastFlowApiClient(apiUrl, () => activeSession.token);
      const result = await syncWorkspace(
        activeSession.workspaceId,
        outboxRepository,
        client,
        cursorStore,
        remoteChangeApplier,
      );
      await loadWorkspace();
      setSyncStatus(`已同步 · 上传 ${result.sent} / 下载 ${result.received}`);
    } catch (reason) {
      setSyncStatus("同步待重试（本地已保存）");
      setAuthError(reason instanceof Error ? reason.message : "同步失败");
    }
  }

  async function enqueueChange(entityType: SyncEntityType, entity: Task | Note | Bill) {
    if (!session) return;
    await outboxRepository.enqueue({
      id: createId(),
      workspaceId: session.workspaceId,
      deviceId: session.deviceId,
      entityType,
      entityId: entity.id,
      operation: "upsert",
      version: entity.version,
      payload: entity,
      occurredAt: new Date().toISOString(),
    });
  }

  function resolveProjectId(query: string | null): string | null {
    if (!query) return null;
    const lower = query.toLowerCase();
    const matched = meta.projects.find(
      (project) => project.name.toLowerCase().includes(lower) || lower.includes(project.name.toLowerCase()),
    );
    return matched?.id ?? null;
  }

  function resolveMemberId(query: string | null): string {
    if (!query) return "me";
    const lower = query.toLowerCase();
    const matched = meta.members.find((member) => member.name.toLowerCase().includes(lower) || member.short === query);
    return matched?.id ?? "me";
  }

  const parsedCapture = useMemo(() => parseCapture(captureText), [captureText]);

  async function handleCaptureSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCaptureError("");
    const trimmed = captureText.trim();
    if (!trimmed) return;
    const parsed = parsedCapture;
    if (!parsed) return;

    if (parsed.kind === "command") {
      const cmd = parsed.command ?? "";
      if (cmd === "kanban" || cmd === "board") setView("board");
      else if (cmd === "ledger" || cmd === "bill") setView("ledger");
      else if (cmd === "notes" || cmd === "note") setView("notes");
      else if (cmd === "tasks" || cmd === "today") setView("tasks");
      else if (cmd === "dark") setThemePreference("dark");
      else if (cmd === "light") setThemePreference("light");
      else if (cmd === "system") setThemePreference("system");
      else setCommandOpen(true);
      setCaptureText("");
      setCaptureOverride("auto");
      return;
    }

    const common = {
      idGenerator: { next: createId },
      clock: { now: () => new Date() },
      deviceId: session?.deviceId ?? null,
    };

    const createOne = async (item: CaptureResult, forcedKind?: "task" | "note" | "bill") => {
      const targetKind = forcedKind ?? (item.kind === "bill" || item.kind === "note" ? item.kind : "task");
      const projectId = resolveProjectId(item.projectQuery);
      const memberId = resolveMemberId(item.assigneeQuery);

      if (targetKind === "task") {
        const dueDate = resolveDueTextToDate(item.dueText);
        const task = await createTask(
          {
            title: item.title || trimmed,
            projectId,
            assigneeId: memberId,
            priority: item.priority,
            dueDate,
            column: "week",
          },
          { taskRepository, ...common },
        );
        setTasks((prev) => [task, ...prev]);
        updateMeta((prev) => ({
          ...prev,
          taskExtras: {
            ...prev.taskExtras,
            [task.id]: { subtasks: [], blockedByIds: [], startDate: DEMO_TODAY, sourceNoteId: null, summary: "" },
          },
        }));
        await enqueueChange("task", task);
        showToast(`已创建待办「${task.title.slice(0, 14)}」`);
      } else if (targetKind === "note") {
        const note = await createNote(
          { content: item.title || trimmed, tags: item.tags },
          { noteRepository, ...common },
        );
        setNotes((prev) => [note, ...prev]);
        await enqueueChange("note", note);
        showToast("已记录至闪念箱");
      } else {
        const amountValue = item.amount ?? 0;
        if (amountValue <= 0) {
          throw new Error("转为账单需要包含有效金额，例如 48.5 或 1200元");
        }
        const bill = await createBill(
          {
            title: item.title || trimmed,
            amount: amountValue,
            direction: item.direction ?? "out",
            category: item.category ?? undefined,
            projectId,
            ownerId: memberId,
            date: DEMO_TODAY,
          },
          { billRepository, ...common },
        );
        setBills((prev) => [bill, ...prev]);
        const scope: LedgerScope = projectId ? "project" : item.reimbursable ? "team" : ledgerScope;
        updateMeta((prev) => ({
          ...prev,
          billExtras: {
            ...prev.billExtras,
            [bill.id]: {
              scope,
              reimbursementStatus: item.reimbursable ? "approving" : "none",
              receiptNote: item.reimbursable ? "快速捕获标记为待报销" : "",
              payerId: memberId,
            },
          },
        }));
        await enqueueChange("bill", bill);
        showToast(`已记账 ${bill.title}`);
      }
    };

    try {
      if (parsed.kind === "mixed" && captureOverride === "auto") {
        for (const component of parsed.components) {
          await createOne(component);
        }
      } else {
        const forced = captureOverride === "auto" ? undefined : captureOverride;
        await createOne(parsed, forced);
      }
      setCaptureText("");
      setCaptureOverride("auto");
      void synchronize();
    } catch (reason) {
      setCaptureError(reason instanceof Error ? reason.message : "创建失败");
    }
  }

  async function toggleTask(task: Task) {
    const completed = !task.completed;
    const updated: Task = {
      ...task,
      completed,
      column: completed ? "done" : "week",
      updatedAt: new Date().toISOString(),
      version: task.version + 1,
      deviceId: session?.deviceId ?? task.deviceId,
    };
    await taskRepository.save(updated);
    setTasks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    await enqueueChange("task", updated);
  }

  async function updateTask(task: Task, extraPatch?: Partial<TaskExtra>) {
    const updated: Task = {
      ...task,
      updatedAt: new Date().toISOString(),
      version: task.version + 1,
      deviceId: session?.deviceId ?? task.deviceId,
    };
    await taskRepository.save(updated);
    setTasks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    if (extraPatch) {
      updateMeta((prev) => {
        const current = prev.taskExtras[task.id] ?? {
          subtasks: [],
          blockedByIds: [],
          startDate: null,
          sourceNoteId: null,
          summary: "",
        };
        return {
          ...prev,
          taskExtras: { ...prev.taskExtras, [task.id]: { ...current, ...extraPatch } },
        };
      });
    }
    await enqueueChange("task", updated);
  }

  async function moveTask(
    taskId: string,
    column: Exclude<TaskColumn, null>,
    beforeTaskId?: string | null,
    patch?: KanbanTaskPatch,
  ) {
    const target = tasks.find((item) => item.id === taskId);
    if (!target) return;
    const updated: Task = {
      ...target,
      projectId: patch && "projectId" in patch ? (patch.projectId ?? null) : target.projectId,
      assigneeId: patch?.assigneeId ?? target.assigneeId,
      priority: patch && "priority" in patch ? (patch.priority ?? null) : target.priority,
      column,
      completed: column === "done",
      updatedAt: new Date().toISOString(),
      version: target.version + 1,
      deviceId: session?.deviceId ?? target.deviceId,
    };
    await taskRepository.save(updated);
    setTasks((prev) => {
      const rest = prev.filter((item) => item.id !== taskId);
      if (beforeTaskId) {
        const idx = rest.findIndex((item) => item.id === beforeTaskId);
        if (idx >= 0) {
          rest.splice(idx, 0, updated);
          return rest;
        }
      }
      return [updated, ...rest];
    });
    await enqueueChange("task", updated);
  }

  async function quickCreateColumnTask(title: string, column: Exclude<TaskColumn, null>, patch?: KanbanTaskPatch) {
    const task = await createTask(
      {
        title,
        assigneeId: patch?.assigneeId ?? "me",
        projectId: patch && "projectId" in patch ? (patch.projectId ?? null) : selectedProjectFilter,
        priority: patch?.priority ?? null,
        column,
        dueDate: column === "week" ? DEMO_TODAY : null,
      },
      {
        taskRepository,
        idGenerator: { next: createId },
        clock: { now: () => new Date() },
        deviceId: session?.deviceId ?? null,
      },
    );
    setTasks((prev) => [task, ...prev]);
    updateMeta((prev) => ({
      ...prev,
      taskExtras: {
        ...prev.taskExtras,
        [task.id]: { subtasks: [], blockedByIds: [], startDate: DEMO_TODAY, sourceNoteId: null, summary: "" },
      },
    }));
    await enqueueChange("task", task);
  }

  async function deleteTask(task: Task) {
    await taskRepository.remove(task.id);
    setTasks((prev) => prev.filter((item) => item.id !== task.id));
    if (selection?.type === "task" && selection.id === task.id) setSelection(null);
    if (session) {
      await outboxRepository.enqueue({
        id: createId(),
        workspaceId: session.workspaceId,
        deviceId: session.deviceId,
        entityType: "task",
        entityId: task.id,
        operation: "delete",
        version: task.version + 1,
        payload: null,
        occurredAt: new Date().toISOString(),
      });
    }
  }

  async function updateBill(bill: Bill, extraPatch?: Partial<BillExtra>) {
    const updated: Bill = {
      ...bill,
      version: bill.version + 1,
      deviceId: session?.deviceId ?? bill.deviceId,
    };
    await billRepository.save(updated);
    setBills((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    if (extraPatch) {
      updateMeta((prev) => {
        const current = prev.billExtras[bill.id] ?? {
          scope: bill.projectId ? "project" : "team",
          reimbursementStatus: "none",
          receiptNote: "",
          payerId: bill.ownerId,
        };
        return {
          ...prev,
          billExtras: { ...prev.billExtras, [bill.id]: { ...current, ...extraPatch } },
        };
      });
    }
    await enqueueChange("bill", updated);
  }

  function advanceReimbursement(billId: string, nextStatus: ReimbursementStatus) {
    const bill = bills.find((item) => item.id === billId);
    if (!bill) return;
    void updateBill(bill, { reimbursementStatus: nextStatus });
    showToast(`报销状态已推进`);
  }

  async function deleteBill(bill: Bill) {
    await billRepository.remove(bill.id);
    setBills((prev) => prev.filter((item) => item.id !== bill.id));
    if (selection?.type === "bill" && selection.id === bill.id) setSelection(null);
  }

  async function updateNote(note: Note) {
    const updated: Note = {
      ...note,
      updatedAt: new Date().toISOString(),
      version: note.version + 1,
      deviceId: session?.deviceId ?? note.deviceId,
    };
    await noteRepository.save(updated);
    setNotes((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    await enqueueChange("note", updated);
  }

  async function deleteNote(note: Note) {
    await noteRepository.remove(note.id);
    setNotes((prev) => prev.filter((item) => item.id !== note.id));
    if (selection?.type === "note" && selection.id === note.id) setSelection(null);
  }

  async function convertNoteToTask(note: Note) {
    const common = {
      idGenerator: { next: createId },
      clock: { now: () => new Date() },
      deviceId: session?.deviceId ?? null,
    };
    const projectId = resolveProjectId(note.tags[0] ?? null);
    const task = await createTask(
      {
        title: note.content.slice(0, 48),
        projectId,
        assigneeId: "me",
        column: "week",
        dueDate: DEMO_TODAY,
      },
      { taskRepository, ...common },
    );
    const updatedNote: Note = {
      ...note,
      status: "converted",
      links: [...note.links, { type: "task", id: task.id }],
      convertedTo: [...note.convertedTo, { type: "task", id: task.id }],
      updatedAt: new Date().toISOString(),
      version: note.version + 1,
      deviceId: session?.deviceId ?? note.deviceId,
    };
    await noteRepository.save(updatedNote);
    setTasks((prev) => [task, ...prev]);
    setNotes((prev) => prev.map((item) => (item.id === note.id ? updatedNote : item)));
    updateMeta((prev) => ({
      ...prev,
      taskExtras: {
        ...prev.taskExtras,
        [task.id]: {
          subtasks: [],
          blockedByIds: [],
          startDate: DEMO_TODAY,
          sourceNoteId: note.id,
          summary: note.content,
        },
      },
    }));
    await enqueueChange("task", task);
    await enqueueChange("note", updatedNote);
    showToast("闪念已流转为待办并保留溯源");
  }

  async function convertNoteToBill(note: Note) {
    const parsed = parseCapture(note.content);
    const amount = parsed?.amount ?? 100;
    const projectId = resolveProjectId(note.tags[0] ?? null);
    const bill = await createBill(
      {
        title: (parsed?.title || note.content).slice(0, 40),
        amount,
        direction: parsed?.direction ?? "out",
        category: parsed?.category ?? "办公",
        projectId,
        ownerId: "me",
        date: DEMO_TODAY,
        sourceNoteId: note.id,
      },
      {
        billRepository,
        idGenerator: { next: createId },
        clock: { now: () => new Date() },
        deviceId: session?.deviceId ?? null,
      },
    );
    const updatedNote: Note = {
      ...note,
      status: "converted",
      links: [...note.links, { type: "bill", id: bill.id }],
      convertedTo: [...note.convertedTo, { type: "bill", id: bill.id }],
      updatedAt: new Date().toISOString(),
      version: note.version + 1,
      deviceId: session?.deviceId ?? note.deviceId,
    };
    await noteRepository.save(updatedNote);
    setBills((prev) => [bill, ...prev]);
    setNotes((prev) => prev.map((item) => (item.id === note.id ? updatedNote : item)));
    updateMeta((prev) => ({
      ...prev,
      billExtras: {
        ...prev.billExtras,
        [bill.id]: {
          scope: projectId ? "project" : "team",
          reimbursementStatus: "approving",
          receiptNote: `由闪念转换：${note.content}`,
          payerId: "me",
        },
      },
    }));
    await enqueueChange("bill", bill);
    await enqueueChange("note", updatedNote);
    showToast("闪念已流转为账单并保留溯源");
  }

  async function handleAuthenticate(event: FormEvent<HTMLFormElement>, action: "login" | "register") {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const client = new FastFlowApiClient(apiUrl, () => null);
      const auth =
        action === "register"
          ? await client.register({
              email: authEmail,
              password: authPassword,
              displayName: displayName || authEmail.split("@")[0] || "FastFlow 成员",
            })
          : await client.login({ email: authEmail, password: authPassword });
      const authorizedClient = new FastFlowApiClient(apiUrl, () => auth.token);
      const device = await authorizedClient.createDevice({ name: "FastFlow Web", platform: "web" });
      const nextSession: AuthSession = { ...auth, deviceId: device.id };
      await sessionStore.set(nextSession);
      setSession(nextSession);
      setSyncStatus("已登录，正在同步…");
      await synchronize(nextSession);
      setAuthPassword("");
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : "连接云同步服务失败");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (session) {
      try {
        await new FastFlowApiClient(apiUrl, () => session.token).logout();
      } catch {
        /* Local logout succeeds offline */
      }
    }
    await sessionStore.clear();
    setSession(null);
    setSyncStatus("本地工作区 · 自动保存");
  }

  async function handleExport() {
    try {
      const snapshot = await exportWorkspace();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
      const anchor = document.createElement("a");
      anchor.href = URL.createObjectURL(blob);
      anchor.download = `fastflow-backup-${DEMO_TODAY}.json`;
      anchor.click();
      URL.revokeObjectURL(anchor.href);
      showToast("已导出 JSON 备份");
    } catch {
      setAuthError("导出备份失败");
    }
  }

  async function handleImport(file: File | undefined) {
    if (!file) return;
    try {
      await importWorkspace(JSON.parse(await file.text()));
      await loadWorkspace();
      setSyncOpen(false);
      showToast("已恢复备份工作区");
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : "导入备份失败");
    }
  }

  async function handleResetDemo() {
    await seedWorkspace();
    setSyncOpen(false);
    setView("tasks");
    setLedgerScope("team");
    setLedgerMonth(DEMO_MONTH);
    showToast("已重置小团队演示数据");
  }

  function handleSelectView(nextView: WorkspaceView) {
    if (hostMode === "desktop-panel" && view === nextView && panelOpen) {
      setPanelOpen(false);
      return;
    }
    setView(nextView);
    setPanelOpen(true);
    setSelection(null);
  }

  function handleNavigateSelection(next: InspectorSelection) {
    if (!next) {
      setSelection(null);
      return;
    }
    setPanelOpen(true);
    if (next.type === "task") setView("tasks");
    else if (next.type === "bill") setView("ledger");
    else if (next.type === "note") setView("notes");
    setSelection(next);
  }

  const activeTaskCount = useMemo(() => tasks.filter((item) => !item.completed).length, [tasks]);
  const inboxNoteCount = useMemo(() => notes.filter((item) => item.status === "inbox").length, [notes]);
  const pendingReimburseCount = useMemo(
    () =>
      bills.filter((bill) => {
        const status = meta.billExtras[bill.id]?.reimbursementStatus;
        return status === "pending" || status === "approving" || status === "payout";
      }).length,
    [bills, meta.billExtras],
  );
  const currentMember = meta.members[0] ?? DEFAULT_MEMBERS[0]!;
  const isBoardWide = hostMode === "desktop-panel" && view === "board";

  return (
    <div
      className={`ff-stage ${isNativePanel ? "is-native-panel-stage" : hostMode === "desktop-panel" ? "is-desktop-stage" : "is-web-stage"}`}
      data-host={hostMode}
      data-panel-open={panelOpen ? "true" : "false"}
      onClick={(event) => {
        if (!isNativePanel && hostMode === "desktop-panel" && panelOpen && event.target === event.currentTarget) {
          setPanelOpen(false);
          setSyncOpen(false);
        }
      }}
    >
      <div className={`ff-shell-frame ${isBoardWide && !isNativePanel ? "is-board-wide" : ""}`}>
        {!isNativePanel ? (
          <div className="ff-dock-column">
            <Dock
              hostMode={hostMode}
              panelOpen={panelOpen}
              sidebarExpanded={sidebarExpanded}
              activeView={view}
              theme={theme}
              currentMember={currentMember}
              projects={meta.projects}
              selectedProjectFilter={selectedProjectFilter}
              syncConnected={Boolean(session)}
              syncOpen={syncOpen}
              taskCount={activeTaskCount}
              noteCount={inboxNoteCount}
              reimburseCount={pendingReimburseCount}
              onQuickCapture={() => {
                setPanelOpen(true);
                requestAnimationFrame(() => captureInputRef.current?.focus());
              }}
              onSelectView={handleSelectView}
              onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
              onOpenCommand={() => {
                setPanelOpen(true);
                setCommandOpen(true);
              }}
              onToggleTheme={() => setThemePreference(theme === "light" ? "dark" : "light")}
              onToggleHost={() => setHostMode((prev) => (prev === "desktop-panel" ? "web" : "desktop-panel"))}
              onToggleSync={() => setSyncOpen((prev) => !prev)}
              onSelectProjectFilter={(projectId) => setSelectedProjectFilter(projectId)}
            />

            <SyncPopover
              open={syncOpen}
              session={session}
              syncStatus={syncStatus}
              authEmail={authEmail}
              authPassword={authPassword}
              displayName={displayName}
              authBusy={authBusy}
              authError={authError}
              fileInputRef={fileInputRef}
              onClose={() => setSyncOpen(false)}
              onAuthEmailChange={setAuthEmail}
              onAuthPasswordChange={setAuthPassword}
              onDisplayNameChange={setDisplayName}
              onAuthenticate={(event, action) => void handleAuthenticate(event, action)}
              onSyncNow={() => void synchronize()}
              onLogout={() => void handleLogout()}
              onExport={() => void handleExport()}
              onImport={(file) => void handleImport(file)}
              onResetDemo={() => void handleResetDemo()}
            />
          </div>
        ) : null}

        {!isNativePanel && hostMode === "desktop-panel" && !panelOpen ? (
          <div className="ff-collapsed-hint" role="status">
            <button type="button" className="ff-summon-pill" onClick={() => setPanelOpen(true)}>
              <span className="ff-flow-rule-inline" aria-hidden="true" />
              <span>面板已收起，点击左侧 Dock 或按</span>
              <kbd className="ff-kbd">N</kbd>
              <span>随呼快流</span>
            </button>
          </div>
        ) : null}

        <main
          className={`ff-work-panel ${panelOpen || isNativePanel ? "is-open" : "is-collapsed"} ${selection ? "has-inspector" : ""}`}
          aria-hidden={!isNativePanel && hostMode === "desktop-panel" && !panelOpen}
        >
          {isNativePanel ? <WindowResizeHandles /> : null}

          <TopCaptureBar
            hostMode={hostMode}
            isNativePanel={isNativePanel}
            pinned={pinned}
            activeView={view}
            theme={theme}
            inputRef={captureInputRef}
            value={captureText}
            overrideKind={captureOverride}
            parsed={parsedCapture}
            error={captureError}
            captureToast={captureToast}
            onSelectView={(nextView) => {
              setView(nextView);
              setPanelOpen(true);
              setSelection(null);
            }}
            onChange={(next) => {
              setCaptureText(next);
              setCaptureOverride("auto");
              setCaptureError("");
            }}
            onOverrideChange={setCaptureOverride}
            onSubmit={(event) => void handleCaptureSubmit(event)}
            onOpenCommand={() => setCommandOpen(true)}
            onToggleTheme={() => setThemePreference(theme === "light" ? "dark" : "light")}
            onToggleHost={() => setHostMode((prev) => (prev === "desktop-panel" ? "web" : "desktop-panel"))}
            onTogglePin={() => {
              void panelTogglePin().then((next) => {
                if (typeof next === "boolean") setPinned(next);
              });
            }}
            onCollapsePanel={() => {
              if (isNativePanel) void panelHide();
              else setPanelOpen(false);
            }}
          />

          {isNativePanel && syncOpen ? (
            <div className="ff-native-sync-anchor">
              <SyncPopover
                open={syncOpen}
                session={session}
                syncStatus={syncStatus}
                authEmail={authEmail}
                authPassword={authPassword}
                displayName={displayName}
                authBusy={authBusy}
                authError={authError}
                fileInputRef={fileInputRef}
                onClose={() => setSyncOpen(false)}
                onAuthEmailChange={setAuthEmail}
                onAuthPasswordChange={setAuthPassword}
                onDisplayNameChange={setDisplayName}
                onAuthenticate={(event, action) => void handleAuthenticate(event, action)}
                onSyncNow={() => void synchronize()}
                onLogout={() => void handleLogout()}
                onExport={() => void handleExport()}
                onImport={(file) => void handleImport(file)}
                onResetDemo={() => void handleResetDemo()}
                onBeforeFileDialog={() => void panelSetBlurLock(true)}
                onAfterFileDialog={() => void panelSetBlurLock(false)}
              />
            </div>
          ) : null}

          <div className="ff-panel-body">
            <div className="ff-panel-content">
              {view === "tasks" ? (
                <TasksView
                  tasks={tasks}
                  taskExtras={meta.taskExtras}
                  projects={meta.projects}
                  members={meta.members}
                  filterTab={taskFilterTab}
                  onlyMine={onlyMine}
                  selectedProjectFilter={selectedProjectFilter}
                  selectedTaskId={selection?.type === "task" ? selection.id : null}
                  onFilterTabChange={setTaskFilterTab}
                  onOnlyMineChange={setOnlyMine}
                  onClearProjectFilter={() => setSelectedProjectFilter(null)}
                  onToggleTask={(task) => void toggleTask(task)}
                  onSelectTask={(taskId) =>
                    setSelection((prev) =>
                      prev?.type === "task" && prev.id === taskId ? null : { type: "task", id: taskId },
                    )
                  }
                  onFocusCapture={() => captureInputRef.current?.focus()}
                />
              ) : null}

              {view === "board" ? (
                <KanbanView
                  tasks={tasks}
                  bills={bills}
                  taskExtras={meta.taskExtras}
                  projects={meta.projects}
                  members={meta.members}
                  selectedProjectFilter={selectedProjectFilter}
                  selectedTaskId={selection?.type === "task" ? selection.id : null}
                  onSelectTask={(taskId) =>
                    setSelection((prev) =>
                      prev?.type === "task" && prev.id === taskId ? null : { type: "task", id: taskId },
                    )
                  }
                  onMoveTask={(taskId, column, beforeTaskId, patch) =>
                    void moveTask(taskId, column, beforeTaskId, patch)
                  }
                  onQuickCreateTask={quickCreateColumnTask}
                />
              ) : null}

              {view === "ledger" ? (
                <LedgerView
                  bills={bills}
                  billExtras={meta.billExtras}
                  projects={meta.projects}
                  members={meta.members}
                  scope={ledgerScope}
                  scopeProjectId={ledgerProjectId}
                  monthKey={ledgerMonth}
                  typeFilter={ledgerTypeFilter}
                  selectedBillId={selection?.type === "bill" ? selection.id : null}
                  onScopeChange={setLedgerScope}
                  onScopeProjectChange={setLedgerProjectId}
                  onMonthChange={setLedgerMonth}
                  onTypeFilterChange={setLedgerTypeFilter}
                  onSelectBill={(billId) =>
                    setSelection((prev) =>
                      prev?.type === "bill" && prev.id === billId ? null : { type: "bill", id: billId },
                    )
                  }
                  onAdvanceReimbursement={advanceReimbursement}
                />
              ) : null}

              {view === "notes" ? (
                <NotesView
                  notes={notes}
                  tasks={tasks}
                  bills={bills}
                  selectedNoteId={selection?.type === "note" ? selection.id : null}
                  onSelectNote={(noteId) =>
                    setSelection((prev) =>
                      prev?.type === "note" && prev.id === noteId ? null : { type: "note", id: noteId },
                    )
                  }
                  onTogglePin={(note) => void updateNote({ ...note, pinned: !note.pinned })}
                  onConvertToTask={(note) => void convertNoteToTask(note)}
                  onConvertToBill={(note) => void convertNoteToBill(note)}
                  onJumpToConverted={(type, id) => handleNavigateSelection({ type, id })}
                  onFocusCapture={() => captureInputRef.current?.focus()}
                />
              ) : null}
            </div>

            {selection ? (
              <ContextInspector
                selection={selection}
                tasks={tasks}
                notes={notes}
                bills={bills}
                taskExtras={meta.taskExtras}
                billExtras={meta.billExtras}
                projects={meta.projects}
                members={meta.members}
                onClose={() => setSelection(null)}
                onUpdateTask={(task, patch) => void updateTask(task, patch)}
                onDeleteTask={(task) => void deleteTask(task)}
                onUpdateBill={(bill, patch) => void updateBill(bill, patch)}
                onDeleteBill={(bill) => void deleteBill(bill)}
                onUpdateNote={(note) => void updateNote(note)}
                onDeleteNote={(note) => void deleteNote(note)}
                onConvertNoteToTask={(note) => void convertNoteToTask(note)}
                onConvertNoteToBill={(note) => void convertNoteToBill(note)}
                onNavigateSelection={handleNavigateSelection}
              />
            ) : null}
          </div>

          <KeycapBar hostMode={hostMode} syncStatus={syncStatus} />
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        tasks={tasks}
        notes={notes}
        bills={bills}
        projects={meta.projects}
        theme={theme}
        hostMode={hostMode}
        onClose={() => setCommandOpen(false)}
        onNavigate={(nextView, nextSelection) => {
          setPanelOpen(true);
          setView(nextView);
          setSelection(nextSelection ?? null);
        }}
        onToggleTheme={() => setThemePreference(theme === "light" ? "dark" : "light")}
        onToggleHost={() => setHostMode((prev) => (prev === "desktop-panel" ? "web" : "desktop-panel"))}
        onResetDemo={() => void handleResetDemo()}
      />
    </div>
  );
}
