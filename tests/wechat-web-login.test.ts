import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyWebLoginEnvironment,
  terminalLoginStatusText,
  webLoginReturnPath,
} from "../utils/wechat-web-login";

test("微信网页登录按桌面、微信内手机和外部手机选择流程", () => {
  assert.equal(classifyWebLoginEnvironment("Mozilla/5.0 Windows NT 10.0"), "desktop");
  assert.equal(classifyWebLoginEnvironment("Mozilla/5.0 (iPhone) MicroMessenger/8.0"), "wechat-mobile");
  assert.equal(classifyWebLoginEnvironment("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile"), "external-mobile");
});

test("微信授权回跳保留站内路径、查询参数和 hash 路由", () => {
  assert.equal(
    webLoginReturnPath({ pathname: "/pages/mine/account", search: "?tab=privacy", hash: "#/records" }),
    "/pages/mine/account?tab=privacy#/records",
  );
});

test("二维码终态向用户说明取消、过期和验证失败", () => {
  assert.equal(terminalLoginStatusText("CANCELLED"), "登录已取消");
  assert.equal(terminalLoginStatusText("EXPIRED"), "二维码已过期，请重新获取");
  assert.equal(terminalLoginStatusText("FAILED"), "微信验证未完成，请重新登录");
  assert.equal(terminalLoginStatusText("CONSUMED"), "微信验证未完成，请重新登录");
});
