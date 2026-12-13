import type { ThemeMode } from "@fastflow/ui";
import type { WorkspaceView } from "../types/workspace";

export type DesktopWindowRole = "dock" | "panel" | "capture" | "browser";
export type ThemePreference = "system" | ThemeMode;
export type SyncIndicatorState = "offline" | "synced" | "syncing" | "error";

export type ResizeDirection =
  "North" | "South" | "East" | "West" | "NorthEast" | "NorthWest" | "SouthEast" | "SouthWest";

export interface NativePanelState {
  view: WorkspaceView;
  theme: ThemePreference;
  panelVisible: boolean;
  pinned: boolean;
  autoHideOnBlur?: boolean;
  syncConnected: boolean;
  syncState?: SyncIndicatorState;
  pendingLedgerCount?: number;
  pendingBoardCount?: number;
}

export interface AgentServerInfo {
  port: number;
  bindAddr: string;
  baseUrl: string;
  running: boolean;
}

export interface NativeAgentTokenInfo {
  id: string;
  agentId: string;
  label: string;
  tokenPrefix: string;
  scopes: string[];
  allowedProjectIds: string[] | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface NativeCreatedAgentToken {
  id: string;
  agentId: string;
  label: string;
  tokenPrefix: string;
  token: string;
  createdAt: string;
}

export interface AgentMutatedEvent {
  taskId: string;
  eventType: string;
  occurredAt: string;
}

export interface DroppedImagePayload {
  name: string;
  mime: string;
  bytes: number[];
}

export type CaptureDispatchPayload =
  | { kind: "capture-text"; text: string; overrideKind?: "auto" | "task" | "note" | "bill" }
  | { kind: "capture-images"; text: string; images: { name: string; mime: string; dataUrl: string }[] }
  | { kind: "open-search" }
  | { kind: "select-view"; view: WorkspaceView }
  | { kind: "workspace-changed" };

export type NativePanelCommand =
  | { kind: "select-view"; view: WorkspaceView }
  | { kind: "capture" }
  | { kind: "search" }
  | { kind: "set-theme"; theme: ThemeMode }
  | { kind: "toggle-sync" };

interface TauriEvent<T> {
  payload: T;
}

interface GlobalTauriWindow {
  startDragging?: () => Promise<void>;
  startResizeDragging?: (direction: ResizeDirection) => Promise<void>;
}

interface GlobalTauriApi {
  core?: {
    invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event?: {
    listen: <T = unknown>(event: string, handler: (event: TauriEvent<T>) => void) => Promise<() => void>;
  };
  window?: {
    getCurrentWindow?: () => GlobalTauriWindow;
  };
}

declare global {
  interface Window {
    __TAURI__?: GlobalTauriApi;
  }
}

export function detectDesktopWindowRole(): DesktopWindowRole {
  if (typeof window === "undefined") return "browser";
  const role = new URLSearchParams(window.location.search).get("window");
  if (role === "dock") return "dock";
  if (role === "panel") return "panel";
  if (role === "capture") return "capture";
  return "browser";
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI__?.core?.invoke);
}

export function getSystemTheme(): ThemeMode {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function resolveTheme(pref: ThemePreference): ThemeMode {
  return pref === "system" ? getSystemTheme() : pref;
}

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  const invoke = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : undefined;
  if (!invoke) return null;
  return invoke<T>(cmd, args);
}

export function startWindowDragging(): void {
  try {
    void window.__TAURI__?.window
      ?.getCurrentWindow?.()
      ?.startDragging?.()
      ?.catch?.(() => {});
  } catch {
    /* Non-Tauri runtime */
  }
}

export function startWindowResizeDragging(direction: ResizeDirection): void {
  try {
    void window.__TAURI__?.window
      ?.getCurrentWindow?.()
      ?.startResizeDragging?.(direction)
      ?.catch?.(() => {});
  } catch {
    /* Non-Tauri runtime */
  }
}

export function getPanelState(): Promise<NativePanelState | null> {
  return invokeTauri<NativePanelState>("get_panel_state");
}

export function markFrontendReady(windowLabel: string): Promise<void | null> {
  return invokeTauri<void>("mark_frontend_ready", { windowLabel });
}

export function dockHoldBlurGuard(): Promise<unknown> {
  return invokeTauri("dock_hold_blur_guard");
}

export function dockSelectView(view: WorkspaceView): Promise<unknown> {
  return invokeTauri("dock_select_view", { view });
}

export function dockTriggerCapture(): Promise<unknown> {
  return invokeTauri("dock_trigger_capture");
}

export function dockOpenSearch(): Promise<unknown> {
  return invokeTauri("dock_open_search");
}

export function dockToggleTheme(currentResolved: ThemeMode): Promise<ThemeMode | null> {
  return invokeTauri<ThemeMode>("dock_toggle_theme", { currentResolved });
}

export function dockToggleSync(): Promise<unknown> {
  return invokeTauri("dock_toggle_sync");
}

export function panelHide(): Promise<unknown> {
  return invokeTauri("panel_hide");
}

export function panelTogglePin(): Promise<boolean | null> {
  return invokeTauri<boolean>("panel_toggle_pin");
}

export function panelSetBlurLock(locked: boolean): Promise<unknown> {
  return invokeTauri("panel_set_blur_lock", { locked });
}

export function panelSetAutoHideOnBlur(enabled: boolean): Promise<boolean | null> {
  return invokeTauri<boolean>("panel_set_auto_hide_on_blur", { enabled });
}

export function captureSetDirty(dirty: boolean): Promise<unknown> {
  return invokeTauri("capture_set_dirty", { dirty });
}

export function captureShow(): Promise<unknown> {
  return invokeTauri("capture_show");
}

export function captureHide(): Promise<unknown> {
  return invokeTauri("capture_hide");
}

export function captureDispatchToPanel(payload: CaptureDispatchPayload, showPanel = false): Promise<unknown> {
  return invokeTauri("capture_dispatch_to_panel", { payload, showPanel });
}

export function readDroppedImageFile(path: string): Promise<DroppedImagePayload | null> {
  return invokeTauri<DroppedImagePayload>("read_dropped_image_file", { path });
}

export function saveReceiptBlob(sha256: string, bytes: number[]): Promise<string | null> {
  return invokeTauri<string>("save_receipt_blob", { sha256, bytes });
}

export function readReceiptBlob(sha256: string): Promise<number[] | null> {
  return invokeTauri<number[] | null>("read_receipt_blob", { sha256 });
}

export function panelSetSizeGroup(group: "workspace" | "kanban"): Promise<unknown> {
  return invokeTauri("panel_set_size_group", { group });
}

export function panelSyncState(state: {
  view: WorkspaceView;
  theme: ThemePreference;
  pinned: boolean;
  syncConnected: boolean;
  syncState: SyncIndicatorState;
  pendingLedgerCount?: number;
  pendingBoardCount?: number;
}): Promise<unknown> {
  return invokeTauri("panel_sync_state", {
    view: state.view,
    theme: state.theme,
    pinned: state.pinned,
    syncConnected: state.syncConnected,
    syncState: state.syncState,
    pendingLedgerCount: state.pendingLedgerCount ?? 0,
    pendingBoardCount: state.pendingBoardCount ?? 0,
  });
}

export function getAgentServerInfo(): Promise<AgentServerInfo | null> {
  return invokeTauri<AgentServerInfo>("agent_server_info");
}

export function createNativeAgentToken(args: {
  agentId: string;
  label: string;
  allowedProjectIds?: string[] | null;
}): Promise<NativeCreatedAgentToken | null> {
  return invokeTauri<NativeCreatedAgentToken>("agent_token_create", {
    agentId: args.agentId,
    label: args.label,
    allowedProjectIds: args.allowedProjectIds ?? null,
  });
}

export function listNativeAgentTokens(): Promise<NativeAgentTokenInfo[] | null> {
  return invokeTauri<NativeAgentTokenInfo[]>("agent_token_list");
}

export function revokeNativeAgentToken(tokenId: string): Promise<boolean | null> {
  return invokeTauri<boolean>("agent_token_revoke", { tokenId });
}

export async function listenAgentMutated(handler: (event: AgentMutatedEvent) => void): Promise<() => void> {
  const listen = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : undefined;
  if (!listen) return () => {};
  return listen<AgentMutatedEvent>("fastflow://agent-mutated", (event) => {
    if (event.payload) handler(event.payload);
  });
}

export function loadLegacyWorkspaceSnapshot(): Promise<string | null> {
  return invokeTauri<string | null>("load_workspace_state");
}

export async function invokeTauriRequired<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : undefined;
  if (!invoke) {
    throw new Error(`Tauri runtime unavailable for command: ${cmd}`);
  }
  return invoke<T>(cmd, args);
}

export async function listenPanelStateChanged(handler: (state: NativePanelState) => void): Promise<() => void> {
  const listen = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : undefined;
  if (!listen) return () => {};
  return listen<NativePanelState>("panel-state-changed", (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function listenPanelCommand(handler: (command: NativePanelCommand) => void): Promise<() => void> {
  const listen = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : undefined;
  if (!listen) return () => {};
  return listen<NativePanelCommand>("fastflow://panel-command", (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function listenCaptureOpened(handler: () => void): Promise<() => void> {
  const listen = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : undefined;
  if (!listen) return () => {};
  return listen("fastflow://capture-opened", () => {
    handler();
  });
}

export async function listenCaptureDispatch(handler: (payload: CaptureDispatchPayload) => void): Promise<() => void> {
  const listen = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : undefined;
  if (!listen) return () => {};
  return listen<CaptureDispatchPayload>("fastflow://capture-dispatch", (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function listenTauriDragDrop(handler: (paths: string[]) => void): Promise<() => void> {
  const listen = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : undefined;
  if (!listen) return () => {};
  return listen<{ paths?: string[] }>("tauri://drag-drop", (event) => {
    const paths = event.payload?.paths;
    if (Array.isArray(paths) && paths.length > 0) {
      handler(paths);
    }
  });
}
