<script setup lang="ts">
// #ifdef MP-WEIXIN
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { useCloudRecordsStore } from "../store/cloud-records";
import { notify } from "../utils/feedback";
import GaCard from "./GaCard.vue";
import GaButton from "./GaButton.vue";
import GaLinkRow from "./GaLinkRow.vue";
import GaNotice from "./GaNotice.vue";

const cloud = useCloudRecordsStore();
const busy = ref(false);
const profiles = computed(() => cloud.visibleItems.map((item) => item.profile));
const recordCount = computed(() =>
  profiles.value.reduce((count, profile) => count + profile.records.length, 0),
);
const observationCount = computed(() =>
  profiles.value.reduce(
    (count, profile) => count + profile.observations.length,
    0,
  ),
);
const appointmentCount = computed(() =>
  profiles.value.reduce(
    (count, profile) => count + profile.appointments.length,
    0,
  ),
);
const statusLabel = computed(() => {
  const labels = {
    idle: "等待同步",
    "consent-required": "等待授权",
    loading: "正在恢复",
    syncing: "正在同步",
    synced: "已同步",
    failed: "同步失败",
    conflict: "发现版本冲突",
  } as const;
  return labels[cloud.syncState];
});

onShow(() => {
  if (cloud.signedIn) void cloud.initialize();
});

async function acceptAndSync() {
  if (busy.value) return;
  busy.value = true;
  try {
    if (await cloud.acceptAndSync()) notify("云档案已恢复并同步", "success");
  } finally {
    busy.value = false;
  }
}

async function retrySync() {
  if (busy.value) return;
  busy.value = true;
  try {
    if (await cloud.retrySync()) notify("档案已同步", "success");
  } finally {
    busy.value = false;
  }
}
// #endif
</script>
<template>
  <!-- #ifdef MP-WEIXIN -->
  <view class="ga-stack">
    <GaNotice
      v-if="!cloud.accepted"
      title="开启云档案自动同步前，请先单独授权"
      text="授权后，系统会恢复你账号中的历史档案，并自动同步本机孕期基准、结构化测量、工具观察，以及产检日期、时间和状态。昵称、头像、医院地点、备注、图片和草稿不会上传。登录不等于健康数据授权。"
    />
    <GaButton
      v-if="!cloud.accepted && cloud.signedIn"
      :loading="busy || cloud.syncState === 'loading'"
      @click="acceptAndSync"
      >同意并开启自动同步</GaButton
    >
    <GaNotice
      v-if="!cloud.signedIn"
      title="请先登录"
      text="登录后可查看本人云档案。"
    />

    <template v-if="cloud.accepted">
      <GaCard>
        <view class="ga-stack">
          <text class="summary-title">云档案统计</text>
          <text>账号云端档案 {{ cloud.items.length }} 份</text>
          <text>此设备显示 {{ cloud.visibleItems.length }} 份 · 已移除 {{ cloud.hiddenItems.length }} 份</text>
          <text>生长测量 {{ recordCount }} 条</text>
          <text>工具观察 {{ observationCount }} 条</text>
          <text>结构化产检安排 {{ appointmentCount }} 条</text>
          <text class="ga-muted" role="status">
            {{ statusLabel
            }}<template v-if="cloud.syncedAt && cloud.syncState === 'synced'">
              · {{ cloud.syncedAt }}</template
            >
          </text>
          <text v-if="cloud.syncMessage" class="ga-muted">{{
            cloud.syncMessage
          }}</text>
        </view>
      </GaCard>

      <GaCard v-if="cloud.visibleItems.length">
        <view class="ga-stack">
          <text class="summary-title">档案概览</text>
          <view
            v-for="item in cloud.visibleItems"
            :key="item.id"
            class="profile-summary"
          >
            <text>{{
              item.profile.state === "active" ? "当前档案" : "历史档案"
            }}</text>
            <text
              >档案修订 {{ item.revision }} ·
              {{ item.profile.fetusCount }} 胎</text
            >
            <text>基准：{{ item.profile.basis?.method || "待补充" }}</text>
            <text
              >生长测量 {{ item.profile.records.length }} 条 · 观察
              {{ item.profile.observations.length }} 条</text
            >
            <text>产检安排 {{ item.profile.appointments.length }} 条</text>
            <GaButton
              variant="text"
              :disabled="busy"
              @click="cloud.hideOnDevice(item.id)"
              >仅从此设备移除</GaButton
            >
          </view>
        </view>
      </GaCard>
      <GaNotice
        v-if="!cloud.visibleItems.length"
        title="此设备没有显示的云档案"
        text="云端档案仍保存在账号中；如曾从此设备移除，可在下方明确恢复。"
      />
      <GaCard v-if="cloud.hiddenItems.length">
        <view class="ga-stack">
          <text class="summary-title">已从此设备移除</text>
          <view
            v-for="item in cloud.hiddenItems"
            :key="item.id"
            class="profile-summary"
          >
            <text>{{ item.profile.state === "active" ? "当前档案" : "历史档案" }}</text>
            <text>档案修订 {{ item.revision }} · {{ item.profile.fetusCount }} 胎</text>
            <GaButton
              variant="secondary"
              :disabled="busy"
              @click="cloud.restoreOnDevice(item.id)"
              >恢复到此设备</GaButton
            >
          </view>
        </view>
      </GaCard>

      <GaButton
        v-if="cloud.syncState === 'failed'"
        variant="secondary"
        :loading="busy"
        @click="retrySync"
        >重试自动同步</GaButton
      >
      <GaNotice
        v-if="cloud.syncState === 'conflict'"
        title="需要核对另一台设备的修改"
        text="本机会话内容仍保留，系统没有覆盖冲突记录。请保持当前页面并联系账号管理入口处理。"
      />
    </template>
    <text v-if="cloud.error" class="cloud-error" role="alert">{{
      cloud.error
    }}</text>
    <GaLinkRow title="隐私、授权与云数据管理" url="/pages/mine/privacy" />
    <text class="ga-muted"
      >云档案只在当前登录账号内显示；退出或切换账号后会清除本机可见的账号档案。</text
    >
  </view>
  <!-- #endif -->
</template>
<style scoped>
.summary-title {
  font-weight: 600;
}
.profile-summary {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.cloud-error {
  color: var(--danger);
}
</style>
