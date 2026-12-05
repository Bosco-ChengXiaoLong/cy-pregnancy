<script setup lang="ts">
/** 云档案面板：只在微信云构建且登录后展示；独立授权、CRUD、导入、导出与撤回。 */
// #ifdef MP-WEIXIN
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { useCloudRecordsStore } from "../store/cloud-records";
import { useProfileStore } from "../store/profile";
import { useWorkspaceStore } from "../store/workspace";
import {
  clearCloudDraft,
  persistCloudConsent,
} from "../utils/cloud-records-ui";
import {
  parseHealthRecord,
  CLOUD_POLICY_VERSION,
  type CloudProfile,
} from "../types/cloud-records";
import { uuid } from "../utils/uuid";
import { createPregnancyBasis, isValidISODate } from "../engine/gestation";
import { validateGrowthMeasurement } from "../engine/validation";
import { confirmAction, notify } from "../utils/feedback";
import type { PregnancyBasisInput, ReferenceStandard } from "../types/medical";
import type { MeasurementSession, SavedBasis } from "../types/records";
import GaCard from "./GaCard.vue";
import GaButton from "./GaButton.vue";
import GaNotice from "./GaNotice.vue";
import GaField from "./GaField.vue";
import GaDateField from "./GaDateField.vue";
const cloud = useCloudRecordsStore();
const localProfile = useProfileStore();
const workspace = useWorkspaceStore();
const selectedLocal = ref("");
const feedback = ref("");
const busy = ref(false);
const lastSaved = ref("");
const policy = CLOUD_POLICY_VERSION;
const exportText = ref("");
const active = computed(() => cloud.active);
const uploadable = computed(() =>
  localProfile.profiles.filter((p) => p.records.length || p.basis),
);
const visibleAppointments = computed(
  () => active.value?.profile.appointments ?? [],
);
const basisMethod = ref<PregnancyBasisInput["method"]>("LMP");
const basisDate = ref("");
const embryoAgeDays = ref("5");
const crlMm = ref("");
const knownWeeks = ref("");
const knownDays = ref("0");
const measurementDate = ref("");
const measurementGaDays = ref("");
const measurementFetus = ref<"singleton" | "A" | "B">("singleton");
const measurementStandard = ref<ReferenceStandard>("INTERGROWTH");
const measurementValues = ref<Record<string, string>>({
  CRL: "",
  BPD: "",
  HC: "",
  AC: "",
  FL: "",
});
const appointmentDate = ref("");
const appointmentTime = ref("09:00");
const appointmentId = ref("");
const appointmentStatus = ref<"planned" | "booked" | "completed" | "skipped">(
  "planned",
);
const recordList = computed(() => active.value?.profile.records ?? []);
const observationList = computed(
  () => active.value?.profile.observations ?? [],
);
onShow(() => {
  if (!cloud.signedIn) return;
  void cloud.loadConsent().catch(() => {});
  void cloud.list().catch(() => {});
});
async function agree() {
  busy.value = true;
  feedback.value = "";
  try {
    const ok = await persistCloudConsent(true);
    if (ok) {
      notify("已确认云档案用途", "success");
      await cloud.list();
    } else feedback.value = cloud.error;
  } finally {
    busy.value = false;
  }
}
async function revoke() {
  if (
    !(await confirmAction(
      "撤回云档案授权？",
      "撤回后停止写入；你仍可读取、导出和删除已有云档案。本机原件不受影响。",
    ))
  )
    return;
  busy.value = true;
  try {
    if (await persistCloudConsent(false)) {
      clearCloudDraft();
      notify("已撤回云处理授权", "success");
    } else feedback.value = cloud.error;
  } finally {
    busy.value = false;
  }
}
async function createCloudProfile() {
  if (!cloud.canWrite || busy.value) return;
  if (
    !(await confirmAction(
      "新建云端孕期档案？",
      "新档案只保存在你的账号云端，不会更改本机档案。后续保存基准、测量与安排需逐次确认。",
    ))
  )
    return;
  busy.value = true;
  feedback.value = "";
  lastSaved.value = "";
  const id = uuid();
  const profile: CloudProfile = {
    id,
    fetusCount: 1,
    chorionicity: "unknown",
    state: "active",
    basis: null,
    records: [],
    basisHistory: [],
    recordHistory: [],
    observations: [],
    appointments: [],
  };
  try {
    if (!cloud.beginCreate(profile)) return;
    const result = await cloud.saveDraft(profile, 0);
    if (result) {
      lastSaved.value = `已保存到云端 · 修订 ${result.revision}`;
      notify("已保存到云端", "success");
      await cloud.list();
    } else feedback.value = cloud.error || "建档未完成，请重试";
  } catch {
    feedback.value = cloud.error || "云端建档失败，请检查网络后重试";
  } finally {
    busy.value = false;
  }
}
async function beginUpload() {
  if (!selectedLocal.value) return;
  const entry = localProfile.profiles.find((p) => p.id === selectedLocal.value);
  if (!entry) return;
  if (
    !(await confirmAction(
      "确认这份档案属于你并上传？",
      "仅上传所选档案的基准、生长记录、历史快照及结构化工具测量和产检安排；昵称、备注、图片、草稿不上传。不会修改或删除本机原件。",
    ))
  )
    return;
  if (
    !(await confirmAction(
      "再次确认本人归属",
      `档案标识 ${entry.id}。只在确认是你本人的记录时继续；上传后不会覆盖已有云档案。`,
    ))
  )
    return;
  busy.value = true;
  feedback.value = "";
  lastSaved.value = "";
  try {
    const projected = cloud.fromLocal(entry, workspace.state);
    const result = await cloud.importSelected(projected);
    if (result) {
      lastSaved.value = `已保存到云端 · 修订 ${result.revision}`;
      notify("已保存到云端", "success");
    } else feedback.value = cloud.error || "导入未完成，本机原件仍保留";
  } catch {
    feedback.value =
      cloud.error || "云端导入失败；本机原件仍保留，请检查网络后重试";
  } finally {
    busy.value = false;
  }
}
async function commitProfile(next: CloudProfile, confirmation: string) {
  if (!active.value || !cloud.canWrite || busy.value) return;
  if (!(await confirmAction("确认保存到云端？", confirmation))) return;
  busy.value = true;
  feedback.value = "";
  lastSaved.value = "";
  try {
    if (!cloud.edit(next)) {
      feedback.value = cloud.error || "云档案已变化，请刷新后重试";
      return;
    }
    const result = await cloud.saveDraft(next, active.value.revision);
    if (result) {
      lastSaved.value = `已保存到云端 · 修订 ${result.revision}`;
      notify("已保存到云端", "success");
    } else feedback.value = cloud.error || "保存未完成，请按提示重试";
  } catch {
    feedback.value = cloud.error || "云端保存失败；原修订仍保留，请刷新后重试";
  } finally {
    busy.value = false;
  }
}
async function saveBasis() {
  if (!active.value || !basisDate.value) {
    feedback.value = "请先填写基准日期";
    return;
  }
  let input: PregnancyBasisInput;
  switch (basisMethod.value) {
    case "IVF":
      input = {
        method: "IVF",
        date: basisDate.value,
        embryoAgeDays: Number(embryoAgeDays.value),
      };
      break;
    case "CRL":
      input = {
        method: "CRL",
        date: basisDate.value,
        crlMm: Number(crlMm.value),
      };
      break;
    case "KNOWN_GA":
      input = {
        method: "KNOWN_GA",
        date: basisDate.value,
        weeks: Number(knownWeeks.value),
        days: Number(knownDays.value),
      };
      break;
    case "EDD":
    case "LMP":
      input = { method: basisMethod.value, date: basisDate.value };
      break;
  }
  const calculated = createPregnancyBasis(input);
  if (calculated.status !== "ready") {
    feedback.value = calculated.message;
    return;
  }
  const profile = active.value.profile;
  const basis: SavedBasis = {
    ...calculated.value,
    id: profile.id,
    revisionId: uuid(),
    createdAt: new Date().toISOString(),
  };
  const next: CloudProfile = {
    ...profile,
    basis,
    basisHistory: profile.basis
      ? [...profile.basisHistory, profile.basis]
      : profile.basisHistory,
  };
  await commitProfile(
    next,
    "保存新的孕期基准及计算版本。现有测量记录和快照会保留；请核对计算方式与输入日期。",
  );
}
async function saveMeasurement() {
  if (!active.value?.profile.basis) {
    feedback.value = "请先建立孕期基准，再保存结构化测量";
    return;
  }
  const profile = active.value.profile;
  const currentBasis = profile.basis;
  if (!currentBasis) {
    feedback.value = "请先建立孕期基准，再保存结构化测量";
    return;
  }
  const gaDays = Number(measurementGaDays.value);
  const values = Object.fromEntries(
    Object.entries(measurementValues.value)
      .filter(([, raw]) => raw.trim() !== "")
      .map(([metric, raw]) => [metric, Number(raw)]),
  ) as MeasurementSession["measurements"];
  const entries = Object.entries(values);
  if (
    !isValidISODate(measurementDate.value) ||
    !Number.isInteger(gaDays) ||
    gaDays < 0 ||
    gaDays > 300 ||
    !entries.length ||
    entries.some(
      ([metric, value]) =>
        typeof value !== "number" ||
        validateGrowthMeasurement(metric as keyof typeof values, value) !==
          null,
    )
  ) {
    feedback.value = "请检查测量日期、孕周和厘米数值范围";
    return;
  }
  if ((profile.fetusCount === 1) !== (measurementFetus.value === "singleton")) {
    feedback.value = "胎儿标识与档案胎数不一致";
    return;
  }
  const record: MeasurementSession = {
    id: uuid(),
    profileId: profile.id,
    date: measurementDate.value,
    gaDays,
    standard: measurementStandard.value,
    measurements: values,
    efwGrams: null,
    formulaVersion: "MANUAL_STRUCTURED_V1",
    referenceVersion: "USER_ENTERED_V1",
    fetus: measurementFetus.value,
    basisRevisionId: currentBasis.revisionId ?? currentBasis.id,
    revision: 1,
    rawInputs: Object.fromEntries(
      entries.map(([key]) => [
        key,
        { value: measurementValues.value[key], unit: "cm" },
      ]),
    ),
  };
  await commitProfile(
    { ...profile, records: [record, ...profile.records] },
    "上传本次结构化测量数值、日期、孕周、胎儿标识和参考标准。数值按厘米原样保存，不会重新计算估重或百分位。",
  );
}
function selectAppointment(index: number) {
  const selected = visibleAppointments.value[index - 1];
  appointmentId.value = selected?.id ?? "";
  appointmentDate.value = selected?.date ?? "";
  appointmentTime.value = selected?.time ?? "09:00";
  appointmentStatus.value = selected?.status ?? "planned";
}
async function saveAppointment() {
  if (!active.value) return;
  if (
    !isValidISODate(appointmentDate.value) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(appointmentTime.value)
  ) {
    feedback.value = "请填写有效的产检日期和时间";
    return;
  }
  const profile = active.value.profile;
  const existing = profile.appointments.find(
    (item) => item.id === appointmentId.value,
  );
  const appointment = {
    id: existing?.id ?? uuid(),
    profileId: profile.id,
    kind: "antenatal_visit" as const,
    date: appointmentDate.value,
    time: appointmentTime.value,
    status: appointmentStatus.value,
    revision: (existing?.revision ?? 0) + 1,
  };
  await commitProfile(
    {
      ...profile,
      appointments: existing
        ? profile.appointments.map((item) =>
            item.id === existing.id ? appointment : item,
          )
        : [...profile.appointments, appointment],
    },
    "保存结构化产检日期、时间和状态，不包含名称、医院地址或备注。",
  );
}
async function removeCloud() {
  if (!active.value) return;
  if (
    !(await confirmAction(
      "删除这份云端档案？",
      "删除后本人设备和接口均不再返回健康正文；本机原件需单独在隐私与数据中清理。操作有回执后才显示成功。",
    ))
  )
    return;
  busy.value = true;
  feedback.value = "";
  try {
    if (await cloud.remove(active.value.id, active.value.revision)) {
      notify("云端档案已删除", "success");
      await cloud.list();
    } else feedback.value = cloud.error || "删除未完成，请重试";
  } catch {
    feedback.value = cloud.error || "云端删除失败；请检查网络和档案修订后重试";
  } finally {
    busy.value = false;
  }
}
async function exportCloud() {
  if (!active.value) return;
  busy.value = true;
  feedback.value = "";
  try {
    const record = await cloud.exportRecord(active.value.id);
    if (!record) {
      feedback.value = cloud.error || "导出未完成";
      return;
    }
    // 解析结果仅用于确认响应结构；复制内容保持服务端回执原样。
    parseHealthRecord(JSON.parse(JSON.stringify(record)));
    exportText.value = JSON.stringify(record, null, 2);
    uni.setClipboardData({
      data: exportText.value,
      success: () => notify("云端档案回执已复制，请妥善保存", "success"),
      fail: () => (feedback.value = "复制失败，云端档案未改变"),
    });
  } catch {
    feedback.value = cloud.error || "云端导出失败，请检查网络后重试";
  } finally {
    busy.value = false;
  }
}
function restoreText(text: string) {
  if (!text.trim()) return;
  try {
    const record = parseHealthRecord(JSON.parse(text));
    if (!cloud.beginCreate(record.profile)) return;
    feedback.value = "已载入云档案回执草稿；保存需独立确认并以服务端回执为准。";
  } catch {
    feedback.value = "回执格式无效，未载入草稿";
  }
}
async function saveRestoredDraft() {
  const profile = cloud.draft;
  if (!profile || !cloud.canWrite || busy.value) return;
  if (
    !(await confirmAction(
      "确认恢复这份云档案？",
      "请确认导出回执中的档案属于你。恢复只会新建，不会覆盖已有云档案；冲突时请先选择现有档案核对。",
    ))
  )
    return;
  busy.value = true;
  feedback.value = "";
  try {
    const result = await cloud.importSelected(profile);
    if (result) {
      lastSaved.value = `已恢复到云端 · 修订 ${result.revision}`;
      notify("云档案已恢复", "success");
    } else feedback.value = cloud.error || "恢复未完成，现有云档案未覆盖";
  } catch {
    feedback.value =
      cloud.error || "云端恢复失败；草稿仍保留，请检查网络后重试";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <view class="ga-stack">
    <GaNotice
      v-if="!cloud.accepted"
      title="独立云档案授权"
      text="本人孕期记录与跨设备恢复仅用于你的云档案。不上传昵称、姓名、备注、图片或草稿；登录不等于授权。"
    />
    <GaButton v-if="!cloud.accepted" :loading="busy" @click="agree"
      >确认云档案用途</GaButton
    >
    <template v-else>
      <GaButton :disabled="busy" :loading="busy" @click="createCloudProfile"
        >新建云端孕期档案</GaButton
      >
      <GaCard
        ><view class="ga-stack"
          ><text>已授权：{{ policy }}</text
          ><text>云端档案 {{ cloud.items.length }} 份</text
          ><text v-if="active"
            >当前：{{ active.id }} · 修订 {{ active.revision }}</text
          ><GaButton variant="text" :loading="busy" @click="revoke"
            >撤回云处理授权</GaButton
          ></view
        ></GaCard
      >
      <GaCard v-if="uploadable.length"
        ><view class="ga-stack"
          ><text class="ga-muted"
            >选择你本人拥有的本机档案，确认归属后导入；不会自动上传。</text
          ><picker
            mode="selector"
            :range="uploadable"
            range-key="label"
            @change="
              selectedLocal = uploadable[Number($event.detail.value)]?.id || ''
            "
            ><view class="ga-row"
              ><text>{{ selectedLocal || "选择待导入档案" }}</text
              ><text>选择</text></view
            ></picker
          ><GaButton
            :disabled="!selectedLocal || busy"
            :loading="busy"
            @click="beginUpload"
            >确认归属并导入</GaButton
          ></view
        ></GaCard
      >
      <GaCard v-if="cloud.items.length > 1"
        ><view class="ga-stack"
          ><text>选择云档案</text
          ><picker
            mode="selector"
            :range="cloud.items"
            range-key="id"
            :value="
              Math.max(
                0,
                cloud.items.findIndex((item) => item.id === cloud.activeId),
              )
            "
            @change="
              cloud.select(cloud.items[Number($event.detail.value)]?.id || '')
            "
            ><view class="ga-row"
              ><text>{{ active?.id || "选择云档案" }}</text
              ><text>切换</text></view
            ></picker
          ></view
        ></GaCard
      >
      <GaCard v-if="active"
        ><view class="ga-stack"
          ><text>基准：{{ active.profile.basis?.method || "待补充" }}</text
          ><text>生长记录 {{ active.profile.records.length }} 条</text
          ><text>工具测量 {{ active.profile.observations.length }} 条</text
          ><text>产检安排 {{ visibleAppointments.length }} 条</text
          ><GaButton variant="secondary" :loading="busy" @click="exportCloud"
            >导出云档案回执</GaButton
          ><GaButton variant="secondary" :loading="busy" @click="removeCloud"
            >删除云端档案</GaButton
          ></view
        ></GaCard
      >
      <GaCard v-if="active && cloud.canWrite"
        ><view class="ga-stack"
          ><text>孕期基准</text>
          <picker
            mode="selector"
            :range="['LMP', 'EDD', 'IVF', 'CRL', 'KNOWN_GA']"
            @change="
              basisMethod = (['LMP', 'EDD', 'IVF', 'CRL', 'KNOWN_GA'][
                Number($event.detail.value)
              ] || 'LMP') as PregnancyBasisInput['method']
            "
          >
            <view class="ga-row"
              ><text>{{ basisMethod }} 定年方式</text><text>选择</text></view
            >
          </picker>
          <GaDateField v-model="basisDate" label="定年日期" />
          <GaField
            v-if="basisMethod === 'IVF'"
            v-model="embryoAgeDays"
            label="移植胚胎日龄"
            unit="天"
          />
          <GaField
            v-if="basisMethod === 'CRL'"
            v-model="crlMm"
            label="头臀长 CRL"
            unit="mm"
          />
          <view v-if="basisMethod === 'KNOWN_GA'" class="ga-row"
            ><GaField v-model="knownWeeks" label="已知孕周" unit="周" /><GaField
              v-model="knownDays"
              label="额外天数"
              unit="天"
          /></view>
          <GaButton :disabled="busy" :loading="busy" @click="saveBasis"
            >计算并保存基准</GaButton
          ></view
        ></GaCard
      >
      <GaCard v-if="active && cloud.canWrite && active.profile.basis"
        ><view class="ga-stack"
          ><text>新增结构化生长测量</text>
          <GaDateField v-model="measurementDate" label="实际测量日期" />
          <GaField
            v-model="measurementGaDays"
            label="测量时孕周总天数"
            unit="天"
          />
          <picker
            mode="selector"
            :range="
              active.profile.fetusCount === 1 ? ['singleton'] : ['A', 'B']
            "
            @change="
              measurementFetus = (
                active?.profile.fetusCount === 1
                  ? 'singleton'
                  : ['A', 'B'][Number($event.detail.value)] || 'A'
              ) as 'singleton' | 'A' | 'B'
            "
            ><view class="ga-row"
              ><text>胎儿 {{ measurementFetus }}</text
              ><text>选择</text></view
            ></picker
          >
          <picker
            mode="selector"
            :range="['INTERGROWTH', 'CUHK']"
            @change="
              measurementStandard = (['INTERGROWTH', 'CUHK'][
                Number($event.detail.value)
              ] || 'INTERGROWTH') as ReferenceStandard
            "
            ><view class="ga-row"
              ><text>参考标准 {{ measurementStandard }}</text
              ><text>选择</text></view
            ></picker
          >
          <GaField
            v-for="metric in ['CRL', 'BPD', 'HC', 'AC', 'FL']"
            :key="metric"
            v-model="measurementValues[metric]"
            :label="metric"
            unit="cm"
          />
          <text class="ga-muted"
            >只填检查报告中已有的项目；数值按厘米记录，不计算估重或百分位。</text
          ><GaButton :disabled="busy" :loading="busy" @click="saveMeasurement"
            >确认保存测量</GaButton
          ></view
        ></GaCard
      >
      <GaCard v-if="active && recordList.length"
        ><view class="ga-stack"
          ><text>云端生长记录</text
          ><text v-for="record in recordList" :key="record.id" class="ga-muted"
            >{{ record.date }} · {{ record.gaDays }} 天 ·
            {{ record.fetus || "singleton" }} ·
            {{
              Object.entries(record.measurements)
                .map(([key, value]) => `${key} ${value} cm`)
                .join(" / ")
            }}</text
          ></view
        ></GaCard
      >
      <GaCard v-if="active && observationList.length"
        ><view class="ga-stack"
          ><text>工具观察 {{ observationList.length }} 条</text
          ><text v-for="item in observationList" :key="item.id" class="ga-muted"
            >{{ item.tool }} · {{ item.date }} · {{ item.status }} ·
            {{ item.unit }}</text
          ></view
        ></GaCard
      >
      <GaCard v-if="active && cloud.canWrite"
        ><view class="ga-stack"
          ><text>新增或更新结构化产检安排</text>
          <picker
            mode="selector"
            :range="[
              '新建安排',
              ...visibleAppointments.map((item) => `${item.date} ${item.time}`),
            ]"
            @change="selectAppointment(Number($event.detail.value))"
            ><view class="ga-row"
              ><text>{{ appointmentId ? "更新所选安排" : "新建安排" }}</text
              ><text>选择</text></view
            ></picker
          >
          <picker
            mode="selector"
            :range="['planned', 'booked', 'completed', 'skipped']"
            @change="
              appointmentStatus = ([
                'planned',
                'booked',
                'completed',
                'skipped',
              ][Number($event.detail.value)] ||
                'planned') as typeof appointmentStatus
            "
            ><view class="ga-row"
              ><text>安排状态 {{ appointmentStatus }}</text
              ><text>选择</text></view
            ></picker
          >
          <GaDateField v-model="appointmentDate" label="产检日期" />
          <GaField
            v-model="appointmentTime"
            label="产检时间"
            placeholder="HH:mm"
            type="text"
          />
          <GaButton :disabled="busy" :loading="busy" @click="saveAppointment"
            >确认保存安排</GaButton
          ></view
        ></GaCard
      >
      <GaCard v-if="active && visibleAppointments.length"
        ><view class="ga-stack"
          ><text>云端产检安排</text
          ><text
            v-for="item in visibleAppointments"
            :key="item.id"
            class="ga-muted"
            >{{ item.date }} {{ item.time }} · {{ item.status }}</text
          ></view
        ></GaCard
      >
      <GaCard
        ><view class="ga-stack"
          ><text>从云档案回执导入草稿</text
          ><textarea
            v-model="exportText"
            class="cloud-import"
            placeholder="粘贴此前导出的云档案回执"
          /><GaButton variant="secondary" @click="restoreText(exportText)"
            >载入草稿</GaButton
          ><GaButton
            v-if="cloud.draft"
            :disabled="busy || !cloud.canWrite"
            :loading="busy"
            @click="saveRestoredDraft"
            >确认归属并新建云档案</GaButton
          ></view
        ></GaCard
      >
    </template>
    <text v-if="cloud.error || feedback" class="cloud-error" role="alert">{{
      cloud.error || feedback
    }}</text>
    <text v-if="lastSaved" class="cloud-saved" role="status">{{
      lastSaved
    }}</text>
    <text class="ga-muted"
      >云状态仅在本次会话内存中；退出或换账号立即清理。本机备份和清理请在隐私与数据中手动操作。</text
    >
  </view>
</template>
<style scoped>
.cloud-import {
  min-height: 120px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 12px;
}
.cloud-error {
  color: var(--danger);
}
.cloud-saved {
  color: var(--success);
}
</style>
// #endif
