import { readStored, writeStored } from "./storage";
import { isCloudProfileId } from "./cloud-profile-id";

const KEY_PREFIX = "cy:cloud-hidden-profiles:v1:";

function key(owner: string) {
  if (!owner || owner.length > 128) throw new Error("账号标识无效");
  return KEY_PREFIX + encodeURIComponent(owner);
}

export function readHiddenCloudProfiles(owner: string): string[] {
  try {
    const value = readStored(key(owner));
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((id): id is string => isCloudProfileId(id)))];
  } catch {
    return [];
  }
}

export function writeHiddenCloudProfiles(owner: string, ids: string[]): boolean {
  try {
    const valid = [...new Set(ids.filter(isCloudProfileId))];
    writeStored(key(owner), valid);
    return true;
  } catch {
    return false;
  }
}
