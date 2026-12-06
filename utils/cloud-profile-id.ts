const CLOUD_PROFILE_ID = /^[A-Za-z0-9_-]{8,80}$/;

export function isCloudProfileId(value: unknown): value is string {
  return typeof value === "string" && CLOUD_PROFILE_ID.test(value);
}
