import { expect, test } from "@playwright/test";

test("creates, completes, and views a task in kanban", async ({ page }) => {
  await page.goto("/");
  const captureInput = page.getByLabel("全局自然语言捕获");
  await captureInput.fill("E2E task");
  await captureInput.press("Enter");

  await expect(page.getByText("E2E task", { exact: true })).toBeVisible();
  await page.getByLabel("完成 E2E task").click();

  await page.getByRole("button", { name: "看板", exact: true }).click();
  await expect(page.getByRole("heading", { name: "已完成" })).toBeVisible();
  await expect(page.locator('[data-column="done"]').getByText("E2E task", { exact: true })).toBeVisible();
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

  await page.getByRole("button", { name: "账本", exact: true }).click();
  await expect(page.getByText("午饭", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("−¥48.50").first()).toBeVisible();
});

test("supports dual-host, dual-theme, desktop hide/summon, kanban drag-and-drop, and ledger reimbursement flow", async ({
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

  // Kanban drag-and-drop card across columns
  await page.getByRole("button", { name: "看板", exact: true }).click();
  const sourceCard = page.locator('[data-task-id="task-4"]');
  const targetColumn = page.locator('[data-column="doing"]');
  await sourceCard.dragTo(targetColumn);
  await expect(targetColumn.locator('[data-task-id="task-4"]')).toBeVisible();

  // Ledger 3-scope switch and reimbursement status advancement
  await page.getByRole("button", { name: "账本", exact: true }).click();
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
  await page.getByRole("button", { name: "闪念", exact: true }).click();
  const convertButtons = page.getByRole("button", { name: "转为待办" });
  await convertButtons.last().click();
  await expect(page.getByRole("status")).toContainText("闪念已流转为待办");

  // 940x640 viewport chrome budget check (>= 80% real content area)
  await page.setViewportSize({ width: 940, height: 640 });
  await page.getByRole("button", { name: "待办", exact: true }).click();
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

test("follows OS prefers-color-scheme: dark by default and validates native dock & panel craft geometry", async ({
  browser,
}) => {
  // 1. OS Dark Mode -> both Dock (92x460) and Panel (940x640) default to Warm Graphite (dark)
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
    const rect = document.querySelector(".ff-dock")?.getBoundingClientRect();
    return {
      htmlBg,
      bodyBg,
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
  await dockContext.close();

  // 2. Native Panel (940x640) under Dark OS: 8 resize handles, in-app date picker (no native date input), 36px ledger subbar
  const panelContext = await browser.newContext({
    viewport: { width: 940, height: 640 },
    colorScheme: "dark",
  });
  const panelPage = await panelContext.newPage();
  await panelPage.goto("/?window=panel");
  await expect(panelPage.locator("html")).toHaveAttribute("data-window", "panel");
  await expect(panelPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(panelPage.locator(".ff-resize-handle")).toHaveCount(8);

  // Open task inspector & test in-app DatePickerPopover (zero native <input type="date">)
  await panelPage.locator(".ff-task-row").first().click();
  await expect(panelPage.locator('input[type="date"]')).toHaveCount(0);
  await panelPage.getByLabel("截止日期", { exact: true }).click();
  await expect(panelPage.getByRole("dialog", { name: "选择截止日期" })).toBeVisible();
  await panelPage.getByRole("button", { name: "明天" }).click();
  await expect(panelPage.getByRole("dialog", { name: "选择截止日期" })).toBeHidden();
  await panelPage.keyboard.press("Escape");

  // Switch to Ledger via Ctrl+K and verify single-line 36px subbar even on 项目账
  await panelPage.keyboard.press("Control+k");
  await panelPage.getByText("前往三层财务账本").click();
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
