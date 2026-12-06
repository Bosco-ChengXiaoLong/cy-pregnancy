import test from "node:test";
import assert from "node:assert/strict";
import { createPinia, setActivePinia } from "pinia";
import { useAccountStore } from "../store/account";
import { useCloudRecordsStore } from "../store/cloud-records";
import { releaseFeatures } from "../config/features";

const memory = new Map<string, string>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => memory.get(key) ?? "",
    setStorageSync: (key: string, value: string) => memory.set(key, value),
    removeStorageSync: (key: string) => memory.delete(key),
    request: () => { throw new Error("unexpected network request"); },
  },
});

test("本机移除隐藏档案并清除此设备副本，显式恢复才重新发布本机副本", () => {
  const feature = Object.getOwnPropertyDescriptor(releaseFeatures, "cloudRecordsEnabled");
  const volatile = Object.getOwnPropertyDescriptor(releaseFeatures, "cloudRecordsVolatile");
  Object.defineProperty(releaseFeatures, "cloudRecordsEnabled", { configurable: true, value: true });
  Object.defineProperty(releaseFeatures, "cloudRecordsVolatile", { configurable: true, value: false });
  try {
    memory.clear();
    const now = Date.now();
    memory.set("cy:account:v1", JSON.stringify({
      version: 1,
      account: { userId: "hidden-profile-owner", accountStatus: "active", profileRevision: 0 },
      tokens: { accessToken: "access", refreshToken: "refresh", tokenType: "Bearer", refreshExpiresAt: new Date(now + 86400000).toISOString() },
      accessExpiresAt: now + 900000,
    }));
    setActivePinia(createPinia());
    const account = useAccountStore();
    account.hydrate();
    const cloud = useCloudRecordsStore();
    cloud.consent = { accepted: true, policyVersion: "health-records-v2" };
    const profileId = "11111111-1111-4111-8111-111111111111";
    cloud.items = [{
      id: profileId,
      revision: 3,
      profile: {
        id: profileId, fetusCount: 1, chorionicity: "unknown", state: "active",
        basis: null, records: [], basisHistory: [], recordHistory: [], observations: [], appointments: [],
      },
    }] as any;

    assert.equal(cloud.hideOnDevice(profileId), true);
    assert.equal(cloud.items.length, 1, "account cloud copy remains available");
    assert.equal(cloud.visibleItems.length, 0);
    assert.equal(cloud.hiddenItems.length, 1);
    assert.equal(useCloudRecordsStore().items.length, 1);

    assert.equal(cloud.restoreOnDevice(profileId), true);
    assert.equal(cloud.visibleItems.length, 1);
    assert.equal(cloud.hiddenItems.length, 0);
  } finally {
    if (feature) Object.defineProperty(releaseFeatures, "cloudRecordsEnabled", feature);
    if (volatile) Object.defineProperty(releaseFeatures, "cloudRecordsVolatile", volatile);
  }
});
