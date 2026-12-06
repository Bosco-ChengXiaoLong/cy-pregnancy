import test from "node:test";
import assert from "node:assert/strict";
import {
  readHiddenCloudProfiles,
  writeHiddenCloudProfiles,
} from "../utils/cloud-device-hidden";

const memory = new Map<string, string>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => memory.get(key) ?? "",
    setStorageSync: (key: string, value: string) => memory.set(key, value),
  },
});

test("本机隐藏标记按账号持久保存且不影响云端或其他账号", () => {
  memory.clear();
  const profile = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(readHiddenCloudProfiles("owner-a"), []);
  assert.equal(writeHiddenCloudProfiles("owner-a", [profile, profile, "bad"]), true);
  assert.deepEqual(readHiddenCloudProfiles("owner-a"), [profile]);
  assert.deepEqual(readHiddenCloudProfiles("owner-b"), []);
  assert.equal(writeHiddenCloudProfiles("owner-a", []), true);
  assert.deepEqual(readHiddenCloudProfiles("owner-a"), []);
});
