(() => {
  "use strict";
  const KEY = "fastflow.tapnow.concept.v1";
  // Desktop shell (Tauri) bridge; null when this file runs as the plain web concept.
  const SHELL = window.FastFlowShell || null;
  const DESKTOP = Boolean(SHELL);
  const DAY = "2026-09-09";
  const $ = (selector) => document.querySelector(selector);
  const esc = (value = "") =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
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
    chevron: '<path d="m9 5 7 7-7 7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    arrow: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    "arrow-up-right": '<path d="M6 18 18 6M6 6h12v12"/>',
    "arrow-down": '<path d="M12 4v16m-6-6 6 6 6-6"/>',
    "arrow-up": '<path d="M12 20V4m-6 6 6-6 6 6"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 17h2"/>',
    tag: '<path d="m3 3 9 .1L21 12l-9 9L3 12z"/><circle cx="7.7" cy="7.7" r="1"/>',
    folder: '<path d="M3 7V5a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    pin: '<path d="m9 3 6 0-1 6 4 4v2H6v-2l4-4zM12 15v7"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M3 6h.1M3 12h.1M3 18h.1"/>',
    filter:
      '<path d="M4 6h16M7 12h10M10 18h4"/><circle cx="8" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 1.4 1.4M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    inbox: '<path d="M5 4h14l3 12v4H2v-4zM2 15h6l2 3h4l2-3h6"/>',
    expand: '<path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/>',
    collapse: '<path d="M6 12h12M3 7v10"/>',
    leaf: '<path d="M20 3S5 2 4 12c-.8 8 10 10 14 3 3-5 2-12 2-12Z"/><path d="M3 22 15 9"/>',
    keyboard:
      '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M7 15h10"/>',
    mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',
    coffee: '<path d="M3 8h13v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM16 9h2a3 3 0 0 1 0 6h-2M6 2v3M10 2v3M14 2v3"/>',
    cart: '<path d="M2 3h3l3 13h11l3-10H6M9 21h.1M18 21h.1"/>',
    briefcase:
      '<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V3h8v4M3 12c6 4 12 4 18 0M10 13h4v3h-4z"/>',
    receipt: '<path d="m5 3 3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 9h6M9 13h6"/>',
    chart: '<path d="M4 3v17h17M8 15v-4M13 15V7M18 15V4"/>',
    history: '<path d="M3 11a9 9 0 1 1 2.5 7M3 4v7h7M12 7v6l4 2"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5M3 16v5h18v-5"/>',
    cloud: '<path d="M6 19a5 5 0 1 1 0-10 7 7 0 0 1 13-1 5.5 5.5 0 0 1-1 11z"/>',
    users:
      '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5v2"/>',
    dot: '<circle cx="12" cy="12" r="3"/>',
  };
  const icon = (name, cls = "") =>
    `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.note}</svg>`;
  const seed = {
    tasks: [
      {
        id: "t1",
        title: "完成 FastFlow 桌面交互方案",
        project: "FastFlow",
        status: "doing",
        priority: "high",
        due: DAY,
        time: "14:00",
        tag: "设计",
        desc: "让工具留在手边，让桌面回到工作本身。整理常驻工具条、快速捕捉和按需面板的交互。",
        subtasks: [
          { title: "定义常驻功能条", done: true },
          { title: "梳理面板的呼出与收起", done: true },
          { title: "检查键盘与小屏体验", done: false },
        ],
      },
      {
        id: "t2",
        title: "整理本周用户访谈反馈",
        project: "FastFlow",
        status: "todo",
        priority: "medium",
        due: DAY,
        time: "16:30",
        tag: "调研",
        desc: "把分散的观察归类，找到大家真正需要的工作方式。",
        subtasks: [
          { title: "整理访谈记录", done: true },
          { title: "标记高频反馈", done: false },
        ],
      },
      {
        id: "t3",
        title: "确认官网首页文案",
        project: "品牌与官网",
        status: "review",
        priority: "low",
        due: DAY,
        tag: "内容",
        desc: "检查首页的价值表达和关键行动文案。",
        subtasks: [],
      },
      {
        id: "t4",
        title: "给书桌留一点空白",
        project: "个人",
        status: "todo",
        priority: "low",
        due: DAY,
        tag: "生活",
        desc: "收起不常用的东西，把正在做的事放在面前。",
        subtasks: [],
      },
      {
        id: "t5",
        title: "梳理快捷记录的识别规则",
        project: "FastFlow",
        status: "todo",
        priority: "medium",
        due: "2026-09-10",
        tag: "产品",
        desc: "一句话，流向合适的地方。列出待办、闪念与账单的输入场景。",
        subtasks: [
          { title: "待办日期识别", done: false },
          { title: "账单金额与分类", done: false },
        ],
      },
      {
        id: "t6",
        title: "让任务详情更轻一点",
        project: "FastFlow",
        status: "doing",
        priority: "medium",
        due: "2026-09-11",
        tag: "设计",
        desc: "把低频字段放入上下文，保留任务本身。",
        subtasks: [],
      },
      {
        id: "t7",
        title: "统一键盘操作与焦点顺序",
        project: "FastFlow",
        status: "review",
        priority: "low",
        due: "2026-09-11",
        tag: "开发",
        desc: "从捕捉到关闭，让每一步都不需要离开键盘。",
        subtasks: [],
      },
      {
        id: "t8",
        title: "确定桌面版核心功能范围",
        project: "FastFlow",
        status: "done",
        priority: "low",
        due: DAY,
        tag: "产品",
        desc: "以捕捉、整理、执行和回顾组成最小工作闭环。",
        subtasks: [],
      },
      {
        id: "t9",
        title: "归档上周的项目资料",
        project: "个人",
        status: "done",
        priority: "low",
        due: DAY,
        tag: "整理",
        desc: "清理文件夹，整理命名和来源。",
        subtasks: [],
      },
      {
        id: "t10",
        title: "阅读：好的工具如何消失",
        project: "个人",
        status: "todo",
        priority: "low",
        due: "",
        tag: "阅读",
        desc: "从工具的存在感出发，记下值得思考的设计。",
        subtasks: [],
      },
    ],
    notes: [
      {
        id: "n1",
        title: "好的工具，应该懂得退后",
        body: "打开电脑的时候，先看到自己的桌面。\n需要记录时，它就在手边；开始工作后，它安静地退到一旁。\n\n让快流成为一个动作，而不是另一个需要管理的窗口。",
        tag: "产品灵感",
        pinned: true,
        date: DAY,
      },
      {
        id: "n2",
        title: "今天访谈里的一句话",
        body: "「我不想先选项目、填日期，只想先把这件事记下来。」\n\n先捕捉，再整理。入口应该足够轻。",
        tag: "用户观察",
        pinned: false,
        date: DAY,
      },
      {
        id: "n3",
        title: "书单 · 留一点时间慢下来",
        body: "《设计心理学》\n《深度工作》\n《看不见的城市》\n\n周末去书店，挑一本想读的。",
        tag: "生活",
        pinned: false,
        date: "2026-09-08",
      },
      {
        id: "n4",
        title: "关于周报的小想法",
        body: "不一定是一张填满数据的报表。\n也可以是：这周做成了什么，还有什么值得继续。",
        tag: "产品灵感",
        pinned: false,
        date: "2026-09-08",
      },
      {
        id: "n5",
        title: "下次迭代前，问三个问题",
        body: "这个功能解决了谁的什么问题？\n有没有更短的操作路径？\n它真的需要一直显示吗？",
        tag: "设计笔记",
        pinned: true,
        date: "2026-09-07",
      },
    ],
    entries: [
      { id: "e1", title: "午后的一杯咖啡", amount: 28, category: "餐饮", date: DAY, type: "expense" },
      { id: "e2", title: "Figma 月度订阅", amount: 108, category: "软件订阅", date: DAY, type: "expense" },
      { id: "e3", title: "下班回家的地铁", amount: 6, category: "交通", date: DAY, type: "expense" },
      { id: "e4", title: "买了两本想读的书", amount: 126, category: "学习", date: "2026-09-08", type: "expense" },
      { id: "e5", title: "和朋友一起吃晚饭", amount: 168, category: "餐饮", date: "2026-09-08", type: "expense" },
      { id: "e6", title: "设计项目尾款", amount: 4800, category: "项目收入", date: "2026-09-07", type: "income" },
      { id: "e7", title: "日用品补给", amount: 239, category: "购物", date: "2026-09-06", type: "expense" },
      { id: "e8", title: "九月房租", amount: 2200, category: "居住", date: "2026-09-05", type: "expense" },
    ],
    noteFilter: "all",
    ledgerFilter: "all",
    ledgerMonth: "2026-09",
    ledgerBudgets: { "2026-09": 5000 },
    preferences: { autoDismiss: true, badge: true, position: "center", theme: "dark", fontScale: 1 },
    events: [
      { time: "09:20", text: "完成「确定桌面版核心功能范围」" },
      { time: "09:05", text: "记录了一条新的产品灵感" },
      { time: "08:45", text: "完成「归档上周的项目资料」" },
    ],
  };
  let state, storedValid = false;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY));
    if (stored && Array.isArray(stored.tasks) && Array.isArray(stored.notes) && Array.isArray(stored.entries)) {
      state = { ...structuredClone(seed), ...stored, preferences: { ...seed.preferences, ...stored.preferences } };
      storedValid = true;
    } else state = structuredClone(seed);
  } catch {
    state = structuredClone(seed);
  }
  let view = null,
    taskFilter = "today",
    taskProject = "all",
    settingsTab = "general",
    calendarMonth = 8,
    calendarYear = 2026;
  let captureType = "task",
    captureStatus = "todo",
    captureDraft = "",
    searchType = "all",
    searchIndex = 0,
    searchResults = [],
    floating = null,
    toastTimer;
  let dialogReturn = null,
    dialogReturnAction = null,
    lastDockButton = null;
  const names = {
    notes: "闪念",
    tasks: "待办",
    board: "项目看板",
    ledger: "账本",
    calendar: "日历",
    settings: "设置",
    report: "本周回顾",
    activity: "最近动态",
    tags: "标签库",
  };
  const statuses = { todo: "待开始", doing: "进行中", review: "待确认", done: "已完成" };
  const projects = () => [...new Set(state.tasks.map((t) => t.project))];
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      toast("浏览器存储不可用；当前更改会保留到本页关闭。");
    }
  };
  // Desktop first run / invalid stored payload: persist the seed so the dock
  // badge is live immediately and stale foreign data gets replaced.
  if (DESKTOP && !storedValid) save();
  const applyTheme = () => {
    document.documentElement.dataset.theme = state.preferences.theme === "light" ? "light" : "dark";
  };
  const applyFontScale = () => {
    const scale = Number(state.preferences.fontScale) || 1;
    document.documentElement.style.zoom = scale === 1 ? "" : String(scale);
  };
  applyTheme();
  applyFontScale();
  const toast = (message) => {
    clearTimeout(toastTimer);
    $("#toast").innerHTML = icon("check") + `<span>${esc(message)}</span>`;
    $("#toast").hidden = false;
    toastTimer = setTimeout(() => ($("#toast").hidden = true), 3200);
  };
  const log = (text) => {
    state.events.unshift({
      time: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }),
      text,
    });
    state.events = state.events.slice(0, 30);
  };
  const ctx = () => ({ state, icon, esc, save, render, toast, openCapture, openDetail });
  function renderDock() {
    if (!$("#dock")) return;
    const due = state.tasks.filter((t) => t.due === DAY && t.status !== "done").length;
    $("#dock").innerHTML = `<div class="dock-grip" title="拖动调整工具条位置" aria-hidden="true"></div>
      <button class="dock-button capture ${$("#dialog").open && $("#dialog").dataset.kind === "capture" ? "active" : ""}" data-action="capture" aria-label="快速记录" data-tip="快速记录  N">${icon("plus")}</button>
      ${[
        ["notes", "note"],
        ["tasks", "checklist"],
        ["board", "board"],
        ["ledger", "wallet"],
      ]
        .map(
          ([key, i]) =>
            `<button class="dock-button ${view === key ? "active" : ""}" data-action="view" data-view="${key}" aria-label="${names[key]}" aria-pressed="${view === key}" data-tip="${names[key]}">${icon(i)}${key === "tasks" && due && state.preferences.badge ? `<span class="badge">${due}</span>` : ""}</button>`,
        )
        .join("")}
      <div class="dock-separator"></div><button class="dock-button" data-action="search" aria-label="搜索" data-tip="搜索  Ctrl K">${icon("search")}</button>
      <button class="dock-button ${floating ? "active" : ""}" data-action="more" aria-label="更多功能" data-tip="更多">${icon("more")}</button>
      <div class="dock-separator"></div><button class="dock-button ${view === "settings" ? "active" : ""}" data-action="view" data-view="settings" aria-label="设置" data-tip="设置">${icon("settings")}</button>
      <button class="dock-button dock-avatar" data-action="about" aria-label="关于快流设计" data-tip="快流 · 本地空间">F</button>`;
    if (!$("#dock").dataset.dragged)
      $("#dock").style.top =
        state.preferences.position === "top" ? "27%" : state.preferences.position === "bottom" ? "72%" : "50%";
  }
  function head(title, meta = "", action = "capture", label = "新建任务") {
    return `<header class="view-head"><div><h1>${title}</h1>${meta ? `<p>${meta}</p>` : ""}</div>${action ? `<button class="primary-button" data-action="${action}">${icon("plus")}${label}</button>` : ""}</header>`;
  }
  function render() {
    renderDock();
    document.body.classList.toggle("has-panel", Boolean(view));
    $("#workspace").hidden = !view;
    if (!view) return;
    $("#workspace").classList.toggle("wide", view === "board");
    let content = "";
    if (view === "tasks") content = renderTasks();
    else if (view === "board") content = renderBoard();
    else if (view === "notes") content = window.Collections.renderNotes(ctx());
    else if (view === "ledger") content = window.Collections.renderLedger(ctx());
    else if (view === "calendar") content = renderCalendar();
    else if (view === "settings") content = renderSettings();
    else content = renderAuxiliary();
    $("#workspace").innerHTML =
      `<header class="workspace-top"><img class="brand-mark" src="mark.svg" alt=""/><span class="brand-name">FastFlow</span><span class="bread-divider">/</span><button class="space-button" data-action="projects">我的空间 ${icon("down")}</button><span class="grow"></span><button class="icon-button" data-action="search" aria-label="面板内搜索">${icon("search")}</button><span class="window-separator"></span><button class="icon-button" data-action="expand" aria-label="调整面板大小">${icon("expand")}</button><button class="icon-button" data-action="hide" aria-label="收起面板" title="收起 · Esc">${icon("collapse")}</button></header>
      <div class="workspace-body"><section class="workspace-content" aria-label="${names[view]}">${content}</section></div>
      <footer class="workspace-footer"><span class="grow"></span><span class="footer-key"><kbd>N</kbd>记录</span><span class="footer-key"><kbd>Ctrl K</kbd>搜索</span><span class="footer-key"><kbd>Esc</kbd>收起</span></footer>`;
  }
  function showView(next, toggle = false) {
    floating = null;
    $("#floating-root").innerHTML = "";
    view = toggle && view === next ? null : next;
    lastDockButton = next;
    render();
    if (!view) {
      SHELL?.hidePanel();
      $(`#dock [data-view="${next}"]`)?.focus({ preventScroll: true });
    } else if (SHELL && $("#workspace").dataset.expanded !== "true") {
      SHELL.syncSize(view);
    }
  }
  const taskRow = (t) =>
    `<div class="task-row ${t.status === "done" ? "completed" : ""}"><button class="task-check ${t.priority} ${t.status === "done" ? "done" : ""}" data-action="complete" data-id="${esc(t.id)}" aria-label="${t.status === "done" ? "恢复" : "完成"}：${esc(t.title)}">${t.status === "done" ? icon("check") : ""}</button><button class="task-row-main" data-action="detail" data-id="${esc(t.id)}"><div class="task-title">${esc(t.title)}</div><div class="task-meta"><span class="task-project">${esc(t.project)}</span><span class="tag">${esc(t.tag)}</span>${t.subtasks?.length ? `<span>${icon("checklist")} ${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}</span>` : ""}</div></button><span class="task-time ${t.priority === "high" && t.status !== "done" ? "urgent" : ""}">${t.time || (t.due && t.due !== DAY ? t.due.slice(5).replace("-", "/") : "")}</span><button class="icon-button task-more" data-action="detail" data-id="${esc(t.id)}" aria-label="编辑：${esc(t.title)}">${icon("more")}</button></div>`;
  function renderTasks() {
    const allToday = state.tasks.filter((t) => t.due === DAY);
    let tasks = state.tasks
      .filter((t) =>
        taskFilter === "today"
          ? t.due === DAY
          : taskFilter === "upcoming"
            ? t.due > DAY
            : taskFilter === "inbox"
              ? !t.due
              : true,
      )
      .filter((t) => taskProject === "all" || t.project === taskProject);
    const open = tasks.filter((t) => t.status !== "done"),
      completed = tasks.filter((t) => t.status === "done");
    const group = (title, rows, closed = false) =>
      `<div class="task-group"><h2 class="group-title">${icon(closed ? "check" : "down")}${title}<span class="group-count">${rows.length}</span></h2>${rows.map(taskRow).join("")}</div>`;
    const filterTitle =
      taskFilter === "today"
        ? "今天"
        : taskFilter === "upcoming"
          ? "接下来"
          : taskFilter === "inbox"
            ? "收件箱"
            : "全部待办";
    return (
      head(filterTitle, `9 月 9 日 周三 · ${open.length} 件待办`) +
      `<div class="toolbar">${[
        ["today", "今天", allToday.filter((t) => t.status !== "done").length],
        ["upcoming", "接下来", state.tasks.filter((t) => t.due > DAY && t.status !== "done").length],
        ["inbox", "收件箱", state.tasks.filter((t) => !t.due).length],
        ["all", "全部", state.tasks.length],
      ]
        .map(
          ([key, label, count]) =>
            `<button class="chip ${taskFilter === key ? "active" : ""}" data-action="task-filter" data-value="${key}">${label}<span class="count">${count}</span></button>`,
        )
        .join(
          "",
        )}<span class="grow"></span><select class="project-select" id="task-project" aria-label="按项目筛选"><option value="all">所有项目</option>${projects()
        .map((p) => `<option ${taskProject === p ? "selected" : ""}>${esc(p)}</option>`)
        .join(
          "",
        )}</select><span class="control-divider"></span><div class="segmented"><button class="active" data-action="task-filter" data-value="${taskFilter}" aria-label="列表视图">${icon("list")}</button><button data-action="calendar" aria-label="日历视图">${icon("calendar")}</button></div></div>
      <div class="tasks-layout">${group("待办", open)}${!open.length ? `<div class="empty-state">${icon("leaf")}<h3>今天没有待办</h3></div>` : ""}<button class="inline-add" data-action="capture">${icon("plus")}添加一件要做的事 <span class="grow"></span><span class="quiet-count">N</span></button>${completed.length ? group("已完成", completed, true) : ""}</div>`
    );
  }
  function renderBoard() {
    return (
      head("看板") +
      `<div class="toolbar board-toolbar"><select class="project-select" id="board-project" aria-label="看板项目"><option value="all">全部项目</option>${projects()
        .map((p) => `<option ${taskProject === p ? "selected" : ""}>${esc(p)}</option>`)
        .join(
          "",
        )}</select><span class="control-divider"></span><span class="chip active">${icon("board")}看板</span><button class="chip" data-action="view" data-view="tasks">${icon("list")}列表</button></div><div class="board-scroll"><div class="board-grid">${Object.entries(
        statuses,
      )
        .map(([status, label]) => {
          const tasks = state.tasks.filter(
            (t) => t.status === status && (taskProject === "all" || t.project === taskProject),
          );
          return `<section class="board-column" data-status="${status}" aria-label="${label}"><header class="column-heading"><i class="status-dot ${status}"></i>${label}<span class="count">${tasks.length}</span><span class="grow"></span><button class="icon-button" data-action="column-add" data-value="${status}" aria-label="添加到${label}">${icon("plus")}</button></header>${tasks.map((t) => `<article class="board-card" draggable="true" data-id="${esc(t.id)}" data-action="detail" tabindex="0" role="button" aria-label="编辑任务：${esc(t.title)}"><div class="board-card-top"><span class="tag ${t.tag === "设计" ? "sage" : t.tag === "开发" ? "blue" : "peach"}">${esc(t.tag)}</span>${icon("more", "small")}</div><h3>${esc(t.title)}</h3><p>${esc(t.desc)}</p><div class="board-card-bottom">${icon("calendar")}${t.due ? t.due.slice(5).replace("-", "/") : "待排期"}${t.subtasks?.length ? `<span style="margin-left:4px">${icon("checklist")} ${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}</span>` : ""}<span class="person">我</span></div></article>`).join("")}<button class="column-add" data-action="column-add" data-value="${status}">${icon("plus")}添加任务</button></section>`;
        })
        .join("")}</div></div>`
    );
  }
  function renderCalendar() {
    const first = new Date(calendarYear, calendarMonth, 1),
      start = new Date(calendarYear, calendarMonth, 1 - ((first.getDay() + 6) % 7));
    const cells = Array.from({ length: 35 }, (_, i) => {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      return date;
    });
    if (
      cells[34].getMonth() === calendarMonth &&
      cells[34].getDate() < new Date(calendarYear, calendarMonth + 1, 0).getDate()
    )
      for (let i = 35; i < 42; i++) {
        const date = new Date(start);
        date.setDate(start.getDate() + i);
        cells.push(date);
      }
    return (
      head("日历") +
      `<div class="calendar-head"><button class="icon-button" data-action="month" data-value="-1" aria-label="上个月"><span style="rotate:180deg;display:flex">${icon("chevron")}</span></button><strong>${calendarYear} 年 ${calendarMonth + 1} 月</strong><button class="icon-button" data-action="month" data-value="1" aria-label="下个月">${icon("chevron")}</button><span class="grow"></span><button class="chip" data-action="calendar-today">回到今天</button><div class="segmented"><button data-action="view" data-view="tasks">${icon("list")}</button><button class="active" aria-label="月视图" aria-pressed="true">${icon("calendar")}月</button></div></div><div class="calendar-scroll"><div class="calendar-grid">${"一二三四五六日"
        .split("")
        .map((d) => `<div class="calendar-weekday">周${d}</div>`)
        .join("")}${cells
        .map((d) => {
          const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          return `<button class="calendar-day ${d.getMonth() !== calendarMonth ? "other" : ""} ${date === DAY ? "today" : ""}" data-action="day" data-value="${date}" aria-label="${date} 的任务"><span>${d.getDate()}</span>${state.tasks
            .filter((t) => t.due === date)
            .slice(0, 2)
            .map((t) => `<span class="calendar-task">${t.status === "done" ? "✓ " : ""}${esc(t.title)}</span>`)
            .join(
              "",
            )}${state.tasks.filter((t) => t.due === date).length > 2 ? `<span class="muted" style="font-size:8px">+ ${state.tasks.filter((t) => t.due === date).length - 2} 件待办</span>` : ""}</button>`;
        })
        .join("")}</div></div>`
    );
  }
  function renderSettings() {
    const nav = [
      ["general", "sun", "工作方式"],
      ["shortcuts", "keyboard", "快捷键"],
      ["data", "cloud", "数据与同步"],
    ];
    let section = "";
    if (settingsTab === "general") {
      const autoDismissRow = DESKTOP
        ? '<div class="setting-row"><div><h3>失焦自动收起</h3><p>点击其他应用时，快流自动退回常驻工具条。</p></div><span class="tag sage">已启用</span></div>'
        : `<div class="setting-row"><div><h3>点击桌面时收起面板</h3><p>回到工作时，快流自动退回左侧工具条。</p></div><button class="switch" role="switch" aria-label="点击桌面时收起面板" aria-checked="${state.preferences.autoDismiss}" data-action="preference" data-value="autoDismiss"></button></div>`;
      const dockPositionRow = DESKTOP
        ? '<div class="setting-row"><div><h3>工具条停靠位置</h3><p>拖动工具条顶部的横线，放到顺手的位置。</p></div><span class="tag">自由拖动</span></div>'
        : `<div class="setting-row"><div><h3>工具条停靠位置</h3><p>也可以拖动工具条顶端的小横线调整。</p></div><select id="dock-position" class="field-select" aria-label="工具条停靠位置">${[
          ["top", "偏上"],
          ["center", "居中"],
          ["bottom", "偏下"],
        ]
          .map(
            ([key, label]) =>
              `<option value="${key}" ${state.preferences.position === key ? "selected" : ""}>${label}</option>`,
          )
          .join(
            "",
          )}</select></div>`;
      section = `<h2>随你的习惯，轻一点</h2><div class="setting-row"><div><h3>浅色风格</h3><p>明亮环境下的配色，工具条与面板一起换装。</p></div><button class="switch" role="switch" aria-label="浅色风格" aria-checked="${state.preferences.theme === "light"}" data-action="preference" data-value="lightTheme"></button></div><div class="setting-row"><div><h3>字体大小</h3><p>整体放大界面文字，立刻生效，工具条同步调整。</p></div><div class="font-scale-row">${[
        ["0.9", "紧凑"],
        ["1", "标准"],
        ["1.15", "舒适"],
        ["1.3", "特大"],
      ]
        .map(
          ([key, label]) =>
            `<button class="chip ${Number(state.preferences.fontScale) === Number(key) ? "active" : ""}" data-action="font-scale" data-value="${key}">${label}</button>`,
        )
        .join("")}</div></div>${autoDismissRow}<div class="setting-row"><div><h3>显示今日待办数量</h3><p>在常驻条上，轻轻提醒还有多少件事。</p></div><button class="switch" role="switch" aria-label="显示今日待办数量" aria-checked="${state.preferences.badge}" data-action="preference" data-value="badge"></button></div>${dockPositionRow}<div class="settings-message">再次点击当前功能或按 Esc，即可把空间还给桌面。</div>`;
    }
    if (settingsTab === "shortcuts")
      section = `<h2>保持思路，不必停顿</h2>${[
        ["快速记录", "N"],
        ["全局搜索", "Ctrl K"],
        ["闪念 / 待办 / 看板 / 账本", "Alt 1 / 2 / 3 / 4"],
        ["全局呼出 / 收起面板", "Ctrl Shift Space"],
        ["逐层收起", "Esc"],
        ["提交快速记录", "Ctrl Enter"],
      ]
        .map(
          ([label, key]) => `<div class="setting-row"><h3>${label}</h3><span class="shortcut-key">${key}</span></div>`,
        )
        .join(
          "",
        )}<div class="settings-message">系统级呼出使用 Ctrl Shift Space；被占用时自动改用 Ctrl Alt Space。</div>`;
    if (settingsTab === "data")
      section = `<h2>记录在这里，随时带走</h2><div class="setting-row"><div><h3>本地记录</h3><p>${state.tasks.length} 个任务 · ${state.notes.length} 条闪念 · ${state.entries.length} 笔收支</p></div><span class="tag sage">${icon("check")}已保存</span></div><div class="setting-row"><div><h3>导出当前记录</h3><p>保存为 JSON 文件，包含任务、闪念与账本。</p></div><button class="quiet-button" data-action="export">${icon("download")}导出</button></div><div class="setting-row"><div><h3>同步状态</h3><p>本地优先，尚未连接云端服务。</p></div><span class="tag">本地预览</span></div><div class="settings-message">记录保存在本机，重新打开后仍然保留。</div>`;
    return (
      head("设置", "", null) +
      `<div class="settings-layout"><nav class="settings-nav" aria-label="设置分类">${nav.map(([key, i, label]) => `<button class="${settingsTab === key ? "active" : ""}" data-action="settings-tab" data-value="${key}">${icon(i)}${label}</button>`).join("")}</nav><section class="settings-section">${section}</section></div>`
    );
  }
  function renderAuxiliary() {
    if (view === "report")
      return (
        head("本周回顾", "9 月 7 日 — 13 日", null) +
        `<div class="report-grid">${[
          [
            "完成的任务",
            state.tasks.filter((t) => t.status === "done" && t.due >= "2026-09-07" && t.due <= "2026-09-13").length,
          ],
          ["记录的闪念", state.notes.filter((n) => n.date >= "2026-09-07" && n.date <= "2026-09-13").length],
          ["正在进行", state.tasks.filter((t) => t.status === "doing").length],
        ]
          .map(
            ([label, count]) =>
              `<div class="report-stat"><p>${label}</p><strong>${String(count).padStart(2, "0")}</strong></div>`,
          )
          .join("")}</div><h2 class="group-title">这周做成的事</h2>${state.tasks
          .filter((t) => t.status === "done" && t.due >= "2026-09-07" && t.due <= "2026-09-13")
          .map(taskRow)
          .join("")}`
      );
    if (view === "activity")
      return (
        head("最近动态", "", null) +
        state.events
          .map(
            (event) =>
              `<div class="activity-row"><time>${esc(event.time)}</time>${icon("history")}<span>${esc(event.text)}</span></div>`,
          )
          .join("")
      );
    const tags = [...new Set([...state.tasks.map((t) => t.tag), ...state.notes.map((n) => n.tag)])].filter(Boolean);
    return (
      head("标签库", "", null) +
      `<div style="display:flex;flex-wrap:wrap;gap:12px">${tags.map((tag) => `<button class="quiet-button" data-action="search-tag" data-value="${esc(tag)}" style="min-height:45px">${icon("tag")}${esc(tag)} <span class="muted">${state.tasks.filter((t) => t.tag === tag).length + state.notes.filter((n) => n.tag === tag).length}</span></button>`).join("")}</div>`
    );
  }
  function showDialog(html, kind) {
    if (!$("#dialog").open) {
      dialogReturn = document.activeElement;
      dialogReturnAction = dialogReturn?.dataset?.action;
    }
    $("#dialog").innerHTML = html;
    $("#dialog").dataset.kind = kind;
    $("#dialog").setAttribute(
      "aria-label",
      {
        capture: "快速记录",
        detail: "任务详情",
        note: "闪念详情",
        search: "搜索所有记录",
        day: "日期任务",
        about: "设计说明",
        projects: "选择项目",
      }[kind] || "快流面板",
    );
    if (!$("#dialog").open) $("#dialog").showModal();
    renderDock();
  }
  function closeDialog() {
    $("#dialog").close();
  }
  function openCapture(type = "task", status = "todo", date = DAY) {
    if ($("#dialog").dataset.kind === "capture" && $("#dialog").open) captureDraft = $("#capture-text")?.value || "";
    else captureDraft = "";
    captureType = type;
    captureStatus = status;
    const entry = type === "entry",
      note = type === "note";
    showDialog(
      `<form id="capture-form"><header class="dialog-head"><div class="capture-tabs">${[
        ["task", "checklist", "待办"],
        ["note", "note", "闪念"],
        ["entry", "wallet", "记账"],
      ]
        .map(
          ([key, i, label]) =>
            `<button type="button" class="${key === type ? "active" : ""}" data-action="capture-type" data-value="${key}">${icon(i)}${label}</button>`,
        )
        .join(
          "",
        )}</div><span class="grow"></span><button type="button" class="icon-button" data-action="close-dialog" aria-label="关闭快速记录">${icon("close")}</button></header><div class="dialog-body"><textarea id="capture-text" class="capture-text" aria-label="${note ? "闪念内容" : entry ? "收支说明" : "任务内容"}" placeholder="${note ? "刚刚想到什么？" : entry ? "这笔钱花在哪里？" : "有什么要做的事？"}" required maxlength="4000">${esc(captureDraft)}</textarea><div class="capture-options">${
        entry
          ? `<input class="field-input" type="number" step="0.01" min="0.01" max="99999999" id="entry-amount" placeholder="金额 ¥" aria-label="金额" required/><select id="entry-type" class="field-select" aria-label="收支类型"><option value="expense">支出</option><option value="income">收入</option></select><select id="entry-category" class="field-select" aria-label="收支分类">${["餐饮", "交通", "购物", "软件订阅", "学习", "居住", "项目收入", "其他"].map((x) => `<option>${x}</option>`).join("")}</select>`
          : note
            ? '<input id="note-tag" class="field-input" aria-label="闪念标签" placeholder="# 添加标签" maxlength="30"/>'
            : `<select id="capture-project" class="field-select" aria-label="任务项目">${projects()
                .map((p) => `<option ${p === "FastFlow" ? "selected" : ""}>${esc(p)}</option>`)
                .join(
                  "",
                )}</select><select id="capture-priority" class="field-select" aria-label="任务优先级"><option value="low">普通优先级</option><option value="medium">中优先级</option><option value="high">高优先级</option></select>`
      }${!note ? `<input id="capture-date" class="field-input" type="date" aria-label="${entry ? "账单日期" : "截止日期"}" value="${date}"/>` : ""}</div></div><footer class="capture-footer"><span>记录后，继续你的工作。<kbd>Ctrl ↵</kbd></span><button class="primary-button" type="submit">保存${icon("arrow")}</button></footer></form>`,
      "capture",
    );
    setTimeout(() => $("#capture-text")?.focus(), 30);
  }
  function submitCapture(event) {
    event.preventDefault();
    const title = $("#capture-text").value.trim();
    if (!title) return;
    if (captureType === "note")
      state.notes.unshift({
        id: "n" + Date.now(),
        title: title.split("\n")[0].slice(0, 100),
        body:
          title.split("\n")[0].length > 100 ? title : title.includes("\n") ? title.split("\n").slice(1).join("\n") : "",
        tag: $("#note-tag").value.trim().replace(/^#/, "") || "随手记",
        pinned: false,
        date: DAY,
      });
    else if (captureType === "entry") {
      const amount = Number($("#entry-amount").value);
      if (!Number.isFinite(amount) || amount <= 0) return;
      state.entries.unshift({
        id: "e" + Date.now(),
        title,
        amount,
        category: $("#entry-category").value,
        date: $("#capture-date").value || DAY,
        type: $("#entry-type").value,
      });
    } else
      state.tasks.unshift({
        id: "t" + Date.now(),
        title,
        project: $("#capture-project").value,
        status: captureStatus,
        priority: $("#capture-priority").value,
        due: $("#capture-date").value,
        tag: "待整理",
        desc: "",
        subtasks: [],
      });
    log(
      `记录了${captureType === "note" ? "闪念" : captureType === "entry" ? "账单" : "任务"}「${title.slice(0, 40)}」`,
    );
    save();
    closeDialog();
    render();
    toast(
      captureType === "note"
        ? "闪念已接住。"
        : captureType === "entry"
          ? "这一笔，记好了。"
          : "任务已记下，继续你的工作。",
    );
  }
  function openDetail(id) {
    const t = state.tasks.find((t) => t.id === id);
    if (!t) return;
    showDialog(
      `<header class="dialog-head">${icon("checklist")}<span>任务详情</span><span class="tag">${esc(t.project)}</span><button class="icon-button" data-action="close-dialog" aria-label="关闭任务详情">${icon("close")}</button></header><form id="detail-form" data-id="${esc(id)}" class="dialog-body"><textarea class="detail-title" id="detail-title" aria-label="任务名称" rows="2" required maxlength="4000">${esc(t.title)}</textarea><div class="detail-properties"><span>当前状态</span><select class="field-select" id="detail-status" aria-label="任务状态">${Object.entries(
        statuses,
      )
        .map(([key, name]) => `<option value="${key}" ${t.status === key ? "selected" : ""}>${name}</option>`)
        .join(
          "",
        )}</select><span>截止日期</span><input type="date" id="detail-due" class="field-input" value="${esc(t.due)}" aria-label="截止日期"/><span>优先级</span><select class="field-select" id="detail-priority" aria-label="任务优先级">${[
        ["low", "普通"],
        ["medium", "中"],
        ["high", "高"],
      ]
        .map(([key, name]) => `<option value="${key}" ${t.priority === key ? "selected" : ""}>${name}</option>`)
        .join(
          "",
        )}</select><span>所属项目</span><select id="detail-project" class="field-select" aria-label="所属项目">${projects()
        .map((p) => `<option ${t.project === p ? "selected" : ""}>${esc(p)}</option>`)
        .join(
          "",
        )}</select></div><p class="detail-label">补充说明</p><textarea class="detail-description" id="detail-desc" aria-label="补充说明" placeholder="留一点线索给未来的自己…">${esc(t.desc)}</textarea>${t.subtasks?.length ? `<section class="detail-subtasks"><h3>拆成小步骤</h3>${t.subtasks.map((s, i) => `<label class="subtask-row"><input type="checkbox" name="subtask" value="${i}" ${s.done ? "checked" : ""}/>${esc(s.title)}</label>`).join("")}</section>` : ""}<footer class="detail-footer"><span class="muted" style="font-size:10px">修改后点击保存</span><button class="primary-button" type="submit">保存更改${icon("check")}</button></footer></form>`,
      "detail",
    );
  }
  function editNote(id) {
    const n = state.notes.find((n) => n.id === id);
    if (!n) return;
    showDialog(
      `<header class="dialog-head">${icon("note")}闪念详情<button class="icon-button" data-action="close-dialog" aria-label="关闭闪念详情">${icon("close")}</button></header><form id="note-form" class="dialog-body" data-id="${esc(id)}"><textarea class="detail-title" id="edit-note-title" rows="2" aria-label="闪念标题" required>${esc(n.title)}</textarea><textarea class="detail-description" id="edit-note-body" style="min-height:190px" aria-label="闪念正文">${esc(n.body)}</textarea><div class="detail-footer"><input class="field-input" id="edit-note-tag" value="${esc(n.tag)}" aria-label="闪念标签"/><button class="primary-button" type="submit">保存${icon("check")}</button></div></form>`,
      "note",
    );
  }
  function openSearch(query = "") {
    searchType = "all";
    searchIndex = 0;
    showDialog(
      `<div class="search-head">${icon("search")}<input id="search-input" aria-label="搜索所有记录" placeholder="搜索任务、闪念、账单…" value="${esc(query)}" autocomplete="off"/><button class="icon-button" data-action="close-dialog" aria-label="关闭搜索">${icon("close")}</button></div><div class="search-tabs">${[
        ["all", "全部"],
        ["task", "待办"],
        ["note", "闪念"],
        ["entry", "账单"],
      ]
        .map(
          ([key, label]) =>
            `<button class="chip ${key === "all" ? "active" : ""}" data-action="search-type" data-value="${key}">${label}</button>`,
        )
        .join(
          "",
        )}</div><div id="search-results" class="search-results"></div><footer class="capture-footer"><span>↑ ↓ 选择</span><span>↵ 打开</span><span class="grow"></span><span>Esc 收起</span></footer>`,
      "search",
    );
    updateSearch();
    setTimeout(() => $("#search-input")?.focus(), 20);
  }
  function updateSearch() {
    const q = $("#search-input").value.toLowerCase().trim();
    const all = [
      ...state.tasks.map((t) => ({ ...t, type: "task", sub: `${t.project} · ${statuses[t.status]}`, i: "checklist" })),
      ...state.notes.map((n) => ({ ...n, type: "note", sub: `闪念 · ${n.tag}`, i: "note" })),
      ...state.entries.map((e) => ({
        ...e,
        type: "entry",
        sub: `${e.category} · ¥${e.amount.toFixed(2)}`,
        i: "wallet",
      })),
    ];
    searchResults = all
      .filter(
        (r) =>
          (searchType === "all" || r.type === searchType) &&
          [r.title, r.body, r.desc, r.tag, r.project, r.category].join(" ").toLowerCase().includes(q),
      )
      .slice(0, 30);
    searchIndex = Math.max(0, Math.min(searchIndex, searchResults.length - 1));
    $("#search-results").innerHTML = searchResults.length
      ? searchResults
          .map(
            (r, i) =>
              `<button class="search-result ${i === searchIndex ? "selected" : ""}" data-action="search-result" data-index="${i}"><span class="result-icon">${icon(r.i)}</span><span class="result-copy"><strong>${esc(r.title)}</strong><small>${esc(r.sub)}</small></span>${i === searchIndex ? icon("arrow-up-right") : ""}</button>`,
          )
          .join("")
      : `<div class="empty-state">${icon("search")}<h3>没有找到「${esc(q)}」</h3></div>`;
  }
  function selectSearch(index) {
    const item = searchResults[index];
    if (!item) return;
    closeDialog();
    if (item.type === "task") {
      showView("tasks");
      openDetail(item.id);
    } else if (item.type === "note") {
      showView("notes");
      editNote(item.id);
    } else {
      state.ledgerMonth = item.date.slice(0, 7);
      state.ledgerFilter = "all";
      showView("ledger");
      toast(`${item.title} · ¥${item.amount.toFixed(2)}`);
    }
  }
  function openMore(force = false) {
    floating = force ? "more" : floating ? null : "more";
    renderDock();
    $("#floating-root").innerHTML = !floating
      ? ""
      : `<aside class="floating-panel" aria-label="更多功能"><header class="floating-heading">更多，让工作更顺手<button class="icon-button" data-action="more" aria-label="关闭更多">${icon("close")}</button></header>${[
          ["calendar", "calendar", "日历", "给任务一个时间"],
          ["report", "chart", "本周回顾", "看看已经走过的路"],
          ["activity", "history", "最近动态", "每一次推进都有迹可循"],
          ["tags", "tag", "标签库", "串起相关的事"],
        ]
          .map(
            ([key, i, title, sub]) =>
              `<button class="menu-row" data-action="view" data-view="${key}">${icon(i)}<span><strong>${title}</strong></span>${icon("chevron", "small")}</button>`,
          )
          .join(
            "",
          )}<div class="menu-rule"></div><button class="menu-row" data-action="view" data-view="settings">${icon("settings")}<span><strong>设置与数据</strong></span></button></aside>`;
  }
  function openDay(date) {
    const tasks = state.tasks.filter((t) => t.due === date);
    showDialog(
      `<header class="dialog-head">${icon("calendar")}${date.replaceAll("-", " / ")}<button class="icon-button" data-action="close-dialog" aria-label="关闭日期详情">${icon("close")}</button></header><div class="dialog-body">${tasks.length ? tasks.map(taskRow).join("") : '<div class="empty-state"><h3>这一天还没有任务</h3></div>'}<button class="inline-add" data-action="date-capture" data-value="${date}">${icon("plus")}为这一天添加任务</button></div>`,
      "day",
    );
    $("#dialog").dataset.date = date;
  }
  function about() {
    showDialog(
      `<header class="dialog-head">设计方向 01<button class="icon-button" data-action="close-dialog" aria-label="关闭设计说明">${icon("close")}</button></header><div class="about-body"><img class="brand-mark" src="mark.svg" alt="FastFlow"/><h2>随时在手边，<br>不必一直在眼前。</h2><div class="about-points"><span>常驻工具条</span><span>按需呼出</span><span>浅色 / 深色</span><span>本地数据</span></div><button class="primary-button" data-action="start-preview">打开待办 ${icon("arrow-up-right")}</button><p class="about-footnote">快流 · 本地优先的桌面工作台。数据保存在本机，可随时导出。</p></div>`,
      "about",
    );
  }
  document.addEventListener("click", (event) => {
    const el = event.target.closest("[data-action]");
    if (!el) return;
    const action = el.dataset.action,
      id = el.dataset.id,
      value = el.dataset.value;
    if (window.Collections?.handle(action, el, ctx())) return;
    if (action === "view") showView(el.dataset.view, true);
    else if (action === "hide") {
      view = null;
      render();
      SHELL?.hidePanel();
      $(`#dock [data-view="${lastDockButton || "tasks"}"]`)?.focus({ preventScroll: true });
    } else if (action === "capture") openCapture();
    else if (action === "capture-note") openCapture("note");
    else if (action === "capture-entry") openCapture("entry");
    else if (action === "capture-type") openCapture(value, captureStatus);
    else if (action === "column-add") openCapture("task", value);
    else if (action === "close-dialog") closeDialog();
    else if (action === "task-filter") {
      taskFilter = value;
      render();
    } else if (action === "detail") openDetail(id);
    else if (action === "edit-note") editNote(id);
    else if (action === "complete") {
      const task = state.tasks.find((t) => t.id === id);
      task.status = task.status === "done" ? "todo" : "done";
      log(`${task.status === "done" ? "完成" : "恢复"}「${task.title}」`);
      save();
      render();
      if ($("#dialog").open && $("#dialog").dataset.kind === "day") openDay($("#dialog").dataset.date);
      toast(task.status === "done" ? "又完成了一件事。" : "任务已恢复。");
    } else if (action === "search") openSearch();
    else if (action === "search-type") {
      searchType = value;
      searchIndex = 0;
      document
        .querySelectorAll('[data-action="search-type"]')
        .forEach((b) => b.classList.toggle("active", b.dataset.value === value));
      updateSearch();
    } else if (action === "search-result") selectSearch(Number(el.dataset.index));
    else if (action === "search-tag") openSearch(value);
    else if (action === "calendar") showView("calendar");
    else if (action === "month") {
      calendarMonth += Number(value);
      if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear++;
      }
      if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear--;
      }
      render();
    } else if (action === "calendar-today") {
      calendarMonth = 8;
      calendarYear = 2026;
      render();
    } else if (action === "day") openDay(value);
    else if (action === "date-capture") openCapture("task", "todo", value);
    else if (action === "more") openMore();
    else if (action === "settings-tab") {
      settingsTab = value;
      render();
    } else if (action === "preference") {
      if (value === "lightTheme") {
        state.preferences.theme = state.preferences.theme === "light" ? "dark" : "light";
        applyTheme();
      } else state.preferences[value] = !state.preferences[value];
      save();
      render();
    } else if (action === "font-scale") {
      state.preferences.fontScale = Number(value) || 1;
      applyFontScale();
      save();
      render();
    } else if (action === "expand") {
      const expanded = $("#workspace").dataset.expanded !== "true";
      $("#workspace").dataset.expanded = String(expanded);
      if (SHELL) SHELL.setSize(expanded ? "large" : "normal");
      else {
        $("#workspace").style.width = expanded ? "calc(100vw - 123px)" : "";
        $("#workspace").style.height = expanded ? "calc(100dvh - 40px)" : "";
      }
    } else if (action === "projects") {
      showDialog(
        `<header class="dialog-head">${icon("folder")}我的项目<button class="icon-button" data-action="close-dialog" aria-label="关闭项目选择">${icon("close")}</button></header><div class="dialog-body">${projects()
          .map(
            (p) =>
              `<button class="menu-row" data-action="select-project" data-value="${esc(p)}">${icon("folder")}<span>${esc(p)}</span><small>${state.tasks.filter((t) => t.project === p).length} 件任务</small>${icon("chevron", "small")}</button>`,
          )
          .join("")}</div>`,
        "projects",
      );
    } else if (action === "select-project") {
      taskProject = value;
      closeDialog();
      showView("board");
    } else if (action === "export") {
      const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "fastflow-tapnow-preview.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("当前记录已导出。");
    } else if (action === "about") about();
    else if (action === "start-preview") {
      closeDialog();
      showView("tasks");
    }
  });
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.id === "capture-form") submitCapture(event);
    if (form.id === "detail-form") {
      event.preventDefault();
      const t = state.tasks.find((t) => t.id === form.dataset.id);
      const title = $("#detail-title").value.trim();
      if (!title) return;
      t.title = title;
      t.status = $("#detail-status").value;
      t.due = $("#detail-due").value;
      t.priority = $("#detail-priority").value;
      t.project = $("#detail-project").value;
      t.desc = $("#detail-desc").value.trim();
      form.querySelectorAll('[name="subtask"]').forEach((box) => (t.subtasks[Number(box.value)].done = box.checked));
      log(`更新了「${t.title}」`);
      save();
      closeDialog();
      render();
      toast("更改已保存。");
    }
    if (form.id === "note-form") {
      event.preventDefault();
      const n = state.notes.find((n) => n.id === form.dataset.id);
      n.title = $("#edit-note-title").value.trim() || n.title;
      n.body = $("#edit-note-body").value.trim();
      n.tag = $("#edit-note-tag").value.trim() || "随手记";
      save();
      closeDialog();
      render();
      toast("闪念已更新。");
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "search-input") {
      searchIndex = 0;
      updateSearch();
    }
  });
  document.addEventListener("change", (event) => {
    if (["task-project", "board-project"].includes(event.target.id)) {
      taskProject = event.target.value;
      render();
    }
    if (event.target.id === "dock-position") {
      state.preferences.position = event.target.value;
      delete $("#dock").dataset.dragged;
      save();
      render();
    }
  });
  document.addEventListener("keydown", (event) => {
    const typing = event.target.matches('input,textarea,select,[contenteditable="true"]');
    if (event.key === "Escape") {
      if ($("#dialog").open) return;
      event.preventDefault();
      if (floating) {
        floating = null;
        $("#floating-root").innerHTML = "";
        renderDock();
      } else {
        view = null;
        render();
        SHELL?.hidePanel();
        $(`#dock [data-view="${lastDockButton || "tasks"}"]`)?.focus({ preventScroll: true });
      }
      return;
    }
    if (event.ctrlKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (!$("#dialog").open) openSearch();
      return;
    }
    if (event.ctrlKey && event.key === "Enter" && $("#dialog").open && $("#dialog").dataset.kind === "capture") {
      event.preventDefault();
      $("#capture-form").requestSubmit();
      return;
    }
    if (
      $("#dialog").open &&
      $("#dialog").dataset.kind === "search" &&
      ["ArrowDown", "ArrowUp", "Enter"].includes(event.key)
    ) {
      event.preventDefault();
      if (event.key === "Enter") selectSearch(searchIndex);
      else {
        searchIndex = Math.max(
          0,
          Math.min(searchResults.length - 1, searchIndex + (event.key === "ArrowDown" ? 1 : -1)),
        );
        updateSearch();
        $("#search-results .selected")?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (typing || $("#dialog").open) return;
    if (event.key.toLowerCase() === "n" && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      openCapture();
    }
    if (event.altKey && ["1", "2", "3", "4"].includes(event.key)) {
      event.preventDefault();
      showView(["notes", "tasks", "board", "ledger"][Number(event.key) - 1], true);
    }
    if (event.ctrlKey && event.shiftKey && event.code === "Space") {
      event.preventDefault();
      showView("tasks", true);
    }
    if (event.key === "Enter" && event.target.matches(".board-card")) openDetail(event.target.dataset.id);
  });
  $("#dialog").addEventListener("close", () => {
    renderDock();
    if (dialogReturn?.isConnected) dialogReturn.focus({ preventScroll: true });
    else if (dialogReturnAction && $(`#dock [data-action="${dialogReturnAction}"]`))
      $(`#dock [data-action="${dialogReturnAction}"]`).focus({ preventScroll: true });
    else $(`#dock [data-view="${view || "tasks"}"]`)?.focus({ preventScroll: true });
  });
  $("#dialog").addEventListener("click", (event) => {
    if (event.target !== $("#dialog")) return;
    const r = $("#dialog").getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
      closeDialog();
  });
  $("#desktop")?.addEventListener("click", () => {
    if (state.preferences.autoDismiss) {
      view = null;
      floating = null;
      $("#floating-root").innerHTML = "";
      render();
    }
  });
  $("#about-button")?.addEventListener("click", about);
  let draggedTask = null;
  document.addEventListener("dragstart", (event) => {
    const card = event.target.closest(".board-card");
    if (card) {
      draggedTask = card.dataset.id;
      event.dataTransfer.setData("text/plain", draggedTask);
      event.dataTransfer.effectAllowed = "move";
    }
  });
  document.addEventListener("dragover", (event) => {
    const column = event.target.closest(".board-column");
    if (column && draggedTask) {
      event.preventDefault();
      column.classList.add("drag-over");
    }
  });
  document.addEventListener("dragleave", (event) => {
    const column = event.target.closest(".board-column");
    if (column && !column.contains(event.relatedTarget)) column.classList.remove("drag-over");
  });
  document.addEventListener("drop", (event) => {
    const column = event.target.closest(".board-column");
    if (!column || !draggedTask) return;
    event.preventDefault();
    const task = state.tasks.find((t) => t.id === draggedTask);
    if (task) {
      task.status = column.dataset.status;
      log(`将「${task.title}」移至${statuses[task.status]}`);
      save();
      render();
      toast(`已移至${statuses[task.status]}`);
    }
    draggedTask = null;
  });
  document.addEventListener("dragend", () => {
    draggedTask = null;
    document.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
  });
  $("#dock")?.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".dock-grip")) return;
    event.preventDefault();
    const dock = $("#dock"),
      half = dock.offsetHeight / 2;
    dock.setPointerCapture(event.pointerId);
    const move = (e) => {
      const y = Math.max(half + 12, Math.min(innerHeight - half - 12, e.clientY));
      dock.style.top = y + "px";
      dock.dataset.dragged = "true";
    };
    const end = () => {
      dock.removeEventListener("pointermove", move);
      dock.removeEventListener("pointerup", end);
    };
    dock.addEventListener("pointermove", move);
    dock.addEventListener("pointerup", end);
  });
  const clock = () => {
    $("#clock").textContent = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    $("#desktop-date").textContent = new Date().toLocaleDateString("zh-CN", {
      month: "long",
      day: "numeric",
      weekday: "long",
    });
  };
  if ($("#clock")) {
    clock();
    setInterval(clock, 30000);
  }
  const initial = new URLSearchParams(location.search).get("view");
  if (Object.hasOwn(names, initial)) view = initial;
  render();
  if (initial === "capture") openCapture();
  // Desktop shell entry points (Tauri bridge routes tokens to these).
  window.__ff = { showView, openCapture, openSearch, openMore, about };
})();
