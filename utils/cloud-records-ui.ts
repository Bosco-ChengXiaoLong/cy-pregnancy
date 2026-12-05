/** 云档案 UI 门面：微信外始终返回 false，页面不接触云状态。 */
// #ifdef MP-WEIXIN
import { useCloudRecordsStore } from "../store/cloud-records";
import { releaseFeatures } from "../config/features";
// #endif

export function cloudRecordsEnabled(): boolean {
  // #ifdef MP-WEIXIN
  return releaseFeatures.cloudRecordsEnabled;
  // #endif
  // #ifndef MP-WEIXIN
  return false;
  // #endif
}

export function clearCloudDraft(): void {
  // #ifdef MP-WEIXIN
  try {
    useCloudRecordsStore().clear(false);
  } catch {}
  // #endif
}

export async function persistCloudConsent(agree: boolean): Promise<boolean> {
  // #ifdef MP-WEIXIN
  return useCloudRecordsStore().setConsent(agree);
  // #endif
  // #ifndef MP-WEIXIN
  return false;
  // #endif
}
