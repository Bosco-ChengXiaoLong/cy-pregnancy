/** 档案页公共视图：云模式读取专用内存 store，未开启时完全沿用本机 store。 */
// #ifdef MP-WEIXIN
import { computed } from "vue";
import { useCloudRecordsStore } from "../store/cloud-records";
import { releaseFeatures } from "../config/features";
import type { MeasurementSession, ProfileEntry } from "../types/records";
import type { Appointment, Observation } from "../types/workspace";
// #endif

export function cloudRecordsView() {
  // #ifdef MP-WEIXIN
  if (releaseFeatures.cloudRecordsEnabled) {
    const cloud = useCloudRecordsStore();
    const profile = computed<ProfileEntry | null>(() => {
      const record = cloud.active;
      if (!record) return null;
      const p = record.profile;
      return {
        id: p.id,
        label: "孕期档案",
        fetusCount: p.fetusCount,
        chorionicity: p.chorionicity,
        state: p.state,
        basis: p.basis,
        records: p.records,
        basisHistory: p.basisHistory,
        recordHistory: p.recordHistory,
      };
    });
    const records = computed<MeasurementSession[]>(
      () => profile.value?.records ?? [],
    );
    const observations = computed<Observation[]>(
      () => cloud.active?.profile.observations ?? [],
    );
    const appointments = computed<Appointment[]>(() =>
      (cloud.active?.profile.appointments ?? []).map((a) => ({
        ...a,
        name: "产检安排",
        location: "",
        note: "",
        reminder: "not_enabled" as const,
      })),
    );
    const activeProfileId = computed(() => cloud.activeId);
    const profiles = computed<ProfileEntry[]>(() =>
      cloud.items.map((record) => ({
        id: record.id,
        label: "孕期档案",
        fetusCount: record.profile.fetusCount,
        chorionicity: record.profile.chorionicity,
        state: record.profile.state,
        basis: record.profile.basis,
        records: record.profile.records,
        basisHistory: record.profile.basisHistory,
        recordHistory: record.profile.recordHistory,
      })),
    );
    const basis = computed(() => profile.value?.basis ?? null);
    return {
      cloud: true as const,
      store: cloud,
      profile,
      profiles,
      records,
      basis,
      observations,
      appointments,
      activeProfileId,
    };
  }
  // #endif
  // 非微信包只返回 null，页面沿用原本机 store 与所有医学计算。
  return null;
}
