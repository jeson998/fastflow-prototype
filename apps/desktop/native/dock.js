/* FastFlow desktop dock — the always-on-top 54px rail that lives in its own native window.
   It is intentionally lightweight: no data logic, just badges, active state and summon calls. */
(() => {
  "use strict";
  const tauri = window.__TAURI__;
  const invoke = tauri?.core?.invoke;
  if (!invoke) return;
  const KEY = "fastflow.tapnow.concept.v1";
  const DAY = "2026-09-09";
  const paths = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
    note: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h4"/>',
    checklist: '<circle cx="12" cy="12" r="8.5"/><path d="m8 12 2.6 2.6 5.5-5.5"/>',
    board: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16M6 8v5M12 8v3M18 8v7"/>',
    wallet:
      '<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v10H6a3 3 0 0 1-3-3V7"/><path d="M20 12h-5v5h5M16.5 14.5h.1"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    settings:
      '<path d="m9.5 3-.7 2.2-2 .9-2-.7-2.4 4.2 1.6 1.6v2.5l-1.6 1.6 2.4 4.2 2-.7 2 .9.7 2.3h5l.7-2.3 2-.9 2 .7 2.4-4.2-1.6-1.6v-2.5l1.6-1.6-2.4-4.2-2 .7-2-.9-.7-2.2z"/><circle cx="12" cy="12" r="3"/>',
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
  const dock = document.getElementById("dock");
  let active = null;
  const readState = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      return {};
    }
  };
  const applyAppearance = () => {
    const prefs = readState().preferences || {};
    document.documentElement.dataset.theme = prefs.theme === "light" ? "light" : "dark";
    const scale = Number(prefs.fontScale) || 1;
    document.documentElement.style.zoom = scale === 1 ? "" : String(scale);
    void invoke("set_dock_scale", { scale }).catch(() => {});
  };
  function render() {
    const state = readState();
    const badge = state.preferences?.badge ?? true;
    const due = (state.tasks || []).filter((t) => t.due === DAY && t.status !== "done").length;
    const views = [
      ["notes", "note", "闪念"],
      ["tasks", "checklist", "待办"],
      ["board", "board", "项目看板"],
      ["ledger", "wallet", "账本"],
    ];
    dock.innerHTML = `<button class="dock-button capture ${active === "capture" ? "active" : ""}" data-token="capture" aria-label="快速记录" title="快速记录">${icon("plus")}</button>
      ${views
        .map(
          ([key, i, label]) =>
            `<button class="dock-button ${active === key ? "active" : ""}" data-token="${key}" aria-label="${label}" title="${label}" aria-pressed="${active === key}">${icon(i)}${key === "tasks" && due && badge ? `<span class="badge">${due}</span>` : ""}</button>`,
        )
        .join("")}
      <div class="dock-separator"></div><button class="dock-button ${active === "search" ? "active" : ""}" data-token="search" aria-label="搜索" title="搜索">${icon("search")}</button>
      <button class="dock-button ${active === "more" ? "active" : ""}" data-token="more" aria-label="更多功能" title="更多">${icon("more")}</button>
      <div class="dock-separator"></div><button class="dock-button ${active === "settings" ? "active" : ""}" data-token="settings" aria-label="设置" title="设置">${icon("settings")}</button>
      <button class="dock-button dock-avatar ${active === "about" ? "active" : ""}" data-token="about" aria-label="关于快流" title="快流 · 本地空间">F</button>`;
  }
  dock.addEventListener("click", (event) => {
    const button = event.target.closest("[data-token]");
    if (!button) return;
    void invoke("summon_workspace", { view: button.dataset.token }).catch(() => {});
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") void invoke("hide_workspace").catch(() => {});
  });
  void tauri.event.listen("fastflow://dock-state", (event) => {
    active = event?.payload?.active ?? null;
    render();
  });
  void tauri.event.listen("fastflow://state-changed", () => {
    applyAppearance();
    render();
  });
  applyAppearance();
  render();
  void invoke("get_dock_active")
    .then((token) => {
      if (active === null && token) active = token;
      render();
    })
    .catch(() => {});
})();
