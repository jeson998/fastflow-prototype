/* FastFlow desktop shell bridge — connects the TapNow workspace page to the Tauri host.
   Loaded before app.js; exposes window.FastFlowShell and routes native navigation tokens. */
(() => {
  "use strict";
  const tauri = window.__TAURI__;
  const invoke = tauri?.core?.invoke;
  const event = tauri?.event;
  if (!invoke || !event) return;
  window.FASTFLOW_DESKTOP = true;
  const KEY = "fastflow.tapnow.concept.v1";
  const SHELL_VERSION = 2;
  window.FastFlowShell = {
    hidePanel: () => void invoke("hide_workspace").catch(() => {}),
    syncSize: (view) => {
      // Once the user freely resizes the panel, their size wins over presets.
      if (localStorage.getItem("ff.customSize")) return;
      void invoke("set_workspace_size", { kind: view === "board" ? "wide" : "normal" }).catch(() => {});
    },
    setSize: (kind) => {
      localStorage.removeItem("ff.customSize");
      void invoke("set_workspace_size", { kind }).catch(() => {});
    },
  };
  // Edge handles: drag any border/corner of the panel to resize it freely.
  const currentWindow = () => tauri?.window?.getCurrentWindow?.();
  const resizeHandles = [
    ["North", "ff-rz-n"], ["South", "ff-rz-s"], ["East", "ff-rz-e"], ["West", "ff-rz-w"],
    ["NorthEast", "ff-rz-ne"], ["NorthWest", "ff-rz-nw"], ["SouthEast", "ff-rz-se"], ["SouthWest", "ff-rz-sw"],
  ];
  window.addEventListener("DOMContentLoaded", () => {
    for (const [direction, cls] of resizeHandles) {
      const handle = document.createElement("div");
      handle.className = `ff-resize ${cls}`;
      handle.addEventListener("mousedown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        localStorage.setItem("ff.customSize", "1");
        try {
          void currentWindow()?.startResizeDragging?.(direction)?.catch?.(() => {});
        } catch {}
      });
      document.body.appendChild(handle);
    }
  });
  // Mirror the workspace state into SQLite so records survive a cleared web profile.
  // Only shell-versioned payloads are accepted back; legacy rows from the previous
  // app generation are ignored and replaced by the first save.
  const nativeSetItem = localStorage.setItem.bind(localStorage);
  const ready = (async () => {
    try {
      const saved = await invoke("load_workspace_state");
      if (saved && !localStorage.getItem(KEY)) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.__ffShellVersion === SHELL_VERSION && parsed.state) {
          nativeSetItem(KEY, JSON.stringify(parsed.state));
        }
      }
    } catch (error) {
      console.warn("FastFlow state bridge unavailable", error);
    }
    localStorage.setItem = (key, value) => {
      nativeSetItem(key, value);
      if (key === KEY) {
        try {
          const payload = JSON.stringify({ __ffShellVersion: SHELL_VERSION, state: JSON.parse(value) });
          void invoke("save_workspace_state", { payload }).catch(() => {});
        } catch {}
        void event.emit("fastflow://state-changed").catch(() => {});
      }
    };
  })();
  // Navigation tokens can arrive before app.js registers its hooks; queue until ready.
  const pending = [];
  const route = (token) => {
    const ff = window.__ff;
    if (!ff) {
      pending.push(token);
      return;
    }
    if (token === "capture") ff.openCapture();
    else if (token === "search") ff.openSearch();
    else if (token === "more") ff.openMore(true);
    else if (token === "about") ff.about();
    else ff.showView(token);
  };
  void event.listen("fastflow://navigate", (event) => {
    const token = event?.payload?.view;
    if (token) route(token);
  });
  window.addEventListener("DOMContentLoaded", async () => {
    await ready;
    while (pending.length) route(pending.shift());
    void event.emit("fastflow://state-changed").catch(() => {});
  });
})();
