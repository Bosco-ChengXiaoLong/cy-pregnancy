import test from "node:test";
import assert from "node:assert/strict";
import {
  clearLegacyHealthSnapshot,
  preserveLegacyHealthSnapshot,
  readLegacyHealthSnapshot,
} from "../utils/legacy-health-storage";
import { STORAGE_KEYS } from "../utils/storage";

const memory = new Map<string, string>();
Object.assign(globalThis, {
  uni: {
    getStorageSync: (key: string) => memory.get(key) ?? "",
    setStorageSync: (key: string, value: string) => memory.set(key, value),
    removeStorageSync: (key: string) => memory.delete(key),
  },
});

test("legacy health records remain hidden and intact until migration acknowledgement", () => {
  memory.clear();
  const profile = JSON.stringify({
    version: 2,
    profiles: [{ id: "profile-one" }],
  });
  const workspace = JSON.stringify({
    version: 1,
    observations: [{ id: "observation-one" }],
    appointments: [{ id: "appointment-one" }],
    feedback: [],
    favorites: ["tool-one"],
    drafts: {},
  });
  memory.set(STORAGE_KEYS.profile, profile);
  memory.set("cy:workspace:v1", workspace);

  assert.equal(preserveLegacyHealthSnapshot(), true);
  const snapshot = readLegacyHealthSnapshot();
  assert.equal(snapshot?.profile, profile);
  assert.equal(snapshot?.workspace, workspace);
  assert.equal(memory.get(STORAGE_KEYS.profile), profile);
  assert.equal(memory.get("cy:workspace:v1"), workspace);

  assert.equal(clearLegacyHealthSnapshot(), true);
  assert.equal(memory.has(STORAGE_KEYS.profile), false);
  assert.deepEqual(JSON.parse(memory.get("cy:workspace:v1") || "{}"), {
    version: 1,
    observations: [],
    appointments: [],
    feedback: [],
    favorites: ["tool-one"],
    drafts: {},
  });
  assert.equal(readLegacyHealthSnapshot(), null);
});
