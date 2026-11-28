/* global window, document, localStorage, performance */

function invokeWindow(command) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (invoke) void invoke(command);
}

const desktopWindowSizes = {
  workspace: [1200, 800],
  kanban: [1400, 860],
};

function sizeGroupForMode(mode) {
  return mode === "kanban" ? "kanban" : "workspace";
}

function savedWindowSize(group) {
  try {
    const state = JSON.parse(localStorage.getItem("snapdo-v4-obsidian-atelier-v1") || "null");
    const sizes = state?.ui?.customSizes || {};
    if (group === "kanban") return sizes.kanban || null;
    return (
      sizes.workspace || sizes.notes || sizes.todo || sizes.books || sizes.settings || state?.ui?.customSize || null
    );
  } catch {
    return null;
  }
}

let activeSizeGroup = "workspace";
let currentDesktopMode = "notes";

function resizeDesktopWindow(mode, { force = false } = {}) {
  const invoke = window.__TAURI__?.core?.invoke;
  const group = sizeGroupForMode(mode);
  const target = desktopWindowSizes[group];
  if (!invoke || !target) return;
  if (!force && group === activeSizeGroup) return;
  activeSizeGroup = group;
  const maxWidth = Math.max(800, window.screen.availWidth - 32);
  const maxHeight = Math.max(600, window.screen.availHeight - 64);
  const saved = savedWindowSize(group);
  const size = [
    Math.min(saved?.w ? parseFloat(saved.w) : target[0], maxWidth),
    Math.min(saved?.h ? parseFloat(saved.h) : target[1], maxHeight),
  ];
  if (Math.abs(window.innerWidth - size[0]) < 2 && Math.abs(window.innerHeight - size[1]) < 2) return;
  window.__fastflowIgnoreResizeUntil = performance.now() + 1200;
  void invoke("resize_window", { width: Math.round(size[0]), height: Math.round(size[1]) });
}

window.addEventListener("fastflow-mode-change", (event) => {
  currentDesktopMode = event.detail;
  resizeDesktopWindow(currentDesktopMode);
});

function restoreSavedWindowSize(attempt = 0) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (invoke) {
    resizeDesktopWindow(currentDesktopMode, { force: true });
    return;
  }
  if (attempt < 20) window.setTimeout(() => restoreSavedWindowSize(attempt + 1), 150);
}
window.setTimeout(() => restoreSavedWindowSize(), 500);

document.getElementById("desktopClose")?.addEventListener("click", () => {
  invokeWindow("close_window");
});

document.addEventListener(
  "keydown",
  (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    invokeWindow("hide_window");
  },
  true,
);
