/** Account lifecycle notifications decouple cloud-state cleanup from store imports. */
type Cleaner = () => void;
const cleaners = new Set<Cleaner>();
const healthCleaners = new Set<Cleaner>();
let authenticatedStarter: Cleaner | null = null;

export function registerCloudRecordsCleaner(cleaner: Cleaner) {
  cleaners.add(cleaner);
  return () => cleaners.delete(cleaner);
}

export function registerCloudHealthCleaner(cleaner: Cleaner) {
  healthCleaners.add(cleaner);
  return () => healthCleaners.delete(cleaner);
}

export function clearCloudHealthMemory() {
  for (const cleaner of healthCleaners) {
    try {
      cleaner();
    } catch {
      // Account lifecycle must proceed even if a store is unavailable.
    }
  }
}

export function registerAuthenticatedCloudStarter(starter: Cleaner) {
  authenticatedStarter = starter;
  return () => {
    if (authenticatedStarter === starter) authenticatedStarter = null;
  };
}

export function startCloudRecordsForAuthenticatedAccount() {
  try {
    authenticatedStarter?.();
  } catch {
    // Authentication remains valid even if archive initialization must be retried.
  }
}

export function clearCloudRecordsMemory() {
  for (const cleaner of cleaners) {
    try {
      cleaner();
    } catch {
      // Account logout must finish even if an optional cloud store is unavailable.
    }
  }
}
