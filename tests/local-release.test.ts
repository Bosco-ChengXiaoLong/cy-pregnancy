import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { apiBase, request, uploadProfile, downloadAvatar } from "../api/http";
import { wechatCode } from "../api/wechat";
import { useAccountStore } from "../store/account";
import { isReleaseRouteAvailable } from "../config/features";

test("本机版拒绝所有服务器入口和微信凭证，旧账号缓存不触发联网也不被删除", async () => {
  let calls = 0;
  const cached = JSON.stringify({
    version: 1,
    account: {
      userId: "old-user",
      accountStatus: "active",
      profileRevision: 0,
    },
    tokens: {
      accessToken: "old-access",
      refreshToken: "old-refresh",
      tokenType: "Bearer",
      refreshExpiresAt: "2099-01-01T00:00:00Z",
    },
    accessExpiresAt: 4070908800000,
  });
  const memory = new Map([
    ["cy:account:v1", cached],
    ["cy:profile:v1", "local-health"],
  ]);
  const unexpected = () => {
    calls++;
    throw new Error("本机版不应调用网络接口");
  };
  Object.assign(globalThis, {
    uni: {
      getStorageSync: (key: string) => memory.get(key) || "",
      setStorageSync: (key: string, value: string) => memory.set(key, value),
      removeStorageSync: (key: string) => memory.delete(key),
      request: unexpected,
      uploadFile: unexpected,
      downloadFile: unexpected,
      login: unexpected,
    },
  });
  setActivePinia(createPinia());
  const account = useAccountStore();
  account.hydrate();
  assert.equal(account.authenticated, false);
  assert.equal(account.account, null);
  await account.verify();
  await account.login();
  await account.loadAvatar();
  assert.equal(await account.saveProfile("不上传"), false);
  await account.logout();
  const disabled = { code: "SERVER_DISABLED" };
  assert.throws(apiBase, disabled);
  assert.throws(() => request("/knowledge"), disabled);
  assert.throws(() => uploadProfile("unused", "local-image", {}), disabled);
  assert.throws(() => downloadAvatar("unused"), disabled);
  await assert.rejects(wechatCode(), disabled);
  await assert.rejects(account.clearProfile(), disabled);
  assert.equal(calls, 0);
  assert.equal(memory.get("cy:account:v1"), cached);
  assert.equal(memory.get("cy:profile:v1"), "local-health");
});

test("首版目录和旧深链采用同一公开范围", () => {
  for (const route of [
    "pages/knowledge/index?kind=published",
    "/pages/tools/calculator?tool=nt",
    "/pages/services/index?kind=ocr",
    "/pages/mine/account",
    "/pages/mine/feedback",
  ])
    assert.equal(isReleaseRouteAvailable(route), false);
  for (const route of [
    "/pages/pregnancy/edd",
    "/pages/growth/biometry",
    "/pages/profile/manage",
    "/pages/timeline/detail",
    "/pages/mine/privacy",
  ])
    assert.equal(isReleaseRouteAvailable(route), true);
});
