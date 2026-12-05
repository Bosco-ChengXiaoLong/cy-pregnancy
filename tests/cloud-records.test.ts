import test from "node:test";
import assert from "node:assert/strict";
import { parseHealthRecord, projectCloudProfile } from "../types/cloud-records";

const profileId = "11111111-1111-4111-8111-111111111111";
const recordId = "22222222-2222-4222-8222-222222222222";
const appointmentId = "33333333-3333-4333-8333-333333333333";

function localProfile() {
  return {
    id: profileId,
    label: "本机敏感档案名",
    fetusCount: 1,
    chorionicity: "unknown",
    state: "active",
    basis: null,
    records: [],
    basisHistory: [],
    recordHistory: [],
  };
}

test("cloud projection excludes local labels and appointment free text", () => {
  const result = projectCloudProfile(
    localProfile(),
    [],
    [
      {
        id: appointmentId,
        profileId,
        name: "自由文本检查名",
        date: "2026-12-10",
        time: "08:30",
        location: "医院地址",
        note: "自由文本备注",
        status: "planned",
        reminder: "not_enabled",
        revision: 1,
      },
    ],
  );
  const body = JSON.stringify(result);
  assert.equal(result.id, profileId);
  assert.equal(result.appointments[0].kind, "antenatal_visit");
  assert.equal(result.appointments[0].date, "2026-12-10");
  assert.doesNotMatch(
    body,
    /本机敏感档案名|自由文本|医院地址|location|reminder/,
  );
});

test("cloud observations exclude free-text and undeclared nested fields", () => {
  const record = parseHealthRecord({
    id: profileId,
    revision: 1,
    profile: {
      ...localProfile(),
      observations: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          profileId,
          tool: "cvr",
          date: "2026-12-09",
          gaDays: 90,
          fetus: "singleton",
          raw: { length: "2.5", source: "free text", note: "private" },
          unit: "cm",
          normalized: { length: 2.5, note: 99 },
          status: "unavailable",
          formulaId: "INPUT_ONLY_V1",
          referenceIds: [],
          values: [{ label: "private label", value: 2.5, unit: "cm" }],
          createdAt: "2026-12-09T00:00:00Z",
          revision: 1,
        },
      ],
    },
  });
  const observation = record.profile.observations[0];
  assert.deepEqual(observation.raw, { length: "2.5" });
  assert.deepEqual(observation.normalized, { length: 2.5 });
  assert.deepEqual(observation.values, []);
});

test("health record parser keeps nested observations and appointments", () => {
  const appointment = {
    id: appointmentId,
    profileId,
    kind: "antenatal_visit",
    date: "2026-12-10",
    time: "08:30",
    status: "planned",
    revision: 1,
  };
  const observation = {
    id: "44444444-4444-4444-8444-444444444444",
    profileId,
    tool: "cvr",
    date: "2026-12-09",
    gaDays: 90,
    fetus: "singleton",
    raw: { length: "2.5" },
    unit: "cm",
    normalized: { length: 2.5 },
    status: "ready",
    formulaId: "TEST_V1",
    referenceIds: [],
    createdAt: "2026-12-09T00:00:00Z",
    revision: 1,
  };
  const record = parseHealthRecord({
    id: profileId,
    revision: 1,
    profile: {
      ...localProfile(),
      appointments: [appointment],
      observations: [observation],
    },
  });
  assert.deepEqual(record.profile.appointments, [appointment]);
  assert.deepEqual(record.profile.observations, [
    { ...observation, values: [] },
  ]);
});
