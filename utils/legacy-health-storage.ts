import { readStored, STORAGE_KEYS, writeStored } from "./storage";

const WORKSPACE_KEY = "cy:workspace:v1";
const LEGACY_KEY = "cy:health-legacy:v1";

export interface LegacyHealthSnapshot {
  version: 1;
  profile: unknown;
  workspace: unknown;
}

/** Preserve the previous persistent archive before cloud-build stores can replace it. */
export function preserveLegacyHealthSnapshot(): boolean {
  try {
    if (uni.getStorageSync(LEGACY_KEY)) return true;
    const profile = uni.getStorageSync(STORAGE_KEYS.profile) || null;
    const workspace = uni.getStorageSync(WORKSPACE_KEY) || null;
    if (!profile && !workspace) return true;
    writeStored(LEGACY_KEY, { version: 1, profile, workspace });
    return true;
  } catch {
    return false;
  }
}

export function readLegacyHealthSnapshot(): LegacyHealthSnapshot | null {
  try {
    const value = readStored(LEGACY_KEY) as LegacyHealthSnapshot | null;
    if (!value || value.version !== 1) return null;
    return value;
  } catch {
    return null;
  }
}

/** Clear legacy health copies only after every migrated profile has a server receipt. */
export function clearLegacyHealthSnapshot(): boolean {
  const snapshot = readLegacyHealthSnapshot();
  if (!snapshot) return false;
  let workspace: Record<string, unknown> | null = null;
  try {
    const value =
      typeof snapshot.workspace === "string"
        ? JSON.parse(snapshot.workspace)
        : snapshot.workspace;
    if (value && typeof value === "object" && !Array.isArray(value))
      workspace = value as Record<string, unknown>;
    if (snapshot.workspace && !workspace) return false;
    if (workspace) {
      writeStored(WORKSPACE_KEY, {
        ...workspace,
        observations: [],
        appointments: [],
      });
    }
    uni.removeStorageSync(STORAGE_KEYS.profile);
    uni.removeStorageSync(LEGACY_KEY);
    return true;
  } catch {
    return false;
  }
}
