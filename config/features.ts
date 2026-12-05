/** 首版本机模式；服务器备案及联调完成后显式设置为 true，再重新构建。 */
import { isReleaseRouteAvailable as routeAvailable } from "./release-routes";

const flag = (value: unknown) => value === "true";
// 全局 VITE_ENABLE_SERVER 保持关闭；账号、云档案、知识各自判断。
// 云档案只认微信目标构建，且必须显式开启独立开关，H5/离线不产生任何账号请求。
// #ifdef MP-WEIXIN
const wechatTarget = true;
// #endif

export const releaseFeatures = {
  serverEnabled: flag(import.meta.env?.VITE_ENABLE_SERVER),
  // 微信云档案需要账号会话，但不开启全局服务/知识/资料等能力。
  get accountEnabled() {
    return this.serverEnabled || this.cloudRecordsEnabled;
  },
  knowledgeEnabled: flag(import.meta.env?.VITE_ENABLE_SERVER),
  // H5/本机包为 false；微信包的 Vite define 在构建时注入常量以消除云代码。
  cloudRecordsEnabled:
    wechatTarget &&
    import.meta.env?.VITE_ENABLE_WECHAT_CLOUD_RECORDS === "true",
};

/** 本机首版只公开已完成的日期、测量记录与档案流程；旧深链也使用相同范围。 */
export function isReleaseRouteAvailable(url: string) {
  return routeAvailable(url, releaseFeatures.serverEnabled);
}
