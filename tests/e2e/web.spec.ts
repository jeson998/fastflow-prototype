import { expect, test } from "@playwright/test";

test("creates, completes, and views a task", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("任务内容").fill("E2E task");
  await page.getByRole("button", { name: "创建任务" }).click();
  await expect(page.getByText("E2E task")).toBeVisible();
  await page.getByLabel("完成 E2E task").click();
  await page.getByRole("button", { name: "看板" }).click();
  await expect(page.getByRole("heading", { name: "已完成" })).toBeVisible();
});
