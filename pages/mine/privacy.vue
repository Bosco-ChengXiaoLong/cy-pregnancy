<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import GaPage from "../../components/GaPage.vue";
import GaCard from "../../components/GaCard.vue";
import GaButton from "../../components/GaButton.vue";
import GaLinkRow from "../../components/GaLinkRow.vue";
import GaNotice from "../../components/GaNotice.vue";
import { openWechatPrivacy } from "../../utils/wechatPrivacy";
import { releaseFeatures } from "../../config/features";
import { useAccountStore } from "../../store/account";
// #ifdef MP-WEIXIN
import { useCloudRecordsStore } from "../../store/cloud-records";
import { useProfileStore } from "../../store/profile";
import { useWorkspaceStore } from "../../store/workspace";
// #endif
import { confirmAction, notify } from "../../utils/feedback";
import { cloudRecordsEnabled } from "../../utils/cloud-records-ui";
import {
  clearLegacyHealthSnapshot,
  readLegacyHealthSnapshot,
} from "../../utils/legacy-health-storage";

const error = ref("");
const busy = ref(false);
const account = useAccountStore();
const cloudEnabled = cloudRecordsEnabled();
// #ifdef MP-WEIXIN
const cloud = cloudEnabled ? useCloudRecordsStore() : null;
const profile = cloudEnabled ? useProfileStore() : null;
const workspace = cloudEnabled ? useWorkspaceStore() : null;
const cloudCount = computed(() => cloud?.items.length ?? 0);
onShow(() => {
  if (cloud?.signedIn) void cloud.initialize();
});

async function login() {
  await account.login();
  if (account.authenticated) await cloud?.initialize();
}

async function revokeCloudConsent() {
  if (!cloud?.accepted) return;
  if (
    !(await confirmAction(
      "撤回云健康档案授权？",
      "系统会停止自动同步并清除本机显示的账号档案。已保存的云端数据会保留；你可在重新授权后导出或删除。",
    ))
  )
    return;
  busy.value = true;
  try {
    if (await cloud.setConsent(false)) notify("已撤回云处理授权", "success");
    else error.value = cloud.error || "撤回授权未完成，请重试";
  } finally {
    busy.value = false;
  }
}

async function exportCloudData() {
  if (!cloud?.accepted || !cloud.items.length || busy.value) return;
  if (
    !(await confirmAction(
      "复制云端健康数据备份？",
      "备份包含孕期基准、结构化测量、工具观察和产检安排。复制后请保存到你信任的私密位置。",
    ))
  )
    return;
  busy.value = true;
  error.value = "";
  try {
    const records = [];
    for (const item of cloud.items) {
      const record = await cloud.exportRecord(item.id);
      if (!record) throw new Error(cloud.error || "云端导出未完成");
      records.push(record);
    }
    uni.setClipboardData({
      data: JSON.stringify(
        { schemaVersion: 1, exportedAt: new Date().toISOString(), records },
        null,
        2,
      ),
      success: () => notify("云端健康数据已复制", "success"),
      fail: () => (error.value = "复制失败，云端数据未改变"),
    });
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "云端导出失败，请重试";
  } finally {
    busy.value = false;
  }
}

async function deleteCloudData() {
  if (!cloud?.accepted || !cloud.items.length || busy.value) return;
  if (
    !(await confirmAction(
      "永久删除账号云健康档案？",
      `将删除此账号的 ${cloud.items.length} 份云档案，并清除此设备当前显示的账号健康记录。此操作无法撤销。`,
    ))
  )
    return;
  busy.value = true;
  error.value = "";
  try {
    for (const item of [...cloud.items]) {
      const deleted = await cloud.remove(item.id, item.revision);
      if (!deleted)
        throw new Error(cloud.error || "云档案删除未完成，请刷新后重试");
    }
    const hadLegacySnapshot = !!readLegacyHealthSnapshot();
    const legacyCleared = !hadLegacySnapshot || clearLegacyHealthSnapshot();
    profile?.clearLocal();
    workspace?.publishHealthRecords([], []);
    notify("账号云健康档案已删除", "success");
    if (!legacyCleared) {
      await cloud.setConsent(false);
      error.value =
        "云端档案已删除，但旧版本机副本清理失败；已暂停自动同步，请联系支持处理";
    }
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "云档案删除失败，请重试";
  } finally {
    busy.value = false;
  }
}
// #endif
</script>
<template>
  <GaPage
    :title="
      releaseFeatures.accountEnabled ? '登录与个人信息说明' : '个人信息说明'
    "
    back
  >
    <GaCard v-if="!releaseFeatures.accountEnabled">
      <view class="ga-stack">
        <text>运营者：程晓龙（个人）</text>
        <text>联系邮箱：chengxiaolongxxx@163.com</text>
        <text>更新日期：2026年10月30日</text>
        <text>无需登录</text>
        <text
          >当前版本不启用微信登录，不收集头像、昵称、手机号、位置或通讯录。计算、测量记录与孕期档案均可直接使用。</text
        >
        <text>记录仅保存在本机</text>
        <text
          >孕期基准、测量记录、安排、偏好和草稿保存在当前设备，不上传服务器。清理小程序数据、卸载或更换设备可能导致记录丢失。</text
        >
        <text>数据管理</text>
        <text
          >可在“隐私与数据”中导出或删除本机记录。导出内容包含健康信息，请只保存到你信任的私密位置；共享设备时请妥善管理记录。</text
        >
      </view>
    </GaCard>
    <GaCard v-else>
      <view class="ga-stack">
        <text>游客模式</text>
        <text
          >默认不登录，不请求头像、昵称、手机号、位置或通讯录。计算和知识浏览无需账号。云档案微信版本中的游客健康记录只在当前运行会话保留；关闭并重新进入后不会恢复。</text
        >
        <text>微信账号</text>
        <text
          >进入档案后由你主动点击微信登录。一次性凭证交由微信验证；账号用于识别当前用户，登录凭据用于维持会话。</text
        >
        <text>头像和昵称</text>
        <text
          >登录后可自愿选择或填写，用于账号展示。保存时上传并进行内容检查；你可在资料页清除，也可始终使用默认头像和名称。</text
        >
        <template v-if="releaseFeatures.cloudRecordsEnabled">
          <text>云健康档案与自动同步</text>
          <text
            >首次同步前会单独说明用途并征得授权。授权后登录时自动恢复本人云端历史，之后自动同步孕期基准、结构化测量、工具观察及产检日期、时间和状态。不会上传昵称、头像、医院地点、备注、图片或草稿。较早版本的授权不包含自动同步，需要重新确认。</text
          >
          <text>授权管理与数据权利</text>
          <text
            >可在下方查看授权状态，并单独撤回授权、导出或删除账号云健康数据。仅从此设备移除会清除此设备的档案副本并保存本机隐藏标记，云端和其他设备不受影响；可在云档案页明确恢复到此设备。撤回授权后停止自动同步并清除本机显示的账号档案，云端副本会保留，直到你主动删除。</text
          >
        </template>
        <template v-else>
          <text>本机健康记录</text>
          <text
            >孕期记录仅保存在当前设备，不上传服务器；退出或切换微信账号不会清除本机记录。共享设备时请及时导出或清理。</text
          >
        </template>
        <text>授权和退出</text>
        <text
          >拒绝资料授权不影响工具或已登录账号。平台需要隐私授权时由微信提示；退出登录清除本机凭据并尝试撤销当前服务端会话。</text
        >
      </view>
    </GaCard>

    <!-- #ifdef MP-WEIXIN -->
    <GaCard v-if="cloudEnabled">
      <view class="ga-stack">
        <text>账号云数据管理</text>
        <GaNotice
          v-if="!account.authenticated"
          title="请登录后管理云数据"
          text="登录只验证账号；首次查看或同步健康档案前仍需单独授权。"
        />
        <GaButton
          v-if="!account.authenticated"
          :loading="account.busy"
          @click="login"
          >微信登录</GaButton
        >
        <template v-else-if="cloud?.accepted">
          <text
            >云端档案 {{ cloudCount }} 份 ·
            {{ cloud.syncMessage || "授权有效" }}</text
          >
          <GaButton
            variant="secondary"
            :disabled="busy || !cloudCount"
            :loading="busy"
            @click="exportCloudData"
            >导出云端健康数据</GaButton
          >
          <GaButton
            variant="secondary"
            :disabled="busy || !cloudCount"
            :loading="busy"
            @click="deleteCloudData"
            >删除账号云健康档案</GaButton
          >
          <GaButton
            variant="text"
            :disabled="busy"
            :loading="busy"
            @click="revokeCloudConsent"
            >撤回云处理授权</GaButton
          >
        </template>
        <GaNotice
          v-else
          title="尚未授权云健康档案处理"
          text="授权前不会读取云端档案。你可前往档案页阅读范围说明并选择是否开启自动同步。"
        />
        <GaLinkRow title="前往云档案" url="/pages/profile/index" />
      </view>
    </GaCard>
    <!-- #endif -->

    <GaButton
      variant="secondary"
      @click="openWechatPrivacy((message) => (error = message))"
      >查看微信隐私保护指引</GaButton
    >
    <GaNotice v-if="error" title="数据管理提示" :text="error" />
    <GaLinkRow title="管理本机数据与导出" url="/pages/mine/data" />
  </GaPage>
</template>
