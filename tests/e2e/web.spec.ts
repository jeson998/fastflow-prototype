import { expect, test, type Page } from "@playwright/test";

// Tiny 1x1 valid PNG buffer for receipt upload/paste tests
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function runUnslopAudit(page: Page) {
  return page.evaluate(() => {
    const violations: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const weight = Number(style.fontWeight);
      if (Number.isFinite(weight) && weight >= 700) {
        violations.push(`heavy-weight:${weight}:${el.className}`);
      }
      if (style.backdropFilter && style.backdropFilter !== "none") {
        violations.push(`backdrop-blur:${style.backdropFilter}:${el.className}`);
      }
      if (style.backgroundImage && /gradient/i.test(style.backgroundImage)) {
        violations.push(`gradient:${style.backgroundImage}:${el.className}`);
      }
      const hasDirectText = [...el.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      if (hasDirectText && el.tagName !== "KBD" && parseFloat(style.fontSize) < 12) {
        violations.push(`tiny-font:${style.fontSize}:${el.tagName}:${el.textContent?.trim().slice(0, 16)}`);
      }
    }
    return {
      violations,
      selectCount: document.querySelectorAll("select").length,
      dateInputCount: document.querySelectorAll('input[type="date"]').length,
      hasSparkle: (document.body.textContent ?? "").includes("✦"),
    };
  });
}

test("v0.2.0 native shell: 6-button rounded capsule Dock, 48px single-row header (no KeycapBar/5-tabs), and Spotlight capture window", async ({
  browser,
}) => {
  // 1. Native Dock (84x328) under Dark OS: rounded capsule (border-radius >= 26px), width 52px, strictly 6 buttons, circular +
  const dockContext = await browser.newContext({
    viewport: { width: 84, height: 328 },
    colorScheme: "dark",
  });
  const dockPage = await dockContext.newPage();
  await dockPage.goto("/?window=dock");
  await expect(dockPage.locator("html")).toHaveAttribute("data-window", "dock");
  await expect(dockPage.locator("html")).toHaveAttribute("data-theme", "dark");

  const dockMetrics = await dockPage.evaluate(() => {
    const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const dockEl = document.querySelector(".ff-dock");
    const captureBtn = document.querySelector(".ff-dock-capture-btn");
    const rect = dockEl?.getBoundingClientRect();
    const capRect = captureBtn?.getBoundingClientRect();
    return {
      htmlBg,
      bodyBg,
      dockWidth: rect ? Math.round(rect.width) : 0,
      dockHeight: rect ? Math.round(rect.height) : 0,
      leftMargin: rect ? Math.round(rect.left) : 0,
      rightMargin: rect ? Math.round(window.innerWidth - rect.right) : 0,
      radiusPx: dockEl ? parseFloat(getComputedStyle(dockEl).borderRadius) : 0,
      buttonCount: document.querySelectorAll(".ff-dock button").length,
      captureWidth: capRect ? Math.round(capRect.width) : 0,
      captureRadius: captureBtn ? getComputedStyle(captureBtn).borderRadius : "",
    };
  });

  expect(dockMetrics.htmlBg).toBe("rgba(0, 0, 0, 0)");
  expect(dockMetrics.bodyBg).toBe("rgba(0, 0, 0, 0)");
  expect(dockMetrics.dockWidth).toBe(52);
  expect(dockMetrics.dockHeight).toBeLessThanOrEqual(305);
  expect(dockMetrics.leftMargin).toBeGreaterThanOrEqual(14);
  expect(dockMetrics.rightMargin).toBeGreaterThanOrEqual(14);
  expect(dockMetrics.radiusPx).toBeGreaterThanOrEqual(26);
  expect(dockMetrics.buttonCount).toBe(6);
  expect(dockMetrics.captureWidth).toBe(40);
  expect(dockMetrics.captureRadius).toBe("50%");
  await dockContext.close();

  // 2. Native Panel (940x640): single-row 48px header, zero KeycapBar, zero duplicate 5 text tabs, >= 88% content ratio
  const panelContext = await browser.newContext({
    viewport: { width: 940, height: 640 },
    colorScheme: "dark",
  });
  const panelPage = await panelContext.newPage();
  await panelPage.goto("/?window=panel");
  await expect(panelPage.locator("html")).toHaveAttribute("data-window", "panel");
  await expect(panelPage.locator(".ff-resize-handle")).toHaveCount(8);
  await expect(panelPage.locator(".ff-topbar-nav")).toHaveCount(0);
  await expect(panelPage.locator(".ff-keycap-bar")).toHaveCount(0);

  const panelMetrics = await panelPage.evaluate(() => {
    const panel = document.querySelector(".ff-work-panel")?.getBoundingClientRect();
    const topbar = document.querySelector(".ff-topbar")?.getBoundingClientRect();
    const scroll = document.querySelector(".ff-view-scroll")?.getBoundingClientRect();
    return {
      topbarHeight: topbar ? Math.round(topbar.height) : 0,
      contentRatio: panel && scroll ? scroll.height / panel.height : 0,
    };
  });
  expect(panelMetrics.topbarHeight).toBe(48);
  expect(panelMetrics.contentRatio).toBeGreaterThanOrEqual(0.88);
  await panelContext.close();

  // 3. Native Spotlight Capture Window (580x420): transparent canvas + crisp input bar
  const captureContext = await browser.newContext({
    viewport: { width: 580, height: 420 },
  });
  const capturePage = await captureContext.newPage();
  await capturePage.goto("/?window=capture");
  await expect(capturePage.locator("html")).toHaveAttribute("data-window", "capture");
  await expect(capturePage.getByLabel("极速捕捉输入框")).toBeVisible();
  const capBg = await capturePage.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(capBg).toBe("rgba(0, 0, 0, 0)");
  await captureContext.close();
});

test("v0.2.0 Kanban: default flat 4 columns, Pointer DnD, Drop-to-Assign on Team Avatar Bar, Backlog 1-click direct assign, inline card comment, 7-day Week view, and slim Inspector", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 760 });
  await page.goto("/");

  // Navigate via 6-button capsule Dock to 看板
  await page.locator(".ff-dock").getByRole("button", { name: "看板", exact: true }).click();
  await expect(page.getByRole("tab", { name: "平铺" })).toHaveAttribute("aria-selected", "true");

  // Default 4 flat columns with zero project financial swimlanes & zero permanent WIP fraction text
  await expect(page.locator('.ff-board-column[data-column="week"]')).toBeVisible();
  await expect(page.locator('.ff-board-column[data-column="doing"]')).toBeVisible();
  await expect(page.locator('.ff-board-column[data-column="review"]')).toBeVisible();
  await expect(page.locator('.ff-board-column[data-column="done"]')).toBeVisible();
  await expect(page.locator('[data-lane="proj:p-core"]')).toHaveCount(0);

  // Pointer Events drag-and-drop: move task-4 (week -> doing)
  const task4Card = page.locator('[data-task-id="task-4"]');
  const doingCol = page.locator('.ff-board-column[data-column="doing"]');
  await task4Card.dragTo(doingCol);
  await expect(doingCol.locator('[data-task-id="task-4"]')).toBeVisible();

  // Drop-to-Assign: drag task-4 onto Chen Ming's avatar in top Team Avatar Bar
  const chenAvatarTarget = page.locator('[data-drop-member="m-chen"]');
  await doingCol.locator('[data-task-id="task-4"]').dragTo(chenAvatarTarget);
  await expect(page.locator(".ff-undo-toast")).toContainText("已转派给 陈明");

  // Click team avatar to filter board, then reset to 全部
  await chenAvatarTarget.click();
  await expect(chenAvatarTarget).toHaveAttribute("aria-pressed", "true");
  await page.locator(".ff-team-avatar-bar").getByRole("button", { name: "全部", exact: true }).click();

  // Backlog floating tray: 1-click direct assign to teammate + move to 本周待办
  await page.getByLabel("打开待排期托盘").click();
  const tray = page.getByRole("dialog", { name: "待排期一键直派托盘" });
  await expect(tray).toBeVisible();
  const backlogItem = tray.locator('[data-backlog-task="task-8"]');
  await expect(backlogItem).toBeVisible();
  await backlogItem.getByLabel("指派给 苏禾 并移入本周").click();
  await expect(page.locator(".ff-undo-toast")).toContainText("已指派给 苏禾 并移入本周待办");
  await page.getByLabel("关闭待排期托盘").click();
  await expect(page.locator('.ff-board-column[data-column="week"] [data-task-id="task-8"]')).toBeVisible();

  // Drawerless inline quick comment directly on a card
  const card1 = page.locator('[data-task-id="task-1"]');
  await card1.hover();
  await card1.getByLabel(/简评/).click();
  await card1.getByLabel("输入原地简评").fill("接口已联调完成，准备验收");
  await card1.getByLabel("输入原地简评").press("Enter");
  await expect(card1.locator(".ff-comment-count-pill")).toBeVisible();

  // Switch between 按成员 and 本周 (7-day readable calendar replacing 14-day Gantt)
  await page.getByRole("tab", { name: "按成员" }).click();
  await expect(page.locator('[data-lane="member:me"]')).toBeVisible();
  await page.getByRole("tab", { name: "本周" }).click();
  await expect(page.locator(".ff-week-day-col")).toHaveCount(7);
  await page.getByRole("tab", { name: "平铺" }).click();

  // Open slim Task Inspector: team comments visible immediately, advanced scheduling folded by default
  await page.locator('[data-task-id="task-1"]').click();
  const inspector = page.getByLabel("任务详情抽屉");
  await expect(inspector).toBeVisible();
  await expect(inspector).toContainText("接口已联调完成，准备验收");
  const foldToggle = inspector.getByRole("button", { name: "更多排期与依赖属性" });
  await expect(foldToggle).toHaveAttribute("aria-expanded", "false");
  await foldToggle.click();
  await expect(foldToggle).toHaveAttribute("aria-expanded", "true");
  await expect(inspector.getByLabel("搜索前置依赖任务")).toBeVisible();
  await inspector.getByLabel("关闭详情").click();

  const audit = await runUnslopAudit(page);
  expect(audit.violations).toEqual([]);
  expect(audit.selectCount).toBe(0);
  expect(audit.dateInputCount).toBe(0);
  expect(audit.hasSparkle).toBe(false);
  expect(errors).toEqual([]);
});

test("v0.2.0 smart ledger: AI toggle default OFF, mandatory Staging Confirmation Card for colloquial text & receipt image, staging box isolation, and compact <=420px QuickBillModal", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 940, height: 640 });
  await page.goto("/");

  // 1. Verify AI toggle in Avatar settings is OFF by default and toggleable, plus theme switch works
  await page.getByLabel("账号与同步设置").click();
  const aiSwitch = page.getByRole("switch", { name: "AI 识图增强开关" });
  await expect(aiSwitch).toHaveAttribute("aria-checked", "false");
  await aiSwitch.click();
  await expect(aiSwitch).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "通义千问 Qwen-VL" })).toBeVisible();
  await aiSwitch.click();
  await expect(aiSwitch).toHaveAttribute("aria-checked", "false");

  // Theme switch inside Avatar popover
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByLabel("切换双主题").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByLabel("切换双主题").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByLabel("关闭同步面板").click();

  // 2. Colloquial bill capture MUST open Staging Confirmation Card (NEVER writes directly to formal Ledger!)
  const captureInput = page.getByLabel("全局自然语言捕获");
  await captureInput.fill("昨天跟王总吃饭花了四百二老张垫的算快流项目");
  await captureInput.press("Enter");

  const stagingDialog = page.getByRole("dialog", { name: "待确认记账预览卡" });
  await expect(stagingDialog).toBeVisible();
  await expect(stagingDialog.getByLabel("待确认金额")).toHaveValue("420");
  await expect(stagingDialog).toContainText("老张");
  await expect(stagingDialog).toContainText("本地极速");

  // Save to Staging Box -> verify it appears in Ledger staging banner without entering formal bills yet
  await stagingDialog.getByRole("button", { name: "暂存待确认" }).click();
  await expect(stagingDialog).toBeHidden();

  await page.locator(".ff-dock").getByRole("button", { name: "账本", exact: true }).click();
  // First screen of Ledger immediately displays bill rows & single-line summary bar!
  await expect(page.locator(".ff-ledger-summary-bar")).toBeVisible();
  await expect(page.locator(".ff-bill-row").first()).toBeVisible();

  const stagingBanner = page.getByRole("region", { name: "待确认账单暂存箱" });
  await expect(stagingBanner).toBeVisible();
  await expect(stagingBanner).toContainText("待确认草稿 1 笔");

  // Re-open from staging box, fix payer, and confirm entry into formal Ledger
  await stagingBanner.getByRole("button", { name: "核对并入账" }).click();
  await expect(stagingDialog).toBeVisible();
  await stagingDialog.getByRole("button", { name: /陈·陈明/ }).click();
  await stagingDialog.getByRole("button", { name: "确认入账" }).click();
  await expect(stagingDialog).toBeHidden();
  await expect(stagingBanner).toHaveCount(0);
  await expect(page.locator(".ff-bill-row", { hasText: "−¥420.00" }).first()).toBeVisible();

  // Undo confirmed bill via Ctrl+Z
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("status").first()).toContainText("已撤销");

  // 3. Attach a receipt PNG image (with AI OFF) -> opens Staging Confirmation Card with thumbnail & local-mode hint
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByLabel("贴图记账").click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: "wechat-pay.png",
    mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  await expect(stagingDialog).toBeVisible();
  await expect(stagingDialog.locator(".ff-staging-thumb-box img")).toBeVisible();
  await expect(stagingDialog).toContainText("本地极速模式");
  await stagingDialog.getByLabel("待确认金额").fill("128");
  await stagingDialog.getByLabel("待确认摘要").fill("微信支付晚餐凭证");
  await stagingDialog.getByRole("button", { name: "确认入账" }).click();
  await expect(stagingDialog).toBeHidden();
  await expect(page.locator(".ff-bill-row").first()).toContainText("微信支付晚餐凭证");
  await expect(page.locator(".ff-bill-row").first().locator(".ff-bill-receipt-thumb")).toBeVisible();

  // 4. Compact QuickBillModal strictly fits inside 940x640 viewport without clipping submit button!
  await page.getByLabel("记一笔").click();
  const qbDialog = page.getByRole("dialog", { name: "记一笔财务流水" });
  await expect(qbDialog).toBeVisible();
  const qbGeo = await qbDialog.evaluate(() => {
    const modal = document.querySelector(".ff-quick-bill-modal")?.getBoundingClientRect();
    const submit = document.querySelector('.ff-quick-bill-modal button[type="submit"]')?.getBoundingClientRect();
    return {
      modalHeight: modal ? Math.round(modal.height) : 0,
      submitBottom: submit ? Math.round(submit.bottom) : 0,
      viewportHeight: window.innerHeight,
    };
  });
  expect(qbGeo.modalHeight).toBeLessThanOrEqual(420);
  expect(qbGeo.submitBottom).toBeLessThanOrEqual(qbGeo.viewportHeight);
  await qbDialog.getByLabel("关闭记账弹窗").click();

  // 5. Switch to 报表 tab and verify Project P&L & CashflowChart
  await page.getByRole("tab", { name: "报表" }).click();
  await expect(page.getByLabel("项目盈亏与预算核算")).toBeVisible();
  await page.getByRole("tab", { name: "流水" }).click();

  const audit = await runUnslopAudit(page);
  expect(audit.violations).toEqual([]);
  expect(audit.selectCount).toBe(0);
  expect(audit.dateInputCount).toBe(0);
  expect(audit.hasSparkle).toBe(false);
  expect(errors).toEqual([]);
});

test("syncs task and staged-confirmed reimbursable bill across two browser clients via live Fastify API", async ({
  browser,
}) => {
  const [{ buildApp }, { InMemoryApiRepository }] = await Promise.all([
    import("../../server/api/src/app"),
    import("../../server/api/src/repository"),
  ]);
  const api = buildApp(new InMemoryApiRepository());
  const apiBaseUrl = await api.listen({ host: "127.0.0.1", port: 0 });

  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  try {
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    await pageA.goto("/");
    await pageB.goto("/");

    await expect(pageA.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "offline");
    await expect(pageB.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "offline");

    // Client A configures API URL, tests connection, and registers
    await pageA.getByLabel("账号与同步设置").click();
    await pageA.getByLabel("同步服务地址").fill(apiBaseUrl);
    await pageA.getByRole("button", { name: "测试连接" }).click();
    await expect(pageA.getByText("连接正常 · 同步服务在线")).toBeVisible();

    await pageA.getByLabel("邮箱").fill("alice-e2e@fastflow.dev");
    await pageA.getByLabel("密码").fill("safe-pass-123");
    await pageA.getByLabel("显示名称").fill("林致远");
    await pageA.getByRole("button", { name: "注册账号" }).click();
    await expect(pageA.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "synced");

    // Client B configures API URL and registers
    await pageB.getByLabel("账号与同步设置").click();
    await pageB.getByLabel("同步服务地址").fill(apiBaseUrl);
    await pageB.getByLabel("邮箱").fill("bob-e2e@fastflow.dev");
    await pageB.getByLabel("密码").fill("safe-pass-456");
    await pageB.getByLabel("显示名称").fill("周明远");
    await pageB.getByRole("button", { name: "注册账号" }).click();
    await expect(pageB.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "synced");

    // Client A invites Client B
    await pageA.getByLabel("邀请成员邮箱").fill("bob-e2e@fastflow.dev");
    await pageA.getByRole("button", { name: "共享" }).click();
    await expect(pageA.getByText("已将 bob-e2e@fastflow.dev 加入当前工作区")).toBeVisible();
    await pageA.getByLabel("关闭同步面板").click();

    // Client A creates a task and confirms a reimbursable bill via Staging Confirmation Card
    const captureA = pageA.getByLabel("全局自然语言捕获");
    await captureA.fill("双端同步验收看板任务 #快流核心");
    await captureA.press("Enter");
    await expect(pageA.getByText("双端同步验收看板任务", { exact: true }).first()).toBeVisible();

    await captureA.fill("客户差旅报销 368.5 #快流核心 报销");
    await captureA.press("Enter");
    const stagingA = pageA.getByRole("dialog", { name: "待确认记账预览卡" });
    await expect(stagingA).toBeVisible();
    await stagingA.getByRole("button", { name: "确认入账" }).click();
    await expect(stagingA).toBeHidden();
    await expect(pageA.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "synced");

    // Client B switches to shared workspace and sees both synced entities
    await pageB.reload();
    await pageB.getByLabel("账号与同步设置").click();
    await expect(pageB.locator(".ff-sync-ws-item")).toHaveCount(2);
    await pageB.locator(".ff-sync-ws-item", { hasText: "member" }).click();
    await expect(pageB.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "synced");
    await pageB.getByLabel("关闭同步面板").click();

    await pageB.getByRole("tab", { name: "全部" }).click();
    await expect(pageB.getByText("双端同步验收看板任务", { exact: true })).toHaveCount(1);

    await pageB.locator(".ff-dock").getByRole("button", { name: "账本", exact: true }).click();
    await expect(pageB.getByText("客户差旅报销").first()).toBeVisible();
    await expect(pageB.getByText("−¥368.50").first()).toBeVisible();
  } finally {
    await ctxA.close();
    await ctxB.close();
    await api.close();
  }
});

test("v0.3.0 Dev Console & Orchestration Studio: edit 6-stage prompts/models, decompose DAG, agent delivery -> reject with rule promotion -> approve unlock, and 0 Unslop violations in 940x640", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 940, height: 640 });
  await page.goto("/");

  // Navigate to Kanban (4 columns: 待领取 | 处理中 | 待复核 | 已完成)
  await page.locator(".ff-dock").getByRole("button", { name: "看板", exact: true }).click();
  await expect(page.locator('.ff-board-column[data-column="week"]')).toContainText("待领取");
  await expect(page.locator('.ff-board-column[data-column="doing"]')).toContainText("处理中");
  await expect(page.locator('.ff-board-column[data-column="review"]')).toContainText("待复核");

  // 1. Open Orchestration Studio modal in 940x640 -> check zero footer clipping & edit triage_decompose prompt + model
  await page.getByLabel("打开编排配置").click();
  const orchDialog = page.getByRole("dialog", { name: "编排配置工作台" });
  await expect(orchDialog).toBeVisible();

  const orchGeo = await orchDialog.evaluate(() => {
    const modal = document.querySelector(".ff-orch-modal")?.getBoundingClientRect();
    const saveBtn = document.querySelector(".ff-orch-modal .ff-modal-foot .ff-btn-primary")?.getBoundingClientRect();
    return {
      modalHeight: modal ? Math.round(modal.height) : 0,
      saveBottom: saveBtn ? Math.round(saveBtn.bottom) : 0,
      viewportHeight: window.innerHeight,
    };
  });
  expect(orchGeo.modalHeight).toBeLessThanOrEqual(orchGeo.viewportHeight - 20);
  expect(orchGeo.saveBottom).toBeLessThanOrEqual(orchGeo.viewportHeight);

  // Verify Unslop audit while Orchestration Studio modal is open
  const modalAudit = await runUnslopAudit(page);
  expect(modalAudit.violations).toEqual([]);
  expect(modalAudit.selectCount).toBe(0);

  // Edit triage_decompose model & system prompt, verify render preview, and save
  await orchDialog.getByLabel("环节模型 ID").fill("gpt-5.4");
  const promptArea = orchDialog.getByLabel("系统提示词模板");
  await promptArea.fill("【自定义拆单规则】项目={{project_name}} 规范={{project_rules}}");
  await orchDialog.getByRole("tab", { name: "渲染预览" }).click();
  await expect(orchDialog.getByLabel("提示词渲染预览结果")).toContainText("【自定义拆单规则】项目=快流核心");
  await orchDialog.getByRole("button", { name: "保存全部配置" }).click();
  await expect(orchDialog).toBeHidden();

  // Reopen Orchestration Studio to verify persistence
  await page.getByLabel("打开编排配置").click();
  await expect(orchDialog.getByLabel("环节模型 ID")).toHaveValue("gpt-5.4");
  await orchDialog.getByLabel("关闭编排配置").click();

  // 2. Open Smart Decomposition Preview modal, generate cross-layer DAG subtasks, and dispatch into 待领取
  await page.getByLabel("打开智能拆单").click();
  const decDialog = page.getByRole("dialog", { name: "智能拆单预览确认卡" });
  await expect(decDialog).toBeVisible();
  await decDialog
    .getByLabel("待拆解需求描述")
    .fill("新增审批中心：扩展领域模型与数据库迁移，实现服务端审批 API，开发前端审批抽屉界面");
  await decDialog.getByRole("button", { name: "生成拆单方案" }).click();
  expect(await decDialog.locator(".ff-decompose-card").count()).toBeGreaterThanOrEqual(4);
  await expect(decDialog).toContainText("依赖 #");
  await decDialog.getByRole("button", { name: /确认排入看板/ }).click();
  await expect(decDialog).toBeHidden();

  // Verify newly decomposed cards are in 待领取 (week)
  const firstDecomposedCard = page.locator('.ff-board-column[data-column="week"] .ff-board-card').first();
  await expect(firstDecomposedCard).toBeVisible();
  const cardTitle = (await firstDecomposedCard.locator(".ff-board-card-title").textContent())?.trim() ?? "";

  // 3. Move task to 处理中 -> send mid-flight human steer -> submit delivery receipt into 待复核
  await firstDecomposedCard.click();
  const inspector = page.getByLabel("任务详情抽屉");
  await expect(inspector).toBeVisible();
  await inspector.getByRole("button", { name: "处理中", exact: true }).click();
  await expect(inspector.getByLabel("执行脉搏与中途叮嘱")).toBeVisible();

  await inspector.getByLabel("发送中途叮嘱").fill("请确保弹窗底部按钮不裁切");
  await inspector.getByRole("button", { name: "叮嘱", exact: true }).click();
  await expect(inspector).toContainText("已发中途叮嘱：请确保弹窗底部按钮不裁切");

  await inspector.getByRole("button", { name: /人工提交交付单并送审/ }).click();
  await inspector.getByLabel("人工交付摘要").fill("已完成首轮实现并通过单测");
  await inspector.getByLabel("提交 Commit SHA").fill("a1b2c3d");
  await inspector.getByRole("button", { name: "提交待复核" }).click();
  await expect(inspector.getByLabel("交付反馈单")).toBeVisible();
  await expect(inspector).toContainText("门禁 Exit 0");

  // 4. Human rejects with "沉淀为该项目长期规范" checked -> verify rule is injected into rendered prompt preview!
  await inspector.getByRole("button", { name: "打回修改" }).click();
  await inspector.getByLabel("打回修改意见").fill("所有弹窗必须适配940x640视口不截断");
  await inspector.getByRole("button", { name: "确认打回" }).click();

  // Verify promoted rule immediately flows into Orchestration Studio's rendered prompt preview!
  await inspector.getByLabel("关闭详情").click();
  await page.getByLabel("打开编排配置").click();
  await orchDialog.getByRole("tab", { name: "渲染预览" }).click();
  await expect(orchDialog.getByLabel("提示词渲染预览结果")).toContainText("所有弹窗必须适配940x640视口不截断");
  await orchDialog.getByLabel("关闭编排配置").click();

  // 5. Re-deliver & human clicks "验收通过" -> moves card to 已完成
  const rejectedCard = page.locator(".ff-board-card", { hasText: cardTitle }).first();
  await expect(rejectedCard).toContainText("打回第1轮");
  await rejectedCard.click();
  await inspector.getByRole("button", { name: "待复核", exact: true }).click();
  await inspector.getByRole("button", { name: "验收通过" }).click();
  await expect(page.locator('.ff-board-column[data-column="done"]', { hasText: cardTitle })).toBeVisible();
  await inspector.getByLabel("关闭详情").click();

  const finalAudit = await runUnslopAudit(page);
  expect(finalAudit.violations).toEqual([]);
  expect(finalAudit.selectCount).toBe(0);
  expect(finalAudit.dateInputCount).toBe(0);
  expect(finalAudit.hasSparkle).toBe(false);
  expect(errors).toEqual([]);
});

test("v0.3.1 multi-round clarification drawer, mid-coding checkpoint, round-2 delivery delta highlight, MCP copy, and 0 Unslop violations in 940x640", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 940, height: 640 });
  await page.goto("/");

  // Seed a task in IndexedDB with Round 1 preflight clarification pending
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("fastflow", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction("tasks", "readwrite");
    tx.objectStore("tasks").put({
      id: "task-v031-e2e",
      title: "实现 MCP 直连桥与多轮问答楼层",
      projectId: "p-core",
      assigneeId: "ag-core",
      collaboratorIds: [],
      priority: "high",
      dueDate: "2026-12-20",
      column: "week",
      completed: false,
      executionState: "needs_decision",
      retryCount: 0,
      maxRetries: 3,
      createdAt: "2026-12-13T10:00:00.000Z",
      updatedAt: "2026-12-13T10:00:00.000Z",
      version: 2,
      deviceId: null,
      clarificationThread: [
        {
          id: "clr-r1",
          round: 1,
          phase: "preflight",
          actorId: "ag-core",
          actorName: "全栈Agent",
          question: "MCP 传输层是否同时兼容 Content-Length 与 NDJSON 两种分帧？",
          options: ["双分帧自动兼容", "仅 Content-Length"],
          recommendedIndex: 0,
          askedAt: "2026-12-13T10:01:00.000Z",
          humanAnswer: null,
        },
      ],
      pendingDecision: {
        id: "clr-r1",
        round: 1,
        phase: "preflight",
        kind: "clarification",
        question: "MCP 传输层是否同时兼容 Content-Length 与 NDJSON 两种分帧？",
        options: ["双分帧自动兼容", "仅 Content-Length"],
        recommendedIndex: 0,
        createdAt: "2026-12-13T10:01:00.000Z",
      },
    });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });

  await page.reload();
  await page.locator(".ff-dock").getByRole("button", { name: "看板", exact: true }).click();

  // Open task-v031-e2e -> Round 1: select quick option + add freeText supplementary reply
  await page.locator('[data-task-id="task-v031-e2e"]').click();
  const inspector = page.getByLabel("任务详情抽屉");
  await expect(inspector).toBeVisible();
  await expect(inspector).toContainText("第 1 轮提问");

  await inspector.getByRole("button", { name: /双分帧自动兼容/ }).click();
  await inspector.getByLabel("输入拍板答复").fill("并按客户端原始分帧格式回包");
  await inspector.getByRole("button", { name: "回复并唤醒续跑" }).click();
  await expect(inspector.getByLabel("待您拍板卡")).toHaveCount(0);

  // Simulate Agent entering mid-coding stage 2 and asking Round 2 with saved workBranch checkpoint
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("fastflow", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readTx = db.transaction("tasks", "readonly");
    const existing = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const getReq = readTx.objectStore("tasks").get("task-v031-e2e");
      getReq.onsuccess = () => resolve(getReq.result as Record<string, unknown>);
      getReq.onerror = () => reject(getReq.error);
    });
    const thread = (existing.clarificationThread as unknown[]) ?? [];
    const checkpoint = {
      workBranch: "feat/v031-e2e-cp",
      completedSummary: "已完成 MCP 双分帧解析与 6 个工具 Schema",
      progressStage: 2,
      savedAt: "2026-12-13T10:15:00.000Z",
    };
    const nextTask = {
      ...existing,
      executionState: "needs_decision",
      workBranch: "feat/v031-e2e-cp",
      latestCheckpoint: checkpoint,
      clarificationThread: [
        ...thread,
        {
          id: "clr-r2",
          round: 2,
          phase: "mid_coding",
          actorId: "ag-core",
          actorName: "全栈Agent",
          question: "默认本地回环地址是否固定使用 127.0.0.1:18787？",
          options: ["默认 18787 + 支持环境变量覆盖", "强制 18787"],
          recommendedIndex: 0,
          checkpoint,
          askedAt: "2026-12-13T10:15:00.000Z",
          humanAnswer: null,
        },
      ],
      pendingDecision: {
        id: "clr-r2",
        round: 2,
        phase: "mid_coding",
        kind: "clarification",
        question: "默认本地回环地址是否固定使用 127.0.0.1:18787？",
        options: ["默认 18787 + 支持环境变量覆盖", "强制 18787"],
        recommendedIndex: 0,
        checkpoint,
        createdAt: "2026-12-13T10:15:00.000Z",
      },
      version: Number(existing.version ?? 1) + 1,
    };
    const writeTx = db.transaction("tasks", "readwrite");
    writeTx.objectStore("tasks").put(nextTask);
    await new Promise<void>((resolve, reject) => {
      writeTx.oncomplete = () => resolve();
      writeTx.onerror = () => reject(writeTx.error);
    });
    db.close();
  });

  await page.reload();
  await page.locator(".ff-dock").getByRole("button", { name: "看板", exact: true }).click();
  await page.locator('[data-task-id="task-v031-e2e"]').click();

  // Verify Round 1 settled floor + Round 2 mid_coding header + saved checkpoint strip!
  await expect(inspector.getByLabel("前序问答楼层")).toContainText("双分帧自动兼容");
  await expect(inspector.getByLabel("前序问答楼层")).toContainText("并按客户端原始分帧格式回包");
  await expect(inspector).toContainText("第 2 轮提问 · 写码中途挂起");
  await expect(inspector.getByLabel("已暂存进度检查点")).toContainText("feat/v031-e2e-cp");

  // Unslop audit while 2-round clarification floor is visible in 940x640
  const decisionAudit = await runUnslopAudit(page);
  expect(decisionAudit.violations).toEqual([]);
  expect(decisionAudit.selectCount).toBe(0);

  // Reply Round 2 with pure freeText
  await inspector.getByLabel("输入拍板答复").fill("默认 18787，同时支持 FASTFLOW_API_URL 覆盖");
  await inspector.getByRole("button", { name: "回复并唤醒续跑" }).click();

  // Verify collapsible history toggle exists and is collapsed by default
  const historyToggle = inspector.getByRole("button", { name: /查看前序问答与历史交付记录/ });
  await expect(historyToggle).toHaveAttribute("aria-expanded", "false");

  // Move to 处理中 -> submit Round 1 delivery -> reject -> move to 处理中 -> submit Round 2 with changesSinceLastReject!
  await inspector.getByRole("button", { name: "处理中", exact: true }).click();
  await inspector.getByRole("button", { name: /人工提交交付单并送审/ }).click();
  await inspector.getByLabel("人工交付摘要").fill("第 1 版完成 MCP 桥接");
  await inspector.getByRole("button", { name: "提交待复核" }).click();
  await expect(inspector).toContainText("交付反馈单（第 1 版）");

  await inspector.getByRole("button", { name: "打回修改" }).click();
  await inspector.getByLabel("打回修改意见").fill("请补充 MCP 配置一键复制按钮");
  await inspector.getByRole("button", { name: "确认打回" }).click();

  await inspector.getByRole("button", { name: "处理中", exact: true }).click();
  await inspector.getByRole("button", { name: /人工提交交付单并送审/ }).click();
  await inspector.getByLabel("人工交付摘要").fill("第 2 版已完成增量改进与自测");
  await inspector.getByLabel("本轮增量修改说明").fill("新增 Agent 名册弹窗 MCP JSON 一键复制与双分帧回归测试");
  await inspector.getByRole("button", { name: "提交待复核" }).click();

  await expect(inspector).toContainText("交付反馈单（第 2 版）");
  await expect(inspector.getByLabel("本轮增量修改")).toContainText("新增 Agent 名册弹窗 MCP JSON 一键复制");

  // Expand collapsible history to verify both Q&A rounds & 2 delivery versions are traceable
  await historyToggle.click();
  await expect(historyToggle).toHaveAttribute("aria-expanded", "true");
  await expect(inspector.getByLabel("前序问答与历史交付记录")).toContainText("第 1 版交付");
  await expect(inspector.getByLabel("前序问答与历史交付记录")).toContainText("第 2 版交付");
  await inspector.getByLabel("关闭详情").click();

  // Verify Orchestration Studio exposes {{clarification_history}} and {{rejection_history}} chips & preview
  await page.getByLabel("打开编排配置").click();
  const orchDialog = page.getByRole("dialog", { name: "编排配置工作台" });
  await expect(orchDialog.getByRole("button", { name: "{{clarification_history}}" })).toBeVisible();
  await expect(orchDialog.getByRole("button", { name: "{{rejection_history}}" })).toBeVisible();
  await orchDialog.getByRole("tab", { name: "渲染预览" }).click();
  await expect(orchDialog.getByLabel("提示词渲染预览结果")).toContainText("feat/v031-thread");
  await orchDialog.getByLabel("关闭编排配置").click();

  // Open Agent Roster Modal -> verify MCP config JSON + 1-click copy buttons + 0 Unslop violations
  await page.getByLabel("账号与同步设置").click();
  await page.locator(".ff-pref-row", { hasText: "Agent 名册与接入" }).getByRole("button").click();
  const rosterDialog = page.getByRole("dialog", { name: "Agent 接入与名册管理" });
  await expect(rosterDialog).toBeVisible();
  await expect(rosterDialog.getByLabel("MCP 配置 JSON")).toContainText("scripts/fastflow-mcp.mjs");
  await expect(rosterDialog.getByLabel("MCP 配置 JSON")).toContainText("FASTFLOW_AGENT_TOKEN");

  await rosterDialog.getByRole("button", { name: "复制 MCP 配置 JSON" }).click();
  await expect(rosterDialog).toContainText("已复制 MCP 配置");
  await rosterDialog.getByRole("button", { name: "复制 CLI 命令" }).click();
  await expect(rosterDialog).toContainText("已复制 CLI");

  const rosterAudit = await runUnslopAudit(page);
  expect(rosterAudit.violations).toEqual([]);
  expect(rosterAudit.selectCount).toBe(0);
  expect(rosterAudit.dateInputCount).toBe(0);
  expect(rosterAudit.hasSparkle).toBe(false);

  await rosterDialog.getByLabel("关闭 Agent 名册").click();
  expect(errors).toEqual([]);
});
