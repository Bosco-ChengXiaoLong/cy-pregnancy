<script setup lang="ts">
/**
 * 关于页面：展示产品信息与使用边界，复用统一页面容器和说明组件。
 * <script setup> 中的顶层变量、函数和导入可直接在模板里使用，不需要再写 data、methods 或 return。
 */
import { version } from "../../package.json";
import { REFERENCE_VERSION } from "../../data/references";
import GaPage from "../../components/GaPage.vue";
import GaCard from "../../components/GaCard.vue";
import GaNotice from "../../components/GaNotice.vue";
import GaLinkRow from "../../components/GaLinkRow.vue";
import { releaseFeatures } from "../../config/features";
</script>
<template>
  <GaPage title="关于" back disclaimer
    ><GaNotice
      title="春雨孕算工具"
      text="孕期日期换算、测量记录、参考资料与沟通辅助。不是诊断、处方或治疗服务。" /><GaCard
      ><view class="ga-stack"
        ><text>应用版本 {{ version }}</text
        ><text class="ga-muted">参考版本 {{ REFERENCE_VERSION }}</text
        ><text>运营者：程晓龙（个人）</text
        ><text>联系邮箱：chengxiaolongxxx@163.com</text
        ><text>使用范围：日期换算与记录管理，不提供诊断或治疗建议</text
        ><text>当前服务：{{
          releaseFeatures.cloudRecordsEnabled
            ? "微信云档案已接入，写入需单独授权"
            : releaseFeatures.serverEnabled
              ? "账号服务已接通，健康记录保存在本机"
              : "本机使用，未接通云端 / OCR"
        }}</text></view
      ></GaCard
    ><GaLinkRow
      v-if="releaseFeatures.serverEnabled"
      title="参考文献与使用范围"
      url="/pages/mine/references" /><GaLinkRow
      title="隐私与本地数据"
      url="/pages/mine/data" /><GaLinkRow
      title="个人信息与联系方式"
      url="/pages/mine/privacy"
  /></GaPage>
</template>
