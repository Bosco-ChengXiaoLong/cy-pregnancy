/** 云档案状态只在内存，在线读取；退出、账号变化、会话失效立即清理。 */
// #ifdef MP-WEIXIN
import { computed, onScopeDispose, ref } from "vue";
import { defineStore } from "pinia";
import { useAccountStore } from "./account";
import { registerCloudRecordsCleaner } from "./cloud-records-runtime";
import { ApiError, request } from "../api/http";
import { releaseFeatures } from "../config/features";
import { uuid } from "../utils/uuid";
import {
  CLOUD_POLICY_VERSION,
  parseConsent,
  parseHealthRecord,
  parseRecordPage,
  projectCloudProfile,
  type CloudConsent,
  type CloudProfile,
  type HealthRecord,
} from "../types/cloud-records";
import type {
  Appointment,
  Observation,
  WorkspaceState,
} from "../types/workspace";
import type { ProfileEntry } from "../types/records";

const PREFIX = "/health-records";
const QUERY_ID = /^[A-Za-z0-9_-]{8,80}$/;

type RequestKind = "read" | "write";
type Flight = { owner: string; epoch: number; kind: RequestKind };

function requireEnabled() {
  if (!releaseFeatures.cloudRecordsEnabled)
    throw new ApiError(503, "CLOUD_DISABLED", "当前版本未开启云档案");
}

export const useCloudRecordsStore = defineStore("cloud-health-records", () => {
  const account = useAccountStore();
  const items = ref<HealthRecord[]>([]);
  const activeId = ref("");
  const draft = ref<CloudProfile | null>(null);
  const consent = ref<CloudConsent | null>(null);
  const error = ref("");
  const loading = ref(false);
  const saving = ref(false);
  let owner = "";
  let epoch = 0;
  const flights = new Map<symbol, Flight>();
  // 写请求结果不确定时，重试复用同一 operationId；只有成功后才释放。
  const pendingOperations = new Map<string, string>();
  // 所有在途请求都带 owner+epoch；退出/换账号后即使回包到达也丢弃。
  const signedIn = computed(
    () => releaseFeatures.cloudRecordsEnabled && account.authenticated,
  );
  const accepted = computed(() => consent.value?.accepted === true);
  const active = computed(
    () => items.value.find((item) => item.id === activeId.value) ?? null,
  );
  const canWrite = computed(
    () => signedIn.value && accepted.value && !saving.value,
  );

  function currentOwner() {
    return account.account?.userId ?? "";
  }
  function isCurrent(ownerAtStart: string, epochAtStart: number) {
    return (
      ownerAtStart === currentOwner() &&
      epochAtStart === epoch &&
      signedIn.value
    );
  }
  /** run 返回后仍需校验：避免把结果交给已变化的账号。 */
  function current<T>(
    ownerAtStart: string,
    epochAtStart: number,
    value: T,
  ): T | null {
    return isCurrent(ownerAtStart, epochAtStart) ? value : null;
  }
  function clear(clearError = true) {
    epoch++;
    flights.clear();
    pendingOperations.clear();
    items.value = [];
    activeId.value = "";
    draft.value = null;
    consent.value = null;
    loading.value = false;
    saving.value = false;
    if (clearError) error.value = "";
  }
  const unregisterCleaner = registerCloudRecordsCleaner(() => clear());
  onScopeDispose(unregisterCleaner);
  function guard() {
    if (!signedIn.value) clear();
    requireEnabled();
    if (!signedIn.value)
      throw new ApiError(401, "AUTH_REQUIRED", "请先登录后再打开云档案");
  }
  async function run<T>(kind: RequestKind, call: () => Promise<T>): Promise<T> {
    guard();
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    const token = Symbol("flight");
    flights.set(token, { owner: ownerAtStart, epoch: epochAtStart, kind });
    try {
      const result = await call();
      if (!isCurrent(ownerAtStart, epochAtStart)) {
        // 旧账号的结果永不写入当前状态。
        return result;
      }
      return result;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        clear();
        error.value = "登录状态已失效，请重新登录";
      }
      throw cause;
    } finally {
      flights.delete(token);
    }
  }
  function fail(cause: unknown, fallback: string) {
    error.value = cause instanceof ApiError ? cause.message : fallback;
    return null;
  }

  async function loadConsent() {
    guard();
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    const value = await run("read", () =>
      account.authorized<unknown>(PREFIX + "/consent"),
    );
    const next = parseConsent(value);
    if (!current(ownerAtStart, epochAtStart, next)) return null;
    consent.value = next;
    error.value = "";
    return next;
  }

  async function setConsent(agree: boolean) {
    if (!signedIn.value || saving.value) return false;
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    const body = {
      accepted: agree,
      policyVersion: CLOUD_POLICY_VERSION,
    };
    const value = await run("write", () =>
      account.authorized<unknown>(PREFIX + "/consent", "POST", body),
    );
    const next = parseConsent(value);
    if (!current(ownerAtStart, epochAtStart, next)) return false;
    if (!agree) {
      clear(false);
      consent.value = next;
    } else consent.value = next;
    error.value = "";
    return next.accepted === agree;
  }

  async function list(refresh = false) {
    if (!signedIn.value || loading.value) return;
    loading.value = true;
    error.value = "";
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    try {
      let offset = 0;
      const collected: HealthRecord[] = [];
      // 服务端每页上限 20，按 offset 完整读取本人档案。
      for (;;) {
        const value = await run("read", () =>
          account.authorized<unknown>(`${PREFIX}?offset=${offset}&limit=20`),
        );
        const page = parseRecordPage(value);
        collected.push(...page.items);
        if (!page.hasMore || collected.length >= 500) break;
        offset += page.items.length;
        if (!page.items.length) break;
      }
      if (!current(ownerAtStart, epochAtStart, collected)) return;
      items.value = collected;
      if (!collected.some((item) => item.id === activeId.value))
        activeId.value = collected[0]?.id ?? "";
      error.value = "";
    } catch (cause) {
      fail(cause, "云档案读取失败，请稍后重试");
    } finally {
      loading.value = false;
    }
  }

  function select(id: string) {
    if (!QUERY_ID.test(id) || !items.value.some((item) => item.id === id))
      return false;
    activeId.value = id;
    draft.value = null;
    error.value = "";
    return true;
  }

  async function detail(id: string) {
    if (!QUERY_ID.test(id)) return null;
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    const value = await run("read", () =>
      account.authorized<unknown>(PREFIX + "/" + encodeURIComponent(id)),
    );
    const record = parseHealthRecord(value);
    if (current(ownerAtStart, epochAtStart, record)) {
      items.value = [
        ...items.value.filter((item) => item.id !== record.id),
        record,
      ];
      activeId.value = record.id;
    }
    return record;
  }

  function beginCreate(profile: CloudProfile) {
    if (!canWrite.value) return false;
    draft.value = profile;
    return true;
  }

  /** 编辑在页面内存态完成，只有提交回执返回才更新 items 与成功提示。 */
  function edit(profile: CloudProfile) {
    if (!canWrite.value || !activeId.value || activeId.value !== profile.id)
      return false;
    draft.value = profile;
    return true;
  }

  async function save(input: {
    operationId?: string;
    expectedRevision: number;
    profile: CloudProfile;
    import?: boolean;
  }) {
    if (!canWrite.value) return null;
    const ownerAtStart = currentOwner();
    const operationKey = `${ownerAtStart}:${input.profile.id}:${input.import ? "import" : "save"}`;
    const operationId =
      input.operationId ?? pendingOperations.get(operationKey) ?? uuid();
    pendingOperations.set(operationKey, operationId);
    const body = {
      operationId,
      expectedRevision: input.expectedRevision,
      profile: input.profile,
      ...(input.import ? { ownershipConfirmed: true } : {}),
    };
    const path = input.import ? PREFIX + "/import" : PREFIX;
    const epochAtStart = epoch;
    const value = await run("write", () =>
      account.authorized<unknown>(path, "POST", body),
    );
    const record = parseHealthRecord(value);
    if (!current(ownerAtStart, epochAtStart, record)) return null;
    pendingOperations.delete(operationKey);
    items.value = [
      ...items.value.filter((item) => item.id !== record.id),
      record,
    ];
    activeId.value = record.id;
    draft.value = null;
    error.value = "";
    return record;
  }

  async function saveDraft(
    profile: CloudProfile,
    expectedRevision: number,
    operationId?: string,
  ) {
    return save({ profile, expectedRevision, operationId });
  }

  async function importSelected(profile: CloudProfile, operationId?: string) {
    return save({
      profile,
      expectedRevision: 0,
      operationId,
      import: true,
    });
  }

  async function remove(id: string, revision: number, operationId?: string) {
    if (!canWrite.value || !QUERY_ID.test(id)) return false;
    const ownerAtStart = currentOwner();
    const operationKey = `${ownerAtStart}:${id}:delete`;
    const op = operationId ?? pendingOperations.get(operationKey) ?? uuid();
    pendingOperations.set(operationKey, op);
    const epochAtStart = epoch;
    const result = await run("write", () =>
      account.authorized<unknown>(
        `${PREFIX}/${encodeURIComponent(id)}?revision=${revision}&operationId=${encodeURIComponent(op)}`,
        "DELETE",
      ),
    );
    if (!objectResult(result) || !current(ownerAtStart, epochAtStart, true))
      return false;
    pendingOperations.delete(operationKey);
    items.value = items.value.filter((item) => item.id !== id);
    if (activeId.value === id) activeId.value = items.value[0]?.id ?? "";
    draft.value = null;
    error.value = "";
    return true;
  }

  function objectResult(value: unknown): boolean {
    return (
      !!value &&
      typeof value === "object" &&
      (value as { deleted?: unknown }).deleted === true
    );
  }

  /** 明确选择本机档案后才投影；失败的写入不修改云状态，本机原件始终不动。 */
  function fromLocal(
    entry: ProfileEntry,
    workspace: WorkspaceState,
  ): CloudProfile {
    return projectCloudProfile(
      entry,
      workspace.observations.filter((o) => o.profileId === entry.id),
      workspace.appointments.filter(
        (a) => a.profileId === entry.id,
      ) as Appointment[],
    );
  }
  function cloudAppointments(profile: CloudProfile) {
    return profile.appointments;
  }
  function cloudObservations(profile: CloudProfile): Observation[] {
    return profile.observations;
  }

  async function exportRecord(id: string) {
    if (!signedIn.value) return null;
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    const value = await run("read", () =>
      account.authorized<unknown>(
        PREFIX + "/" + encodeURIComponent(id) + "/export",
      ),
    );
    const record = parseHealthRecord(value);
    return current(ownerAtStart, epochAtStart, record);
  }

  return {
    items,
    activeId,
    active,
    draft,
    consent,
    accepted,
    error,
    loading,
    saving,
    canWrite,
    signedIn,
    clear,
    loadConsent,
    setConsent,
    list,
    select,
    detail,
    beginCreate,
    edit,
    saveDraft,
    importSelected,
    remove,
    fromLocal,
    cloudAppointments,
    cloudObservations,
    exportRecord,
  };
});
// #endif
