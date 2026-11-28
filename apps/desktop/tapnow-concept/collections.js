(function () {
  "use strict";

  const sheet = document.createElement("style");
  sheet.id = "collections-styles";
  sheet.textContent = `
    .collection-view { min-width: 0; }
    .collection-view .view-head { margin-bottom: 14px; }
    .collection-view .view-head > div { min-width: 0; }
    .collection-view .view-head h1 { margin-bottom: 4px; }
    .collection-view .view-head p { line-height: 1.6; }
    .collection-view .primary-button { flex-shrink: 0; }
    .collection-toolbar { margin-bottom: 14px; gap: 8px; }
    .collection-total { font-size: 11px; color: var(--tn-text-muted); letter-spacing: .015em; }
    .collection-view button:focus-visible, .collection-view input:focus-visible {
      outline: 2px solid var(--tn-border-strong); outline-offset: 3px;
    }
    .collection-view svg { width: 16px; height: 16px; flex-shrink: 0; }
    .note-columns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
    .note-column { display: grid; gap: 12px; min-width: 0; }
    .idea-card { overflow: hidden; border: 1px solid var(--tn-border); border-radius: var(--tn-radius-lg); background: var(--tn-panel); transition: border-color var(--tn-duration), background var(--tn-duration); }
    .idea-card:hover, .idea-card:focus-within { border-color: var(--tn-border-strong); background: color-mix(in srgb, var(--tn-panel) 88%, var(--tn-surface-raised)); }
    .idea-card.featured { background: linear-gradient(145deg, var(--tn-surface), var(--tn-panel)); }
    .idea-card-body { padding: 13px 14px 11px; }
    .idea-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 9px; min-height: 20px; }
    .idea-card .tag { border: 1px solid var(--tn-border); background: transparent; color: var(--tn-text-secondary); font-size: 10px; padding: 4px 8px; border-radius: 5px; max-width: calc(100% - 34px); white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
    .idea-pin { display: grid; place-items: center; background: transparent; border: 0; color: var(--tn-text-muted); width: 26px; height: 26px; border-radius: 6px; cursor: pointer; }
    .idea-pin:hover, .idea-pin.active { color: var(--tn-text); background: var(--tn-border); }
    .idea-pin svg { width: 14px; height: 14px; }
    .idea-open { display: block; width: 100%; text-align: left; border: 0; padding: 0; background: transparent; color: inherit; cursor: pointer; border-radius: 3px; }
    .idea-open h2 { font-size: 15px; font-weight: 500; line-height: 1.5; letter-spacing: -.02em; margin: 0 0 5px; color: var(--tn-text); overflow-wrap: anywhere; }
    .idea-open p { font-size: 12px; color: var(--tn-text-secondary); line-height: 1.65; margin: 0; white-space: pre-line; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
    .idea-card.featured .idea-open h2 { font-size: 16px; max-width: 230px; }
    .idea-card.featured .idea-open p { -webkit-line-clamp: 3; }
    .idea-card-bottom { padding: 8px 14px; border-top: 1px solid var(--tn-border); display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .idea-date { color: var(--tn-text-muted); font-size: 10px; white-space: nowrap; }
    .idea-flow { background: transparent; border: 0; color: var(--tn-text-secondary); padding: 3px 0 3px 5px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; font-size: 10px; }
    .idea-flow:hover { color: var(--tn-text); }
    .idea-flow svg { width: 13px; height: 13px; }
    .note-add-card { min-height: 110px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--tn-text-muted); background: transparent; border: 1px dashed var(--tn-border-strong); border-radius: var(--tn-radius-lg); cursor: pointer; font-size: 12px; transition: color var(--tn-duration), background var(--tn-duration); }
    .note-add-card:hover { color: var(--tn-text-secondary); background: var(--tn-panel); }
    .note-add-card span { display: grid; place-items: center; width: 32px; height: 32px; border: 1px solid var(--tn-border); border-radius: 50%; }
    .collection-empty { min-height: 260px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--tn-text-muted); text-align: center; }
    .collection-empty > svg { width: 28px; height: 28px; }
    .collection-empty h2 { font-size: 16px; font-weight: 500; margin: 0; color: var(--tn-text-secondary); }
    .collection-empty p { font-size: 12px; margin: 0 0 4px; }
    .ledger-period { display: inline-flex; align-items: center; gap: 9px; color: var(--tn-text-secondary); font-size: 12px; }
    .ledger-period strong { min-width: 92px; font-weight: 400; text-align: center; }
    .ledger-month-btn { background: transparent; border: 0; display: grid; place-items: center; width: 24px; height: 28px; color: var(--tn-text-muted); border-radius: 6px; cursor: pointer; }
    .ledger-month-btn:hover { background: var(--tn-border); color: var(--tn-text); }
    .ledger-month-btn.prev svg { transform: rotate(180deg); }
    .ledger-month-btn svg { width: 13px; height: 13px; }
    .ledger-stats { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 20px; margin: 6px 0 18px; padding: 2px 0 14px; border-bottom: 1px solid var(--tn-border); }
    .ledger-stat + .ledger-stat { padding-left: 18px; border-left: 1px solid var(--tn-border); }
    .ledger-stat-label { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--tn-text-muted); margin-bottom: 7px; }
    .ledger-stat-label svg { width: 13px; height: 13px; }
    .ledger-stat-value { font-size: clamp(19px, 2vw, 24px); letter-spacing: -.045em; font-weight: 400; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--tn-text); }
    .ledger-stat-value .currency { color: var(--tn-text-muted); font-size: .62em; margin-right: 7px; vertical-align: 2px; font-weight: 300; }
    .ledger-stat-note { display: block; margin-top: 4px; font-size: 10px; color: var(--tn-text-muted); }
    .ledger-layout { display: grid; grid-template-columns: minmax(0, 1fr) 240px; gap: 22px; align-items: start; }
    .ledger-transactions { min-width: 0; }
    .ledger-transactions .collection-toolbar { margin-bottom: 12px; }
    .ledger-day { margin-bottom: 12px; }
    .ledger-day-label { font-size: 10px; display: flex; align-items: center; justify-content: space-between; color: var(--tn-text-muted); margin: 0 0 8px; font-weight: 400; }
    .ledger-row { display: flex; align-items: center; gap: 10px; min-height: 50px; border-bottom: 1px solid var(--tn-border); }
    .ledger-row:last-child { border-bottom: 0; }
    .ledger-row-icon { width: 28px; height: 28px; display: grid; place-items: center; color: var(--tn-text-secondary); background: var(--tn-surface); border-radius: 8px; flex-shrink: 0; }
    .ledger-row-icon svg { width: 16px; height: 16px; }
    .ledger-row-info { flex: 1; min-width: 0; }
    .ledger-row-info h3 { font-size: 12px; font-weight: 400; color: var(--tn-text); margin: 0 0 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ledger-row-info p { color: var(--tn-text-muted); font-size: 10px; margin: 0; }
    .ledger-row-amount { font-size: 13px; font-variant-numeric: tabular-nums; letter-spacing: -.015em; color: var(--tn-text-secondary); white-space: nowrap; }
    .ledger-row-amount.income { color: var(--tn-success); }
    .ledger-aside { min-width: 0; border-left: 1px solid var(--tn-border); padding-left: 18px; }
    .ledger-aside-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
    .ledger-aside h2 { font-size: 12px; color: var(--tn-text-secondary); font-weight: 500; margin: 0; }
    .ledger-budget-edit { border: 0; background: transparent; color: var(--tn-text-muted); padding: 4px 0 4px 8px; cursor: pointer; font-size: 10px; }
    .ledger-budget-edit:hover { color: var(--tn-text); }
    .ledger-budget-used { font-size: 26px; color: var(--tn-text); font-weight: 400; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
    .ledger-budget-used small { color: var(--tn-text-muted); font-size: 12px; margin-left: 2px; }
    .ledger-budget-caption { font-size: 10px; line-height: 1.7; color: var(--tn-text-muted); margin: 8px 0 15px; }
    .ledger-progress { height: 5px; background: var(--tn-surface-raised); border-radius: 3px; overflow: hidden; }
    .ledger-progress > span { height: 100%; display: block; border-radius: inherit; background: var(--tn-text-secondary); }
    .ledger-budget-status { display: flex; justify-content: space-between; gap: 8px; color: var(--tn-text-muted); font-size: 10px; margin-top: 10px; }
    .ledger-budget-status.over { color: var(--tn-warning); }
    .ledger-budget-form { margin: 16px 0 0; padding: 12px; background: var(--tn-surface); border-radius: 10px; }
    .ledger-budget-form label { font-size: 10px; color: var(--tn-text-secondary); display: block; margin-bottom: 8px; }
    .ledger-budget-form input { width: 100%; min-width: 0; box-sizing: border-box; background: var(--tn-panel); border: 1px solid var(--tn-border); border-radius: 6px; height: 32px; color: var(--tn-text); padding: 0 9px; font: inherit; font-size: 12px; }
    .ledger-budget-form-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
    .ledger-budget-form-actions button { font-size: 10px; padding: 5px 8px; min-height: 26px; }
    .ledger-categories { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--tn-border); }
    .ledger-category { margin-top: 12px; }
    .ledger-category-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--tn-text-secondary); margin-bottom: 9px; }
    .ledger-category-label span:last-child { font-size: 10px; color: var(--tn-text-muted); font-variant-numeric: tabular-nums; }
    .ledger-category-bar { height: 3px; background: var(--tn-surface-raised); border-radius: 2px; }
    .ledger-category-bar span { display: block; height: 100%; min-width: 2px; border-radius: 2px; background: var(--tn-text-secondary); opacity: .62; }
    .ledger-aside-note { font-size: 10px; color: var(--tn-text-muted); line-height: 1.8; padding-top: 24px; }
    @media (max-width: 1080px) { .note-columns { gap: 12px; } .note-column { gap: 12px; } .idea-card-body { padding: 17px; } .idea-card-bottom { padding: 12px 17px; } .ledger-layout { grid-template-columns: minmax(0,1fr) 220px; gap: 24px; } .ledger-aside { padding-left: 20px; } }
    @media (max-width: 900px) { .note-columns { grid-template-columns: repeat(2, minmax(0,1fr)); } .note-column:last-child { grid-column: 1 / -1; grid-template-columns: repeat(2, minmax(0,1fr)); align-items: start; } .ledger-layout { grid-template-columns: 1fr; } .ledger-aside { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; padding: 24px 0 0; border-left: 0; border-top: 1px solid var(--tn-border); } .ledger-categories { margin: 0; padding: 0; border-top: 0; } .ledger-aside-note { grid-column: 1/-1; padding-top: 0; margin: 0; } }
    @media (max-width: 760px) { .collection-view .view-head { gap: 16px; align-items: flex-start; } .collection-view .view-head h1 { font-size: 25px; } .collection-view .view-head p { max-width: 210px; font-size: 11px; } .collection-view .primary-button { padding-left: 12px; padding-right: 12px; font-size: 11px; } .note-columns { grid-template-columns: 1fr; } .note-column:last-child { grid-column: auto; grid-template-columns: 1fr; } .idea-card-body { padding: 13px 14px 11px; } .idea-card-bottom { padding: 8px 14px; } .idea-card.featured .idea-open h2 { max-width: none; } .ledger-stats { gap: 12px; padding-bottom: 24px; margin-bottom: 24px; } .ledger-stat + .ledger-stat { padding-left: 12px; } .ledger-stat-value { font-size: 20px; } .ledger-stat-value .currency { margin-right: 3px; } .ledger-stat-label { font-size: 10px; margin-bottom: 12px; } .ledger-stat-label svg { display: none; } .ledger-stat-note { font-size: 9px; } .collection-total { font-size: 10px; } .ledger-aside { gap: 20px; } .ledger-row { gap: 10px; } .ledger-row-info h3 { font-size: 11px; } .ledger-row-amount { font-size: 12px; } }
    @media (max-width: 450px) { .ledger-aside { grid-template-columns: 1fr; } .ledger-categories { border-top: 1px solid var(--tn-border); padding-top: 22px; } .ledger-stat-value { font-size: 17px; } .ledger-stat-note { line-height: 1.6; } .ledger-stats { gap: 8px; } .ledger-stat + .ledger-stat { padding-left: 8px; } }
    @media (prefers-reduced-motion: reduce) { .idea-card, .note-add-card { transition: none; } }
  `;
  document.head.appendChild(sheet);

  const money = (value) =>
    Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const selectedMonth = (state) => (/^\d{4}-\d{2}$/.test(state.ledgerMonth || "") ? state.ledgerMonth : "2026-09");
  const monthTitle = (month) => `${Number(month.slice(0, 4))} 年 ${Number(month.slice(5, 7))} 月`;
  const noteDate = (date) => {
    if (!date) return "刚刚记录";
    if (date === "2026-09-09") return "今天";
    if (date === "2026-09-08") return "昨天";
    const parts = String(date).slice(0, 10).split("-");
    return parts.length === 3 ? `${Number(parts[1])} 月 ${Number(parts[2])} 日` : String(date);
  };
  const budgetFor = (state, month) => {
    const stored = state.ledgerBudgets && state.ledgerBudgets[month];
    return Number.isFinite(Number(stored)) && Number(stored) >= 0 ? Number(stored) : 6000;
  };

  function renderNotes(ctx) {
    const { state, icon, esc } = ctx;
    const all = (state.notes || []).filter((note) => !note.convertedTo);
    const pinned = all.filter((note) => note.pinned);
    const filter = state.noteFilter === "pinned" ? "pinned" : "all";
    const notes = (filter === "pinned" ? pinned : all).slice().sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const columns = [[], [], []];
    notes.forEach((note, index) => {
      const id = esc(String(note.id));
      const featured = index === 0;
      columns[index % 3].push(`<article class="idea-card${featured ? " featured" : ""}">
        <div class="idea-card-body">
          <div class="idea-card-top"><span class="tag">${esc(note.tag || "未分类")}</span><button class="idea-pin${note.pinned ? " active" : ""}" data-action="note-pin" data-id="${id}" title="${note.pinned ? "取消置顶" : "置顶闪念"}" aria-label="${note.pinned ? "取消置顶" : "置顶闪念"}" aria-pressed="${Boolean(note.pinned)}">${icon("pin")}</button></div>
          
          <button class="idea-open" data-action="edit-note" data-id="${id}" aria-label="编辑闪念：${esc(note.title || "未命名闪念")}"><h2>${esc(note.title || "未命名闪念")}</h2><p>${esc(note.body || "点击补充这个想法。")}</p></button>
        </div>
        <div class="idea-card-bottom"><span class="idea-date">${esc(noteDate(note.date))}</span><button class="idea-flow" data-action="note-to-task" data-id="${id}">转为待办 ${icon("arrow-up-right")}</button></div>
      </article>`);
    });
    if (notes.length)
      columns[notes.length % 3].push(
        `<button class="note-add-card" data-action="capture-note"><span>${icon("plus")}</span>添加闪念</button>`,
      );
    return `<section class="collection-view notes-view">
      <header class="view-head"><div><h1>闪念</h1></div><button class="primary-button" data-action="capture-note">${icon("plus")} 记录闪念</button></header>
      <div class="toolbar collection-toolbar"><button class="chip${filter === "all" ? " active" : ""}" data-action="note-filter" data-value="all" aria-pressed="${filter === "all"}">全部 <span>${all.length}</span></button><button class="chip${filter === "pinned" ? " active" : ""}" data-action="note-filter" data-value="pinned" aria-pressed="${filter === "pinned"}">${icon("pin")} 已置顶 <span>${pinned.length}</span></button><span class="grow"></span><span class="collection-total">${notes.length} 个待整理的想法</span></div>
      ${notes.length ? `<div class="note-columns">${columns.map((column) => `<div class="note-column">${column.join("")}</div>`).join("")}</div>` : `<div class="collection-empty">${icon("note")}<h2>${filter === "pinned" ? "让重要的想法浮在最上面" : "给新想法留一个位置"}</h2><button class="quiet-button" data-action="${filter === "pinned" ? "note-filter" : "capture-note"}"${filter === "pinned" ? ' data-value="all"' : ""}>${filter === "pinned" ? "查看全部闪念" : "记录第一条闪念"}</button></div>`}
    </section>`;
  }

  function renderLedger(ctx) {
    const { state, icon, esc } = ctx;
    const month = selectedMonth(state);
    const entries = (state.entries || []).filter((entry) => String(entry.date || "").startsWith(month));
    const expense = entries
      .filter((entry) => entry.type !== "income")
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const income = entries
      .filter((entry) => entry.type === "income")
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const filter = ["expense", "income"].includes(state.ledgerFilter) ? state.ledgerFilter : "all";
    const visible = entries
      .filter((entry) => filter === "all" || (entry.type || "expense") === filter)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const groups = new Map();
    visible.forEach((entry) => {
      if (!groups.has(entry.date)) groups.set(entry.date, []);
      groups.get(entry.date).push(entry);
    });
    const categories = new Map();
    entries
      .filter((entry) => entry.type !== "income")
      .forEach((entry) => {
        const category = entry.category || "其他";
        categories.set(category, (categories.get(category) || 0) + Number(entry.amount || 0));
      });
    const orderedCategories = [...categories.entries()].sort((a, b) => b[1] - a[1]);
    const budget = budgetFor(state, month);
    const ratio = budget ? (expense / budget) * 100 : 0;
    const remaining = budget - expense;
    const categoryIcon = (category) =>
      /餐|咖啡|饮|午饭/.test(category || "")
        ? "coffee"
        : /购物|日用|生活/.test(category || "")
          ? "cart"
          : /工作|工具|办公|订阅|软件/.test(category || "")
            ? "briefcase"
            : "receipt";
    return `<section class="collection-view ledger-view">
      <header class="view-head"><div><h1>账本</h1></div><button class="primary-button" data-action="capture-entry">${icon("plus")} 记一笔</button></header>
      <div class="toolbar collection-toolbar"><span class="ledger-period"><button class="ledger-month-btn prev" data-action="ledger-month" data-value="-1" aria-label="上个月">${icon("chevron")}</button><strong>${monthTitle(month)}</strong><button class="ledger-month-btn" data-action="ledger-month" data-value="1" aria-label="下个月">${icon("chevron")}</button></span><span class="grow"></span></div>
      <div class="ledger-stats">
        <div class="ledger-stat"><div class="ledger-stat-label">${icon("arrow-up")} ${month === "2026-09" ? "本月" : "当月"}支出</div><div class="ledger-stat-value"><span class="currency">¥</span>${money(expense)}</div><span class="ledger-stat-note">${entries.filter((entry) => entry.type !== "income").length} 笔支出</span></div>
        <div class="ledger-stat"><div class="ledger-stat-label">${icon("arrow-down")} ${month === "2026-09" ? "本月" : "当月"}收入</div><div class="ledger-stat-value"><span class="currency">¥</span>${money(income)}</div><span class="ledger-stat-note">${entries.filter((entry) => entry.type === "income").length} 笔收入</span></div>
        <div class="ledger-stat"><div class="ledger-stat-label">${icon("wallet")} ${month === "2026-09" ? "本月" : "当月"}结余</div><div class="ledger-stat-value"><span class="currency">¥</span>${money(income - expense)}</div></div>
      </div>
      <div class="ledger-layout"><div class="ledger-transactions">
        <div class="toolbar collection-toolbar">${[
          ["all", "全部流水"],
          ["expense", "支出"],
          ["income", "收入"],
        ]
          .map(
            ([value, label]) =>
              `<button class="chip${filter === value ? " active" : ""}" data-action="ledger-filter" data-value="${value}" aria-pressed="${filter === value}">${label}</button>`,
          )
          .join("")}<span class="grow"></span><span class="collection-total">${visible.length} 笔</span></div>
        ${
          visible.length
            ? [...groups.entries()]
                .map(
                  ([date, list]) =>
                    `<section class="ledger-day"><h2 class="ledger-day-label"><span>${esc(noteDate(date))} <span aria-hidden="true">/</span> ${esc(
                      String(date || "")
                        .slice(5)
                        .replace("-", "."),
                    )}</span><span>${list.length} 笔记录</span></h2>${list.map((entry) => `<div class="ledger-row"><span class="ledger-row-icon">${icon(entry.type === "income" ? "arrow-down" : categoryIcon(entry.category))}</span><div class="ledger-row-info"><h3>${esc(entry.title || "未命名记录")}</h3><p>${esc(entry.category || (entry.type === "income" ? "收入" : "其他"))} · 个人</p></div><span class="ledger-row-amount${entry.type === "income" ? " income" : ""}">${entry.type === "income" ? "+" : "−"} ${money(entry.amount)}</span></div>`).join("")}</section>`,
                )
                .join("")
            : `<div class="collection-empty">${icon("wallet")}<h2>还没有${filter === "income" ? "收入" : filter === "expense" ? "支出" : "收支"}记录</h2><button class="quiet-button" data-action="capture-entry">记一笔</button></div>`
        }
      </div><aside class="ledger-aside" aria-label="预算和支出分类">
        <section class="ledger-budget"><div class="ledger-aside-head"><h2>月度预算</h2><button class="ledger-budget-edit" data-action="ledger-budget-toggle" aria-expanded="${Boolean(state.ledgerBudgetEditing)}">${state.ledgerBudgetEditing ? "收起" : "调整预算"}</button></div>
          <div class="ledger-budget-used">${budget ? Math.round(ratio) : "—"}<small>${budget ? "%" : ""}</small></div><p class="ledger-budget-caption">已支出 ¥${money(expense)}<br>月度预算 ¥${money(budget)}</p><div class="ledger-progress" role="progressbar" aria-label="本月预算使用率" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(ratio))}"><span style="width:${Math.min(100, Math.max(0, ratio))}%;${remaining < 0 ? "background:var(--tn-warning)" : ""}"></span></div><div class="ledger-budget-status${remaining < 0 ? " over" : ""}"><span>${budget ? (remaining >= 0 ? "预算内，继续保持" : "已超出预算") : "尚未设置预算"}</span><span>${remaining >= 0 ? "剩余" : "超出"} ¥${money(Math.abs(remaining))}</span></div>
          ${state.ledgerBudgetEditing ? `<div class="ledger-budget-form"><label for="collectionBudget">${monthTitle(month)}的总预算</label><input id="collectionBudget" type="number" min="0" step="100" value="${budget}" inputmode="decimal"><div class="ledger-budget-form-actions"><button class="quiet-button" data-action="ledger-budget-toggle">取消</button><button class="primary-button" data-action="ledger-budget-save">保存</button></div></div>` : ""}
        </section>
        <section class="ledger-categories"><h2>钱花在哪里</h2>${orderedCategories.length ? orderedCategories.map(([category, amount]) => `<div class="ledger-category"><div class="ledger-category-label"><span>${esc(category)}</span><span>¥${money(amount)} · ${expense ? Math.round((amount / expense) * 100) : 0}%</span></div><div class="ledger-category-bar"><span style="width:${expense ? Math.min(100, (amount / expense) * 100) : 0}%"></span></div></div>`).join("") : '<p class="ledger-budget-caption">记录支出后，分类分布会显示在这里。</p>'}</section>
        
      </aside></div>
    </section>`;
  }

  function handle(action, el, ctx) {
    const { state, save, render, toast } = ctx;
    if (action === "note-filter") {
      state.noteFilter = el.dataset.value === "pinned" ? "pinned" : "all";
    } else if (action === "note-pin") {
      const note = (state.notes || []).find((item) => String(item.id) === el.dataset.id);
      if (!note) return true;
      note.pinned = !note.pinned;
      toast(note.pinned ? "闪念已置顶" : "已取消置顶");
    } else if (action === "note-to-task") {
      const note = (state.notes || []).find((item) => String(item.id) === el.dataset.id);
      if (!note) return true;
      if (note.convertedTo) {
        toast("这条闪念已经转为待办");
        return true;
      }
      state.tasks = state.tasks || [];
      const taskId = "t" + Date.now();
      state.tasks.push({
        id: taskId,
        title: note.title || note.body,
        project: "个人",
        status: "todo",
        priority: "medium",
        due: "2026-09-09",
        tag: note.tag || "",
        desc: note.body || "",
        subtasks: [],
        sourceNoteId: note.id,
      });
      note.convertedTo = taskId;
      toast("已转为待办，想法开始行动");
    } else if (action === "ledger-filter") {
      state.ledgerFilter = ["expense", "income"].includes(el.dataset.value) ? el.dataset.value : "all";
    } else if (action === "ledger-month") {
      const month = selectedMonth(state);
      const date = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + Number(el.dataset.value), 1);
      state.ledgerMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      state.ledgerBudgetEditing = false;
    } else if (action === "ledger-budget-toggle") {
      state.ledgerBudgetEditing = !state.ledgerBudgetEditing;
    } else if (action === "ledger-budget-save") {
      const input = document.getElementById("collectionBudget");
      const amount = Number(input && input.value);
      if (!input || input.value.trim() === "" || !Number.isFinite(amount) || amount < 0) {
        toast("请输入大于或等于 0 的预算金额");
        if (input) input.focus();
        return true;
      }
      state.ledgerBudgets = state.ledgerBudgets || {};
      state.ledgerBudgets[selectedMonth(state)] = amount;
      state.ledgerBudgetEditing = false;
      toast("月度预算已保存");
    } else {
      return false;
    }
    save();
    render();
    return true;
  }

  window.Collections = { renderNotes, renderLedger, handle };
})();
