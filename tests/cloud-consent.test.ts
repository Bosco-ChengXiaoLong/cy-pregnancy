import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { releaseFeatures } from "../config/features";
import { useAccountStore } from "../store/account";
import { useCloudRecordsStore } from "../store/cloud-records";
import { CLOUD_POLICY_VERSION } from "../types/cloud-records";

function installFeatures() {
  const enabled = Object.getOwnPropertyDescriptor(releaseFeatures, "cloudRecordsEnabled");
  const server = Object.getOwnPropertyDescriptor(releaseFeatures, "serverEnabled");
  Object.defineProperty(releaseFeatures, "cloudRecordsEnabled", { configurable: true, value: true });
  Object.defineProperty(releaseFeatures, "serverEnabled", { configurable: true, value: false });
  return () => {
    if (enabled) Object.defineProperty(releaseFeatures, "cloudRecordsEnabled", enabled);
    if (server) Object.defineProperty(releaseFeatures, "serverEnabled", server);
  };
}

function authenticatedSession() {
  const now = Date.now();
  return {
    version: 1,
    account: { userId: "consent-test-user", accountStatus: "active", profileRevision: 0 },
    tokens: {
      accessToken: "consent-test-access",
      refreshToken: "consent-test-refresh",
      tokenType: "Bearer" as const,
      refreshExpiresAt: new Date(now + 30 * 86400000).toISOString(),
    },
    accessExpiresAt: now + 15 * 60 * 1000,
  };
}

test("云端健康数据在单独授权前不读取或写入", async () => {
  const restoreFeatures = installFeatures();
  const memory = new Map<string, string>([["cy:account:v1", JSON.stringify(authenticatedSession())]]);
  const calls: string[] = [];
  let consented = false;
  Object.assign(globalThis, {
    uni: {
      getStorageSync: (key: string) => memory.get(key) ?? "",
      setStorageSync: (key: string, value: string) => memory.set(key, value),
      removeStorageSync: (key: string) => memory.delete(key),
      request: (options: any) => {
        const path = options.url.replace("/api/v1", "");
        calls.push(`${options.method}:${path}`);
        if (path === "/health-records/consent" && options.method === "POST")
          consented = options.data.accepted;
        const data = path === "/health-records/consent"
          ? { accepted: consented, policyVersion: CLOUD_POLICY_VERSION }
          : { items: [], hasMore: false };
        queueMicrotask(() => options.success({ statusCode: 200, data: { code: "OK", data } }));
      },
    },
  });
  try {
    setActivePinia(createPinia());
    const account = useAccountStore();
    account.hydrate();
    const cloud = useCloudRecordsStore();
    await cloud.initialize();
    assert.equal(cloud.syncState, "consent-required");
    assert.deepEqual(calls, ["GET:/health-records/consent"]);

    assert.equal(await cloud.acceptAndSync(), true);
    assert.equal(calls.includes("GET:/health-records?offset=0&limit=20"), true);
    const callsBeforeRevoke = calls.length;
    assert.equal(await cloud.setConsent(false), true);
    await cloud.initialize();
    assert.equal(cloud.accepted, false);
    assert.equal(calls.slice(callsBeforeRevoke).filter((call) => call.includes("/health-records?")).length, 0);
    assert.equal(calls.slice(callsBeforeRevoke).filter((call) => call.startsWith("POST:")).length, 1);
  } finally {
    restoreFeatures();
  }
});
