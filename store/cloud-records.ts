/** 云档案状态只在内存，在线读取；退出、账号变化、会话失效立即清理。 */
// #ifdef MP-WEIXIN
import { computed, onScopeDispose, ref, watch } from "vue";
import { defineStore } from "pinia";
import { useAccountStore } from "./account";
import {
  clearCloudHealthMemory,
  registerAuthenticatedCloudStarter,
  registerCloudRecordsCleaner,
} from "./cloud-records-runtime";
import { useProfileStore } from "./profile";
import { useWorkspaceStore } from "./workspace";
import {
  mergeCloudProfile,
  mergeConcurrentCloudProfile,
} from "../types/cloud-records-merge";
import {
  clearLegacyHealthSnapshot,
  readLegacyHealthSnapshot,
} from "../utils/legacy-health-storage";
import { ApiError, request } from "../api/http";
import { releaseFeatures } from "../config/features";
import { uuid } from "../utils/uuid";
import {
  readHiddenCloudProfiles,
  writeHiddenCloudProfiles,
} from "../utils/cloud-device-hidden";
import { isCloudProfileId } from "../utils/cloud-profile-id";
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
const same = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

type RequestKind = "read" | "write";
type Flight = { owner: string; epoch: number; kind: RequestKind };
type PendingSnapshot = {
  profile: CloudProfile;
  operationId: string;
  expectedRevision: number;
  baseProfile: CloudProfile | null;
  firstHandoff: boolean;
  attempts: number;
};

function requireEnabled() {
  if (!releaseFeatures.cloudRecordsEnabled)
    throw new ApiError(503, "CLOUD_DISABLED", "当前版本未开启云档案");
}

export const useCloudRecordsStore = defineStore("cloud-health-records", () => {
  const account = useAccountStore();
  const profileStore = useProfileStore();
  const workspace = useWorkspaceStore();
  const items = ref<HealthRecord[]>([]);
  const hiddenProfileIds = ref<string[]>([]);
  const visibleItems = computed(() =>
    items.value.filter((item) => !hiddenProfileIds.value.includes(item.id)),
  );
  const hiddenItems = computed(() =>
    items.value.filter((item) => hiddenProfileIds.value.includes(item.id)),
  );
  const syncState = ref<
    | "idle"
    | "consent-required"
    | "loading"
    | "syncing"
    | "synced"
    | "failed"
    | "conflict"
  >("idle");
  const syncMessage = ref("");
  const syncedAt = ref("");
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
  const baselines = new Map<string, CloudProfile>();
  const pendingSnapshots = new Map<string, PendingSnapshot>();
  let syncFlight: Promise<void> | null = null;
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSyncedFingerprint = "";
  const initializedSession = ref("");
  let initializationFlight: Promise<void> | null = null;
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
    pendingSnapshots.clear();
    baselines.clear();
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = null;
    syncFlight = null;
    initializationFlight = null;
    initializedSession.value = "";
    lastSyncedFingerprint = "";
    syncState.value = "idle";
    syncMessage.value = "";
    syncedAt.value = "";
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
  function guard(requireConsent = true) {
    if (!signedIn.value) clear();
    requireEnabled();
    if (!signedIn.value)
      throw new ApiError(401, "AUTH_REQUIRED", "请先登录后再打开云档案");
    if (requireConsent && !accepted.value)
      throw new ApiError(403, "CLOUD_CONSENT_REQUIRED", "请先确认云档案用途");
  }
  async function run<T>(
    kind: RequestKind,
    call: () => Promise<T>,
    requireConsent = true,
  ): Promise<T> {
    guard(requireConsent);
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
    guard(false);
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    const value = await run(
      "read",
      () => account.authorized<unknown>(PREFIX + "/consent"),
      false,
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
    const value = await run(
      "write",
      () => account.authorized<unknown>(PREFIX + "/consent", "POST", body),
      false,
    );
    const next = parseConsent(value);
    if (!current(ownerAtStart, epochAtStart, next)) return false;
    if (!agree) {
      clear(false);
      consent.value = next;
      clearCloudHealthMemory();
    } else consent.value = next;
    error.value = "";
    return next.accepted === agree;
  }

  async function list(_refresh = false): Promise<boolean> {
    if (!signedIn.value || loading.value) return false;
    if (!accepted.value) {
      syncState.value = "consent-required";
      items.value = [];
      activeId.value = "";
      return false;
    }
    loading.value = true;
    error.value = "";
    const ownerAtStart = currentOwner();
    const epochAtStart = epoch;
    try {
      let offset = 0;
      const collected: HealthRecord[] = [];
      // 服务端每页上限 20；完整读取本人档案，避免遗漏历史。
      for (;;) {
        const value = await run("read", () =>
          account.authorized<unknown>(`${PREFIX}?offset=${offset}&limit=20`),
        );
        const page = parseRecordPage(value);
        collected.push(...page.items);
        if (!page.hasMore || !page.items.length) break;
        offset += page.items.length;
      }
      if (!current(ownerAtStart, epochAtStart, collected)) return false;
      hiddenProfileIds.value = readHiddenCloudProfiles(ownerAtStart);
      items.value = collected;
      baselines.clear();
      for (const item of collected) baselines.set(item.id, item.profile);
      if (!collected.some((item) => item.id === activeId.value))
        activeId.value = collected[0]?.id ?? "";
      error.value = "";
      return true;
    } catch (cause) {
      fail(cause, "云档案读取失败，请稍后重试");
      return false;
    } finally {
      loading.value = false;
    }
  }

  function select(id: string) {
    if (!isCloudProfileId(id) || !items.value.some((item) => item.id === id))
      return false;
    activeId.value = id;
    draft.value = null;
    error.value = "";
    return true;
  }

  async function detail(id: string) {
    if (!isCloudProfileId(id)) return null;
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

  function hideOnDevice(id: string) {
    if (!signedIn.value || !accepted.value || !isCloudProfileId(id)) return false;
    const item = items.value.find((candidate) => candidate.id === id);
    if (!item || hiddenProfileIds.value.includes(id)) return false;
    const ownerAtStart = currentOwner();
    const previous = hiddenProfileIds.value;
    const next = [...previous, id];
    if (!writeHiddenCloudProfiles(ownerAtStart, next)) {
      error.value = "本机移除标记保存失败，档案仍保留在本机";
      return false;
    }
    hiddenProfileIds.value = next;
    try {
      publishItemsToLocal(profileStore.activeProfileId);
    } catch (cause) {
      hiddenProfileIds.value = previous;
      writeHiddenCloudProfiles(ownerAtStart, previous);
      error.value = cause instanceof Error ? cause.message : "本机移除失败";
      return false;
    }
    if (activeId.value === id)
      activeId.value = visibleItems.value[0]?.id ?? "";
    syncMessage.value = "已从此设备移除；云端档案和其他设备不受影响";
    error.value = "";
    return true;
  }

  function restoreOnDevice(id: string) {
    if (!signedIn.value || !accepted.value || !isCloudProfileId(id)) return false;
    const item = items.value.find((candidate) => candidate.id === id);
    if (!item || !hiddenProfileIds.value.includes(id)) return false;
    const ownerAtStart = currentOwner();
    const previous = hiddenProfileIds.value;
    const next = previous.filter((hiddenId) => hiddenId !== id);
    if (!writeHiddenCloudProfiles(ownerAtStart, next)) {
      error.value = "本机恢复标记保存失败，云端数据未改变";
      return false;
    }
    hiddenProfileIds.value = next;
    try {
      publishItemsToLocal(profileStore.activeProfileId || id);
    } catch (cause) {
      hiddenProfileIds.value = previous;
      writeHiddenCloudProfiles(ownerAtStart, previous);
      error.value = cause instanceof Error ? cause.message : "本机恢复失败";
      return false;
    }
    activeId.value = id;
    syncMessage.value = "档案已恢复到此设备；云端数据未改变";
    error.value = "";
    return true;
  }

  function clearDraft() {
    draft.value = null;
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
    if (!canWrite.value || !isCloudProfileId(id)) return false;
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

  function currentFingerprint() {
    return JSON.stringify([
      profileStore.profiles,
      workspace.state.observations,
      workspace.state.appointments,
    ]);
  }

  function optimisticRecord(profile: CloudProfile, revision: number) {
    return parseHealthRecord({ id: profile.id, revision, profile });
  }

  function installOptimistic(record: HealthRecord) {
    items.value = [
      ...items.value.filter((item) => item.id !== record.id),
      record,
    ];
    activeId.value = record.id;
  }

  function localAppointment(
    item: CloudProfile["appointments"][number],
  ): Appointment {
    const local = workspace.state.appointments.find(
      (candidate) => candidate.id === item.id,
    );
    return {
      ...local,
      ...item,
      name: local?.name ?? "产检安排",
      location: local?.location ?? "",
      note: local?.note ?? "",
      reminder: "not_enabled",
    };
  }

  function publishItemsToLocal(
    activePreferred: string,
    metadata: ProfileEntry[] = profileStore.profiles,
    localObservations: Observation[] = workspace.state.observations,
    localAppointments: Appointment[] = workspace.state.appointments,
  ) {
    const knownMetadata = new Map(metadata.map((entry) => [entry.id, entry]));
    const deviceItems = visibleItems.value;
    const entries: ProfileEntry[] = deviceItems.map(({ profile }) => {
      const prior = knownMetadata.get(profile.id);
      return {
        id: profile.id,
        label: prior?.label ?? "孕期档案",
        fetusCount: profile.fetusCount,
        chorionicity: profile.chorionicity,
        state: profile.state,
        basis: profile.basis,
        records: profile.records,
        basisHistory: profile.basisHistory,
        recordHistory: profile.recordHistory,
      };
    });
    const selected = entries.some((entry) => entry.id === activePreferred)
      ? activePreferred
      : (entries.find((entry) => entry.state === "active")?.id ?? "");
    if (!profileStore.publish(entries, selected).ok)
      throw new Error("本机档案状态未能更新，云端数据仍保留");

    const observationsById = new Map(
      localObservations.map((item) => [item.id, item]),
    );
    const observations = deviceItems.flatMap(({ profile }) =>
      profile.observations.map((item) => ({
        ...observationsById.get(item.id),
        ...item,
      })),
    );
    const appointmentsById = new Map(
      localAppointments.map((item) => [item.id, item]),
    );
    const appointments = deviceItems.flatMap(({ profile }) =>
      profile.appointments.map((item) => {
        const prior = appointmentsById.get(item.id);
        return {
          ...prior,
          ...item,
          name: prior?.name ?? "产检安排",
          location: prior?.location ?? "",
          note: prior?.note ?? "",
          reminder: "not_enabled" as const,
        };
      }),
    );
    if (!workspace.publishHealthRecords(observations, appointments).ok)
      throw new Error("本机工作区未能更新，云端数据仍保留");
  }

  function collectLocalSources() {
    const legacyProfiles = profileStore.readLegacyProfiles();
    const legacyWorkspace = workspace.readLegacyHealthRecords();
    if (legacyProfiles.error) throw new Error(legacyProfiles.error);
    if (legacyWorkspace.error) throw new Error(legacyWorkspace.error);
    const legacyState: WorkspaceState = {
      ...workspace.state,
      observations: legacyWorkspace.observations,
      appointments: legacyWorkspace.appointments,
    };
    const knownIds = new Set([
      ...legacyProfiles.profiles.map((entry) => entry.id),
      ...profileStore.profiles.map((entry) => entry.id),
    ]);
    if (
      [...legacyWorkspace.observations, ...legacyWorkspace.appointments].some(
        (item) => !knownIds.has(item.profileId),
      )
    )
      throw new Error("旧版健康记录缺少所属档案，已保留原数据且未上传");

    const local = new Map<string, CloudProfile>();
    const metadata = new Map<string, ProfileEntry>();
    for (const entry of legacyProfiles.profiles) {
      local.set(entry.id, fromLocal(entry, legacyState));
      metadata.set(entry.id, entry);
    }
    for (const entry of profileStore.profiles) {
      const projected = fromLocal(entry, workspace.state);
      local.set(
        entry.id,
        mergeCloudProfile(local.get(entry.id) ?? null, projected),
      );
      metadata.set(entry.id, entry);
    }
    const localObservations = [
      ...legacyWorkspace.observations,
      ...workspace.state.observations,
    ];
    const localAppointments = [
      ...legacyWorkspace.appointments,
      ...workspace.state.appointments,
    ];
    const activePreferred =
      profileStore.activeProfileId || legacyProfiles.activeProfileId;
    return {
      local,
      metadata: [...metadata.values()],
      activePreferred,
      localObservations,
      localAppointments,
    };
  }

  async function flushPendingSnapshots(): Promise<boolean> {
    for (const [id, original] of [...pendingSnapshots]) {
      let pending = original;
      let conflictRetries = 0;
      for (;;) {
        pending.attempts++;
        try {
          const saved = await saveDraft(
            pending.profile,
            pending.expectedRevision,
            pending.operationId,
          );
          if (!saved) return false;
          pendingSnapshots.delete(id);
          baselines.set(id, saved.profile);
          break;
        } catch (cause) {
          if (
            cause instanceof ApiError &&
            cause.status === 409 &&
            conflictRetries < 1
          ) {
            conflictRetries++;
            const refreshed = await list(true);
            if (!refreshed) return false;
            const latest = items.value.find((item) => item.id === id) ?? null;
            let merged: CloudProfile | null = null;
            if (pending.firstHandoff) {
              if (!latest && pending.expectedRevision > 0) {
                syncState.value = "conflict";
                syncMessage.value =
                  "云端档案已删除或版本变化，本机会话内容仍保留；请重新加载后处理";
                return false;
              }
              merged = mergeCloudProfile(
                latest?.profile ?? null,
                pending.profile,
              );
            } else if (pending.baseProfile && latest) {
              merged = mergeConcurrentCloudProfile(
                pending.baseProfile,
                pending.profile,
                latest.profile,
              );
            }
            if (!merged) {
              syncState.value = "conflict";
              syncMessage.value =
                "另一台设备同时修改了相同记录，本机内容仍保留；请刷新并核对冲突";
              return false;
            }
            pending = {
              profile: merged,
              operationId: uuid(),
              expectedRevision: latest?.revision ?? 0,
              baseProfile: latest?.profile ?? null,
              firstHandoff: false,
              attempts: 0,
            };
            pendingSnapshots.set(id, pending);
            installOptimistic(optimisticRecord(merged, latest?.revision ?? 1));
            continue;
          }
          const uncertain =
            cause instanceof ApiError &&
            (cause.status === 0 || cause.status >= 500);
          if (uncertain && pending.attempts < 2) continue;
          error.value =
            cause instanceof ApiError
              ? cause.message
              : "自动同步失败，请稍后重试";
          syncState.value = "failed";
          syncMessage.value = error.value;
          return false;
        }
      }
    }
    return pendingSnapshots.size === 0;
  }

  async function restoreAndMerge() {
    syncState.value = "loading";
    syncMessage.value = "正在恢复云端档案";
    items.value = [];
    activeId.value = "";
    if (!(await list())) {
      syncState.value = "failed";
      syncMessage.value = error.value || "云端档案读取失败；本机会话数据仍保留";
      return false;
    }
    const sessionKey = `${currentOwner()}:${epoch}`;
    const sources = collectLocalSources();
    const serverById = new Map(items.value.map((item) => [item.id, item]));
    for (const [id, guestProfile] of sources.local) {
      const server = serverById.get(id) ?? null;
      const merged = mergeCloudProfile(server?.profile ?? null, guestProfile);
      const preview = optimisticRecord(merged, server?.revision ?? 1);
      installOptimistic(preview);
      if (!server || !same(server.profile, merged)) {
        pendingSnapshots.set(id, {
          profile: merged,
          operationId: uuid(),
          expectedRevision: server?.revision ?? 0,
          baseProfile: server?.profile ?? null,
          firstHandoff: true,
          attempts: 0,
        });
      }
    }
    initializedSession.value = sessionKey;
    syncState.value = "syncing";
    syncMessage.value = "正在同步本机会话与云端历史";
    try {
      publishItemsToLocal(
        sources.activePreferred,
        sources.metadata,
        sources.localObservations,
        sources.localAppointments,
      );
    } catch (cause) {
      syncState.value = "failed";
      syncMessage.value =
        cause instanceof Error ? cause.message : "档案恢复失败";
      return false;
    }
    if (!(await flushPendingSnapshots())) return false;
    if (readLegacyHealthSnapshot() && !clearLegacyHealthSnapshot()) {
      syncState.value = "failed";
      syncMessage.value =
        "云端已确认同步，但旧版本机副本清理未完成；原数据仍保留";
      return false;
    }
    lastSyncedFingerprint = currentFingerprint();
    syncState.value = "synced";
    syncMessage.value = "已同步";
    syncedAt.value = new Date().toISOString();
    return true;
  }

  async function syncLocalChanges(): Promise<void> {
    if (syncFlight) return syncFlight;
    if (!signedIn.value || !accepted.value) return;
    const requestedFingerprint = currentFingerprint();
    syncFlight = (async () => {
      if (pendingSnapshots.size && !(await flushPendingSnapshots())) return;
      const known = new Set(profileStore.profiles.map((entry) => entry.id));
      if (
        [...workspace.state.observations, ...workspace.state.appointments].some(
          (item) => !known.has(item.profileId),
        )
      ) {
        syncState.value = "failed";
        syncMessage.value = "健康记录缺少所属档案，数据仍保留在本机会话";
        return;
      }
      syncState.value = "syncing";
      syncMessage.value = "正在同步健康档案";
      try {
        for (const entry of profileStore.profiles) {
          const local = fromLocal(entry, workspace.state);
          const server =
            items.value.find((item) => item.id === entry.id) ?? null;
          if (server && same(server.profile, local)) continue;
          let merged: CloudProfile | null = local;
          if (server) {
            const base = baselines.get(entry.id);
            if (base)
              merged = mergeConcurrentCloudProfile(base, local, server.profile);
            else if (!same(server.profile, local)) merged = null;
          }
          if (!merged) {
            syncState.value = "conflict";
            syncMessage.value =
              "另一台设备同时修改了相同记录，本机内容仍保留；请刷新并核对冲突";
            return;
          }
          installOptimistic(optimisticRecord(merged, server?.revision ?? 1));
          pendingSnapshots.set(entry.id, {
            profile: merged,
            operationId: uuid(),
            expectedRevision: server?.revision ?? 0,
            baseProfile: server?.profile ?? null,
            firstHandoff: false,
            attempts: 0,
          });
        }
        if (!(await flushPendingSnapshots())) return;
        lastSyncedFingerprint = requestedFingerprint;
        syncState.value = "synced";
        syncMessage.value = "已同步";
        syncedAt.value = new Date().toISOString();
        error.value = "";
      } catch (cause) {
        error.value =
          cause instanceof ApiError
            ? cause.message
            : "自动同步失败，请稍后重试";
        syncState.value = "failed";
        syncMessage.value = error.value;
      }
    })().finally(() => {
      syncFlight = null;
    });
    return syncFlight;
  }

  function scheduleLocalSync() {
    if (
      !signedIn.value ||
      !accepted.value ||
      !initializedSession.value ||
      syncState.value === "loading" ||
      syncState.value === "syncing" ||
      currentFingerprint() === lastSyncedFingerprint
    )
      return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      void syncLocalChanges();
    }, 250);
  }

  async function initialize() {
    if (!signedIn.value) {
      clear();
      return;
    }
    if (initializationFlight) return initializationFlight;
    initializationFlight = (async () => {
      syncState.value = "loading";
      syncMessage.value = "正在确认云档案授权";
      try {
        const loadedConsent = await loadConsent();
        if (!loadedConsent) return;
        if (
          !loadedConsent.accepted ||
          loadedConsent.policyVersion !== CLOUD_POLICY_VERSION
        ) {
          items.value = [];
          activeId.value = "";
          syncState.value = "consent-required";
          syncMessage.value = "确认云档案用途后，才会读取或同步健康数据";
          return;
        }
        const sessionKey = `${currentOwner()}:${epoch}`;
        if (initializedSession.value === sessionKey) {
          if (pendingSnapshots.size) {
            if (await flushPendingSnapshots()) {
              lastSyncedFingerprint = currentFingerprint();
              syncState.value = "synced";
              syncMessage.value = "已同步";
              syncedAt.value = new Date().toISOString();
            }
          } else if (currentFingerprint() !== lastSyncedFingerprint) {
            await syncLocalChanges();
          }
          return;
        }
        await restoreAndMerge();
      } catch (cause) {
        error.value =
          cause instanceof ApiError
            ? cause.message
            : "云档案初始化失败，请重试";
        syncState.value = "failed";
        syncMessage.value = error.value;
      }
    })().finally(() => {
      initializationFlight = null;
    });
    return initializationFlight;
  }

  async function acceptAndSync() {
    const ok = await setConsent(true);
    if (!ok) return false;
    await initialize();
    return syncState.value === "synced";
  }

  async function retrySync() {
    if (!signedIn.value || !accepted.value) return false;
    if (pendingSnapshots.size) {
      const success = await flushPendingSnapshots();
      if (!success) return false;
      if (readLegacyHealthSnapshot() && !clearLegacyHealthSnapshot()) {
        syncState.value = "failed";
        syncMessage.value = "同步成功，但旧版本机副本清理失败，原数据仍保留";
        return false;
      }
      lastSyncedFingerprint = currentFingerprint();
      syncState.value = "synced";
      syncMessage.value = "已同步";
      syncedAt.value = new Date().toISOString();
      return true;
    }
    await syncLocalChanges();
    return syncState.value === "synced";
  }

  const stopLocalWatch = watch(
    () => currentFingerprint(),
    () => scheduleLocalSync(),
    { flush: "post" },
  );
  const unregisterStarter = registerAuthenticatedCloudStarter(() => {
    void initialize();
  });
  onScopeDispose(() => {
    stopLocalWatch();
    unregisterStarter();
  });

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
    visibleItems,
    hiddenItems,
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
    syncState,
    syncMessage,
    syncedAt,
    clear,
    clearDraft,
    loadConsent,
    setConsent,
    initialize,
    acceptAndSync,
    retrySync,
    list,
    hideOnDevice,
    restoreOnDevice,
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
