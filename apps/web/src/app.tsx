import { parseCapture, type CaptureResult } from "@fastflow/ai";
import { createBill, createNote, createTask } from "@fastflow/application";
import {
  createNextRecurringTask,
  shiftDateByDays,
  type Bill,
  type Note,
  type Task,
  type TaskColumn,
} from "@fastflow/domain";
import { exportWorkspace, importWorkspace } from "@fastflow/storage";
import {
  FastFlowApiClient,
  syncWorkspace,
  type AuthSession,
  type SyncEntityType,
  type WorkspaceSummary,
} from "@fastflow/sync";
import type { ThemeMode } from "@fastflow/ui";
import { Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createWorkspaceStorage, DEFAULT_API_URL, readLocalApiUrl, readLocalMetaStore } from "./bridge/storage";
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
  type SyncIndicatorState,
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
import { ScheduleView } from "./components/ScheduleView";
import { SyncPopover } from "./components/SyncPopover";
import { TemplatesModal } from "./components/TemplatesModal";
import { TopCaptureBar, type CaptureOverride } from "./components/TopCaptureBar";
import { TasksView, type BatchTaskPatch } from "./components/TasksView";
import { WindowResizeHandles } from "./components/WindowResizeHandles";
import { createDemoWorkspaceSeed, DEFAULT_MEMBERS } from "./data/seed";
import {
  DEFAULT_WIP_LIMITS,
  type BillExtra,
  type HostMode,
  type InspectorSelection,
  type LedgerScope,
  type LedgerTypeFilter,
  type ReimbursementStatus,
  type TaskExtra,
  type TaskFilterTab,
  type TaskSortMode,
  type TaskTemplate,
  type WorkspaceMetaStore,
  type WorkspaceView,
} from "./types/workspace";
import { DEMO_MONTH, DEMO_TODAY, diffDays, resolveDueTextToDate } from "./utils/format";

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

interface UndoHistoryEntry {
  label: string;
  beforeTasks: Task[];
  beforeTaskExtras: Record<string, TaskExtra>;
  afterTasks: Task[];
  afterTaskExtras: Record<string, TaskExtra>;
}

const MAX_UNDO_DEPTH = 40;

function cloneTasks(list: Task[]): Task[] {
  return list.map((item) => ({
    ...item,
    collaboratorIds: [...item.collaboratorIds],
    ...(item.subtasks ? { subtasks: item.subtasks.map((st) => ({ ...st })) } : {}),
    ...(item.blockedByIds ? { blockedByIds: [...item.blockedByIds] } : {}),
    ...(item.recurrence ? { recurrence: { ...item.recurrence } } : {}),
    ...(item.comments ? { comments: item.comments.map((c) => ({ ...c })) } : {}),
  }));
}

function cloneTaskExtras(extras: Record<string, TaskExtra>): Record<string, TaskExtra> {
  const out: Record<string, TaskExtra> = {};
  for (const [id, extra] of Object.entries(extras)) {
    out[id] = {
      ...extra,
      subtasks: extra.subtasks.map((st) => ({ ...st })),
      blockedByIds: [...extra.blockedByIds],
      ...(extra.recurrence ? { recurrence: { ...extra.recurrence } } : {}),
      ...(extra.comments ? { comments: extra.comments.map((c) => ({ ...c })) } : {}),
    };
  }
  return out;
}

function attachTaskExtra(task: Task, extra?: TaskExtra): Task {
  if (!extra) return task;
  return {
    ...task,
    subtasks: extra.subtasks,
    blockedByIds: extra.blockedByIds,
    startDate: extra.startDate,
    estimateHours: extra.estimateHours !== undefined ? extra.estimateHours : (task.estimateHours ?? null),
    isMilestone: extra.isMilestone !== undefined ? extra.isMilestone : Boolean(task.isMilestone),
    recurrence: extra.recurrence !== undefined ? extra.recurrence : (task.recurrence ?? null),
    comments: extra.comments !== undefined ? extra.comments : (task.comments ?? []),
    sourceNoteId: extra.sourceNoteId,
    summary: extra.summary,
  };
}

function attachBillExtra(bill: Bill, extra?: BillExtra): Bill {
  if (!extra) return bill;
  return {
    ...bill,
    scope: extra.scope,
    reimbursementStatus: extra.reimbursementStatus,
    receiptNote: extra.receiptNote,
    payerId: extra.payerId,
  };
}

function reconcileMetaFromEntities(
  base: WorkspaceMetaStore,
  loadedTasks: Task[],
  loadedBills: Bill[],
): WorkspaceMetaStore {
  const taskExtras: Record<string, TaskExtra> = { ...base.taskExtras };
  const billExtras: Record<string, BillExtra> = { ...base.billExtras };

  for (const task of loadedTasks) {
    if (
      task.subtasks !== undefined ||
      task.blockedByIds !== undefined ||
      task.startDate !== undefined ||
      task.estimateHours !== undefined ||
      task.isMilestone !== undefined ||
      task.recurrence !== undefined ||
      task.comments !== undefined ||
      task.sourceNoteId !== undefined ||
      task.summary !== undefined
    ) {
      const existing = taskExtras[task.id];
      taskExtras[task.id] = {
        subtasks: task.subtasks ?? existing?.subtasks ?? [],
        blockedByIds: task.blockedByIds ?? existing?.blockedByIds ?? [],
        startDate: task.startDate !== undefined ? task.startDate : (existing?.startDate ?? null),
        estimateHours: task.estimateHours !== undefined ? task.estimateHours : (existing?.estimateHours ?? null),
        isMilestone: task.isMilestone !== undefined ? task.isMilestone : Boolean(existing?.isMilestone),
        recurrence: task.recurrence !== undefined ? task.recurrence : (existing?.recurrence ?? null),
        comments: task.comments ?? existing?.comments ?? [],
        sourceNoteId: task.sourceNoteId !== undefined ? task.sourceNoteId : (existing?.sourceNoteId ?? null),
        summary: task.summary !== undefined ? task.summary : (existing?.summary ?? ""),
      };
    }
  }

  for (const bill of loadedBills) {
    if (
      bill.scope !== undefined ||
      bill.reimbursementStatus !== undefined ||
      bill.receiptNote !== undefined ||
      bill.payerId !== undefined
    ) {
      const existing = billExtras[bill.id];
      billExtras[bill.id] = {
        scope: bill.scope ?? existing?.scope ?? (bill.projectId ? "project" : "team"),
        reimbursementStatus: bill.reimbursementStatus ?? existing?.reimbursementStatus ?? "none",
        receiptNote: bill.receiptNote !== undefined ? bill.receiptNote : (existing?.receiptNote ?? ""),
        payerId: bill.payerId ?? existing?.payerId ?? bill.ownerId,
      };
    }
  }

  return { ...base, taskExtras, billExtras };
}

export function App() {
  const windowRole = detectDesktopWindowRole();
  if (windowRole === "dock") {
    return <DockWindow />;
  }
  return <WorkspaceApp isNativePanel={windowRole === "panel"} />;
}

function WorkspaceApp({ isNativePanel }: { isNativePanel: boolean }) {
  const storage = useMemo(() => createWorkspaceStorage(), []);
  const taskRepository = storage.tasks;
  const noteRepository = storage.notes;
  const billRepository = storage.bills;
  const outboxRepository = storage.outbox;
  const sessionStore = storage.sessions;
  const cursorStore = storage.cursors;
  const remoteChangeApplier = storage.applier;

  const [themePreference, setThemePreference] = useState<ThemePreference>(readInitialThemePreference);
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(getSystemTheme);
  const theme: ThemeMode = themePreference === "system" ? systemTheme : themePreference;
  const [hostMode, setHostMode] = useState<HostMode>(() => (isNativePanel ? "desktop-panel" : readInitialHost()));
  const [panelOpen, setPanelOpen] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

  const [view, setView] = useState<WorkspaceView>("tasks");
  const [taskFilterTab, setTaskFilterTab] = useState<TaskFilterTab>("today");
  const [taskSortMode, setTaskSortMode] = useState<TaskSortMode>("smart");
  const [onlyMine, setOnlyMine] = useState(false);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string | null>(null);

  const [ledgerScope, setLedgerScope] = useState<LedgerScope>("team");
  const [ledgerProjectId, setLedgerProjectId] = useState<string>("p-core");
  const [ledgerMonth, setLedgerMonth] = useState<string>(DEMO_MONTH);
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<LedgerTypeFilter>("all");

  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [meta, setMeta] = useState<WorkspaceMetaStore>(readLocalMetaStore);

  const [selection, setSelection] = useState<InspectorSelection>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<string | null>(null);

  const [captureText, setCaptureText] = useState("");
  const [captureOverride, setCaptureOverride] = useState<CaptureOverride>("auto");
  const [captureError, setCaptureError] = useState("");
  const [captureToast, setCaptureToast] = useState("");

  const [session, setSession] = useState<AuthSession | null>(null);
  const [syncState, setSyncState] = useState<SyncIndicatorState>("offline");
  const [syncStatus, setSyncStatus] = useState("本地工作区已就绪");
  const [apiUrl, setApiUrl] = useState<string>(readLocalApiUrl);
  const [connectionCheckStatus, setConnectionCheckStatus] = useState("");
  const [connectionChecking, setConnectionChecking] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteStatus, setInviteStatus] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  const captureInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const undoToastTimerRef = useRef<number | null>(null);
  const lastSizeGroupRef = useRef<"workspace" | "kanban">("workspace");
  const sessionRef = useRef<AuthSession | null>(null);
  const apiUrlRef = useRef<string>(apiUrl);
  const tasksRef = useRef<Task[]>(tasks);
  const metaRef = useRef<WorkspaceMetaStore>(meta);
  const undoStackRef = useRef<UndoHistoryEntry[]>([]);
  const redoStackRef = useRef<UndoHistoryEntry[]>([]);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);

  sessionRef.current = session;
  apiUrlRef.current = apiUrl;
  tasksRef.current = tasks;
  metaRef.current = meta;

  function showToast(message: string) {
    setCaptureToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setCaptureToast(""), 2800);
  }

  function showUndoNotice(label: string) {
    setUndoToast(label);
    if (undoToastTimerRef.current) window.clearTimeout(undoToastTimerRef.current);
    undoToastTimerRef.current = window.setTimeout(() => setUndoToast(null), 4000);
  }

  function pushUndoHistory(entry: UndoHistoryEntry) {
    undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_DEPTH - 1)), entry];
    redoStackRef.current = [];
    showUndoNotice(entry.label);
  }

  function updateMeta(updater: (prev: WorkspaceMetaStore) => WorkspaceMetaStore) {
    setMeta((prev) => {
      const next = updater(prev);
      void storage.saveMeta(next);
      return next;
    });
  }

  async function refreshWorkspaces(activeSession: AuthSession, targetUrl = apiUrlRef.current) {
    try {
      const client = new FastFlowApiClient(targetUrl.trim() || DEFAULT_API_URL, () => activeSession.token);
      const response = await client.listWorkspaces();
      setWorkspaces(response.workspaces);
    } catch {
      /* Keep current workspace list offline */
    }
  }

  async function seedWorkspace() {
    const demo = createDemoWorkspaceSeed();
    const enrichedTasks = demo.tasks.map((task) => attachTaskExtra(task, demo.meta.taskExtras[task.id]));
    const enrichedBills = demo.bills.map((bill) => attachBillExtra(bill, demo.meta.billExtras[bill.id]));
    await Promise.all([
      taskRepository.replaceAll(enrichedTasks),
      noteRepository.replaceAll(demo.notes),
      billRepository.replaceAll(enrichedBills),
      storage.saveMeta(demo.meta),
    ]);
    setTasks(enrichedTasks);
    setNotes(demo.notes);
    setBills(enrichedBills);
    setMeta(demo.meta);
    setSelection(null);
  }

  async function loadWorkspace(options?: { preserveSyncStatus?: boolean }) {
    await storage.initialize();
    const [loadedTasks, loadedNotes, loadedBills, storedSession, loadedMeta, storedApiUrl] = await Promise.all([
      taskRepository.list(),
      noteRepository.list(),
      billRepository.list(),
      sessionStore.get(),
      storage.loadMeta(),
      storage.loadApiUrl(),
    ]);
    setApiUrl(storedApiUrl);
    apiUrlRef.current = storedApiUrl;
    if (loadedTasks.length === 0 && loadedNotes.length === 0 && loadedBills.length === 0 && !loadedMeta.seeded) {
      await seedWorkspace();
    } else {
      const mergedMeta = reconcileMetaFromEntities(loadedMeta, loadedTasks, loadedBills);
      setTasks(loadedTasks);
      setNotes(loadedNotes);
      setBills(loadedBills);
      setMeta(mergedMeta);
    }
    setSession(storedSession);
    sessionRef.current = storedSession;
    if (!options?.preserveSyncStatus) {
      const backendLabel = storage.backend === "sqlite" ? "SQLite" : "IndexedDB";
      setSyncState(storedSession ? "synced" : "offline");
      setSyncStatus(storedSession ? `已登录 ${storedSession.user.displayName}` : `本地 ${backendLabel} · 自动保存`);
    }
    if (storedSession) {
      void refreshWorkspaces(storedSession, storedApiUrl);
    } else {
      setWorkspaces([]);
    }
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
        lastSizeGroupRef.current = cmd.view === "board" || cmd.view === "schedule" ? "kanban" : "workspace";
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
      syncState,
    });
  }, [isNativePanel, view, theme, themePreference, pinned, session, syncState]);

  useEffect(() => {
    if (!isNativePanel) return;
    const nextGroup: "workspace" | "kanban" = view === "board" || view === "schedule" ? "kanban" : "workspace";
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

      if (!inEditable && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) void handleRedo();
        else void handleUndo();
        return;
      }

      if (!inEditable && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        void handleRedo();
        return;
      }

      if (event.key === "Escape") {
        if (commandOpen) {
          setCommandOpen(false);
        } else if (templatesOpen) {
          setTemplatesOpen(false);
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
  }, [captureText, commandOpen, hostMode, isNativePanel, panelOpen, selection, syncOpen, templatesOpen]);

  async function synchronize(activeSession = sessionRef.current, targetUrl = apiUrlRef.current) {
    if (!activeSession) {
      setSyncState("offline");
      return;
    }
    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return;
    }
    syncInFlightRef.current = true;
    setSyncState("syncing");
    setSyncStatus("正在同步…");
    setAuthError("");
    try {
      const client = new FastFlowApiClient(targetUrl.trim() || DEFAULT_API_URL, () => activeSession.token);
      const result = await syncWorkspace(
        activeSession.workspaceId,
        outboxRepository,
        client,
        cursorStore,
        remoteChangeApplier,
      );
      await loadWorkspace({ preserveSyncStatus: true });
      if (result.failed > 0) {
        setSyncState("error");
        setSyncStatus(`部分变更同步失败（失败 ${result.failed} 条，已本地保留）`);
      } else {
        setSyncState("synced");
        setSyncStatus(`已同步 · 上传 ${result.sent} / 下载 ${result.received}`);
      }
    } catch (reason) {
      setSyncState("error");
      setSyncStatus("同步待重试（本地已保存）");
      setAuthError(reason instanceof Error ? reason.message : "同步失败");
    } finally {
      syncInFlightRef.current = false;
      if (syncQueuedRef.current && sessionRef.current) {
        syncQueuedRef.current = false;
        void synchronize(sessionRef.current, apiUrlRef.current);
      }
    }
  }

  async function enqueueChange(
    entityType: SyncEntityType,
    entity: Task | Note | Bill,
    options?: { operation?: "upsert" | "delete"; triggerSync?: boolean },
  ) {
    const activeSession = sessionRef.current;
    if (!activeSession) return;
    const operation = options?.operation ?? "upsert";
    await outboxRepository.enqueue({
      id: createId(),
      workspaceId: activeSession.workspaceId,
      deviceId: activeSession.deviceId,
      entityType,
      entityId: entity.id,
      operation,
      version: operation === "delete" ? entity.version + 1 : entity.version,
      payload: operation === "delete" ? null : entity,
      occurredAt: new Date().toISOString(),
    });
    if (options?.triggerSync !== false) {
      void synchronize(activeSession, apiUrlRef.current);
    }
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
      else if (cmd === "schedule" || cmd === "排期") setView("schedule");
      else if (cmd === "templates" || cmd === "模板") setTemplatesOpen(true);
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
        const startDate = item.startDateText ? resolveDueTextToDate(item.startDateText) : DEMO_TODAY;
        const created = await createTask(
          {
            title: item.title || trimmed,
            projectId,
            assigneeId: memberId,
            priority: item.priority,
            dueDate,
            startDate,
            estimateHours: item.estimateHours,
            isMilestone: item.isMilestone,
            recurrence: item.recurrence,
            column: "week",
          },
          { taskRepository, ...common },
        );
        const extra: TaskExtra = {
          subtasks: [],
          blockedByIds: [],
          startDate,
          estimateHours: item.estimateHours,
          isMilestone: item.isMilestone,
          recurrence: item.recurrence,
          comments: [],
          sourceNoteId: null,
          summary: "",
        };
        const task = attachTaskExtra(created, extra);
        await taskRepository.save(task);
        setTasks((prev) => [task, ...prev]);
        updateMeta((prev) => ({
          ...prev,
          taskExtras: {
            ...prev.taskExtras,
            [task.id]: extra,
          },
        }));
        await enqueueChange("task", task, { triggerSync: false });
        showToast(`已创建待办「${task.title.slice(0, 14)}」`);
      } else if (targetKind === "note") {
        const note = await createNote(
          { content: item.title || trimmed, tags: item.tags },
          { noteRepository, ...common },
        );
        setNotes((prev) => [note, ...prev]);
        await enqueueChange("note", note, { triggerSync: false });
        showToast("已记录至闪念箱");
      } else {
        const amountValue = item.amount ?? 0;
        if (amountValue <= 0) {
          throw new Error("转为账单需要包含有效金额，例如 48.5 或 1200元");
        }
        const created = await createBill(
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
        const scope: LedgerScope = projectId ? "project" : item.reimbursable ? "team" : ledgerScope;
        const extra: BillExtra = {
          scope,
          reimbursementStatus: item.reimbursable ? "approving" : "none",
          receiptNote: item.reimbursable ? "快速捕获标记为待报销" : "",
          payerId: memberId,
        };
        const bill: Bill = { ...attachBillExtra(created, extra), updatedAt: created.createdAt };
        await billRepository.save(bill);
        setBills((prev) => [bill, ...prev]);
        updateMeta((prev) => ({
          ...prev,
          billExtras: {
            ...prev.billExtras,
            [bill.id]: extra,
          },
        }));
        await enqueueChange("bill", bill, { triggerSync: false });
        showToast(`已记账 ${bill.title}`);
      }
    };

    try {
      if (parsed.kind === "mixed" && captureOverride === "auto") {
        for (const component of parsed.components) {
          await createOne(component);
        }
        showToast(`已批量创建 ${parsed.components.length} 条记录`);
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

  async function applyTaskStateSnapshot(targetTasks: Task[], targetExtras: Record<string, TaskExtra>): Promise<Task[]> {
    const currentList = tasksRef.current;
    const currentMap = new Map(currentList.map((item) => [item.id, item]));
    const targetMap = new Map(targetTasks.map((item) => [item.id, item]));
    const nowIso = new Date().toISOString();

    const normalizedTargets: Task[] = [];
    for (const item of targetTasks) {
      const existing = currentMap.get(item.id);
      const attached = attachTaskExtra(item, targetExtras[item.id]);
      const changed = !existing || JSON.stringify(existing) !== JSON.stringify(attached);
      if (changed) {
        const bumped: Task = {
          ...attached,
          updatedAt: nowIso,
          version: Math.max(existing?.version ?? 0, attached.version) + 1,
          deviceId: sessionRef.current?.deviceId ?? attached.deviceId,
        };
        await taskRepository.save(bumped);
        await enqueueChange("task", bumped, { operation: "upsert", triggerSync: false });
        normalizedTargets.push(bumped);
      } else {
        normalizedTargets.push(existing);
      }
    }

    for (const existing of currentList) {
      if (!targetMap.has(existing.id)) {
        await taskRepository.remove(existing.id);
        await enqueueChange("task", existing, { operation: "delete", triggerSync: false });
      }
    }

    setTasks(normalizedTargets);
    tasksRef.current = normalizedTargets;
    updateMeta((prev) => ({ ...prev, taskExtras: cloneTaskExtras(targetExtras) }));
    setSelection((prev) => (prev?.type === "task" && !targetMap.has(prev.id) ? null : prev));
    void synchronize();
    return normalizedTargets;
  }

  async function handleUndo() {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1]!;
    undoStackRef.current = stack.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current.slice(-(MAX_UNDO_DEPTH - 1)), entry];
    await applyTaskStateSnapshot(entry.beforeTasks, entry.beforeTaskExtras);
    setUndoToast(null);
    showToast(`已撤销：${entry.label}`);
  }

  async function handleRedo() {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1]!;
    redoStackRef.current = stack.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_DEPTH - 1)), entry];
    await applyTaskStateSnapshot(entry.afterTasks, entry.afterTaskExtras);
    showUndoNotice(`已重做：${entry.label}`);
  }

  async function toggleTask(task: Task) {
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);

    const completed = !task.completed;
    const nowIso = new Date().toISOString();
    const extra = metaRef.current.taskExtras[task.id];
    const updated = attachTaskExtra(
      {
        ...task,
        completed,
        column: completed ? "done" : "week",
        updatedAt: nowIso,
        version: task.version + 1,
        deviceId: sessionRef.current?.deviceId ?? task.deviceId,
      },
      extra,
    );

    const nextOccurrence =
      completed && updated.recurrence
        ? createNextRecurringTask(updated, {
            nextId: createId(),
            nowIso,
            fallbackToday: DEMO_TODAY,
          })
        : null;

    await taskRepository.save(updated);
    if (nextOccurrence) {
      await taskRepository.save(nextOccurrence);
    }

    const nextTaskExtras: Record<string, TaskExtra> = { ...beforeTaskExtras };
    if (nextOccurrence) {
      nextTaskExtras[nextOccurrence.id] = {
        subtasks: nextOccurrence.subtasks ?? [],
        blockedByIds: [],
        startDate: nextOccurrence.startDate ?? null,
        estimateHours: nextOccurrence.estimateHours ?? null,
        isMilestone: Boolean(nextOccurrence.isMilestone),
        recurrence: nextOccurrence.recurrence ?? null,
        comments: [],
        sourceNoteId: nextOccurrence.sourceNoteId ?? null,
        summary: nextOccurrence.summary ?? "",
      };
    }

    const nextTasks = nextOccurrence
      ? [nextOccurrence, ...beforeTasks.map((item) => (item.id === updated.id ? updated : item))]
      : beforeTasks.map((item) => (item.id === updated.id ? updated : item));

    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    if (nextOccurrence) {
      updateMeta((prev) => ({ ...prev, taskExtras: nextTaskExtras }));
    }

    await enqueueChange("task", updated, { triggerSync: false });
    if (nextOccurrence) {
      await enqueueChange("task", nextOccurrence, { triggerSync: false });
    }
    void synchronize();

    const label = nextOccurrence
      ? `已完成周期任务并生成下期（${nextOccurrence.dueDate ?? nextOccurrence.startDate ?? ""}）`
      : completed
        ? `已完成「${task.title.slice(0, 14)}」`
        : `已重启「${task.title.slice(0, 14)}」`;

    pushUndoHistory({
      label,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(nextTaskExtras),
    });
  }

  async function updateTask(task: Task, extraPatch?: Partial<TaskExtra>) {
    const currentExtra: TaskExtra = meta.taskExtras[task.id] ?? {
      subtasks: task.subtasks ?? [],
      blockedByIds: task.blockedByIds ?? [],
      startDate: task.startDate ?? null,
      estimateHours: task.estimateHours ?? null,
      isMilestone: Boolean(task.isMilestone),
      recurrence: task.recurrence ?? null,
      comments: task.comments ?? [],
      sourceNoteId: task.sourceNoteId ?? null,
      summary: task.summary ?? "",
    };
    const nextExtra = extraPatch ? { ...currentExtra, ...extraPatch } : currentExtra;
    const updated = attachTaskExtra(
      {
        ...task,
        updatedAt: new Date().toISOString(),
        version: task.version + 1,
        deviceId: session?.deviceId ?? task.deviceId,
      },
      nextExtra,
    );
    await taskRepository.save(updated);
    setTasks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    if (extraPatch) {
      updateMeta((prev) => ({
        ...prev,
        taskExtras: { ...prev.taskExtras, [task.id]: nextExtra },
      }));
    }
    await enqueueChange("task", updated);
  }

  async function moveTask(
    taskId: string,
    column: Exclude<TaskColumn, null>,
    beforeTaskId?: string | null,
    patch?: KanbanTaskPatch,
  ) {
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    const target = beforeTasks.find((item) => item.id === taskId);
    if (!target) return;
    const updated = attachTaskExtra(
      {
        ...target,
        projectId: patch && "projectId" in patch ? (patch.projectId ?? null) : target.projectId,
        assigneeId: patch?.assigneeId ?? target.assigneeId,
        priority: patch && "priority" in patch ? (patch.priority ?? null) : target.priority,
        column,
        completed: column === "done",
        updatedAt: new Date().toISOString(),
        version: target.version + 1,
        deviceId: sessionRef.current?.deviceId ?? target.deviceId,
      },
      beforeTaskExtras[target.id],
    );
    await taskRepository.save(updated);
    const rest = beforeTasks.filter((item) => item.id !== taskId);
    let nextTasks: Task[];
    if (beforeTaskId) {
      const idx = rest.findIndex((item) => item.id === beforeTaskId);
      if (idx >= 0) {
        rest.splice(idx, 0, updated);
        nextTasks = rest;
      } else {
        nextTasks = [updated, ...rest];
      }
    } else {
      nextTasks = [updated, ...rest];
    }
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    await enqueueChange("task", updated);
    pushUndoHistory({
      label: `已移动「${target.title.slice(0, 12)}」`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(beforeTaskExtras),
    });
  }

  async function rescheduleTask(
    taskId: string,
    nextStartDate: string | null,
    nextDueDate: string | null,
    patch?: { projectId?: string | null; assigneeId?: string },
  ) {
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    const target = beforeTasks.find((item) => item.id === taskId);
    if (!target) return;
    const currentExtra: TaskExtra = beforeTaskExtras[taskId] ?? {
      subtasks: target.subtasks ?? [],
      blockedByIds: target.blockedByIds ?? [],
      startDate: target.startDate ?? null,
      estimateHours: target.estimateHours ?? null,
      isMilestone: Boolean(target.isMilestone),
      recurrence: target.recurrence ?? null,
      comments: target.comments ?? [],
      sourceNoteId: target.sourceNoteId ?? null,
      summary: target.summary ?? "",
    };
    const nextExtra: TaskExtra = { ...currentExtra, startDate: nextStartDate };
    const updated = attachTaskExtra(
      {
        ...target,
        startDate: nextStartDate,
        dueDate: nextDueDate,
        projectId: patch && "projectId" in patch ? (patch.projectId ?? null) : target.projectId,
        assigneeId: patch?.assigneeId ?? target.assigneeId,
        updatedAt: new Date().toISOString(),
        version: target.version + 1,
        deviceId: sessionRef.current?.deviceId ?? target.deviceId,
      },
      nextExtra,
    );
    await taskRepository.save(updated);
    const nextTasks = beforeTasks.map((item) => (item.id === updated.id ? updated : item));
    const nextExtras = { ...beforeTaskExtras, [taskId]: nextExtra };
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    updateMeta((prev) => ({ ...prev, taskExtras: nextExtras }));
    await enqueueChange("task", updated);
    pushUndoHistory({
      label: `已调整「${target.title.slice(0, 12)}」排期至 ${nextStartDate ?? nextDueDate ?? "未排期"}`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(nextExtras),
    });
  }

  async function batchUpdateTasks(ids: string[], patch: BatchTaskPatch, label: string) {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    const nextExtras = cloneTaskExtras(beforeTaskExtras);
    const nowIso = new Date().toISOString();

    const nextTasks: Task[] = [];
    for (const item of beforeTasks) {
      if (!idSet.has(item.id)) {
        nextTasks.push(item);
        continue;
      }
      const existingExtra: TaskExtra = nextExtras[item.id] ?? {
        subtasks: item.subtasks ?? [],
        blockedByIds: item.blockedByIds ?? [],
        startDate: item.startDate ?? null,
        estimateHours: item.estimateHours ?? null,
        isMilestone: Boolean(item.isMilestone),
        recurrence: item.recurrence ?? null,
        comments: item.comments ?? [],
        sourceNoteId: item.sourceNoteId ?? null,
        summary: item.summary ?? "",
      };
      const updatedExtra: TaskExtra =
        "startDate" in patch ? { ...existingExtra, startDate: patch.startDate ?? null } : existingExtra;
      nextExtras[item.id] = updatedExtra;

      const updated = attachTaskExtra(
        {
          ...item,
          assigneeId: patch.assigneeId ?? item.assigneeId,
          projectId: "projectId" in patch ? (patch.projectId ?? null) : item.projectId,
          priority: "priority" in patch ? (patch.priority ?? null) : item.priority,
          column: patch.column ?? item.column,
          completed: patch.column ? patch.column === "done" : item.completed,
          dueDate: "dueDate" in patch ? (patch.dueDate ?? null) : item.dueDate,
          startDate: "startDate" in patch ? (patch.startDate ?? null) : item.startDate,
          updatedAt: nowIso,
          version: item.version + 1,
          deviceId: sessionRef.current?.deviceId ?? item.deviceId,
        },
        updatedExtra,
      );
      await taskRepository.save(updated);
      await enqueueChange("task", updated, { triggerSync: false });
      nextTasks.push(updated);
    }

    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    updateMeta((prev) => ({ ...prev, taskExtras: nextExtras }));
    void synchronize();
    pushUndoHistory({
      label: `${label}（${ids.length} 项）`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(nextExtras),
    });
  }

  async function batchCompleteTasks(ids: string[]) {
    await batchUpdateTasks(ids, { column: "done" }, "已批量完成任务");
  }

  async function batchDeleteTasks(ids: string[]) {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    const toDelete = beforeTasks.filter((item) => idSet.has(item.id));
    for (const item of toDelete) {
      await taskRepository.remove(item.id);
      await enqueueChange("task", item, { operation: "delete", triggerSync: false });
    }
    const nextTasks = beforeTasks.filter((item) => !idSet.has(item.id));
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    if (selection?.type === "task" && idSet.has(selection.id)) setSelection(null);
    void synchronize();
    pushUndoHistory({
      label: `已批量删除 ${toDelete.length} 项任务`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(beforeTaskExtras),
    });
  }

  async function instantiateTemplate(template: TaskTemplate) {
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    const nextExtras = cloneTaskExtras(beforeTaskExtras);
    const generatedIds = template.tasks.map(() => createId());
    const nowIso = new Date().toISOString();
    const createdTasks: Task[] = [];

    for (let i = 0; i < template.tasks.length; i++) {
      const item = template.tasks[i]!;
      const taskId = generatedIds[i]!;
      const startDate = shiftDateByDays(DEMO_TODAY, item.startOffsetDays);
      const dueDate = shiftDateByDays(DEMO_TODAY, Math.max(item.startOffsetDays, item.dueOffsetDays));
      const blockedByIds = (item.blockedByIndices ?? [])
        .map((idx) => generatedIds[idx])
        .filter((id): id is string => Boolean(id));
      const subtasks = (item.subtasks ?? []).map((title, subIdx) => ({
        id: `${taskId}-st-${subIdx + 1}`,
        title,
        done: false,
      }));
      const extra: TaskExtra = {
        subtasks,
        blockedByIds,
        startDate,
        estimateHours: item.estimateHours ?? null,
        isMilestone: Boolean(item.isMilestone),
        recurrence: item.recurrence ? { ...item.recurrence } : null,
        comments: [],
        sourceNoteId: null,
        summary: item.summary ?? "",
      };
      const task: Task = attachTaskExtra(
        {
          id: taskId,
          title: item.title,
          projectId: item.projectId ?? selectedProjectFilter ?? null,
          assigneeId: item.assigneeId ?? "me",
          collaboratorIds: [],
          priority: item.priority ?? null,
          dueDate,
          column: item.column ?? "week",
          completed: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          version: 1,
          deviceId: sessionRef.current?.deviceId ?? null,
        },
        extra,
      );
      await taskRepository.save(task);
      await enqueueChange("task", task, { triggerSync: false });
      nextExtras[taskId] = extra;
      createdTasks.push(task);
    }

    const nextTasks = [...createdTasks, ...beforeTasks];
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    updateMeta((prev) => ({ ...prev, taskExtras: nextExtras }));
    void synchronize();
    pushUndoHistory({
      label: `已实例化模板「${template.name}」（${createdTasks.length} 条）`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(nextExtras),
    });
  }

  function handleSaveAsTemplate(task: Task) {
    const extra = metaRef.current.taskExtras[task.id];
    const startDate = extra?.startDate ?? task.startDate ?? DEMO_TODAY;
    const dueDate = task.dueDate ?? startDate;
    const span = Math.max(0, diffDays(startDate, dueDate));
    const newTemplate: TaskTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name: `${task.title.slice(0, 18)} 模板`,
      description: extra?.summary || `由任务「${task.title}」沉淀的自定义编排模板。`,
      category: "自定义",
      builtIn: false,
      tasks: [
        {
          title: task.title,
          projectId: task.projectId,
          assigneeId: task.assigneeId,
          priority: task.priority,
          column: "week",
          startOffsetDays: 0,
          dueOffsetDays: span,
          estimateHours: extra?.estimateHours ?? task.estimateHours ?? null,
          isMilestone: Boolean(extra?.isMilestone ?? task.isMilestone),
          recurrence: extra?.recurrence ?? task.recurrence ?? null,
          subtasks: (extra?.subtasks ?? task.subtasks ?? []).map((st) => st.title),
          summary: extra?.summary ?? task.summary ?? "",
        },
      ],
    };
    updateMeta((prev) => ({
      ...prev,
      templates: [...(prev.templates ?? []), newTemplate],
    }));
    showToast(`已存为模板「${newTemplate.name}」`);
  }

  function handleDeleteTemplate(templateId: string) {
    updateMeta((prev) => ({
      ...prev,
      templates: (prev.templates ?? []).filter((tpl) => tpl.id !== templateId),
    }));
    showToast("已删除自定义模板");
  }

  function handleUpdateWipLimit(column: Exclude<TaskColumn, null>, limit: number | null) {
    updateMeta((prev) => {
      const nextLimits = { ...(prev.wipLimits ?? DEFAULT_WIP_LIMITS) };
      if (limit === null) {
        delete nextLimits[column];
      } else {
        nextLimits[column] = limit;
      }
      return { ...prev, wipLimits: nextLimits };
    });
  }

  async function quickCreateColumnTask(title: string, column: Exclude<TaskColumn, null>, patch?: KanbanTaskPatch) {
    const created = await createTask(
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
    const extra: TaskExtra = {
      subtasks: [],
      blockedByIds: [],
      startDate: DEMO_TODAY,
      estimateHours: null,
      isMilestone: false,
      recurrence: null,
      comments: [],
      sourceNoteId: null,
      summary: "",
    };
    const task = attachTaskExtra(created, extra);
    await taskRepository.save(task);
    setTasks((prev) => [task, ...prev]);
    updateMeta((prev) => ({
      ...prev,
      taskExtras: {
        ...prev.taskExtras,
        [task.id]: extra,
      },
    }));
    await enqueueChange("task", task);
  }

  async function deleteTask(task: Task) {
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    await taskRepository.remove(task.id);
    const nextTasks = beforeTasks.filter((item) => item.id !== task.id);
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    if (selection?.type === "task" && selection.id === task.id) setSelection(null);
    await enqueueChange("task", task, { operation: "delete" });
    pushUndoHistory({
      label: `已删除「${task.title.slice(0, 14)}」`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(beforeTaskExtras),
    });
  }

  async function updateBill(bill: Bill, extraPatch?: Partial<BillExtra>) {
    const currentExtra: BillExtra = meta.billExtras[bill.id] ?? {
      scope: bill.scope ?? (bill.projectId ? "project" : "team"),
      reimbursementStatus: bill.reimbursementStatus ?? "none",
      receiptNote: bill.receiptNote ?? "",
      payerId: bill.payerId ?? bill.ownerId,
    };
    const nextExtra = extraPatch ? { ...currentExtra, ...extraPatch } : currentExtra;
    const updated: Bill = {
      ...attachBillExtra(bill, nextExtra),
      updatedAt: new Date().toISOString(),
      version: bill.version + 1,
      deviceId: session?.deviceId ?? bill.deviceId,
    };
    await billRepository.save(updated);
    setBills((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    if (extraPatch) {
      updateMeta((prev) => ({
        ...prev,
        billExtras: { ...prev.billExtras, [bill.id]: nextExtra },
      }));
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
    await enqueueChange("bill", bill, { operation: "delete" });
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
    await enqueueChange("note", note, { operation: "delete" });
  }

  async function convertNoteToTask(note: Note) {
    const common = {
      idGenerator: { next: createId },
      clock: { now: () => new Date() },
      deviceId: session?.deviceId ?? null,
    };
    const projectId = resolveProjectId(note.tags[0] ?? null);
    const created = await createTask(
      {
        title: note.content.slice(0, 48),
        projectId,
        assigneeId: "me",
        column: "week",
        dueDate: DEMO_TODAY,
      },
      { taskRepository, ...common },
    );
    const extra: TaskExtra = {
      subtasks: [],
      blockedByIds: [],
      startDate: DEMO_TODAY,
      sourceNoteId: note.id,
      summary: note.content,
    };
    const task = attachTaskExtra(created, extra);
    await taskRepository.save(task);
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
        [task.id]: extra,
      },
    }));
    await enqueueChange("task", task, { triggerSync: false });
    await enqueueChange("note", updatedNote);
    showToast("闪念已流转为待办并保留溯源");
  }

  async function convertNoteToBill(note: Note) {
    const parsed = parseCapture(note.content);
    const amount = parsed?.amount ?? 100;
    const projectId = resolveProjectId(note.tags[0] ?? null);
    const created = await createBill(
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
    const extra: BillExtra = {
      scope: projectId ? "project" : "team",
      reimbursementStatus: "approving",
      receiptNote: `由闪念转换：${note.content}`,
      payerId: "me",
    };
    const bill: Bill = { ...attachBillExtra(created, extra), updatedAt: created.createdAt };
    await billRepository.save(bill);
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
        [bill.id]: extra,
      },
    }));
    await enqueueChange("bill", bill, { triggerSync: false });
    await enqueueChange("note", updatedNote);
    showToast("闪念已流转为账单并保留溯源");
  }

  function handleApiUrlChange(nextUrl: string) {
    setApiUrl(nextUrl);
    apiUrlRef.current = nextUrl;
    setConnectionCheckStatus("");
    void storage.saveApiUrl(nextUrl);
  }

  async function handleTestConnection() {
    const normalized = apiUrl.trim() || DEFAULT_API_URL;
    setConnectionChecking(true);
    setConnectionCheckStatus("正在检测服务状态…");
    try {
      await storage.saveApiUrl(normalized);
      const client = new FastFlowApiClient(normalized, () => null);
      const result = await client.health();
      setConnectionCheckStatus(result.status === "ok" ? "连接正常 · 同步服务在线" : `服务返回：${result.status}`);
    } catch (reason) {
      setConnectionCheckStatus(reason instanceof Error ? `连接失败：${reason.message}` : "无法连接同步服务");
    } finally {
      setConnectionChecking(false);
    }
  }

  async function handleSwitchWorkspace(workspaceId: string) {
    if (!session || session.workspaceId === workspaceId) return;
    const nextSession: AuthSession = { ...session, workspaceId };
    await sessionStore.set(nextSession);
    setSession(nextSession);
    sessionRef.current = nextSession;
    setSelection(null);
    await synchronize(nextSession, apiUrlRef.current);
    showToast("已切换团队工作区");
  }

  async function handleInviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    const email = inviteEmail.trim();
    if (!email) return;
    setInviteStatus("正在邀请成员…");
    try {
      const client = new FastFlowApiClient(apiUrl.trim() || DEFAULT_API_URL, () => session.token);
      await client.inviteWorkspaceMember(session.workspaceId, { email, role: "member" });
      setInviteEmail("");
      setInviteStatus(`已将 ${email} 加入当前工作区`);
    } catch (reason) {
      setInviteStatus(reason instanceof Error ? `邀请失败：${reason.message}` : "邀请成员失败");
    }
  }

  async function handleAuthenticate(event: FormEvent<HTMLFormElement>, action: "login" | "register") {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    const normalizedUrl = apiUrl.trim() || DEFAULT_API_URL;
    try {
      await storage.saveApiUrl(normalizedUrl);
      const client = new FastFlowApiClient(normalizedUrl, () => null);
      const auth =
        action === "register"
          ? await client.register({
              email: authEmail,
              password: authPassword,
              displayName: displayName || authEmail.split("@")[0] || "FastFlow 成员",
            })
          : await client.login({ email: authEmail, password: authPassword });
      const authorizedClient = new FastFlowApiClient(normalizedUrl, () => auth.token);
      const device = await authorizedClient.createDevice({
        name: storage.backend === "sqlite" ? "FastFlow Desktop" : "FastFlow Web",
        platform: storage.backend === "sqlite" ? "windows" : "web",
      });
      const nextSession: AuthSession = { ...auth, deviceId: device.id };
      await sessionStore.set(nextSession);
      setSession(nextSession);
      sessionRef.current = nextSession;
      setSyncState("syncing");
      setSyncStatus("已登录，正在同步…");
      await refreshWorkspaces(nextSession, normalizedUrl);
      await synchronize(nextSession, normalizedUrl);
      setAuthPassword("");
    } catch (reason) {
      setSyncState("error");
      setAuthError(reason instanceof Error ? reason.message : "连接云同步服务失败");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (session) {
      try {
        await new FastFlowApiClient(apiUrl.trim() || DEFAULT_API_URL, () => session.token).logout();
      } catch {
        /* Local logout succeeds offline */
      }
    }
    await sessionStore.clear();
    setSession(null);
    sessionRef.current = null;
    setWorkspaces([]);
    setInviteStatus("");
    setSyncState("offline");
    setSyncStatus(`本地 ${storage.backend === "sqlite" ? "SQLite" : "IndexedDB"} · 自动保存`);
  }

  async function handleExport() {
    try {
      const snapshot = await exportWorkspace(storage.transferStores);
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
      await importWorkspace(JSON.parse(await file.text()), storage.transferStores);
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
    if (next.type === "task") {
      if (view !== "tasks" && view !== "board" && view !== "schedule") setView("tasks");
    } else if (next.type === "bill") {
      setView("ledger");
    } else if (next.type === "note") {
      setView("notes");
    }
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
  const isBoardWide = hostMode === "desktop-panel" && (view === "board" || view === "schedule");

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
              syncState={syncState}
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
              syncState={syncState}
              syncStatus={syncStatus}
              storageBackend={storage.backend}
              apiUrl={apiUrl}
              connectionCheckStatus={connectionCheckStatus}
              connectionChecking={connectionChecking}
              workspaces={workspaces}
              inviteEmail={inviteEmail}
              inviteStatus={inviteStatus}
              authEmail={authEmail}
              authPassword={authPassword}
              displayName={displayName}
              authBusy={authBusy}
              authError={authError}
              fileInputRef={fileInputRef}
              onClose={() => setSyncOpen(false)}
              onApiUrlChange={handleApiUrlChange}
              onTestConnection={() => void handleTestConnection()}
              onSwitchWorkspace={(workspaceId) => void handleSwitchWorkspace(workspaceId)}
              onInviteEmailChange={setInviteEmail}
              onInviteMember={(event) => void handleInviteMember(event)}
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
                syncState={syncState}
                syncStatus={syncStatus}
                storageBackend={storage.backend}
                apiUrl={apiUrl}
                connectionCheckStatus={connectionCheckStatus}
                connectionChecking={connectionChecking}
                workspaces={workspaces}
                inviteEmail={inviteEmail}
                inviteStatus={inviteStatus}
                authEmail={authEmail}
                authPassword={authPassword}
                displayName={displayName}
                authBusy={authBusy}
                authError={authError}
                fileInputRef={fileInputRef}
                onClose={() => setSyncOpen(false)}
                onApiUrlChange={handleApiUrlChange}
                onTestConnection={() => void handleTestConnection()}
                onSwitchWorkspace={(workspaceId) => void handleSwitchWorkspace(workspaceId)}
                onInviteEmailChange={setInviteEmail}
                onInviteMember={(event) => void handleInviteMember(event)}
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
                  sortMode={taskSortMode}
                  onlyMine={onlyMine}
                  selectedProjectFilter={selectedProjectFilter}
                  selectedTaskId={selection?.type === "task" ? selection.id : null}
                  onFilterTabChange={setTaskFilterTab}
                  onSortModeChange={setTaskSortMode}
                  onOnlyMineChange={setOnlyMine}
                  onClearProjectFilter={() => setSelectedProjectFilter(null)}
                  onToggleTask={(task) => void toggleTask(task)}
                  onSelectTask={(taskId) =>
                    setSelection((prev) =>
                      prev?.type === "task" && prev.id === taskId ? null : { type: "task", id: taskId },
                    )
                  }
                  onBatchUpdateTasks={(ids, patch, label) => void batchUpdateTasks(ids, patch, label)}
                  onBatchCompleteTasks={(ids) => void batchCompleteTasks(ids)}
                  onBatchDeleteTasks={(ids) => void batchDeleteTasks(ids)}
                  onOpenTemplates={() => setTemplatesOpen(true)}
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
                  wipLimits={meta.wipLimits ?? DEFAULT_WIP_LIMITS}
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
                  onUpdateWipLimit={handleUpdateWipLimit}
                  onOpenTemplates={() => setTemplatesOpen(true)}
                />
              ) : null}

              {view === "schedule" ? (
                <ScheduleView
                  tasks={tasks}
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
                  onRescheduleTask={(taskId, nextStart, nextDue, patch) =>
                    void rescheduleTask(taskId, nextStart, nextDue, patch)
                  }
                  onOpenTemplates={() => setTemplatesOpen(true)}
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
                currentMember={currentMember}
                onClose={() => setSelection(null)}
                onUpdateTask={(task, patch) => void updateTask(task, patch)}
                onDeleteTask={(task) => void deleteTask(task)}
                onSaveAsTemplate={handleSaveAsTemplate}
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

          {undoToast ? (
            <div className="ff-undo-toast" role="region" aria-label="撤销操作提示" aria-live="polite">
              <span className="ff-flow-rule-inline" aria-hidden="true" />
              <span className="ff-undo-toast-text">{undoToast}</span>
              <button type="button" className="ff-undo-toast-btn" onClick={() => void handleUndo()}>
                <Undo2 size={13} strokeWidth={1.5} />
                <span>撤销</span>
                <kbd className="ff-kbd">Ctrl+Z</kbd>
              </button>
              <button
                type="button"
                className="ff-icon-btn-xs"
                aria-label="关闭撤销提示"
                onClick={() => setUndoToast(null)}
              >
                <X size={12} strokeWidth={1.5} />
              </button>
            </div>
          ) : null}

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
        onOpenTemplates={() => setTemplatesOpen(true)}
        onResetDemo={() => void handleResetDemo()}
      />

      <TemplatesModal
        open={templatesOpen}
        customTemplates={meta.templates ?? []}
        onClose={() => setTemplatesOpen(false)}
        onApplyTemplate={(template) => void instantiateTemplate(template)}
        onDeleteTemplate={handleDeleteTemplate}
      />
    </div>
  );
}
