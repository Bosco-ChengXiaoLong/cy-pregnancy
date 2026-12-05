import { test, expect } from "@playwright/test";
import { installAccountFixture } from "../support/accountFixture";

test.skip(process.env.VITE_ENABLE_SERVER === "true", "仅验证本机首版");

test("旧登录缓存、主界面及旧服务深链均不发请求，账号入口关闭", async ({
  page,
}) => {
  await installAccountFixture(page);
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1")) calls.push(request.url());
  });
  await page.goto("/#/pages/profile/index");
  await expect(
    page.getByText("建立属于你的孕期档案", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "微信登录", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "我的", exact: true }).click();
  await expect(page.getByText(/本机使用 · 本机已有/)).toBeVisible();
  await expect(page.getByRole("button", { name: /本机备份/ })).toBeVisible();
  for (const route of [
    "/pages/mine/account",
    "/pages/services/index?kind=ocr",
    "/pages/knowledge/index?kind=published",
    "/pages/knowledge/detail?publishedUuid=old",
    "/pages/tools/calculator?tool=nt",
  ]) {
    await page.goto("/#" + route);
    await expect(
      page.getByText("当前版本仅提供本机工具与档案", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("input[type=nickname]")).toHaveCount(0);
  }
  expect(calls).toEqual([]);
  expect(
    await page.evaluate(() => localStorage.getItem("cy:account:v1")),
  ).not.toBeNull();
});

test("无账号可保存孕期基准、刷新回看及操作受保护子页", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1")) calls.push(request.url());
  });
  await page.goto("/#/pages/pregnancy/edd");
  await page.getByRole("button", { name: "已知孕周", exact: true }).click();
  await page
    .locator(".ga-field")
    .filter({ hasText: "该日孕周" })
    .locator("input")
    .fill("24");
  await page
    .locator(".ga-field")
    .filter({ hasText: "另加天数" })
    .locator("input")
    .fill("3");
  await page
    .getByRole("button", { name: "保存为我的孕期基准", exact: true })
    .click();
  await expect(page).toHaveURL(/pages\/profile\/index/);
  await expect(page.locator(".ga-hero__number:visible")).toHaveText("24周+3天");
  await page.reload();
  await expect(page.locator(".ga-hero__number:visible")).toHaveText("24周+3天");
  await page.goto("/#/pages/profile/manage");
  await expect(
    page.getByRole("button", { name: "新建孕期档案", exact: true }),
  ).toBeVisible();
  await page.goto("/#/pages/timeline/index");
  await expect(
    page.getByText("登录后查看孕期档案", { exact: true }),
  ).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("首版目录只展示可用入口，窄屏隐私说明与运营者一致", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/#/pages/index/all");
  for (const title of [
    "报告识别 OCR",
    "宫内治疗知识",
    "超声知识库",
    "年龄风险",
    "胎儿脏器与专科",
  ])
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await page.goto("/#/pages/mine/privacy");
  await expect(
    page.getByText("运营者：程晓龙（个人）", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("联系邮箱：chengxiaolongxxx@163.com", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.screenshot({
    path: "artifacts/local-release/privacy-320.png",
    fullPage: true,
  });
});
