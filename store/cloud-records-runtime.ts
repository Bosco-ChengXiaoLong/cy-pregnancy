/** Account lifecycle notifications decouple cloud-state cleanup from store imports. */
type Cleaner = () => void;
const cleaners = new Set<Cleaner>();

export function registerCloudRecordsCleaner(cleaner: Cleaner) {
  cleaners.add(cleaner);
  return () => cleaners.delete(cleaner);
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
