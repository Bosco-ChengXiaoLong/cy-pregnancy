import test from "node:test";
import assert from "node:assert/strict";
import { mergeCloudProfile } from "../types/cloud-records-merge";
import type { CloudProfile } from "../types/cloud-records";

const profileId = "11111111-1111-4111-8111-111111111111";

function profile(
  recordId: string,
  value: number,
  revision: number,
): CloudProfile {
  return {
    id: profileId,
    fetusCount: 1,
    chorionicity: "unknown",
    state: "active",
    basis: null,
    records: [
      {
        id: recordId,
        profileId,
        date: "2026-10-12",
        gaDays: 212,
        standard: "INTERGROWTH",
        measurements: { HC: value },
        efwGrams: null,
        formulaVersion: "TEST_V1",
        referenceVersion: "TEST_V1",
        revision,
      },
    ],
    basisHistory: [],
    recordHistory: [],
    observations: [],
    appointments: [],
  };
}

test("guest values win ID collisions while cloud-only records and history remain", () => {
  const collidingId = "22222222-2222-4222-8222-222222222222";
  const cloudOnlyId = "33333333-3333-4333-8333-333333333333";
  const cloud = profile(collidingId, 28.6, 4);
  cloud.records.push({
    ...cloud.records[0],
    id: cloudOnlyId,
    measurements: { HC: 29.1 },
    revision: 2,
  });
  const guest = profile(collidingId, 29.2, 2);

  const merged = mergeCloudProfile(cloud, guest);
  assert.equal(merged.records.length, 2);
  assert.equal(
    merged.records.find((item) => item.id === collidingId)?.measurements.HC,
    29.2,
  );
  assert.equal(
    merged.records.find((item) => item.id === cloudOnlyId)?.measurements.HC,
    29.1,
  );
  assert.equal(
    merged.recordHistory.some((item) => item.measurements.HC === 28.6),
    true,
  );
});

test("reapplying the same guest snapshot does not duplicate merged records", () => {
  const id = "44444444-4444-4444-8444-444444444444";
  const cloud = profile(id, 28.6, 1);
  const guest = profile(id, 29.2, 2);
  const once = mergeCloudProfile(cloud, guest);
  const twice = mergeCloudProfile(once, guest);

  assert.equal(twice.records.length, 1);
  assert.equal(twice.recordHistory.length, 1);
  assert.equal(twice.records[0].measurements.HC, 29.2);
});
