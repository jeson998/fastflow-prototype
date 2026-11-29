import { expect, test } from "@playwright/test";

test("creates, completes, and views a task in kanban", async ({ page }) => {
  await page.goto("/");
  const captureInput = page.getByLabel("全局自然语言捕获");
  await captureInput.fill("E2E task");
  await captureInput.press("Enter");

  await expect(page.getByText("E2E task", { exact: true })).toBeVisible();
  await page.getByLabel("完成 E2E task").click();

  await page.locator(".ff-topbar-nav").getByRole("button", { name: "看板", exact: true }).click();
  await expect(page.getByRole("heading", { name: "已完成" })).toBeVisible();
  await expect(page.locator('[data-column="done"]').getByText("E2E task", { exact: true }).first()).toBeVisible();
});

test("parses month-number task without misclassifying as bill and captures real bill accurately", async ({ page }) => {
  await page.goto("/");
  const captureInput = page.getByLabel("全局自然语言捕获");

  await captureInput.fill("整理 11 月差旅报销凭证并同步财务 #行政");
  await expect(page.getByRole("region", { name: "捕获解析预览" })).toBeVisible();
  await captureInput.press("Enter");
  await expect(page.getByText("整理 11 月差旅报销凭证并同步财务")).toBeVisible();

  await captureInput.fill("午饭 48.5 #团建");
  await expect(page.getByRole("region", { name: "捕获解析预览" })).toContainText("−¥48.50");
  await captureInput.press("Enter");

  await page.locator(".ff-topbar-nav").getByRole("button", { name: "账本", exact: true }).click();
  await expect(page.getByText("午饭", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("−¥48.50").first()).toBeVisible();
});

test("supports dual-host, dual-theme, desktop hide/summon, kanban swimlanes drag-and-drop, and ledger reimbursement flow", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  // Dual theme switch: Warm Paper -> Warm Graphite -> Warm Paper
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByLabel("切换双主题").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByLabel("切换双主题").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // Desktop floating panel hide & re-summon
  await expect(page.locator(".ff-stage")).toHaveAttribute("data-host", "desktop-panel");
  await page.getByLabel("收起面板").click();
  await expect(page.locator(".ff-stage")).toHaveAttribute("data-panel-open", "false");
  await page.getByRole("button", { name: /随呼快流/ }).click();
  await expect(page.locator(".ff-stage")).toHaveAttribute("data-panel-open", "true");

  // Dual host switch: desktop-panel -> web -> desktop-panel
  await page.getByLabel("切换宿主形态").click();
  await expect(page.locator(".ff-stage")).toHaveAttribute("data-host", "web");
  await page.getByLabel("切换宿主形态").click();
  await expect(page.locator(".ff-stage")).toHaveAttribute("data-host", "desktop-panel");

  // Kanban opens via prominent topbar tab in Project Swimlanes by default
  await page.locator(".ff-topbar-nav").getByRole("button", { name: "看板", exact: true }).click();
  await expect(page.getByRole("tab", { name: "项目泳道" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-lane="proj:p-core"]')).toBeVisible();
  await expect(page.locator('[data-lane="proj:p-brand"]')).toBeVisible();
  await expect(page.locator('[data-lane="proj:p-core"]')).toContainText("本月支出");

  // Cross-column AND cross-lane drag-and-drop: move task-4 (brand/week) -> core/doing
  const sourceCard = page.locator('[data-task-id="task-4"]');
  const targetCell = page.locator('[data-lane-cell="proj:p-core:doing"]');
  await sourceCard.dragTo(targetCell);
  await expect(targetCell.locator('[data-task-id="task-4"]')).toBeVisible();

  // Switch between Member Swimlanes, Priority Swimlanes, and Flat Columns
  await page.getByRole("tab", { name: "成员泳道" }).click();
  await expect(page.locator('[data-lane="member:me"]')).toBeVisible();
  await page.getByRole("tab", { name: "优先级泳道" }).click();
  await expect(page.locator('[data-lane="prio:high"]')).toBeVisible();
  await page.getByRole("tab", { name: "平铺列" }).click();
  await expect(page.locator('.ff-board-column[data-column="doing"]')).toBeVisible();

  // Ledger 3-scope switch and reimbursement status advancement
  await page.locator(".ff-topbar-nav").getByRole("button", { name: "账本", exact: true }).click();
  await expect(page.getByText("待报销与审批队列")).toBeVisible();
  await page.getByRole("tab", { name: "个人账" }).click();
  await expect(page.getByText("个人账 · 林致远")).toBeVisible();
  await page.getByRole("tab", { name: "项目账" }).click();
  await expect(page.getByText("项目账 · 快流核心")).toBeVisible();
  await page.getByRole("tab", { name: "团队公账" }).click();

  const approveBtn = page.getByRole("button", { name: "审批通过" }).first();
  await expect(approveBtn).toBeVisible();
  await approveBtn.click();
  await expect(page.getByRole("button", { name: "确认打款" }).first()).toBeVisible();

  // Notes conversion with clickable provenance link
  await page.locator(".ff-topbar-nav").getByRole("button", { name: "闪念", exact: true }).click();
  const convertButtons = page.getByRole("button", { name: "转为待办" });
  await convertButtons.last().click();
  await expect(page.getByRole("status")).toContainText("闪念已流转为待办");

  // 940x640 viewport chrome budget check (>= 80% real content area)
  await page.setViewportSize({ width: 940, height: 640 });
  await page.locator(".ff-topbar-nav").getByRole("button", { name: "待办", exact: true }).click();
  const metrics = await page.evaluate(() => {
    const panel = document.querySelector(".ff-work-panel")?.getBoundingClientRect();
    const scroll = document.querySelector(".ff-view-scroll")?.getBoundingClientRect();
    return {
      panelHeight: panel?.height ?? 0,
      contentHeight: scroll?.height ?? 0,
      ratio: panel && scroll ? scroll.height / panel.height : 0,
    };
  });
  expect(metrics.panelHeight).toBeGreaterThanOrEqual(630);
  expect(metrics.ratio).toBeGreaterThanOrEqual(0.8);

  // Unslop redline DOM audit
  const audit = await page.evaluate(() => {
    const violations: string[] = [];
    const elements = document.querySelectorAll<HTMLElement>("body *");
    for (const el of elements) {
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
      if (hasDirectText && el.tagName !== "KBD") {
        const size = parseFloat(style.fontSize);
        if (size < 12) {
          violations.push(`tiny-font:${size}:${el.tagName}:${el.textContent?.trim().slice(0, 16)}`);
        }
      }
    }
    const selectCount = document.querySelectorAll("select").length;
    const hasSparkle = (document.body.textContent ?? "").includes("✦");
    return { violations, selectCount, hasSparkle };
  });

  expect(audit.violations).toEqual([]);
  expect(audit.selectCount).toBe(0);
  expect(audit.hasSparkle).toBe(false);
  expect(errors).toEqual([]);
});

test("follows OS prefers-color-scheme: dark by default and validates 90-degree native geometry & swimlanes", async ({
  browser,
}) => {
  // 1. OS Dark Mode -> Dock (92x460) defaults to Warm Graphite (dark) with unclipped margins & crisp corners
  const dockContext = await browser.newContext({
    viewport: { width: 92, height: 460 },
    colorScheme: "dark",
  });
  const dockPage = await dockContext.newPage();
  await dockPage.goto("/?window=dock");
  await expect(dockPage.locator("html")).toHaveAttribute("data-window", "dock");
  await expect(dockPage.locator("html")).toHaveAttribute("data-theme", "dark");
  const dockGeo = await dockPage.evaluate(() => {
    const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const dockEl = document.querySelector(".ff-dock");
    const rect = dockEl?.getBoundingClientRect();
    const radius = dockEl ? getComputedStyle(dockEl).borderRadius : "";
    return {
      htmlBg,
      bodyBg,
      radius,
      leftMargin: rect ? Math.round(rect.left) : 0,
      rightMargin: rect ? Math.round(window.innerWidth - rect.right) : 0,
      dockWidth: rect ? Math.round(rect.width) : 0,
    };
  });
  expect(dockGeo.htmlBg).toBe("rgba(0, 0, 0, 0)");
  expect(dockGeo.bodyBg).toBe("rgba(0, 0, 0, 0)");
  expect(dockGeo.dockWidth).toBe(52);
  expect(dockGeo.leftMargin).toBeGreaterThanOrEqual(20);
  expect(dockGeo.rightMargin).toBeGreaterThanOrEqual(20);
  expect(dockGeo.radius).toBe("4px");
  await dockContext.close();

  // 2. Native Panel (940x640) under Dark OS: 0px outer border-radius, 8 resize handles, prominent Kanban tab + swimlanes, 36px ledger subbar
  const panelContext = await browser.newContext({
    viewport: { width: 940, height: 640 },
    colorScheme: "dark",
  });
  const panelPage = await panelContext.newPage();
  await panelPage.goto("/?window=panel");
  await expect(panelPage.locator("html")).toHaveAttribute("data-window", "panel");
  await expect(panelPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(panelPage.locator(".ff-resize-handle")).toHaveCount(8);

  const panelRadius = await panelPage.locator(".ff-work-panel").evaluate((el) => getComputedStyle(el).borderRadius);
  expect(panelRadius).toBe("0px");

  // Open Kanban directly from prominent TopBar tab and verify default Project Swimlanes
  await panelPage.locator(".ff-topbar-nav").getByRole("button", { name: "看板", exact: true }).click();
  await expect(panelPage.getByRole("tab", { name: "项目泳道" })).toHaveAttribute("aria-selected", "true");
  await expect(panelPage.locator('[data-lane="proj:p-core"]')).toBeVisible();

  // Switch back to Tasks & test in-app DatePickerPopover
  await panelPage.locator(".ff-topbar-nav").getByRole("button", { name: "待办", exact: true }).click();
  await panelPage.locator(".ff-task-row").first().click();
  await expect(panelPage.locator('input[type="date"]')).toHaveCount(0);
  await panelPage.getByLabel("截止日期", { exact: true }).click();
  await expect(panelPage.getByRole("dialog", { name: "选择截止日期" })).toBeVisible();
  await panelPage.getByRole("button", { name: "明天" }).click();
  await expect(panelPage.getByRole("dialog", { name: "选择截止日期" })).toBeHidden();
  await panelPage.keyboard.press("Escape");

  // Switch to Ledger via TopBar tab and verify single-line 36px subbar even on 项目账
  await panelPage.locator(".ff-topbar-nav").getByRole("button", { name: "账本", exact: true }).click();
  const teamSubbarH = await panelPage
    .locator(".ff-ledger-subbar")
    .evaluate((el) => Math.round(el.getBoundingClientRect().height));
  expect(teamSubbarH).toBe(36);
  await panelPage.getByRole("tab", { name: "项目账" }).click();
  const projectSubbarH = await panelPage
    .locator(".ff-ledger-subbar")
    .evaluate((el) => Math.round(el.getBoundingClientRect().height));
  expect(projectSubbarH).toBe(36);
  await panelPage.getByLabel("切换账本项目").click();
  await expect(panelPage.getByRole("menu", { name: "选择账本项目" })).toBeVisible();
  await panelContext.close();
});

test("syncs task and reimbursable bill across two browser clients via live Fastify API", async ({ browser }) => {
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

    // Both clients start offline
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

    // Client A invites Client B to its workspace
    await pageA.getByLabel("邀请成员邮箱").fill("bob-e2e@fastflow.dev");
    await pageA.getByRole("button", { name: "共享" }).click();
    await expect(pageA.getByText("已将 bob-e2e@fastflow.dev 加入当前工作区")).toBeVisible();
    await pageA.getByLabel("关闭同步面板").click();

    // Client A creates a task with project and a reimbursable bill
    const captureA = pageA.getByLabel("全局自然语言捕获");
    await captureA.fill("双端同步验收看板任务 #快流核心");
    await captureA.press("Enter");
    await expect(pageA.getByText("双端同步验收看板任务", { exact: true }).first()).toBeVisible();

    await captureA.fill("客户差旅报销 368.5 #快流核心 报销");
    await captureA.press("Enter");
    await expect(pageA.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "synced");

    // Client B reloads workspaces by re-opening sync or clicking sync, switches to shared workspace, and pulls
    await pageB.reload();
    await pageB.getByLabel("账号与同步设置").click();
    const wsButtons = pageB.locator(".ff-sync-ws-item");
    await expect(wsButtons).toHaveCount(2);
    // Switch to the invited member workspace (role === member)
    await pageB.locator(".ff-sync-ws-item", { hasText: "member" }).click();
    await expect(pageB.locator(".ff-avatar-circle")).toHaveAttribute("data-sync", "synced");
    await pageB.getByLabel("关闭同步面板").click();

    // Client B sees the exact synced task and reimbursable bill
    await pageB.getByRole("tab", { name: "全部" }).click();
    await expect(pageB.getByText("双端同步验收看板任务", { exact: true })).toHaveCount(1);

    await pageB.locator(".ff-topbar-nav").getByRole("button", { name: "账本", exact: true }).click();
    await expect(pageB.getByText("客户差旅报销").first()).toBeVisible();
    await expect(pageB.getByText("−¥368.50").first()).toBeVisible();

    // Second sync on Client B is idempotent with zero duplicates
    await pageB.getByLabel("账号与同步设置").click();
    await pageB.getByRole("button", { name: "立即同步" }).click();
    await expect(pageB.getByRole("dialog", { name: "云同步与数据管理" }).getByText("上传 0 / 下载 0")).toBeVisible();
    await pageB.getByLabel("关闭同步面板").click();

    await pageB.locator(".ff-topbar-nav").getByRole("button", { name: "待办", exact: true }).click();
    await pageB.getByRole("tab", { name: "全部" }).click();
    await expect(pageB.getByText("双端同步验收看板任务", { exact: true })).toHaveCount(1);
  } finally {
    await ctxA.close();
    await ctxB.close();
    await api.close();
  }
});
