<script setup lang="ts">
/**
 * 我的页面：专业版/白话版的唯一切换入口；主题与单位等独立偏好在设置页面维护。
 * <script setup> 中的顶层变量、函数和导入可直接在模板里使用，不需要再写 data、methods 或 return。
 */
import { useProfileStore } from "../../store/profile";
import GaCard from "../../components/GaCard.vue";
import GaModeSwitch from "../../components/GaModeSwitch.vue";
import GaNotice from "../../components/GaNotice.vue";
import GaLinkRow from "../../components/GaLinkRow.vue";
import GaIcon from "../../components/GaIcon.vue";
import GaButton from "../../components/GaButton.vue";
import { useAccountStore } from "../../store/account";
import GaAccountSummary from "../../components/GaAccountSummary.vue";
// #ifdef MP-WEIXIN
import { cloudRecordsEnabled } from "../../utils/cloud-records-ui";
// #endif
import {
  releaseFeatures,
  isReleaseRouteAvailable,
} from "../../config/features";
withDefaults(defineProps<{ active?: boolean }>(), { active: true });
const account = useAccountStore();
const profile = useProfileStore();
let cloudOnly = false;
// #ifdef MP-WEIXIN
cloudOnly = cloudRecordsEnabled();
// #endif
const links = [
  ["通用偏好", "/pages/mine/preferences", "主题、长度单位与默认标准"],
  ["当前孕期档案", "/pages/profile/detail", "查看基准与原始输入"],
  releaseFeatures.serverEnabled
    ? [
        "同步与备份",
        "/pages/services/index?kind=sync",
        "本地可用，云服务未接通",
      ]
    : ["本机备份", "/pages/mine/data", "导出与管理当前设备的记录"],
  ["隐私与数据", "/pages/mine/data", "按范围导出与删除"],
  [
    releaseFeatures.accountEnabled ? "登录与云档案说明" : "个人信息说明",
    "/pages/mine/privacy",
    cloudOnly
      ? "账号与云档案用途、独立授权和本机数据导入"
      : releaseFeatures.serverEnabled
        ? "微信身份、头像昵称与本机记录"
        : "本机保存与数据使用说明",
  ],
  ["反馈", "/pages/mine/feedback", "本机草稿，尚未发送"],
  ["参考文献", "/pages/mine/references", "来源、版本与模型边界"],
  ["关于", "/pages/mine/about", "版本、用途及提供方状态"],
].filter(
  (link) =>
    isReleaseRouteAvailable(link[1]) &&
    !(
      cloudOnly &&
      ["/pages/profile/detail", "/pages/profile/manage"].includes(link[1])
    ),
);
// #ifdef MP-WEIXIN
if (cloudRecordsEnabled())
  links.push([
    "云健康档案",
    "/pages/profile/import",
    "本人授权、导入、导出和删除",
  ]);
// #endif
</script>
<template>
  <view class="ga-stack"
    ><GaAccountSummary v-if="account.authenticated && active" /><GaCard
      v-else
      variant="hero"
      ><view class="ga-stack"
        ><view class="ga-row"
          ><text class="mine-title">我的</text
          ><GaIcon name="hero-user" :size="32" /></view
        ><text
          >{{
            cloudOnly
              ? account.authenticated
                ? "已登录"
                : "游客使用"
              : releaseFeatures.serverEnabled
                ? "游客使用"
                : "本机使用"
          }}<template v-if="!cloudOnly">
            · 本机已有 {{ profile.records.length }} 次生长记录</template
          ></text
        ><text class="mine-caption">{{
          cloudOnly
            ? "工具和已开放知识无需登录；孕期档案需登录，云存储另行授权"
            : releaseFeatures.serverEnabled
              ? "工具和知识可直接使用，进入档案后可选择微信登录"
              : "无需登录，计算与档案均可直接使用；记录仅保存在当前设备"
        }}</text
        ><GaButton
          v-if="cloudOnly && !account.authenticated"
          :loading="account.busy"
          @click="account.login()"
          >微信登录</GaButton
        ><GaNotice
          v-if="cloudOnly && account.error"
          title="登录未完成"
          :text="account.error"
        /></view
      ></GaCard
    ><GaNotice
      title="选择适合你的表达"
      text="专业版保留术语与详细数据；白话版增加解释。选择对所有页面生效，已填写数值和历史快照保持不变。" /><GaModeSwitch /><GaNotice
      title="显示偏好对全局生效"
      text="仅在这里设置说明方式。返回任意工具、档案和知识页面后均使用当前选择。" /><GaLinkRow
      v-for="link in links"
      :key="link[0]"
      :title="link[0]"
      :subtitle="link[2]"
      :url="link[1]"
  /></view>
</template>
<style scoped>
.mine-title {
  font-size: 25px;
  font-weight: 600;
}
.mine-caption {
  font-size: 12px;
}
</style>
