import type { CloudAppointment, CloudProfile } from "./cloud-records";
import type { MeasurementSession, SavedBasis } from "./records";
import type { Observation } from "./workspace";

const same = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const result = new Map<string, T>();
  for (const item of items) result.set(key(item), item);
  return [...result.values()];
}

function basisKey(basis: SavedBasis) {
  return basis.revisionId || `${basis.id}:${basis.createdAt}`;
}

function recordKey(record: MeasurementSession) {
  return `${record.id}:${record.revision ?? 1}`;
}

function observationKey(observation: Observation) {
  return observation.id;
}

function appointmentKey(appointment: CloudAppointment) {
  return appointment.id;
}

function mergeScalar<T>(base: T, local: T, remote: T): T {
  if (same(local, base)) return remote;
  // If both devices changed the same value, the device submitting now wins.
  return local;
}

function mergeCollection<T>(
  baseItems: T[],
  localItems: T[],
  remoteItems: T[],
  key: (item: T) => string,
): T[] {
  const base = new Map(baseItems.map((item) => [key(item), item]));
  const local = new Map(localItems.map((item) => [key(item), item]));
  const remote = new Map(remoteItems.map((item) => [key(item), item]));
  const merged: T[] = [];
  for (const id of new Set([
    ...base.keys(),
    ...local.keys(),
    ...remote.keys(),
  ])) {
    const baseValue = base.get(id);
    const localValue = local.get(id);
    const remoteValue = remote.get(id);
    // A device-local removal is a hide marker, not account-wide deletion.
    if (localValue === undefined && remoteValue !== undefined) {
      merged.push(remoteValue);
      continue;
    }
    const selected = mergeScalar(baseValue, localValue, remoteValue);
    if (selected !== undefined) merged.push(selected);
  }
  return merged;
}

/** Three-way merge: preserve unchanged values and let the currently syncing device win conflicts. */
export function mergeConcurrentCloudProfile(
  base: CloudProfile,
  local: CloudProfile,
  remote: CloudProfile,
): CloudProfile | null {
  const fetusCount = mergeScalar(
    base.fetusCount,
    local.fetusCount,
    remote.fetusCount,
  );
  const chorionicity = mergeScalar(
    base.chorionicity,
    local.chorionicity,
    remote.chorionicity,
  );
  const state = mergeScalar(base.state, local.state, remote.state);
  const basis = mergeScalar(base.basis, local.basis, remote.basis);
  const records = mergeCollection(
    base.records,
    local.records,
    remote.records,
    (item) => item.id,
  );
  const observations = mergeCollection(
    base.observations,
    local.observations,
    remote.observations,
    (item) => item.id,
  );
  const appointments = mergeCollection(
    base.appointments,
    local.appointments,
    remote.appointments,
    (item) => item.id,
  );
  return {
    ...remote,
    fetusCount,
    chorionicity,
    state,
    basis,
    records,
    basisHistory: uniqueBy(
      [...base.basisHistory, ...local.basisHistory, ...remote.basisHistory],
      (item) => `${basisKey(item)}:${JSON.stringify(item)}`,
    ),
    recordHistory: uniqueBy(
      [...base.recordHistory, ...local.recordHistory, ...remote.recordHistory],
      (item) => `${recordKey(item)}:${JSON.stringify(item)}`,
    ),
    observations,
    appointments,
  };
}

/** Cloud is the base; incoming session values win by stable ID without dropping cloud-only history. */
export function mergeCloudProfile(
  cloud: CloudProfile | null,
  incoming: CloudProfile,
): CloudProfile {
  if (!cloud) return incoming;

  const incomingBasis = incoming.basis ?? cloud.basis;
  const replacedBasis =
    cloud.basis && incoming.basis && !same(cloud.basis, incoming.basis)
      ? [cloud.basis]
      : [];
  const basisHistory = uniqueBy(
    [...cloud.basisHistory, ...incoming.basisHistory, ...replacedBasis],
    basisKey,
  );

  const incomingRecords = new Map(
    incoming.records.map((record) => [record.id, record]),
  );
  const replacedRecords = cloud.records.filter((record) => {
    const next = incomingRecords.get(record.id);
    return next && !same(record, next);
  });
  const records = uniqueBy(
    [...cloud.records, ...incoming.records],
    (record) => record.id,
  );
  const recordHistory = uniqueBy(
    [...cloud.recordHistory, ...incoming.recordHistory, ...replacedRecords],
    recordKey,
  );

  return {
    ...cloud,
    ...incoming,
    basis: incomingBasis,
    basisHistory,
    records,
    recordHistory,
    observations: uniqueBy(
      [...cloud.observations, ...incoming.observations],
      observationKey,
    ),
    appointments: uniqueBy(
      [...cloud.appointments, ...incoming.appointments],
      appointmentKey,
    ),
  };
}
