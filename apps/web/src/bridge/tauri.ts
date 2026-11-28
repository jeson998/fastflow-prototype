import type { ThemeMode } from "@fastflow/ui";
import type { WorkspaceView } from "../types/workspace";

export type DesktopWindowRole = "dock" | "panel" | "browser";

export interface NativePanelState {
  view: WorkspaceView;
  theme: ThemeMode;
  panelVisible: boolean;
  pinned: boolean;
}

export type NativePanelCommand =
  | { kind: "select-view"; view: WorkspaceView }
  | { kind: "capture" }
  | { kind: "search" }
  | { kind: "set-theme"; theme: ThemeMode }
  | { kind: "toggle-sync" };

interface TauriEvent<T> {
  payload: T;
}

interface GlobalTauriApi {
  core?: {
    invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event?: {
    listen: <T = unknown>(event: string, handler: (event: TauriEvent<T>) => void) => Promise<() => void>;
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
  return "browser";
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI__?.core?.invoke);
}

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  const invoke = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : undefined;
  if (!invoke) return null;
  return invoke<T>(cmd, args);
}

export function getPanelState(): Promise<NativePanelState | null> {
  return invokeTauri<NativePanelState>("get_panel_state");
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

export function dockToggleTheme(): Promise<ThemeMode | null> {
  return invokeTauri<ThemeMode>("dock_toggle_theme");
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

export function panelSetSizeGroup(group: "workspace" | "kanban"): Promise<unknown> {
  return invokeTauri("panel_set_size_group", { group });
}

export function panelSyncState(state: NativePanelState): Promise<unknown> {
  return invokeTauri("panel_sync_state", {
    view: state.view,
    theme: state.theme,
    panelVisible: state.panelVisible,
    pinned: state.pinned,
  });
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
