<script setup lang="ts">
/** 云档案深链：微信云构建下需要有效登录，其他目标保持本机说明。 */
// #ifdef MP-WEIXIN
import { computed } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { useCloudRecordsStore } from "../../store/cloud-records";
import { useAccountStore } from "../../store/account";
import { releaseFeatures } from "../../config/features";
import { clearCloudDraft } from "../../utils/cloud-records-ui";
import GaPage from "../../components/GaPage.vue";
import GaCloudRecords from "../../components/GaCloudRecords.vue";
import GaNotice from "../../components/GaNotice.vue";
const cloud = useCloudRecordsStore();
const account = useAccountStore();
const ready = computed(
  () => releaseFeatures.cloudRecordsEnabled && account.authenticated,
);
onShow(() => clearCloudDraft());
onLoad((query) => {
  const id = String(query?.id ?? "");
  if (ready && id) void cloud.detail(id).catch(() => {});
});
// #endif
</script>
<template>
  <!-- #ifdef MP-WEIXIN -->
  <GaPage title="云档案导入" back :requires-account="true" server-only>
    <GaNotice
      v-if="!releaseFeatures.cloudRecordsEnabled"
      title="当前版本仅在本机使用"
      text="云档案仅在启用微信云构建的客户端提供；本机档案可继续正常使用。"
    />
    <GaCloudRecords v-else />
  </GaPage>
  <!-- #endif -->
  <!-- #ifndef MP-WEIXIN -->
  <GaPage title="本机档案" back
    ><GaNotice
      title="当前版本仅在本机使用"
      text="云档案未启用；计算与本机档案不受影响。"
    />
  </GaPage>
  <!-- #endif -->
</template>
