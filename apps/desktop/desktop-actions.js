/* global window, document, localStorage, cancelAnimationFrame, performance, requestAnimationFrame */

function invokeWindow(command) {
  const invoke = window.__TAURI__?.core?.invoke;
  if (invoke) void invoke(command);
}

let resizeFrame = 0;
const desktopWindowSizes = {
  notes: [1200, 800],
  todo: [1200, 800],
  books: [1200, 800],
  kanban: [1400, 860],
  settings: [1180, 820],
};

function savedWindowSize(mode) {
  try {
    const state = JSON.parse(localStorage.getItem("snapdo-v4-obsidian-atelier-v1") || "null");
    return state?.ui?.customSizes?.[mode] || (mode === "notes" ? state?.ui?.customSize : null);
  } catch {
    return null;
  }
}

function resizeDesktopWindow(mode) {
  const invoke = window.__TAURI__?.core?.invoke;
  const target = desktopWindowSizes[mode];
  if (!invoke || !target) return;
  cancelAnimationFrame(resizeFrame);
  const start = [window.innerWidth, window.innerHeight];
  const maxWidth = Math.max(800, window.screen.availWidth - 32);
  const maxHeight = Math.max(600, window.screen.availHeight - 64);
  const saved = savedWindowSize(mode);
  const end = [
    Math.min(saved?.w ? parseFloat(saved.w) : target[0], maxWidth),
    Math.min(saved?.h ? parseFloat(saved.h) : target[1], maxHeight),
  ];
  const startedAt = performance.now();
  const duration = 220;
  const tick = (now) => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    void invoke("resize_window", {
      width: Math.round(start[0] + (end[0] - start[0]) * eased),
      height: Math.round(start[1] + (end[1] - start[1]) * eased),
    });
    if (progress < 1) resizeFrame = requestAnimationFrame(tick);
  };
  resizeFrame = requestAnimationFrame(tick);
}

window.addEventListener("fastflow-mode-change", (event) => {
  resizeDesktopWindow(event.detail);
});

function restoreSavedWindowSize(attempt = 0) {
  try {
    const state = JSON.parse(localStorage.getItem("snapdo-v4-obsidian-atelier-v1") || "null");
    const size = state?.ui?.customSizes?.notes || state?.ui?.customSize;
    const invoke = window.__TAURI__?.core?.invoke;
    if (invoke && size?.w && size?.h) {
      window.__fastflowIgnoreResizeUntil = performance.now() + 900;
      void invoke("resize_window", { width: parseFloat(size.w), height: parseFloat(size.h) });
      return;
    }
  } catch { /* saved size is optional */ }
  if (attempt < 20) window.setTimeout(() => restoreSavedWindowSize(attempt + 1), 150);
}
window.setTimeout(() => restoreSavedWindowSize(), 500);

document.getElementById("desktopClose")?.addEventListener("click", () => {
  invokeWindow("close_window");
});

document.querySelector("[data-reference-theme]")?.addEventListener("click", () => {
  document.getElementById("themeToggle")?.click();
});
document.querySelector("[data-reference-settings]")?.addEventListener("click", () => {
  document.getElementById("gearBtn")?.click();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  invokeWindow("hide_window");
}, true);
