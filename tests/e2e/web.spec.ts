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

test("Phase 2 orchestration: schedule timeline, workload, batch ops + Ctrl+Z undo, templates, WIP, and inspector cycle guard", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  // 1. Verify 5 TopBar tabs including 排期
  const topNav = page.locator(".ff-topbar-nav");
  await expect(topNav.getByRole("button", { name: "待办", exact: true })).toBeVisible();
  await expect(topNav.getByRole("button", { name: "看板", exact: true })).toBeVisible();
  await expect(topNav.getByRole("button", { name: "排期", exact: true })).toBeVisible();
  await expect(topNav.getByRole("button", { name: "闪念", exact: true })).toBeVisible();
  await expect(topNav.getByRole("button", { name: "账本", exact: true })).toBeVisible();

  // 2. Semicolon multi-clause natural language capture with estimate, range, milestone
  const captureInput = page.getByLabel("全局自然语言捕获");
  await captureInput.fill("撰写接口文档 ~1.5h 12-01~12-03 #快流核心；里程碑：灰度上线验收 ~2h #快流核心 #里程碑");
  await expect(page.getByRole("region", { name: "捕获解析预览" })).toContainText("批量拆分为 2 条记录");
  await captureInput.press("Enter");
  await page.getByRole("tab", { name: "全部" }).click();
  await expect(page.getByText("撰写接口文档", { exact: true })).toBeVisible();
  await expect(page.getByText("灰度上线验收", { exact: true })).toBeVisible();

  // 3. Tasks smart sort + multi-select batch orchestration + Ctrl+Z Undo
  await page.getByLabel("任务排序方式").click();
  await page.getByRole("menuitemradio", { name: "按工时" }).click();
  await expect(page.getByLabel("任务排序方式")).toContainText("按工时");

  await page.getByLabel("选择任务 撰写接口文档").click();
  await page.getByLabel("选择任务 灰度上线验收").click();
  const batchBar = page.getByRole("region", { name: "批量编排工具条" });
  await expect(batchBar).toBeVisible();
  await expect(batchBar).toContainText("已选 2 项");

  await batchBar.getByRole("button", { name: "删除" }).click();
  await expect(page.getByText("撰写接口文档", { exact: true })).toHaveCount(0);
  await expect(page.getByText("灰度上线验收", { exact: true })).toHaveCount(0);

  // Undo batch deletion via Ctrl+Z
  await page.keyboard.press("Control+z");
  await expect(page.getByText("撰写接口文档", { exact: true })).toBeVisible();
  await expect(page.getByText("灰度上线验收", { exact: true })).toBeVisible();

  // 4. Recurring task completion auto-generates next occurrence, undoable with Ctrl+Z
  await expect(page.getByText("核对 11 月差旅与云资源报销凭证", { exact: true })).toHaveCount(1);
  await page.getByLabel("完成 核对 11 月差旅与云资源报销凭证").click();
  await expect(page.getByText("核对 11 月差旅与云资源报销凭证", { exact: true })).toHaveCount(2);
  await page.keyboard.press("Control+z");
  await expect(page.getByText("核对 11 月差旅与云资源报销凭证", { exact: true })).toHaveCount(1);

  // 5. Inspector: dual date pickers, cycle guard, downstream tasks, recurrence, comments, save as template
  await page.locator('[data-task-row="task-1"]').click();
  const inspector = page.getByLabel("任务详情抽屉");
  await expect(inspector).toBeVisible();
  await expect(inspector.locator('input[type="date"]')).toHaveCount(0);

  // Downstream blocked task is shown (task-3 depends on task-1)
  await expect(inspector).toContainText("被此任务阻塞的下游任务");
  await expect(inspector).toContainText("核对 11 月差旅与云资源报销凭证");

  // Cycle detection: attempting to make task-1 depend on task-3 must be blocked
  await inspector.getByLabel("搜索前置依赖任务").fill("核对 11 月");
  await inspector.getByRole("button", { name: /\+ 核对 11 月/ }).click();
  await expect(inspector.getByRole("alert")).toContainText("循环依赖");

  // Edit start date with in-app DatePickerPopover
  await inspector.getByLabel("开始日期", { exact: true }).click();
  await expect(page.getByRole("dialog", { name: "选择开始日期" })).toBeVisible();
  await page.getByRole("button", { name: "今天" }).click();

  // Set weekly recurrence & post a comment
  await inspector.getByRole("button", { name: "每周", exact: true }).click();
  await inspector.getByLabel("输入任务评论").fill("Phase 2 依赖防环与评论流验收通过");
  await inspector.getByLabel("发送评论").click();
  await expect(inspector).toContainText("Phase 2 依赖防环与评论流验收通过");

  // Save current task as custom template
  await inspector.getByLabel("存为模板").click();
  await inspector.getByLabel("关闭详情").click();

  // 6. Templates Library: verify 3 built-ins + custom template, instantiate with dependency chain, then undo
  await page.getByRole("button", { name: "模板库" }).click();
  const tplDialog = page.getByRole("dialog", { name: "任务编排模板库" });
  await expect(tplDialog).toBeVisible();
  await expect(tplDialog).toContainText("版本发布编排包");
  await expect(tplDialog).toContainText("新客户项目启动包");
  await expect(tplDialog).toContainText("月度财务结账与报销核销");
  await expect(tplDialog).toContainText("完成三层财务账本报销状态流转联调");

  await tplDialog.locator('[data-template-id="tpl-release-pack"]').getByRole("button", { name: "一键实例化" }).click();
  await expect(page.getByText("正式版本发布与里程碑验收", { exact: true })).toBeVisible();
  await page.getByText("正式版本发布与里程碑验收", { exact: true }).click();
  await expect(page.getByLabel("任务详情抽屉")).toContainText("更新发布说明与视觉变更文档");
  await expect(page.getByLabel("任务详情抽屉")).toContainText("灰度环境安装冒烟与回滚演练");
  await page.getByLabel("关闭详情").click();

  // Undo template instantiation atomically
  await page.keyboard.press("Control+z");
  await expect(page.getByText("正式版本发布与里程碑验收", { exact: true })).toHaveCount(0);

  // 7. Kanban WIP limits & over-limit warning
  await topNav.getByRole("button", { name: "看板", exact: true }).click();
  const doingWipBtn = page.getByLabel("调整 进行中 WIP 上限");
  await expect(doingWipBtn).toContainText("2/4");
  await doingWipBtn.click();
  const decWip = page.getByLabel("减少进行中WIP上限");
  await decWip.click();
  await decWip.click();
  await decWip.click();
  await expect(doingWipBtn).toContainText("超限 2/1");
  await page.getByRole("button", { name: "完成", exact: true }).click();

  // 8. Schedule View: 36px subbar, wide mode, Project & Member Workload grouping, reschedule + unscheduled drawer
  await topNav.getByRole("button", { name: "排期", exact: true }).click();
  await expect(page.locator(".ff-shell-frame")).toHaveClass(/is-board-wide/);
  const schedSubbarH = await page
    .locator(".ff-schedule-subbar")
    .evaluate((el) => Math.round(el.getBoundingClientRect().height));
  expect(schedSubbarH).toBe(36);
  await expect(page.locator('[data-schedule-group="proj:p-core"]')).toBeVisible();

  // Nudge task-4 forward by 1 day and undo via toast button
  const task4Bar = page.locator('[data-schedule-task="task-4"]');
  await expect(task4Bar).toBeVisible();
  await task4Bar.getByLabel(/后移1天/).click();
  await expect(page.locator(".ff-undo-toast")).toBeVisible();
  await page.locator(".ff-undo-toast-btn").click();

  // Expand unscheduled drawer and schedule task-8 to today
  await page.getByLabel("展开未排期任务").click();
  const unscheduledCard = page.locator('[data-unscheduled-task="task-8"]');
  await expect(unscheduledCard).toBeVisible();
  await unscheduledCard.getByRole("button", { name: "排入今天" }).click();
  await expect(page.locator('[data-schedule-task="task-8"]')).toBeVisible();

  // Switch to Member Workload view and verify h / 40h indicators
  await page.getByRole("tab", { name: "按成员负载" }).click();
  await expect(page.locator('[data-schedule-group="member:me"]')).toContainText("/ 40h");
  await expect(page.locator('[data-schedule-group="member:m-chen"]')).toContainText("/ 40h");

  // Unslop redline audit on Schedule view
  const audit = await page.evaluate(() => {
    const violations: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const weight = Number(style.fontWeight);
      if (Number.isFinite(weight) && weight >= 700) violations.push(`heavy-weight:${weight}:${el.className}`);
      if (style.backdropFilter && style.backdropFilter !== "none")
        violations.push(`backdrop-blur:${style.backdropFilter}:${el.className}`);
      if (style.backgroundImage && /gradient/i.test(style.backgroundImage))
        violations.push(`gradient:${style.backgroundImage}:${el.className}`);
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
    };
  });

  expect(audit.violations).toEqual([]);
  expect(audit.selectCount).toBe(0);
  expect(audit.dateInputCount).toBe(0);
  expect(errors).toEqual([]);
});

test("Phase 3 small-team finance: 3-scope P&L, quick bill & NL capture, Inspector edit, member payout settlement + Ctrl+Z, RBAC, budgets, and CSV export", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  // 1. Navigate to Ledger and check 36px single-line subbar + quarter switch + flow filters
  await page.locator(".ff-topbar-nav").getByRole("button", { name: "账本", exact: true }).click();
  const subbarH = await page
    .locator(".ff-ledger-subbar")
    .evaluate((el) => Math.round(el.getBoundingClientRect().height));
  expect(subbarH).toBe(36);

  // Quarter mode switches chart & period label cleanly
  await page.getByRole("tab", { name: "按季" }).click();
  await expect(page.locator(".ff-month-label")).toContainText("2026年 Q4");
  await page.getByRole("tab", { name: "按月" }).click();
  await expect(page.locator(".ff-month-label")).toContainText("2026年11月");

  // Internal transfer filter shows transfer entry while KPI excludes transfer from net balance
  await page.getByRole("button", { name: "转账", exact: true }).click();
  await expect(page.getByText("对公账户向团队支付宝备用金划转")).toBeVisible();
  await page.getByRole("button", { name: "全部", exact: true }).click();

  // 2. Project P&L table: click row filters to 项目账, click jump icon jumps to Kanban project lane
  const pnlCard = page.getByLabel("项目盈亏与预算核算");
  await expect(pnlCard).toBeVisible();
  await expect(pnlCard.locator('[data-pnl-project="p-core"]')).toBeVisible();
  await pnlCard.locator('[data-pnl-project="p-brand"]').click();
  await expect(page.getByText("项目账 · 品牌官网")).toBeVisible();
  await pnlCard.getByLabel("跳转到 快流核心 看板").click();
  await expect(page.locator('[data-lane="proj:p-core"]')).toBeVisible();

  // Return to Ledger -> 团队公账
  await page.locator(".ff-topbar-nav").getByRole("button", { name: "账本", exact: true }).click();
  await page.getByRole("tab", { name: "团队公账" }).click();

  // 3. Natural language reimbursement capture with invoice number & account
  const captureInput = page.getByLabel("全局自然语言捕获");
  await captureInput.fill("垫付 客户现场差旅酒店 420 #快流核心 @陈明 发票#FP20261128");
  await expect(page.getByRole("region", { name: "捕获解析预览" })).toContainText("−¥420.00");
  await expect(page.getByRole("region", { name: "捕获解析预览" })).toContainText("报销");
  await expect(page.getByRole("region", { name: "捕获解析预览" })).toContainText("#FP20261128");
  await captureInput.press("Enter");
  await expect(page.getByText("客户现场差旅酒店").first()).toBeVisible();

  // 4. Quick Bill Modal ("记一笔") submit + Ctrl+Z undo
  await page.getByLabel("记一笔").click();
  const qbDialog = page.getByRole("dialog", { name: "记一笔财务流水" });
  await expect(qbDialog).toBeVisible();
  await expect(qbDialog.locator('input[type="date"]')).toHaveCount(0);
  await qbDialog.getByLabel("流水金额").fill("260");
  await qbDialog.getByLabel("流水摘要").fill("办公打印机碳粉采购");
  await qbDialog.getByLabel("发票号").fill("FP-OFFICE-09");
  await qbDialog.getByRole("button", { name: "确认记账" }).click();
  await expect(page.getByText("办公打印机碳粉采购", { exact: true })).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(page.getByText("办公打印机碳粉采购", { exact: true })).toHaveCount(0);

  // 5. ContextInspector bill editing: invoice number, payment account, in-app DatePickerPopover
  await page.locator('[data-bill-row="bill-11-1"]').click();
  const billInspector = page.getByLabel("账单与报销核验抽屉");
  await expect(billInspector).toBeVisible();
  await expect(billInspector.locator('input[type="date"]')).toHaveCount(0);
  await billInspector.getByLabel("编辑发票号").fill("ECS-20261128-UPDATED");
  await billInspector.getByRole("button", { name: "对公账户", exact: true }).click();
  await billInspector.getByLabel("账单记账日期", { exact: true }).click();
  await expect(page.getByRole("dialog", { name: "选择账单记账日期" })).toBeVisible();
  await page.getByRole("button", { name: "今天", exact: true }).click();
  await expect(page.locator('[data-bill-row="bill-11-1"]')).toContainText("ECS-20261128-UPDATED");
  await billInspector.getByLabel("关闭详情").click();

  // 6. Reimbursement workflow: approve -> switch to 按成员汇总 -> settle member payouts -> Ctrl+Z undo
  const queueItem = page.locator('[data-queue-bill="bill-11-1"]');
  await queueItem.getByRole("button", { name: "审批通过" }).click();
  await expect(queueItem).toContainText("待打款");

  // Switch to 按成员汇总 and settle 林致远's pending payouts (bill-11-3 + bill-11-12) atomically
  await page.getByRole("tab", { name: "按成员汇总" }).click();
  const meSummary = page.locator('[data-member-reimburse="me"]');
  await expect(meSummary).toBeVisible();
  await meSummary.getByRole("button", { name: "结清待打款" }).click();
  await expect(page.locator(".ff-undo-toast")).toContainText("已结清 林致远");
  await expect(page.locator('[data-member-reimburse="me"]')).toHaveCount(0);

  // Undo member payout settlement via Ctrl+Z
  await page.keyboard.press("Control+z");
  await expect(page.locator('[data-member-reimburse="me"]')).toBeVisible();
  await page.getByRole("tab", { name: "按单据" }).click();

  // 7. Batch select bills -> 标记已对账 -> Ctrl+Z undo
  await page.getByLabel("选择流水 阿里云华东区生产服务器月度续费").click();
  const ledgerBatchBar = page.getByRole("region", { name: "账单批量操作栏" });
  await expect(ledgerBatchBar).toBeVisible();
  await ledgerBatchBar.getByRole("button", { name: "标记已对账" }).click();
  await expect(page.locator('[data-bill-row="bill-11-1"]')).toContainText("已对账");
  await page.keyboard.press("Control+z");
  await expect(page.locator('[data-bill-row="bill-11-1"]')).toContainText("待打款");

  // 8. Budget settings persistence & warning recalculation
  await page.getByLabel("设置预算").click();
  const budgetEditor = page.getByRole("region", { name: "预算配置编辑" });
  await expect(budgetEditor).toBeVisible();
  await budgetEditor.getByLabel("团队月度预算").fill("5000");
  await budgetEditor.getByRole("button", { name: "保存预算" }).click();
  await expect(page.getByText("上限 ¥5,000.00")).toBeVisible();

  // 9. CSV export with UTF-8 BOM & content verification
  const downloadPromise = page.waitForEvent("download");
  await page.getByLabel("导出 CSV 对账单").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^fastflow-ledger-team-2026-11\.csv$/);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const fs = await import("node:fs/promises");
  const csvBuffer = await fs.readFile(downloadPath!);
  expect(csvBuffer[0]).toBe(0xef);
  expect(csvBuffer[1]).toBe(0xbb);
  expect(csvBuffer[2]).toBe(0xbf);
  const csvText = csvBuffer.toString("utf8");
  expect(csvText).toContain("记账日期,流向,摘要,分类,金额");
  expect(csvText).toContain("ECS-20261128-UPDATED");

  // 10. RBAC role isolation: Member hides team ledger, budget settings, and approval actions; Viewer disables writes
  await page.getByLabel("切换财务权限角色").click();
  await page.getByRole("menuitemradio", { name: /Member/ }).click();
  await expect(page.getByText(/成员视角（Member）/)).toBeVisible();
  await expect(page.getByLabel("项目盈亏与预算核算")).toHaveCount(0);
  await expect(page.getByLabel("设置预算")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "审批通过" })).toHaveCount(0);
  await expect(page.getByText("午饭与手冲美式", { exact: true })).toBeVisible();

  await page.getByLabel("切换财务权限角色").click();
  await page.getByRole("menuitemradio", { name: /Viewer/ }).click();
  await expect(page.getByText(/只读视角（Viewer）/)).toBeVisible();
  await expect(page.getByLabel("记一笔")).toHaveCount(0);

  await page.getByLabel("切换财务权限角色").click();
  await page.getByRole("menuitemradio", { name: /Owner/ }).click();

  // 11. Unslop DOM audit on Ledger view
  const audit = await page.evaluate(() => {
    const violations: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const weight = Number(style.fontWeight);
      if (Number.isFinite(weight) && weight >= 700) violations.push(`heavy-weight:${weight}:${el.className}`);
      if (style.backdropFilter && style.backdropFilter !== "none")
        violations.push(`backdrop-blur:${style.backdropFilter}:${el.className}`);
      if (style.backgroundImage && /gradient/i.test(style.backgroundImage))
        violations.push(`gradient:${style.backgroundImage}:${el.className}`);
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
    };
  });

  expect(audit.violations).toEqual([]);
  expect(audit.selectCount).toBe(0);
  expect(audit.dateInputCount).toBe(0);
  expect(errors).toEqual([]);
});
