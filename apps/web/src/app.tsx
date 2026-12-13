import {
  DEFAULT_AI_CONFIG,
  parseCapture,
  parseLedgerWithHybridEngine,
  type AiEnhancementConfig,
  type CaptureResult,
  type DecomposeSubtaskDraft,
  type StagingBillDraft,
} from "@fastflow/ai";
import { createBill, createNote, createTask } from "@fastflow/application";
import {
  DEFAULT_FINANCE_BUDGETS,
  canCreateBill,
  canViewTeamFinance,
  createDefaultOrchestrationConfigSet,
  createNextRecurringTask,
  exportBillsToCsv,
  getUnblockedDownstreamTasks,
  isReimbursementPending,
  mergeOrchestrationConfigSet,
  normalizeReimbursementStatus,
  resolveBillFlowType,
  resolveBillScope,
  resolveTaskExecutionState,
  shiftDateByDays,
  transitionReimbursementBill,
  type AgentTokenMetadata,
  type Bill,
  type FinanceBudgetConfig,
  type Note,
  type OrchestrationConfigSet,
  type ProjectDevRule,
  type Task,
  type TaskAuditEvent,
  type TaskColumn,
  type TaskComment,
  type TaskDeliveryReceipt,
  type WorkspaceFinanceRole,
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
import {
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  HelpCircle,
  Inbox,
  Plus,
  Settings2,
  Sliders,
  Undo2,
  User,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createWorkspaceStorage, DEFAULT_API_URL, readLocalApiUrl, readLocalMetaStore } from "./bridge/storage";
import {
  createNativeAgentToken,
  detectDesktopWindowRole,
  getAgentServerInfo,
  getPanelState,
  getSystemTheme,
  listNativeAgentTokens,
  listenAgentMutated,
  listenCaptureDispatch,
  listenPanelCommand,
  listenPanelStateChanged,
  listenTauriDragDrop,
  markFrontendReady,
  panelHide,
  panelSetAutoHideOnBlur,
  panelSetBlurLock,
  panelSetSizeGroup,
  panelSyncState,
  panelTogglePin,
  readDroppedImageFile,
  revokeNativeAgentToken,
  type AgentServerInfo,
  type SyncIndicatorState,
  type ThemePreference,
} from "./bridge/tauri";
import { AgentRosterModal } from "./components/AgentRosterModal";
import { BillStagingModal } from "./components/BillStagingModal";
import { CommandPalette } from "./components/CommandPalette";
import { ContextInspector } from "./components/ContextInspector";
import { DecompositionPreviewModal } from "./components/DecompositionPreviewModal";
import { Dock } from "./components/Dock";
import { DockWindow } from "./components/DockWindow";
import { KanbanView, type KanbanTaskPatch } from "./components/KanbanView";
import { LedgerView } from "./components/LedgerView";
import { NotesView } from "./components/NotesView";
import { OrchestrationConfigModal } from "./components/OrchestrationConfigModal";
import { ProjectProfileModal } from "./components/ProjectProfileModal";
import { QuickBillModal, type QuickBillSubmitPayload } from "./components/QuickBillModal";
import { SpotlightCaptureBar, SpotlightCaptureWindow } from "./components/SpotlightCaptureWindow";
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
  type KanbanDisplayMode,
  type LedgerMainTab,
  type LedgerPeriodMode,
  type LedgerScope,
  type LedgerTypeFilter,
  type NoteFilterTab,
  type ReimbursementStatus,
  type TaskExtra,
  type TaskFilterTab,
  type TaskTemplate,
  type TeamMember,
  type WorkspaceMetaStore,
  type WorkspaceProject,
  type WorkspaceView,
} from "./types/workspace";
import {
  DEMO_MONTH,
  DEMO_TODAY,
  diffDays,
  formatMoney,
  formatMonthLabel,
  formatQuarterLabel,
  resolveDueTextToDate,
  shiftMonth,
  shiftQuarter,
} from "./utils/format";
import { processAndStoreReceiptImage } from "./utils/receipt-media";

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

type UndoHistoryEntry =
  | {
      kind?: "tasks";
      label: string;
      beforeTasks: Task[];
      beforeTaskExtras: Record<string, TaskExtra>;
      afterTasks: Task[];
      afterTaskExtras: Record<string, TaskExtra>;
    }
  | {
      kind: "bills";
      label: string;
      beforeBills: Bill[];
      beforeBillExtras: Record<string, BillExtra>;
      afterBills: Bill[];
      afterBillExtras: Record<string, BillExtra>;
    };

const MAX_UNDO_DEPTH = 40;

function cloneBills(list: Bill[]): Bill[] {
  return list.map((item) => ({ ...item }));
}

function cloneBillExtras(extras: Record<string, BillExtra>): Record<string, BillExtra> {
  const out: Record<string, BillExtra> = {};
  for (const [id, extra] of Object.entries(extras)) {
    out[id] = { ...extra };
  }
  return out;
}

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
  const status = normalizeReimbursementStatus(extra.reimbursementStatus);
  const flowType = extra.flowType ?? resolveBillFlowType({ ...bill, reimbursementStatus: status });
  const occurredOn = bill.occurredOn ?? bill.date;
  return {
    ...bill,
    date: occurredOn,
    occurredOn,
    flowType,
    type: bill.direction === "in" ? "income" : "expense",
    scope: extra.scope,
    account: extra.account ?? bill.account,
    targetAccount: flowType === "transfer" ? (extra.targetAccount ?? bill.targetAccount) : undefined,
    reimbursementStatus: status,
    invoiceNo: extra.invoiceNo !== undefined ? extra.invoiceNo : bill.invoiceNo,
    receiptNote: extra.receiptNote,
    payerId: extra.payerId,
    approvedBy: extra.approvedBy !== undefined ? extra.approvedBy : bill.approvedBy,
    approvedAt: extra.approvedAt !== undefined ? extra.approvedAt : bill.approvedAt,
    paidAt: extra.paidAt !== undefined ? extra.paidAt : bill.paidAt,
    reconciledAt: extra.reconciledAt !== undefined ? extra.reconciledAt : bill.reconciledAt,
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
      bill.payerId !== undefined ||
      bill.flowType !== undefined ||
      bill.account !== undefined ||
      bill.invoiceNo !== undefined
    ) {
      const existing = billExtras[bill.id];
      const status = normalizeReimbursementStatus(bill.reimbursementStatus ?? existing?.reimbursementStatus);
      billExtras[bill.id] = {
        scope: bill.scope ?? existing?.scope ?? resolveBillScope(bill),
        flowType: bill.flowType ?? existing?.flowType ?? resolveBillFlowType({ ...bill, reimbursementStatus: status }),
        account: bill.account ?? existing?.account,
        targetAccount: bill.targetAccount ?? existing?.targetAccount,
        reimbursementStatus: status,
        invoiceNo: bill.invoiceNo !== undefined ? bill.invoiceNo : existing?.invoiceNo,
        receiptNote: bill.receiptNote !== undefined ? bill.receiptNote : (existing?.receiptNote ?? ""),
        payerId: bill.payerId ?? existing?.payerId ?? bill.ownerId,
        approvedBy: bill.approvedBy ?? existing?.approvedBy,
        approvedAt: bill.approvedAt ?? existing?.approvedAt,
        paidAt: bill.paidAt ?? existing?.paidAt,
        reconciledAt: bill.reconciledAt ?? existing?.reconciledAt,
      };
    }
  }

  return { ...base, taskExtras, billExtras };
}

export function App() {
  const windowRole = detectDesktopWindowRole();

  useEffect(() => {
    const windowLabel =
      windowRole === "dock"
        ? "dock"
        : windowRole === "capture"
          ? "capture"
          : "main";
    void markFrontendReady(windowLabel).catch(() => {});
  }, [windowRole]);

  if (windowRole === "dock") {
    return <DockWindow />;
  }
  if (windowRole === "capture") {
    return <SpotlightCaptureWindow />;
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
  const [autoHideOnBlur, setAutoHideOnBlur] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

  const [view, setView] = useState<WorkspaceView>("tasks");
  const [taskFilterTab, setTaskFilterTab] = useState<TaskFilterTab>("today");
  const [onlyMine, setOnlyMine] = useState(false);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string | null>(null);
  const [kanbanDisplayMode, setKanbanDisplayMode] = useState<KanbanDisplayMode>("flat");
  const [kanbanMemberFilter, setKanbanMemberFilter] = useState<string>("all");
  const [kanbanBacklogOpen, setKanbanBacklogOpen] = useState(false);
  const [decisionTrayOpen, setDecisionTrayOpen] = useState(false);
  const [kanbanProjectMenuOpen, setKanbanProjectMenuOpen] = useState(false);
  const [kanbanDragHoverMemberId, setKanbanDragHoverMemberId] = useState<string | null>(null);
  const [orchestrationOpen, setOrchestrationOpen] = useState(false);
  const [decomposeOpen, setDecomposeOpen] = useState(false);
  const [projectProfileId, setProjectProfileId] = useState<string | null>(null);
  const [agentRosterOpen, setAgentRosterOpen] = useState(false);
  const [loopbackInfo, setLoopbackInfo] = useState<AgentServerInfo | null>(null);
  const [noteFilterTab, setNoteFilterTab] = useState<NoteFilterTab>("all");

  const [ledgerScope, setLedgerScope] = useState<LedgerScope>("team");
  const [ledgerProjectId, setLedgerProjectId] = useState<string>("p-core");
  const [ledgerProjectMenuOpen, setLedgerProjectMenuOpen] = useState(false);
  const [ledgerMonth, setLedgerMonth] = useState<string>(DEMO_MONTH);
  const [ledgerPeriodMode, setLedgerPeriodMode] = useState<LedgerPeriodMode>("month");
  const [ledgerMainTab, setLedgerMainTab] = useState<LedgerMainTab>("stream");
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<LedgerTypeFilter>("all");

  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [meta, setMeta] = useState<WorkspaceMetaStore>(readLocalMetaStore);

  const [selection, setSelection] = useState<InspectorSelection>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [quickBillOpen, setQuickBillOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [stagingModalDrafts, setStagingModalDrafts] = useState<StagingBillDraft[]>([]);
  const [stagingModalNotice, setStagingModalNotice] = useState("");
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
  const billsRef = useRef<Bill[]>(bills);
  const metaRef = useRef<WorkspaceMetaStore>(meta);
  const undoStackRef = useRef<UndoHistoryEntry[]>([]);
  const redoStackRef = useRef<UndoHistoryEntry[]>([]);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);

  sessionRef.current = session;
  apiUrlRef.current = apiUrl;
  tasksRef.current = tasks;
  billsRef.current = bills;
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
    let unlistenCapture: (() => void) | null = null;

    void getPanelState().then((initial) => {
      if (!active || !initial) return;
      setPinned(initial.pinned);
      if (typeof initial.autoHideOnBlur === "boolean") {
        setAutoHideOnBlur(initial.autoHideOnBlur);
      }
    });

    void listenPanelCommand((cmd) => {
      if (!active) return;
      if (cmd.kind === "select-view") {
        const mappedView: WorkspaceView =
          cmd.view === "board" || cmd.view === "ledger" || cmd.view === "notes" ? cmd.view : "tasks";
        lastSizeGroupRef.current = mappedView === "board" ? "kanban" : "workspace";
        setView(mappedView);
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
      if (typeof next.autoHideOnBlur === "boolean") {
        setAutoHideOnBlur(next.autoHideOnBlur);
      }
      if (next.theme === "light" || next.theme === "dark") {
        setThemePreference((prev) => (prev === next.theme ? prev : next.theme));
      }
    }).then((dispose) => {
      if (active) unlistenState = dispose;
      else dispose();
    });

    void listenCaptureDispatch((payload) => {
      if (!active) return;
      if (payload.kind === "capture-text") {
        void submitCaptureDirect(payload.text, payload.overrideKind ?? "auto");
      } else if (payload.kind === "capture-images") {
        void openStagingForLedgerInput({
          text: payload.text,
          dataUrls: payload.images.map((img) => img.dataUrl),
        });
      } else if (payload.kind === "open-search") {
        setCommandOpen(true);
      } else if (payload.kind === "select-view") {
        const mappedView: WorkspaceView =
          payload.view === "board" || payload.view === "ledger" || payload.view === "notes" ? payload.view : "tasks";
        setView(mappedView);
      } else if (payload.kind === "workspace-changed") {
        void loadWorkspace({ preserveSyncStatus: true });
      }
    }).then((dispose) => {
      if (active) unlistenCapture = dispose;
      else dispose();
    });

    return () => {
      active = false;
      if (unlistenCmd) unlistenCmd();
      if (unlistenState) unlistenState();
      if (unlistenCapture) unlistenCapture();
    };
  }, [isNativePanel]);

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

  // Global receipt paste + native Tauri drag-drop listener (always available across all views!)
  useEffect(() => {
    function handleWindowPaste(event: ClipboardEvent) {
      if (spotlightOpen) return;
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
        void openStagingForLedgerInput({ text: captureText, files });
      }
    }

    function handleWindowDragOver(event: DragEvent) {
      if (event.dataTransfer?.types?.includes("Files")) {
        event.preventDefault();
      }
    }

    function handleWindowDrop(event: DragEvent) {
      if (spotlightOpen) return;
      const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length > 0) {
        event.preventDefault();
        void openStagingForLedgerInput({ text: captureText, files });
      }
    }

    window.addEventListener("paste", handleWindowPaste);
    window.addEventListener("dragover", handleWindowDragOver);
    window.addEventListener("drop", handleWindowDrop);

    let active = true;
    let unlistenDrop: (() => void) | null = null;
    if (isNativePanel) {
      void listenTauriDragDrop((paths) => {
        if (!active) return;
        void (async () => {
          const dataUrls: string[] = [];
          for (const p of paths.slice(0, 5)) {
            try {
              const payload = await readDroppedImageFile(p);
              if (payload) {
                const uint8 = new Uint8Array(payload.bytes);
                let bin = "";
                for (let i = 0; i < uint8.length; i += 0x8000) {
                  bin += String.fromCharCode(...uint8.subarray(i, i + 0x8000));
                }
                dataUrls.push(`data:${payload.mime};base64,${btoa(bin)}`);
              }
            } catch {
              /* ignore non-image dropped files */
            }
          }
          if (dataUrls.length > 0) {
            await openStagingForLedgerInput({ text: captureText, dataUrls });
          }
        })();
      }).then((dispose) => {
        if (active) unlistenDrop = dispose;
        else dispose();
      });
    }

    return () => {
      active = false;
      window.removeEventListener("paste", handleWindowPaste);
      window.removeEventListener("dragover", handleWindowDragOver);
      window.removeEventListener("drop", handleWindowDrop);
      if (unlistenDrop) unlistenDrop();
    };
  }, [captureText, isNativePanel, spotlightOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable === true;

      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === "Space") {
        event.preventDefault();
        setSpotlightOpen((open) => !open);
        return;
      }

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
        if (stagingModalDrafts.length > 0) {
          setStagingModalDrafts([]);
          setStagingModalNotice("");
        } else if (spotlightOpen) {
          setSpotlightOpen(false);
        } else if (commandOpen) {
          setCommandOpen(false);
        } else if (quickBillOpen) {
          setQuickBillOpen(false);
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
  }, [
    captureText,
    commandOpen,
    hostMode,
    isNativePanel,
    panelOpen,
    quickBillOpen,
    selection,
    spotlightOpen,
    stagingModalDrafts.length,
    syncOpen,
    templatesOpen,
  ]);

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

  const captureContext = useMemo(
    () => ({
      todayDate: DEMO_TODAY,
      members: meta.members,
      projects: meta.projects,
    }),
    [meta.members, meta.projects],
  );

  const parsedCapture = useMemo(() => parseCapture(captureText, captureContext), [captureText, captureContext]);

  async function openStagingForLedgerInput(params: { text?: string; files?: FileList | File[]; dataUrls?: string[] }) {
    if (!canCreateBill(activeRole)) {
      setCaptureError("当前为只读角色（Viewer），无法新增财务流水");
      return;
    }
    const processedImages: { dataUrl: string; attachment: NonNullable<Bill["receipts"]>[number] }[] = [];
    const fileList = params.files ? Array.from(params.files).filter((f) => f.type.startsWith("image/")) : [];
    for (const file of fileList.slice(0, 5)) {
      try {
        const res = await processAndStoreReceiptImage(file);
        processedImages.push({ dataUrl: res.archiveDataUrl, attachment: res.attachment });
      } catch {
        /* skip unreadable file */
      }
    }
    for (const url of (params.dataUrls ?? []).slice(0, 5 - processedImages.length)) {
      try {
        const res = await processAndStoreReceiptImage(url);
        processedImages.push({ dataUrl: res.archiveDataUrl, attachment: res.attachment });
      } catch {
        /* skip unreadable image */
      }
    }

    const activeAiConfig = metaRef.current.aiConfig ?? DEFAULT_AI_CONFIG;
    if (activeAiConfig.enabled && processedImages.length > 0) {
      showToast("正在识别票据并生成待确认预览…");
    }

    const result = await parseLedgerWithHybridEngine(
      {
        text: params.text ?? "",
        images: processedImages,
      },
      {
        todayDate: DEMO_TODAY,
        currentMemberId: currentMember.id,
        currentMemberName: currentMember.name,
        defaultScope: activeRole === "member" ? "personal" : ledgerScope,
        members: metaRef.current.members,
        projects: metaRef.current.projects,
        existingBills: billsRef.current,
        serverApiUrl: apiUrlRef.current,
        authToken: sessionRef.current?.token ?? null,
      },
      activeAiConfig,
    );

    setStagingModalDrafts(result.drafts);
    setStagingModalNotice(result.notice ?? "");
    setCaptureText("");
    setCaptureOverride("auto");
    setCaptureError("");
    setPanelOpen(true);
  }

  async function commitStagingDrafts(draftsToCommit: StagingBillDraft[]) {
    if (draftsToCommit.length === 0) return;
    if (!canCreateBill(activeRole)) {
      throw new Error("当前为只读角色（Viewer），无法新增财务流水");
    }
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    const nextExtras = cloneBillExtras(beforeBillExtras);
    const createdList: Bill[] = [];
    const committedIds = new Set(draftsToCommit.map((d) => d.id));

    for (const draft of draftsToCommit) {
      if (draft.amount === null || !Number.isFinite(draft.amount) || draft.amount <= 0) {
        throw new Error(`「${draft.title}」缺少有效金额`);
      }
      const direction = draft.flowType === "income" ? "in" : "out";
      const isReimb = draft.flowType === "reimbursement";
      const status: ReimbursementStatus = isReimb ? "pending_approval" : "none";
      const payerId = activeRole === "member" ? currentMember.id : (draft.payerId ?? currentMember.id);
      const resolvedScope: LedgerScope =
        activeRole === "member" && !isReimb ? "personal" : draft.projectId ? "project" : draft.scope;
      const created = await createBill(
        {
          title: draft.title.trim() || `${draft.category}流水`,
          amount: Math.round(draft.amount * 100) / 100,
          direction,
          flowType: draft.flowType,
          category: draft.category,
          projectId: draft.flowType === "transfer" ? null : draft.projectId,
          ownerId: payerId,
          date: draft.occurredOn || DEMO_TODAY,
          occurredOn: draft.occurredOn || DEMO_TODAY,
          scope: resolvedScope,
          account: draft.account || (isReimb ? "个人垫付" : "对公账户"),
          targetAccount: draft.flowType === "transfer" ? (draft.targetAccount ?? "支付宝") : undefined,
          reimbursementStatus: status,
          invoiceNo: draft.invoiceNo || undefined,
          receiptNote: draft.receiptNote,
          payerId,
          receipts: draft.receipts.length > 0 ? draft.receipts : undefined,
        },
        {
          billRepository,
          idGenerator: { next: createId },
          clock: { now: () => new Date() },
          deviceId: sessionRef.current?.deviceId ?? null,
        },
      );
      const extra: BillExtra = {
        scope: resolvedScope,
        flowType: draft.flowType,
        account: created.account,
        targetAccount: created.targetAccount,
        reimbursementStatus: status,
        invoiceNo: created.invoiceNo,
        receiptNote: draft.receiptNote,
        payerId,
      };
      const bill: Bill = {
        ...attachBillExtra(created, extra),
        ...(draft.receipts.length > 0 ? { receipts: draft.receipts } : {}),
        updatedAt: created.createdAt,
      };
      await billRepository.save(bill);
      await enqueueChange("bill", bill, { triggerSync: false });
      nextExtras[bill.id] = extra;
      createdList.push(bill);
    }

    const nextBills = [...createdList, ...beforeBills];
    setBills(nextBills);
    billsRef.current = nextBills;
    updateMeta((prev) => ({
      ...prev,
      billExtras: nextExtras,
      stagingBills: (prev.stagingBills ?? []).filter((d) => !committedIds.has(d.id)),
    }));
    setStagingModalDrafts((prev) => prev.filter((d) => !committedIds.has(d.id)));
    void synchronize();

    const firstBill = createdList[0];
    pushUndoHistory({
      kind: "bills",
      label:
        createdList.length === 1 && firstBill
          ? `已入账 ${formatMoney(firstBill.amount)}「${firstBill.title.slice(0, 12)}」`
          : `已批量入账 ${createdList.length} 笔流水`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(nextExtras),
    });
  }

  function handleSaveDraftsToStagingBox(draftsToStage: StagingBillDraft[]) {
    if (draftsToStage.length === 0) return;
    updateMeta((prev) => {
      const existing = prev.stagingBills ?? [];
      const incomingMap = new Map(draftsToStage.map((d) => [d.id, d]));
      const merged = [...draftsToStage, ...existing.filter((item) => !incomingMap.has(item.id))];
      return { ...prev, stagingBills: merged };
    });
    setStagingModalDrafts([]);
    setStagingModalNotice("");
    showToast(`已暂存 ${draftsToStage.length} 笔至待确认箱（不计入正式收支）`);
  }

  async function submitCaptureDirect(rawText: string, override: CaptureOverride = "auto") {
    setCaptureError("");
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const parsed = parseCapture(trimmed, {
      todayDate: DEMO_TODAY,
      members: metaRef.current.members,
      projects: metaRef.current.projects,
    });
    if (!parsed) return;

    if (parsed.kind === "command") {
      const cmd = parsed.command ?? "";
      if (cmd === "kanban" || cmd === "board") setView("board");
      else if (cmd === "schedule" || cmd === "排期") {
        setView("board");
        setKanbanDisplayMode("week");
      } else if (cmd === "templates" || cmd === "模板") setTemplatesOpen(true);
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
      deviceId: sessionRef.current?.deviceId ?? null,
    };

    const createOneNonBill = async (item: CaptureResult, forcedKind?: "task" | "note") => {
      const targetKind = forcedKind ?? (item.kind === "note" ? "note" : "task");
      const projectId = item.matchedProjectId ?? resolveProjectId(item.projectQuery);
      const memberId = item.matchedMemberId ?? resolveMemberId(item.assigneeQuery);

      if (targetKind === "task") {
        const dueDate = item.resolvedDate ?? resolveDueTextToDate(item.dueText);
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
      } else {
        const note = await createNote(
          { content: item.title || trimmed, tags: item.tags },
          { noteRepository, ...common },
        );
        setNotes((prev) => [note, ...prev]);
        await enqueueChange("note", note, { triggerSync: false });
        showToast("已记录至闪念箱");
      }
    };

    try {
      if (parsed.kind === "mixed" && override === "auto") {
        const billParts: CaptureResult[] = [];
        let nonBillCount = 0;
        for (const component of parsed.components) {
          if (component.kind === "bill") {
            billParts.push(component);
          } else {
            await createOneNonBill(component);
            nonBillCount += 1;
          }
        }
        if (billParts.length > 0) {
          await openStagingForLedgerInput({ text: billParts.map((b) => b.rawText).join("；") });
        } else if (nonBillCount > 0) {
          showToast(`已批量创建 ${nonBillCount} 条记录`);
        }
      } else {
        const targetKind =
          override !== "auto" ? override : parsed.kind === "bill" ? "bill" : parsed.kind === "note" ? "note" : "task";
        // IRON RULE: Every bill capture MUST go through Staging Confirmation Card first!
        if (targetKind === "bill") {
          await openStagingForLedgerInput({ text: trimmed });
          return;
        }
        await createOneNonBill(parsed, targetKind);
      }
      setCaptureText("");
      setCaptureOverride("auto");
      void synchronize();
    } catch (reason) {
      setCaptureError(reason instanceof Error ? reason.message : "创建失败");
      throw reason;
    }
  }

  async function handleCaptureSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await submitCaptureDirect(captureText, captureOverride);
    } catch {
      /* error already displayed via captureError */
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

  async function applyBillStateSnapshot(targetBills: Bill[], targetExtras: Record<string, BillExtra>): Promise<Bill[]> {
    const currentList = billsRef.current;
    const currentMap = new Map(currentList.map((item) => [item.id, item]));
    const targetMap = new Map(targetBills.map((item) => [item.id, item]));
    const nowIso = new Date().toISOString();

    const normalizedTargets: Bill[] = [];
    for (const item of targetBills) {
      const existing = currentMap.get(item.id);
      const attached = attachBillExtra(item, targetExtras[item.id]);
      const changed = !existing || JSON.stringify(existing) !== JSON.stringify(attached);
      if (changed) {
        const bumped: Bill = {
          ...attached,
          updatedAt: nowIso,
          version: Math.max(existing?.version ?? 0, attached.version) + 1,
          deviceId: sessionRef.current?.deviceId ?? attached.deviceId,
        };
        await billRepository.save(bumped);
        await enqueueChange("bill", bumped, { operation: "upsert", triggerSync: false });
        normalizedTargets.push(bumped);
      } else {
        normalizedTargets.push(existing);
      }
    }

    for (const existing of currentList) {
      if (!targetMap.has(existing.id)) {
        await billRepository.remove(existing.id);
        await enqueueChange("bill", existing, { operation: "delete", triggerSync: false });
      }
    }

    setBills(normalizedTargets);
    billsRef.current = normalizedTargets;
    updateMeta((prev) => ({ ...prev, billExtras: cloneBillExtras(targetExtras) }));
    setSelection((prev) => (prev?.type === "bill" && !targetMap.has(prev.id) ? null : prev));
    void synchronize();
    return normalizedTargets;
  }

  async function handleUndo() {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1]!;
    undoStackRef.current = stack.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current.slice(-(MAX_UNDO_DEPTH - 1)), entry];
    if (entry.kind === "bills") {
      await applyBillStateSnapshot(entry.beforeBills, entry.beforeBillExtras);
    } else {
      await applyTaskStateSnapshot(entry.beforeTasks, entry.beforeTaskExtras);
    }
    setUndoToast(null);
    showToast(`已撤销：${entry.label}`);
  }

  async function handleRedo() {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1]!;
    redoStackRef.current = stack.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_DEPTH - 1)), entry];
    if (entry.kind === "bills") {
      await applyBillStateSnapshot(entry.afterBills, entry.afterBillExtras);
    } else {
      await applyTaskStateSnapshot(entry.afterTasks, entry.afterTaskExtras);
    }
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

  async function assignTask(taskId: string, assigneeId: string, moveToWeek = false) {
    const beforeTasks = cloneTasks(tasksRef.current);
    const beforeTaskExtras = cloneTaskExtras(metaRef.current.taskExtras);
    const target = beforeTasks.find((item) => item.id === taskId);
    if (!target) return;
    const targetMember = metaRef.current.members.find((m) => m.id === assigneeId);
    const nextColumn = moveToWeek ? "week" : target.column;
    const updated = attachTaskExtra(
      {
        ...target,
        assigneeId,
        column: nextColumn,
        completed: nextColumn === "done",
        updatedAt: new Date().toISOString(),
        version: target.version + 1,
        deviceId: sessionRef.current?.deviceId ?? target.deviceId,
      },
      beforeTaskExtras[target.id],
    );
    await taskRepository.save(updated);
    const nextTasks = beforeTasks.map((item) => (item.id === updated.id ? updated : item));
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    await enqueueChange("task", updated);
    const memberLabel = targetMember?.name ?? assigneeId;
    pushUndoHistory({
      label: moveToWeek ? `已指派给 ${memberLabel} 并移入本周待办` : `已转派给 ${memberLabel}`,
      beforeTasks,
      beforeTaskExtras,
      afterTasks: cloneTasks(nextTasks),
      afterTaskExtras: cloneTaskExtras(beforeTaskExtras),
    });
  }

  async function quickCommentTask(taskId: string, content: string) {
    const target = tasksRef.current.find((item) => item.id === taskId);
    if (!target) return;
    const existingExtra = metaRef.current.taskExtras[taskId];
    const existingComments = existingExtra?.comments ?? target.comments ?? [];
    const entry: TaskComment = {
      id: `cmt-${Date.now()}`,
      authorId: currentMember.id,
      authorName: currentMember.name,
      content,
      createdAt: new Date().toISOString(),
    };
    const nextComments = [...existingComments, entry];
    await updateTask({ ...target, comments: nextComments }, { comments: nextComments });
    showToast("已发送简评");
  }

  async function quickCreateColumnTask(
    title: string,
    column: Exclude<TaskColumn, null>,
    patch?: KanbanTaskPatch & { dueDate?: string | null },
  ) {
    const dueDate = patch && "dueDate" in patch ? (patch.dueDate ?? null) : column === "week" ? DEMO_TODAY : null;
    const created = await createTask(
      {
        title,
        assigneeId: patch?.assigneeId ?? "me",
        projectId: patch && "projectId" in patch ? (patch.projectId ?? null) : selectedProjectFilter,
        priority: patch?.priority ?? null,
        column,
        dueDate,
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
      startDate: dueDate ?? DEMO_TODAY,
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
    const currentExtra: BillExtra = metaRef.current.billExtras[bill.id] ?? {
      scope: bill.scope ?? resolveBillScope(bill),
      flowType: bill.flowType ?? resolveBillFlowType(bill),
      account: bill.account,
      targetAccount: bill.targetAccount,
      reimbursementStatus: normalizeReimbursementStatus(bill.reimbursementStatus),
      invoiceNo: bill.invoiceNo,
      receiptNote: bill.receiptNote ?? "",
      payerId: bill.payerId ?? bill.ownerId,
      approvedBy: bill.approvedBy,
      approvedAt: bill.approvedAt,
      paidAt: bill.paidAt,
      reconciledAt: bill.reconciledAt,
    };
    const nextExtra: BillExtra = extraPatch
      ? {
          ...currentExtra,
          ...extraPatch,
          reimbursementStatus: normalizeReimbursementStatus(
            extraPatch.reimbursementStatus ?? currentExtra.reimbursementStatus,
          ),
        }
      : currentExtra;
    const updated: Bill = {
      ...attachBillExtra(bill, nextExtra),
      updatedAt: new Date().toISOString(),
      version: bill.version + 1,
      deviceId: sessionRef.current?.deviceId ?? bill.deviceId,
    };
    await billRepository.save(updated);
    setBills((prev) => {
      const next = prev.map((item) => (item.id === updated.id ? updated : item));
      billsRef.current = next;
      return next;
    });
    if (extraPatch) {
      updateMeta((prev) => ({
        ...prev,
        billExtras: { ...prev.billExtras, [bill.id]: nextExtra },
      }));
    }
    await enqueueChange("bill", updated);
  }

  async function handleQuickBillCreate(payload: QuickBillSubmitPayload) {
    if (!canCreateBill(activeRole)) return;
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    const direction = payload.flowType === "income" ? "in" : "out";
    const status: ReimbursementStatus = payload.flowType === "reimbursement" ? "pending_approval" : "none";
    const created = await createBill(
      {
        title: payload.title,
        amount: payload.amount,
        direction,
        flowType: payload.flowType,
        category: payload.category,
        projectId: payload.projectId,
        ownerId: payload.payerId,
        date: payload.occurredOn,
        occurredOn: payload.occurredOn,
        scope: payload.scope,
        account: payload.account,
        targetAccount: payload.targetAccount,
        reimbursementStatus: status,
        invoiceNo: payload.invoiceNo || undefined,
        receiptNote: payload.receiptNote,
        payerId: payload.payerId,
      },
      {
        billRepository,
        idGenerator: { next: createId },
        clock: { now: () => new Date() },
        deviceId: sessionRef.current?.deviceId ?? null,
      },
    );
    const extra: BillExtra = {
      scope: payload.scope,
      flowType: payload.flowType,
      account: payload.account,
      targetAccount: payload.targetAccount,
      reimbursementStatus: status,
      invoiceNo: payload.invoiceNo || undefined,
      receiptNote: payload.receiptNote,
      payerId: payload.payerId,
    };
    const bill: Bill = { ...attachBillExtra(created, extra), updatedAt: created.createdAt };
    await billRepository.save(bill);
    const nextBills = [bill, ...beforeBills];
    const nextBillExtras = { ...beforeBillExtras, [bill.id]: extra };
    setBills(nextBills);
    billsRef.current = nextBills;
    updateMeta((prev) => ({ ...prev, billExtras: nextBillExtras }));
    await enqueueChange("bill", bill);
    pushUndoHistory({
      kind: "bills",
      label: `已记账「${bill.title.slice(0, 14)}」`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(nextBillExtras),
    });
  }

  async function advanceReimbursement(billId: string, nextStatus: ReimbursementStatus, note?: string) {
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    const target = beforeBills.find((item) => item.id === billId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const currentExtra: BillExtra = beforeBillExtras[billId] ?? {
      scope: target.scope ?? resolveBillScope(target),
      flowType: target.flowType ?? resolveBillFlowType(target),
      account: target.account,
      targetAccount: target.targetAccount,
      reimbursementStatus: normalizeReimbursementStatus(target.reimbursementStatus),
      invoiceNo: target.invoiceNo,
      receiptNote: target.receiptNote ?? "",
      payerId: target.payerId ?? target.ownerId,
      approvedBy: target.approvedBy,
      approvedAt: target.approvedAt,
      paidAt: target.paidAt,
      reconciledAt: target.reconciledAt,
    };
    const transitioned = transitionReimbursementBill(attachBillExtra(target, currentExtra), nextStatus, {
      actorName: currentMember.name,
      nowIso,
      note,
    });
    const nextExtra: BillExtra = {
      ...currentExtra,
      flowType: transitioned.flowType ?? currentExtra.flowType,
      reimbursementStatus: nextStatus,
      receiptNote: transitioned.receiptNote ?? currentExtra.receiptNote,
      approvedBy: transitioned.approvedBy,
      approvedAt: transitioned.approvedAt,
      paidAt: transitioned.paidAt,
      reconciledAt: transitioned.reconciledAt,
    };
    const updated: Bill = {
      ...attachBillExtra(transitioned, nextExtra),
      version: target.version + 1,
      deviceId: sessionRef.current?.deviceId ?? target.deviceId,
    };
    await billRepository.save(updated);
    const nextBills = beforeBills.map((item) => (item.id === updated.id ? updated : item));
    const nextExtras = { ...beforeBillExtras, [billId]: nextExtra };
    setBills(nextBills);
    billsRef.current = nextBills;
    updateMeta((prev) => ({ ...prev, billExtras: nextExtras }));
    await enqueueChange("bill", updated);
    pushUndoHistory({
      kind: "bills",
      label: `报销状态已更新：${target.title.slice(0, 12)}`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(nextExtras),
    });
  }

  async function settleMemberPayouts(_memberId: string, memberName: string, billIds: string[]) {
    if (billIds.length === 0) return;
    const idSet = new Set(billIds);
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    const nextExtras = cloneBillExtras(beforeBillExtras);
    const nowIso = new Date().toISOString();

    const nextBills: Bill[] = [];
    for (const item of beforeBills) {
      if (!idSet.has(item.id)) {
        nextBills.push(item);
        continue;
      }
      const currentExtra: BillExtra = nextExtras[item.id] ?? {
        scope: item.scope ?? resolveBillScope(item),
        flowType: item.flowType ?? resolveBillFlowType(item),
        account: item.account,
        targetAccount: item.targetAccount,
        reimbursementStatus: normalizeReimbursementStatus(item.reimbursementStatus),
        invoiceNo: item.invoiceNo,
        receiptNote: item.receiptNote ?? "",
        payerId: item.payerId ?? item.ownerId,
        approvedBy: item.approvedBy,
        approvedAt: item.approvedAt,
        paidAt: item.paidAt,
        reconciledAt: item.reconciledAt,
      };
      const transitioned = transitionReimbursementBill(attachBillExtra(item, currentExtra), "reimbursed", {
        actorName: currentMember.name,
        nowIso,
      });
      const updatedExtra: BillExtra = {
        ...currentExtra,
        reimbursementStatus: "reimbursed",
        approvedBy: transitioned.approvedBy,
        paidAt: transitioned.paidAt,
      };
      nextExtras[item.id] = updatedExtra;
      const updated: Bill = {
        ...attachBillExtra(transitioned, updatedExtra),
        version: item.version + 1,
        deviceId: sessionRef.current?.deviceId ?? item.deviceId,
      };
      await billRepository.save(updated);
      await enqueueChange("bill", updated, { triggerSync: false });
      nextBills.push(updated);
    }

    setBills(nextBills);
    billsRef.current = nextBills;
    updateMeta((prev) => ({ ...prev, billExtras: nextExtras }));
    void synchronize();
    pushUndoHistory({
      kind: "bills",
      label: `已结清 ${memberName} ${billIds.length} 笔待打款`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(nextExtras),
    });
  }

  async function batchReconcileBills(billIds: string[]) {
    if (billIds.length === 0) return;
    const idSet = new Set(billIds);
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    const nextExtras = cloneBillExtras(beforeBillExtras);
    const nowIso = new Date().toISOString();

    const nextBills: Bill[] = [];
    for (const item of beforeBills) {
      if (!idSet.has(item.id)) {
        nextBills.push(item);
        continue;
      }
      const currentExtra: BillExtra = nextExtras[item.id] ?? {
        scope: item.scope ?? resolveBillScope(item),
        flowType: item.flowType ?? resolveBillFlowType(item),
        account: item.account,
        targetAccount: item.targetAccount,
        reimbursementStatus: normalizeReimbursementStatus(item.reimbursementStatus),
        invoiceNo: item.invoiceNo,
        receiptNote: item.receiptNote ?? "",
        payerId: item.payerId ?? item.ownerId,
        approvedBy: item.approvedBy,
        approvedAt: item.approvedAt,
        paidAt: item.paidAt,
        reconciledAt: item.reconciledAt,
      };
      const transitioned = transitionReimbursementBill(attachBillExtra(item, currentExtra), "reconciled", {
        actorName: currentMember.name,
        nowIso,
      });
      const updatedExtra: BillExtra = {
        ...currentExtra,
        reimbursementStatus: "reconciled",
        reconciledAt: transitioned.reconciledAt,
      };
      nextExtras[item.id] = updatedExtra;
      const updated: Bill = {
        ...attachBillExtra(transitioned, updatedExtra),
        version: item.version + 1,
        deviceId: sessionRef.current?.deviceId ?? item.deviceId,
      };
      await billRepository.save(updated);
      await enqueueChange("bill", updated, { triggerSync: false });
      nextBills.push(updated);
    }

    setBills(nextBills);
    billsRef.current = nextBills;
    updateMeta((prev) => ({ ...prev, billExtras: nextExtras }));
    void synchronize();
    pushUndoHistory({
      kind: "bills",
      label: `已批量标记 ${billIds.length} 笔流水为已对账`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(nextExtras),
    });
  }

  async function batchDeleteBills(billIds: string[]) {
    if (billIds.length === 0) return;
    const idSet = new Set(billIds);
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    const toDelete = beforeBills.filter((item) => idSet.has(item.id));
    for (const item of toDelete) {
      await billRepository.remove(item.id);
      await enqueueChange("bill", item, { operation: "delete", triggerSync: false });
    }
    const nextBills = beforeBills.filter((item) => !idSet.has(item.id));
    setBills(nextBills);
    billsRef.current = nextBills;
    if (selection?.type === "bill" && idSet.has(selection.id)) setSelection(null);
    void synchronize();
    pushUndoHistory({
      kind: "bills",
      label: `已批量删除 ${toDelete.length} 笔财务流水`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(beforeBillExtras),
    });
  }

  function handleSaveBudgets(config: FinanceBudgetConfig) {
    updateMeta((prev) => ({
      ...prev,
      budgetConfig: config,
      projects: prev.projects.map((p) => ({
        ...p,
        monthlyBudget: config.projectBudgets[p.id] ?? p.monthlyBudget,
      })),
    }));
    showToast("已保存团队与项目预算配置");
  }

  function handleAiConfigChange(next: AiEnhancementConfig) {
    updateMeta((prev) => ({ ...prev, aiConfig: next }));
  }

  function handleDemoRoleChange(nextRole: WorkspaceFinanceRole) {
    updateMeta((prev) => ({ ...prev, demoRole: nextRole }));
    showToast(`已切换财务权限视图：${nextRole.toUpperCase()}`);
  }

  function handleExportCsv(billsToExport: Bill[], info: { scopeLabel: string; periodLabel: string }) {
    const csv = exportBillsToCsv(billsToExport, {
      projects: metaRef.current.projects,
      members: metaRef.current.members,
    });
    if (isNativePanel) void panelSetBlurLock(true);
    try {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `fastflow-ledger-${info.scopeLabel}-${info.periodLabel}.csv`;
      anchor.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        if (isNativePanel) void panelSetBlurLock(false);
      }, 600);
      showToast(`已导出 CSV 对账单（${billsToExport.length} 笔）`);
    } catch {
      if (isNativePanel) void panelSetBlurLock(false);
      showToast("导出 CSV 失败");
    }
  }

  function handleJumpToProjectBoard(projectId: string) {
    setSelectedProjectFilter(projectId);
    setView("board");
    setSelection(null);
  }

  async function deleteBill(bill: Bill) {
    const beforeBills = cloneBills(billsRef.current);
    const beforeBillExtras = cloneBillExtras(metaRef.current.billExtras);
    await billRepository.remove(bill.id);
    const nextBills = beforeBills.filter((item) => item.id !== bill.id);
    setBills(nextBills);
    billsRef.current = nextBills;
    if (selection?.type === "bill" && selection.id === bill.id) setSelection(null);
    await enqueueChange("bill", bill, { operation: "delete" });
    pushUndoHistory({
      kind: "bills",
      label: `已删除流水「${bill.title.slice(0, 14)}」`,
      beforeBills,
      beforeBillExtras,
      afterBills: cloneBills(nextBills),
      afterBillExtras: cloneBillExtras(beforeBillExtras),
    });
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
      flowType: "reimbursement",
      account: "个人垫付",
      reimbursementStatus: "pending_approval",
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
      if (view !== "tasks" && view !== "board") setView("tasks");
    } else if (next.type === "bill") {
      setView("ledger");
    } else if (next.type === "note") {
      setView("notes");
    }
    setSelection(next);
  }

  const activeTaskCount = useMemo(() => tasks.filter((item) => !item.completed).length, [tasks]);
  const inboxNoteCount = useMemo(() => notes.filter((item) => item.status === "inbox").length, [notes]);
  const savedStagingBills = meta.stagingBills ?? [];
  const activeAiConfig = meta.aiConfig ?? DEFAULT_AI_CONFIG;
  const pendingReimburseCount = useMemo(
    () =>
      bills.filter((bill) =>
        isReimbursementPending(meta.billExtras[bill.id]?.reimbursementStatus ?? bill.reimbursementStatus),
      ).length,
    [bills, meta.billExtras],
  );
  const totalPendingLedgerCount = pendingReimburseCount + savedStagingBills.length;
  const activeOrchestrationConfig = useMemo(
    () => mergeOrchestrationConfigSet(meta.orchestrationConfig ?? createDefaultOrchestrationConfigSet()),
    [meta.orchestrationConfig],
  );
  const needsDecisionTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.completed &&
          (resolveTaskExecutionState(t) === "needs_decision" ||
            Boolean(t.pendingDecision && !t.pendingDecision.answeredAt)),
      ),
    [tasks],
  );
  const pendingReviewTasksCount = useMemo(
    () => tasks.filter((t) => !t.completed && t.column === "review").length,
    [tasks],
  );
  const totalPendingBoardCount = pendingReviewTasksCount + needsDecisionTasks.length;

  useEffect(() => {
    let active = true;
    void getAgentServerInfo().then((info) => {
      if (active && info) setLoopbackInfo(info);
    });
    void listNativeAgentTokens().then((nativeTokens) => {
      if (active && nativeTokens && nativeTokens.length > 0) {
        updateMeta((prev) => ({ ...prev, agentTokens: nativeTokens }));
      }
    });
    let unlistenAgent: (() => void) | null = null;
    void listenAgentMutated(() => {
      if (!active) return;
      void loadWorkspace({ preserveSyncStatus: true });
    }).then((dispose) => {
      if (active) unlistenAgent = dispose;
      else dispose();
    });
    return () => {
      active = false;
      if (unlistenAgent) unlistenAgent();
    };
  }, []);

  useEffect(() => {
    if (!isNativePanel) return;
    void panelSyncState({
      view,
      theme: themePreference === "system" ? "system" : theme,
      pinned,
      syncConnected: Boolean(session),
      syncState,
      pendingLedgerCount: totalPendingLedgerCount,
      pendingBoardCount: totalPendingBoardCount,
    });
  }, [
    isNativePanel,
    view,
    theme,
    themePreference,
    pinned,
    session,
    syncState,
    totalPendingLedgerCount,
    totalPendingBoardCount,
  ]);

  function recordAuditEvent(event: Omit<TaskAuditEvent, "id" | "occurredAt">) {
    const full: TaskAuditEvent = {
      ...event,
      id: createId(),
      occurredAt: new Date().toISOString(),
    };
    void storage.taskEvents.append(full);
    updateMeta((prev) => ({
      ...prev,
      taskEvents: [full, ...(prev.taskEvents ?? [])].slice(0, 300),
    }));
  }

  function handleSaveOrchestrationConfig(next: OrchestrationConfigSet) {
    updateMeta((prev) => ({
      ...prev,
      orchestrationConfig: next,
    }));
    showToast("编排模型与细节提示词已保存生效");
  }

  async function handleConfirmDecomposition(payload: {
    projectId: string | null;
    requirement: string;
    subtasks: DecomposeSubtaskDraft[];
  }) {
    const tempToRealId = new Map<string, string>();
    for (const sub of payload.subtasks) {
      tempToRealId.set(sub.tempId, createId());
    }
    const createdTasks: Task[] = [];
    const newExtras: Record<string, TaskExtra> = {};
    const nowIso = new Date().toISOString();

    for (const sub of payload.subtasks) {
      const realId = tempToRealId.get(sub.tempId) ?? createId();
      const blockedByIds = sub.blockedByTempIds
        .map((tid) => tempToRealId.get(tid))
        .filter((id): id is string => Boolean(id));
      const matchedAgent =
        sub.targetActorType === "human"
          ? currentMember.id
          : (metaRef.current.members.find(
              (m) =>
                m.actorType === "agent" && m.agent?.isActive !== false && m.agent?.defaultStageSlot === sub.stageSlot,
            )?.id ??
            metaRef.current.members.find((m) => m.actorType === "agent" && m.agent?.isActive !== false)?.id ??
            currentMember.id);

      const task: Task = {
        id: realId,
        title: sub.title.trim() || "拆单子任务",
        projectId: payload.projectId,
        assigneeId: matchedAgent,
        collaboratorIds: [],
        priority: sub.riskLevel === "high" ? "high" : "mid",
        dueDate: null,
        column: "week",
        completed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        version: 1,
        deviceId: sessionRef.current?.deviceId ?? null,
        blockedByIds,
        summary: sub.summary || payload.requirement,
        executionState: "queued",
        complexityTier: sub.complexityTier,
        targetActorType: sub.targetActorType,
        stageSlot: sub.stageSlot,
        writeScope: sub.writeScope,
        acceptanceCriteria: sub.acceptanceCriteria,
        verifyCommandOverride: sub.verifyCommandOverride ?? null,
        riskLevel: sub.riskLevel,
        retryCount: 0,
        maxRetries: activeOrchestrationConfig.stages[sub.stageSlot]?.maxAutoRetries ?? 3,
      };
      await taskRepository.save(task);
      await enqueueChange("task", task, { triggerSync: false });
      createdTasks.push(task);
      newExtras[task.id] = {
        subtasks: [],
        blockedByIds,
        startDate: null,
        estimateHours: null,
        isMilestone: false,
        recurrence: null,
        comments: [],
        sourceNoteId: null,
        summary: task.summary ?? "",
      };
      recordAuditEvent({
        taskId: task.id,
        projectId: task.projectId,
        eventType: "decomposed",
        actorId: currentMember.id,
        actorName: currentMember.name,
        actorType: "human",
        summary: `智能拆单排入待领取（${sub.targetActorType === "human" ? "真人" : sub.stageSlot}）`,
      });
    }

    setTasks((prev) => [...createdTasks, ...prev]);
    updateMeta((prev) => ({
      ...prev,
      taskExtras: { ...prev.taskExtras, ...newExtras },
    }));
    setCaptureText("");
    showToast(`已将 ${createdTasks.length} 张拆单任务排入待领取`);
    if (sessionRef.current) void synchronize(sessionRef.current, apiUrlRef.current);
  }

  async function handleApproveTaskDelivery(task: Task) {
    const nowIso = new Date().toISOString();
    const approved: Task = {
      ...task,
      column: "done",
      completed: true,
      executionState: "completed",
      claimLease: null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await taskRepository.save(approved);
    await enqueueChange("task", approved, { triggerSync: false });
    recordAuditEvent({
      taskId: task.id,
      projectId: task.projectId,
      eventType: "approved",
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      summary: `${currentMember.name} 验收通过并归档已完成`,
    });

    const nextTasks = tasksRef.current.map((item) => (item.id === approved.id ? approved : item));
    const unlocked = getUnblockedDownstreamTasks(approved.id, nextTasks);
    const unlockedIds = new Set(unlocked.map((t) => t.id));
    for (const down of unlocked) {
      const updatedDown: Task = {
        ...down,
        executionState: "queued",
        version: down.version + 1,
        updatedAt: nowIso,
      };
      await taskRepository.save(updatedDown);
      await enqueueChange("task", updatedDown, { triggerSync: false });
      recordAuditEvent({
        taskId: down.id,
        projectId: down.projectId,
        eventType: "dependency_unblocked",
        actorId: "system",
        actorName: "DAG 调度器",
        actorType: "system",
        summary: `上游「${approved.title}」验收通过，自动解锁本任务`,
      });
    }

    setTasks(
      nextTasks.map((t) =>
        unlockedIds.has(t.id) ? { ...t, executionState: "queued", version: t.version + 1, updatedAt: nowIso } : t,
      ),
    );
    showToast(unlocked.length > 0 ? `验收通过，已自动解锁 ${unlocked.length} 项下游任务` : "验收通过，已归档已完成");
    if (sessionRef.current) void synchronize(sessionRef.current, apiUrlRef.current);
  }

  async function handleRejectTaskDelivery(task: Task, reason: string, promoteToRule: boolean) {
    const nowIso = new Date().toISOString();
    const retryCount = (task.retryCount ?? 0) + 1;
    const maxRetries = task.maxRetries ?? 3;
    const circuitBroken = retryCount >= maxRetries;
    let promotedRule: ProjectDevRule | null = null;

    if (promoteToRule && task.projectId) {
      promotedRule = {
        id: createId(),
        projectId: task.projectId,
        content: reason,
        sourceTaskId: task.id,
        createdBy: currentMember.name,
        status: "active",
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await storage.projectRules.save(promotedRule);
      updateMeta((prev) => ({
        ...prev,
        projectRules: [promotedRule!, ...(prev.projectRules ?? [])],
      }));
    }

    const feedback = {
      round: retryCount,
      reason,
      reviewerId: currentMember.id,
      reviewerName: currentMember.name,
      promotedRuleId: promotedRule?.id ?? null,
      createdAt: nowIso,
    };

    const updated: Task = {
      ...task,
      column: "week",
      completed: false,
      executionState: circuitBroken ? "needs_decision" : "queued",
      retryCount,
      claimLease: null,
      lastFeedback: feedback,
      reviewFeedbackHistory: [...(task.reviewFeedbackHistory ?? []), feedback].slice(-20),
      pendingDecision: circuitBroken
        ? {
            id: createId(),
            kind: "circuit_breaker",
            question: `任务已连续打回第 ${retryCount} 轮触发熔断：${reason}`,
            options: ["附提示解锁重试", "转交真人处理"],
            recommendedIndex: 0,
            createdAt: nowIso,
          }
        : null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await taskRepository.save(updated);
    await enqueueChange("task", updated);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    recordAuditEvent({
      taskId: task.id,
      projectId: task.projectId,
      eventType: circuitBroken ? "circuit_broken" : "changes_requested",
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      summary: `${currentMember.name} 打回第 ${retryCount} 轮${promotedRule ? "（已沉淀为项目规范）" : ""}：${reason}`,
    });
    showToast(
      circuitBroken
        ? "已达 3 轮熔断上限，已转入待拍板"
        : promotedRule
          ? "已打回待领取（下次将自动升档）并沉淀为项目规范"
          : "已打回待领取，下轮将自动升档模型",
    );
  }

  async function handleAnswerTaskDecision(
    task: Task,
    answer: string,
    action: "resume" | "takeover",
    replyMeta?: { selectedOption?: string | null; freeText?: string | null },
  ) {
    const nowIso = new Date().toISOString();
    const wasBreaker = task.pendingDecision?.kind === "circuit_breaker";
    const existingThread = task.clarificationThread ?? [];
    let nextThread = existingThread;
    let answeredRoundNum: number | null = null;

    if (!wasBreaker && task.pendingDecision) {
      const unansweredIdx = existingThread.findIndex((item) => !item.humanAnswer);
      if (unansweredIdx >= 0) {
        answeredRoundNum = existingThread[unansweredIdx]?.round ?? unansweredIdx + 1;
        nextThread = existingThread.map((item, idx) =>
          idx === unansweredIdx
            ? {
                ...item,
                humanAnswer: {
                  selectedOption: replyMeta?.selectedOption ?? null,
                  freeText: replyMeta?.freeText ?? null,
                  combinedReply: answer,
                  answeredBy: currentMember.name,
                  answeredAt: nowIso,
                },
              }
            : item,
        );
      } else {
        answeredRoundNum = existingThread.length + 1;
        nextThread = [
          ...existingThread,
          {
            id: task.pendingDecision.id ?? createId(),
            round: answeredRoundNum,
            phase: task.pendingDecision.phase ?? "preflight",
            actorId: task.assigneeId,
            actorName: meta.members.find((m) => m.id === task.assigneeId)?.name ?? "Agent",
            question: task.pendingDecision.question,
            options: task.pendingDecision.options,
            recommendedIndex: task.pendingDecision.recommendedIndex,
            context: task.pendingDecision.context ?? null,
            checkpoint: task.pendingDecision.checkpoint ?? null,
            askedAt: task.pendingDecision.createdAt,
            humanAnswer: {
              selectedOption: replyMeta?.selectedOption ?? null,
              freeText: replyMeta?.freeText ?? null,
              combinedReply: answer,
              answeredBy: currentMember.name,
              answeredAt: nowIso,
            },
          },
        ];
      }
    }

    const updated: Task = {
      ...task,
      column: action === "takeover" ? "doing" : "week",
      assigneeId: action === "takeover" ? currentMember.id : task.assigneeId,
      targetActorType: action === "takeover" ? "human" : task.targetActorType,
      executionState: action === "takeover" ? "coding" : "queued",
      retryCount: wasBreaker ? 0 : (task.retryCount ?? 0),
      clarificationThread: nextThread,
      pendingDecision: null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await taskRepository.save(updated);
    await enqueueChange("task", updated);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    recordAuditEvent({
      taskId: task.id,
      projectId: task.projectId,
      eventType: wasBreaker ? "circuit_reset" : "decision_answered",
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      summary:
        action === "takeover"
          ? `${currentMember.name} 拍板并转为真人接手：${answer}`
          : `${currentMember.name} 回复${answeredRoundNum ? `第 ${answeredRoundNum} 轮提问` : "拍板"}并唤醒续跑：${answer}`,
    });
    showToast(action === "takeover" ? "已转为真人接手执行" : "已回复并唤醒续跑");
  }

  async function handleSendHumanSteer(task: Task, instruction: string) {
    const nowIso = new Date().toISOString();
    const updated: Task = {
      ...task,
      pendingHumanSteer: {
        id: createId(),
        instruction,
        createdAt: nowIso,
        authorName: currentMember.name,
        deliveredAt: null,
      },
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await taskRepository.save(updated);
    await enqueueChange("task", updated);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    recordAuditEvent({
      taskId: task.id,
      projectId: task.projectId,
      eventType: "human_steer_sent",
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      summary: `发送中途叮嘱：${instruction}`,
    });
    showToast("中途叮嘱已落盘，随下次心跳实时送达");
  }

  async function handleReleaseTaskLease(task: Task) {
    const nowIso = new Date().toISOString();
    const updated: Task = {
      ...task,
      column: "week",
      executionState: "queued",
      claimLease: null,
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await taskRepository.save(updated);
    await enqueueChange("task", updated);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    recordAuditEvent({
      taskId: task.id,
      projectId: task.projectId,
      eventType: "human_takeover",
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      summary: `${currentMember.name} 强制收回认领锁，任务退回待领取`,
    });
    showToast("已收回认领锁");
  }

  async function handleSubmitHumanDelivery(
    task: Task,
    partial: Omit<TaskDeliveryReceipt, "actorId" | "actorName" | "actorType" | "deliveredAt">,
  ) {
    const nowIso = new Date().toISOString();
    const receipt: TaskDeliveryReceipt = {
      ...partial,
      id: createId(),
      round: (task.deliveryHistory?.length ?? 0) + 1,
      changesSinceLastReject: partial.changesSinceLastReject ?? null,
      previousRejectReason: task.lastFeedback?.reason ?? null,
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      deliveredAt: nowIso,
    };
    const updated: Task = {
      ...task,
      column: "review",
      executionState: "awaiting_human_review",
      deliveryReceipt: receipt,
      deliveryHistory: [...(task.deliveryHistory ?? []), receipt].slice(-20),
      progressPulse: { stage: 5, label: "待复核", detail: receipt.summary, updatedAt: nowIso },
      version: task.version + 1,
      updatedAt: nowIso,
    };
    await taskRepository.save(updated);
    await enqueueChange("task", updated);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    recordAuditEvent({
      taskId: task.id,
      projectId: task.projectId,
      eventType: "delivered",
      actorId: currentMember.id,
      actorName: currentMember.name,
      actorType: "human",
      summary: `${currentMember.name} 提交人工交付反馈单，待复核`,
    });
    showToast("交付单已提交至待复核列");
  }

  function handleSaveProjectProfile(updatedProject: WorkspaceProject) {
    updateMeta((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === updatedProject.id ? updatedProject : p)),
    }));
    showToast(`已更新「${updatedProject.name}」研发档案`);
  }

  async function handleAddProjectRule(projectId: string, content: string) {
    const nowIso = new Date().toISOString();
    const rule: ProjectDevRule = {
      id: createId(),
      projectId,
      content,
      createdBy: currentMember.name,
      status: "active",
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await storage.projectRules.save(rule);
    updateMeta((prev) => ({
      ...prev,
      projectRules: [rule, ...(prev.projectRules ?? [])],
    }));
    showToast("已沉淀新的项目长期规范");
  }

  async function handleDeleteProjectRule(ruleId: string) {
    await storage.projectRules.remove(ruleId);
    updateMeta((prev) => ({
      ...prev,
      projectRules: (prev.projectRules ?? []).filter((r) => r.id !== ruleId),
    }));
  }

  function handleAddAgent(agent: TeamMember) {
    updateMeta((prev) => ({
      ...prev,
      members: [...prev.members, agent],
    }));
    showToast(`已添加 Agent「${agent.name}」`);
  }

  function handleToggleAgentActive(memberId: string) {
    updateMeta((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === memberId && m.agent ? { ...m, agent: { ...m.agent, isActive: !m.agent.isActive } } : m,
      ),
    }));
  }

  async function handleCreateAgentToken(
    agent: TeamMember,
  ): Promise<{ token: string; meta: AgentTokenMetadata } | null> {
    const nativeCreated = await createNativeAgentToken({ agentId: agent.id, label: agent.name });
    if (nativeCreated) {
      const tokenMeta: AgentTokenMetadata = {
        id: nativeCreated.id,
        agentId: nativeCreated.agentId,
        label: nativeCreated.label,
        tokenPrefix: nativeCreated.tokenPrefix,
        scopes: ["tasks:read", "tasks:work", "projects:dev_read", "rules:read", "orchestration:read_rendered"],
        createdAt: nativeCreated.createdAt,
      };
      updateMeta((prev) => ({ ...prev, agentTokens: [tokenMeta, ...(prev.agentTokens ?? [])] }));
      return { token: nativeCreated.token, meta: tokenMeta };
    }
    const rawBytes = new Uint8Array(20);
    crypto.getRandomValues(rawBytes);
    const hex = Array.from(rawBytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const token = `ff_ag_${hex}`;
    const tokenMeta: AgentTokenMetadata = {
      id: createId(),
      agentId: agent.id,
      label: agent.name,
      tokenPrefix: `${token.slice(0, 12)}...`,
      scopes: ["tasks:read", "tasks:work", "projects:dev_read", "rules:read", "orchestration:read_rendered"],
      createdAt: new Date().toISOString(),
    };
    updateMeta((prev) => ({ ...prev, agentTokens: [tokenMeta, ...(prev.agentTokens ?? [])] }));
    return { token, meta: tokenMeta };
  }

  async function handleRevokeAgentToken(tokenId: string) {
    await revokeNativeAgentToken(tokenId);
    const nowIso = new Date().toISOString();
    updateMeta((prev) => ({
      ...prev,
      agentTokens: (prev.agentTokens ?? []).map((t) => (t.id === tokenId ? { ...t, revokedAt: nowIso } : t)),
    }));
    showToast("Agent 凭证已吊销");
  }
  const currentMember = meta.members[0] ?? DEFAULT_MEMBERS[0]!;
  const syncedWorkspace = useMemo(
    () => (session ? (workspaces.find((ws) => ws.id === session.workspaceId) ?? null) : null),
    [session, workspaces],
  );
  const activeRole: WorkspaceFinanceRole = syncedWorkspace?.role ?? meta.demoRole ?? "owner";
  const isServerRoleLocked = Boolean(syncedWorkspace);
  const activeBudgetConfig: FinanceBudgetConfig = useMemo(() => {
    const base = meta.budgetConfig ?? DEFAULT_FINANCE_BUDGETS;
    const projectBudgets: Record<string, number> = { ...base.projectBudgets };
    for (const p of meta.projects) {
      if (projectBudgets[p.id] === undefined) projectBudgets[p.id] = p.monthlyBudget;
    }
    return { ...base, projectBudgets };
  }, [meta.budgetConfig, meta.projects]);
  const isBoardWide = hostMode === "desktop-panel" && view === "board";

  const backlogCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.completed && t.column === "backlog" && (!selectedProjectFilter || t.projectId === selectedProjectFilter),
      ).length,
    [tasks, selectedProjectFilter],
  );

  const memberDoingCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (t.completed || t.column !== "doing") continue;
      if (selectedProjectFilter && t.projectId !== selectedProjectFilter) continue;
      map.set(t.assigneeId, (map.get(t.assigneeId) ?? 0) + 1);
    }
    return map;
  }, [tasks, selectedProjectFilter]);

  const canViewTeam = canViewTeamFinance(activeRole);
  const ledgerActiveProject = meta.projects.find((p) => p.id === ledgerProjectId) ?? meta.projects[0];
  const ledgerPeriodLabel =
    ledgerPeriodMode === "quarter" ? formatQuarterLabel(ledgerMonth) : formatMonthLabel(ledgerMonth);
  const kanbanSelectedProject = selectedProjectFilter
    ? (meta.projects.find((p) => p.id === selectedProjectFilter) ?? null)
    : null;

  const headerControls = (() => {
    if (view === "tasks") {
      return (
        <>
          <div className="ff-segmented" role="tablist" aria-label="待办视图筛选">
            {(
              [
                { id: "today", label: "今天" },
                { id: "week", label: "本周" },
                { id: "inbox", label: "收件箱" },
                { id: "all", label: "全部" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={taskFilterTab === tab.id}
                className={`ff-seg-btn ${taskFilterTab === tab.id ? "is-active" : ""}`}
                onClick={() => setTaskFilterTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`ff-filter-chip ${onlyMine ? "is-active" : ""}`}
            aria-pressed={onlyMine}
            onClick={() => setOnlyMine((prev) => !prev)}
          >
            <User size={13} strokeWidth={1.5} />
            <span>我的</span>
          </button>
        </>
      );
    }

    if (view === "board") {
      return (
        <>
          <button
            type="button"
            className={`ff-filter-chip ${kanbanBacklogOpen ? "is-active" : ""}`}
            aria-label="打开待排期托盘"
            aria-expanded={kanbanBacklogOpen}
            onClick={() => {
              setKanbanBacklogOpen((prev) => !prev);
              setDecisionTrayOpen(false);
            }}
          >
            <Inbox size={13} strokeWidth={1.5} />
            <span>需求池</span>
            <span className="ff-mono">{backlogCount}</span>
          </button>

          {needsDecisionTasks.length > 0 ? (
            <button
              type="button"
              className={`ff-filter-chip is-decision-alert ${decisionTrayOpen ? "is-active" : ""}`}
              aria-label="打开待拍板队列"
              aria-expanded={decisionTrayOpen}
              onClick={() => {
                setDecisionTrayOpen((prev) => !prev);
                setKanbanBacklogOpen(false);
              }}
            >
              <HelpCircle size={13} strokeWidth={1.6} />
              <span>待拍板</span>
              <span className="ff-mono">{needsDecisionTasks.length}</span>
            </button>
          ) : null}

          <div className="ff-team-avatar-bar" role="group" aria-label="团队头像负载与拖放转派栏">
            <button
              type="button"
              className={`ff-avatar-filter-pill ${kanbanMemberFilter === "all" ? "is-active" : ""}`}
              onClick={() => setKanbanMemberFilter("all")}
            >
              全部
            </button>
            {meta.members.map((member) => {
              const doing = memberDoingCounts.get(member.id) ?? 0;
              const isBusy = doing >= 3;
              const isSelected = kanbanMemberFilter === member.id;
              const isDropOver = kanbanDragHoverMemberId === member.id;
              const isAgent = member.actorType === "agent";
              return (
                <button
                  key={member.id}
                  type="button"
                  data-drop-member={member.id}
                  className={`ff-avatar-load-pill ${isSelected ? "is-active" : ""} ${isBusy ? "is-busy" : ""} ${
                    isDropOver ? "is-drop-hover" : ""
                  } ${isAgent ? "is-agent-pill" : ""}`}
                  title={`${member.name}${isAgent ? " (Agent)" : ""} · 处理中 ${doing} 项（点击过滤 / 拖卡片到此转派）`}
                  aria-label={`过滤或转派给 ${member.name}`}
                  aria-pressed={isSelected}
                  onClick={() => setKanbanMemberFilter(isSelected ? "all" : member.id)}
                >
                  <span className={`ff-mini-dot-avatar ${isAgent ? "is-agent" : ""}`}>
                    {isAgent ? <Bot size={11} strokeWidth={1.7} /> : member.short}
                  </span>
                  <span className="ff-avatar-load-count ff-mono">{doing}</span>
                </button>
              );
            })}
          </div>

          <div className="ff-project-dropdown">
            <button
              type="button"
              className={`ff-filter-chip ${kanbanSelectedProject ? "is-active" : ""}`}
              aria-label="按项目筛选看板"
              aria-expanded={kanbanProjectMenuOpen}
              onClick={() => setKanbanProjectMenuOpen((prev) => !prev)}
            >
              {kanbanSelectedProject ? (
                <span className="ff-project-dot" style={{ backgroundColor: kanbanSelectedProject.dotColor }} />
              ) : null}
              <span>{kanbanSelectedProject ? kanbanSelectedProject.name : "项目"}</span>
              <ChevronDown size={12} strokeWidth={1.5} />
            </button>
            {kanbanProjectMenuOpen ? (
              <div className="ff-project-dropdown-menu" role="menu" aria-label="选择看板项目">
                <button
                  type="button"
                  role="menuitem"
                  className={`ff-project-dropdown-item ${selectedProjectFilter === null ? "is-active" : ""}`}
                  onClick={() => {
                    setSelectedProjectFilter(null);
                    setKanbanProjectMenuOpen(false);
                  }}
                >
                  <span>全部项目</span>
                </button>
                {meta.projects.map((p) => (
                  <div key={p.id} className="ff-project-dropdown-row">
                    <button
                      type="button"
                      role="menuitem"
                      className={`ff-project-dropdown-item ${selectedProjectFilter === p.id ? "is-active" : ""}`}
                      onClick={() => {
                        setSelectedProjectFilter(p.id);
                        setKanbanProjectMenuOpen(false);
                      }}
                    >
                      <span className="ff-project-dot" style={{ backgroundColor: p.dotColor }} />
                      <span>{p.name}</span>
                    </button>
                    <button
                      type="button"
                      className="ff-icon-btn-xs"
                      aria-label={`编辑项目 ${p.name} 研发档案`}
                      title="项目研发档案与规范"
                      onClick={(event) => {
                        event.stopPropagation();
                        setKanbanProjectMenuOpen(false);
                        setProjectProfileId(p.id);
                      }}
                    >
                      <Settings2 size={12} strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="ff-filter-chip"
            aria-label="打开智能拆单"
            title="智能拆单预览确认卡"
            onClick={() => setDecomposeOpen(true)}
          >
            <GitBranch size={13} strokeWidth={1.5} />
            <span>拆单</span>
          </button>

          <button
            type="button"
            className="ff-filter-chip"
            aria-label="打开编排配置"
            title="后台编辑 6 环节模型与提示词"
            onClick={() => setOrchestrationOpen(true)}
          >
            <Sliders size={13} strokeWidth={1.5} />
            <span>编排</span>
          </button>

          <div className="ff-segmented" role="tablist" aria-label="看板视图模式">
            {(
              [
                { id: "flat", label: "平铺" },
                { id: "member", label: "按成员" },
                { id: "week", label: "本周" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={kanbanDisplayMode === mode.id}
                className={`ff-seg-btn ${kanbanDisplayMode === mode.id ? "is-active" : ""}`}
                onClick={() => setKanbanDisplayMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </>
      );
    }

    if (view === "ledger") {
      return (
        <>
          {canViewTeam ? (
            <div className="ff-segmented" role="tablist" aria-label="账本作用域">
              {(
                [
                  { id: "personal", label: "个人" },
                  { id: "team", label: "团队" },
                  { id: "project", label: "项目" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={ledgerScope === opt.id}
                  className={`ff-seg-btn ${ledgerScope === opt.id ? "is-active" : ""}`}
                  onClick={() => setLedgerScope(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}

          {canViewTeam && ledgerScope === "project" ? (
            <div className="ff-project-dropdown">
              <button
                type="button"
                className="ff-filter-chip is-active"
                aria-label="切换账本项目"
                aria-expanded={ledgerProjectMenuOpen}
                onClick={() => setLedgerProjectMenuOpen((prev) => !prev)}
              >
                <span
                  className="ff-project-dot"
                  style={{ backgroundColor: ledgerActiveProject?.dotColor ?? "var(--ff-accent)" }}
                />
                <span>{ledgerActiveProject?.name ?? "项目"}</span>
                <ChevronDown size={12} strokeWidth={1.5} />
              </button>
              {ledgerProjectMenuOpen ? (
                <div className="ff-project-dropdown-menu" role="menu" aria-label="选择账本项目">
                  {meta.projects.map((project) => (
                    <button
                      key={project.id}
                      type="button"
                      role="menuitem"
                      className={`ff-project-dropdown-item ${ledgerProjectId === project.id ? "is-active" : ""}`}
                      onClick={() => {
                        setLedgerProjectId(project.id);
                        setLedgerProjectMenuOpen(false);
                      }}
                    >
                      <span className="ff-project-dot" style={{ backgroundColor: project.dotColor }} />
                      <span>{project.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="ff-month-nav" aria-label="账期切换">
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label={ledgerPeriodMode === "quarter" ? "上一季度" : "上一个月"}
              onClick={() =>
                setLedgerMonth(
                  ledgerPeriodMode === "quarter" ? shiftQuarter(ledgerMonth, -1) : shiftMonth(ledgerMonth, -1),
                )
              }
            >
              <ChevronLeft size={13} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="ff-month-label ff-mono"
              title="点击切换按月 / 按季"
              onClick={() => setLedgerPeriodMode((m) => (m === "month" ? "quarter" : "month"))}
            >
              {ledgerPeriodLabel}
            </button>
            <button
              type="button"
              className="ff-icon-btn-xs"
              aria-label={ledgerPeriodMode === "quarter" ? "下一季度" : "下一个月"}
              onClick={() =>
                setLedgerMonth(
                  ledgerPeriodMode === "quarter" ? shiftQuarter(ledgerMonth, 1) : shiftMonth(ledgerMonth, 1),
                )
              }
            >
              <ChevronRight size={13} strokeWidth={1.5} />
            </button>
          </div>

          <div className="ff-segmented" role="tablist" aria-label="账本主视图">
            <button
              type="button"
              role="tab"
              aria-selected={ledgerMainTab === "stream"}
              className={`ff-seg-btn ${ledgerMainTab === "stream" ? "is-active" : ""}`}
              onClick={() => setLedgerMainTab("stream")}
            >
              流水
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ledgerMainTab === "reports"}
              className={`ff-seg-btn ${ledgerMainTab === "reports" ? "is-active" : ""}`}
              onClick={() => setLedgerMainTab("reports")}
            >
              报表
            </button>
          </div>

          {canCreateBill(activeRole) ? (
            <button
              type="button"
              className="ff-ledger-quick-btn"
              aria-label="记一笔"
              onClick={() => setQuickBillOpen(true)}
            >
              <Plus size={13} strokeWidth={1.5} />
              <span>记一笔</span>
            </button>
          ) : null}
        </>
      );
    }

    return (
      <div className="ff-segmented" role="tablist" aria-label="闪念筛选">
        {(
          [
            { id: "all", label: "全部" },
            { id: "pinned", label: "置顶" },
            { id: "inbox", label: "待整理" },
            { id: "converted", label: "已流转" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={noteFilterTab === tab.id}
            className={`ff-seg-btn ${noteFilterTab === tab.id ? "is-active" : ""}`}
            onClick={() => setNoteFilterTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
    );
  })();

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
              currentMember={currentMember}
              projects={meta.projects}
              selectedProjectFilter={selectedProjectFilter}
              syncState={syncState}
              syncOpen={syncOpen}
              taskCount={activeTaskCount}
              noteCount={inboxNoteCount}
              pendingLedgerCount={totalPendingLedgerCount}
              pendingBoardCount={totalPendingBoardCount}
              onQuickCapture={() => setSpotlightOpen((prev) => !prev)}
              onSelectView={handleSelectView}
              onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
              onToggleSync={() => setSyncOpen((prev) => !prev)}
              onSelectProjectFilter={(projectId) => setSelectedProjectFilter(projectId)}
            />

            <SyncPopover
              open={syncOpen}
              theme={theme}
              hostMode={hostMode}
              isNativePanel={false}
              autoHideOnBlur={autoHideOnBlur}
              activeRole={activeRole}
              isServerRoleLocked={isServerRoleLocked}
              aiConfig={activeAiConfig}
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
              onToggleTheme={() => setThemePreference(theme === "light" ? "dark" : "light")}
              onToggleHost={() => setHostMode((prev) => (prev === "desktop-panel" ? "web" : "desktop-panel"))}
              onRoleChange={handleDemoRoleChange}
              onAiConfigChange={handleAiConfigChange}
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
              onOpenOrchestration={() => setOrchestrationOpen(true)}
              onOpenAgentRoster={() => setAgentRosterOpen(true)}
              loopbackBindAddr={loopbackInfo?.running ? loopbackInfo.bindAddr : undefined}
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
            headerControls={headerControls}
            inputRef={captureInputRef}
            value={captureText}
            overrideKind={captureOverride}
            parsed={parsedCapture}
            error={captureError}
            captureToast={captureToast}
            onChange={(next) => {
              setCaptureText(next);
              setCaptureOverride("auto");
              setCaptureError("");
            }}
            onOverrideChange={setCaptureOverride}
            onSubmit={(event) => void handleCaptureSubmit(event)}
            onAttachImages={(files) => void openStagingForLedgerInput({ text: captureText, files })}
            onOpenCommand={() => setCommandOpen(true)}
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
                theme={theme}
                hostMode={hostMode}
                isNativePanel
                autoHideOnBlur={autoHideOnBlur}
                activeRole={activeRole}
                isServerRoleLocked={isServerRoleLocked}
                aiConfig={activeAiConfig}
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
                onToggleTheme={() => setThemePreference(theme === "light" ? "dark" : "light")}
                onToggleHost={() => setHostMode((prev) => (prev === "desktop-panel" ? "web" : "desktop-panel"))}
                onToggleAutoHideOnBlur={(next) => {
                  setAutoHideOnBlur(next);
                  void panelSetAutoHideOnBlur(next);
                }}
                onRoleChange={handleDemoRoleChange}
                onAiConfigChange={handleAiConfigChange}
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
                onOpenOrchestration={() => setOrchestrationOpen(true)}
                onOpenAgentRoster={() => setAgentRosterOpen(true)}
                loopbackBindAddr={loopbackInfo?.running ? loopbackInfo.bindAddr : undefined}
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
                  onFocusCapture={() => captureInputRef.current?.focus()}
                />
              ) : null}

              {view === "board" ? (
                <KanbanView
                  tasks={tasks}
                  taskExtras={meta.taskExtras}
                  projects={meta.projects}
                  members={meta.members}
                  currentMember={currentMember}
                  wipLimits={meta.wipLimits ?? DEFAULT_WIP_LIMITS}
                  displayMode={kanbanDisplayMode}
                  memberFilter={kanbanMemberFilter}
                  selectedProjectFilter={selectedProjectFilter}
                  backlogOpen={kanbanBacklogOpen}
                  decisionTrayOpen={decisionTrayOpen}
                  selectedTaskId={selection?.type === "task" ? selection.id : null}
                  onCloseBacklog={() => setKanbanBacklogOpen(false)}
                  onCloseDecisionTray={() => setDecisionTrayOpen(false)}
                  onSelectTask={(taskId) =>
                    setSelection((prev) =>
                      prev?.type === "task" && prev.id === taskId ? null : { type: "task", id: taskId },
                    )
                  }
                  onMoveTask={(taskId, column, beforeTaskId, patch) =>
                    void moveTask(taskId, column, beforeTaskId, patch)
                  }
                  onAssignTask={(taskId, assigneeId, moveToWeek) => void assignTask(taskId, assigneeId, moveToWeek)}
                  onRescheduleTask={(taskId, nextStart, nextDue) => void rescheduleTask(taskId, nextStart, nextDue)}
                  onQuickComment={(taskId, content) => void quickCommentTask(taskId, content)}
                  onQuickCreateTask={quickCreateColumnTask}
                  onUpdateWipLimit={handleUpdateWipLimit}
                  onDragHoverMemberChange={setKanbanDragHoverMemberId}
                />
              ) : null}

              {view === "ledger" ? (
                <LedgerView
                  bills={bills}
                  billExtras={meta.billExtras}
                  projects={meta.projects}
                  members={meta.members}
                  currentMember={currentMember}
                  activeRole={activeRole}
                  budgetConfig={activeBudgetConfig}
                  scope={ledgerScope}
                  scopeProjectId={ledgerProjectId}
                  monthKey={ledgerMonth}
                  periodMode={ledgerPeriodMode}
                  mainTab={ledgerMainTab}
                  typeFilter={ledgerTypeFilter}
                  selectedBillId={selection?.type === "bill" ? selection.id : null}
                  stagingCount={savedStagingBills.length}
                  stagingSlot={
                    savedStagingBills.length > 0 ? (
                      <div className="ff-staging-inbox-banner" role="region" aria-label="待确认账单暂存箱">
                        <div className="ff-staging-inbox-left">
                          <span className="ff-flow-rule-inline" aria-hidden="true" />
                          <span>
                            待确认草稿 <strong className="ff-mono">{savedStagingBills.length}</strong> 笔
                          </span>
                          <span className="ff-muted-text">尚未计入正式收支与项目盈亏</span>
                        </div>
                        <div className="ff-staging-inbox-actions">
                          <button
                            type="button"
                            className="ff-btn-primary ff-btn-xs"
                            onClick={() => {
                              setStagingModalDrafts(savedStagingBills);
                              setStagingModalNotice("");
                            }}
                          >
                            核对并入账
                          </button>
                          <button
                            type="button"
                            className="ff-btn-ghost ff-btn-xs"
                            onClick={() => updateMeta((prev) => ({ ...prev, stagingBills: [] }))}
                          >
                            清空草稿
                          </button>
                        </div>
                      </div>
                    ) : null
                  }
                  onScopeChange={setLedgerScope}
                  onScopeProjectChange={setLedgerProjectId}
                  onMonthChange={setLedgerMonth}
                  onTypeFilterChange={setLedgerTypeFilter}
                  onSelectBill={(billId) =>
                    setSelection((prev) =>
                      prev?.type === "bill" && prev.id === billId ? null : { type: "bill", id: billId },
                    )
                  }
                  onAttachReceiptImages={(files) => void openStagingForLedgerInput({ files })}
                  onExportCsv={handleExportCsv}
                  onAdvanceReimbursement={(billId, nextStatus, note) =>
                    void advanceReimbursement(billId, nextStatus, note)
                  }
                  onSettleMemberPayouts={(memberId, memberName, ids) =>
                    void settleMemberPayouts(memberId, memberName, ids)
                  }
                  onBatchReconcileBills={(ids) => void batchReconcileBills(ids)}
                  onBatchDeleteBills={(ids) => void batchDeleteBills(ids)}
                  onSaveBudgets={handleSaveBudgets}
                  onJumpToProjectBoard={handleJumpToProjectBoard}
                />
              ) : null}

              {view === "notes" ? (
                <NotesView
                  notes={notes}
                  tasks={tasks}
                  bills={bills}
                  filterTab={noteFilterTab}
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
                activeRole={activeRole}
                taskEvents={meta.taskEvents ?? []}
                onClose={() => setSelection(null)}
                onUpdateTask={(task, patch) => void updateTask(task, patch)}
                onApproveTaskDelivery={(task) => void handleApproveTaskDelivery(task)}
                onRejectTaskDelivery={(task, reason, promote) => void handleRejectTaskDelivery(task, reason, promote)}
                onAnswerTaskDecision={(task, answer, action, replyMeta) =>
                  void handleAnswerTaskDecision(task, answer, action, replyMeta)
                }
                onSendHumanSteer={(task, instruction) => void handleSendHumanSteer(task, instruction)}
                onReleaseTaskLease={(task) => void handleReleaseTaskLease(task)}
                onSubmitHumanDelivery={(task, receipt) => void handleSubmitHumanDelivery(task, receipt)}
                onDeleteTask={(task) => void deleteTask(task)}
                onSaveAsTemplate={handleSaveAsTemplate}
                onUpdateBill={(bill, patch) => void updateBill(bill, patch)}
                onAdvanceReimbursement={(billId, nextStatus, note) =>
                  void advanceReimbursement(billId, nextStatus, note)
                }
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

      {spotlightOpen ? (
        <div
          className="ff-spotlight-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSpotlightOpen(false);
          }}
        >
          <SpotlightCaptureBar
            onClose={() => setSpotlightOpen(false)}
            onSubmitPayload={async ({ text, overrideKind, images }) => {
              setSpotlightOpen(false);
              if (images.length > 0) {
                await openStagingForLedgerInput({
                  text,
                  dataUrls: images.map((img) => img.dataUrl),
                });
              } else {
                await submitCaptureDirect(text, overrideKind);
              }
            }}
          />
        </div>
      ) : null}

      <BillStagingModal
        open={stagingModalDrafts.length > 0}
        drafts={stagingModalDrafts}
        notice={stagingModalNotice}
        projects={meta.projects}
        members={meta.members}
        currentMemberId={currentMember.id}
        role={activeRole}
        onClose={() => {
          setStagingModalDrafts([]);
          setStagingModalNotice("");
        }}
        onUpdateDraft={(draftId, patch) => {
          setStagingModalDrafts((prev) => prev.map((d) => (d.id === draftId ? { ...d, ...patch } : d)));
        }}
        onConfirmDraft={(draft) => commitStagingDrafts([draft])}
        onConfirmAll={(list) => commitStagingDrafts(list)}
        onSaveToStagingBox={handleSaveDraftsToStagingBox}
        onDiscardDraft={(draftId) => {
          setStagingModalDrafts((prev) => prev.filter((d) => d.id !== draftId));
          updateMeta((prev) => ({
            ...prev,
            stagingBills: (prev.stagingBills ?? []).filter((d) => d.id !== draftId),
          }));
        }}
      />

      <QuickBillModal
        open={quickBillOpen}
        defaultScope={ledgerScope}
        defaultProjectId={ledgerProjectId}
        currentMemberId={currentMember.id}
        role={activeRole}
        projects={meta.projects}
        members={meta.members}
        onClose={() => setQuickBillOpen(false)}
        onSubmit={(payload) => void handleQuickBillCreate(payload)}
        onAttachReceiptImages={(files) => void openStagingForLedgerInput({ files })}
      />

      <OrchestrationConfigModal
        open={orchestrationOpen}
        config={activeOrchestrationConfig}
        activeProject={kanbanSelectedProject ?? meta.projects[0] ?? null}
        projectRules={meta.projectRules ?? []}
        members={meta.members}
        readOnly={activeRole !== "owner" && activeRole !== "admin"}
        onClose={() => setOrchestrationOpen(false)}
        onSave={handleSaveOrchestrationConfig}
      />

      <DecompositionPreviewModal
        open={decomposeOpen}
        initialRequirement={captureText}
        projects={meta.projects}
        initialProjectId={selectedProjectFilter}
        projectRules={meta.projectRules ?? []}
        members={meta.members}
        orchestrationConfig={activeOrchestrationConfig}
        onClose={() => setDecomposeOpen(false)}
        onConfirmDispatch={handleConfirmDecomposition}
      />

      <ProjectProfileModal
        open={Boolean(projectProfileId)}
        projects={meta.projects}
        initialProjectId={projectProfileId}
        members={meta.members}
        projectRules={meta.projectRules ?? []}
        onClose={() => setProjectProfileId(null)}
        onSaveProject={handleSaveProjectProfile}
        onAddProjectRule={(pid, content) => void handleAddProjectRule(pid, content)}
        onDeleteProjectRule={(ruleId) => void handleDeleteProjectRule(ruleId)}
      />

      <AgentRosterModal
        open={agentRosterOpen}
        members={meta.members}
        agentTokens={meta.agentTokens ?? []}
        loopbackInfo={loopbackInfo}
        apiUrl={apiUrl}
        defaultRepoPath={kanbanSelectedProject?.repoPath ?? meta.projects[0]?.repoPath ?? null}
        onClose={() => setAgentRosterOpen(false)}
        onAddAgent={handleAddAgent}
        onToggleAgentActive={handleToggleAgentActive}
        onCreateToken={handleCreateAgentToken}
        onRevokeToken={handleRevokeAgentToken}
      />
    </div>
  );
}
