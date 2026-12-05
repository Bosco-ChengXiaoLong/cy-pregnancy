<script setup lang="ts">
/**
 * 应用根组件：在启动时恢复本地状态，并加载所有页面共用的样式；具体页面由 pages.json 注册。
 * <script setup> 中的顶层变量、函数和导入可直接在模板里使用，不需要再写 data、methods 或 return。
 */
import { onLaunch } from "@dcloudio/uni-app";
import { useAppStore } from "./store/app";
import { useProfileStore } from "./store/profile";
import { useAccountStore } from "./store/account";
import { useWorkspaceStore } from "./store/workspace";
import { releaseFeatures } from "./config/features";
import { preserveLegacyHealthSnapshot } from "./utils/legacy-health-storage";
// #ifdef MP-WEIXIN
import { useCloudRecordsStore } from "./store/cloud-records";
// #endif
// onLaunch 是 uni-app 应用启动钩子；云档案构建先恢复账号并隐藏旧健康数据，再初始化档案状态。
onLaunch(() => {
  if (releaseFeatures.cloudRecordsEnabled) {
    const account = useAccountStore();
    account.hydrate();
    preserveLegacyHealthSnapshot();
    useAppStore().hydrate();
    useProfileStore().hydrate();
    useWorkspaceStore().hydrate();
    const cloud = useCloudRecordsStore();
    if (account.authenticated) {
      void account.verify().then(() => {
        if (account.authenticated) void cloud.initialize();
      });
    }
    return;
  }
  useAppStore().hydrate();
  useProfileStore().hydrate();
  useAccountStore().hydrate();
});
</script>
<style lang="scss">
@import "./styles/tokens.scss";
@import "./styles/glass.scss";
@import "./styles/base.scss";
</style>
