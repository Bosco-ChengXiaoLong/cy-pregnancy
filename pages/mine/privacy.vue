<script setup lang="ts">
import { ref } from "vue";
import GaPage from "../../components/GaPage.vue";
import GaCard from "../../components/GaCard.vue";
import GaButton from "../../components/GaButton.vue";
import GaLinkRow from "../../components/GaLinkRow.vue";
import GaNotice from "../../components/GaNotice.vue";
import { openWechatPrivacy } from "../../utils/wechatPrivacy";
import { releaseFeatures } from "../../config/features";
const error = ref("");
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
    <GaCard v-else
      ><view class="ga-stack">
        <text>游客模式</text
        ><text
          >默认不登录，不请求头像、昵称、手机号、位置或通讯录。计算和知识浏览无需账号。</text
        >
        <text>微信账号</text
        ><text
          >进入档案后由你主动点击微信登录。一次性凭证交由微信验证；账号用于识别当前用户，登录凭据用于维持会话。</text
        >
        <text>头像和昵称</text
        ><text
          >登录后可自愿选择或填写，用于账号展示。保存时上传并进行内容检查，检查通过后在服务端保存；你可在资料页清除，也可始终使用默认头像和名称。</text
        >
        <template v-if="releaseFeatures.cloudRecordsEnabled">
          <text>云健康档案</text
          ><text
            >本机记录不会自动上传。你需要单独确认云档案用途，并明确选择本人档案后确认导入；不上传昵称、头像、图片或备注。可在云档案页面查看、导出或删除云端记录。</text
          >
        </template>
        <template v-else>
          <text>本机健康记录</text
          ><text
            >孕期记录仅保存在当前设备，不上传服务器；退出或切换微信账号不会清除本机记录。共享设备时请及时导出或清理。</text
          >
        </template>
        <text>授权和退出</text
        ><text
          >拒绝资料授权不影响工具或已登录账号。平台需要隐私授权时由微信提示；退出登录清除本机凭据并尝试撤销当前服务端会话。</text
        >
      </view></GaCard
    >
    <GaButton
      variant="secondary"
      @click="openWechatPrivacy((message) => (error = message))"
      >查看微信隐私保护指引</GaButton
    >
    <GaNotice v-if="error" title="查看提示" :text="error" />
    <GaLinkRow title="管理本机数据与导出" url="/pages/mine/data" />
  </GaPage>
</template>
