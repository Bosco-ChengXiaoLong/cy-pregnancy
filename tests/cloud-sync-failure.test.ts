import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { releaseFeatures } from "../config/features";
import { useAccountStore } from "../store/account";
import { useCloudRecordsStore } from "../store/cloud-records";
import { CLOUD_POLICY_VERSION } from "../types/cloud-records";

const memory = new Map<string, string>();

function session() {
  const now = Date.now();
  return {
    version: 1,
    account: { userId: "sync-failure-owner", accountStatus: "active", profileRevision: 0 },
    tokens: {
      accessToken: "test-access",
      refreshToken: "test-refresh",
      tokenType: "Bearer" as const,
      refreshExpiresAt: new Date(now + 86400000).toISOString(),
    },
    accessExpiresAt: now + 900000,
  };
}

test("云读取失败时保留授权状态并显示未同步失败", async () => {
  const cloudFeature = Object.getOwnPropertyDescriptor(releaseFeatures, "cloudRecordsEnabled");
  const serverFeature = Object.getOwnPropertyDescriptor(releaseFeatures, "serverEnabled");
  Object.defineProperty(releaseFeatures, "cloudRecordsEnabled", { configurable: true, value: true });
  Object.defineProperty(releaseFeatures, "serverEnabled", { configurable: true, value: false });
  memory.clear();
  memory.set("cy:account:v1", JSON.stringify(session()));
  Object.assign(globalThis, {
    uni: {
      getStorageSync: (key: string) => memory.get(key) ?? "",
      setStorageSync: (key: string, value: string) => memory.set(key, value),
      removeStorageSync: (key: string) => memory.delete(key),
      request: (options: any) => {
        const path = options.url.replace("/api/v1", "");
        const consent = path === "/health-records/consent";
        queueMicrotask(() => options.success({
          statusCode: consent ? 200 : 503,
          data: consent
            ? { code: "OK", data: { accepted: true, policyVersion: CLOUD_POLICY_VERSION } }
            : { code: "UNAVAILABLE", message: "offline", data: null },
        }));
      },
    },
  });
  try {
    setActivePinia(createPinia());
    useAccountStore().hydrate();
    const cloud = useCloudRecordsStore();
    await cloud.initialize();
    assert.equal(cloud.accepted, true);
    assert.equal(cloud.syncState, "failed");
    assert.ok(cloud.syncMessage.length > 0);
    assert.equal(cloud.items.length, 0);
  } finally {
    if (cloudFeature) Object.defineProperty(releaseFeatures, "cloudRecordsEnabled", cloudFeature);
    if (serverFeature) Object.defineProperty(releaseFeatures, "serverEnabled", serverFeature);
  }
});
