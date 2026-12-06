/** 微信构建默认开放云档案；其他发行目标继续使用本机能力范围。 */
import { isReleaseRouteAvailable as routeAvailable } from "./release-routes";

const flag = (value: unknown) => value === "true";
// 全局 VITE_ENABLE_SERVER 保持关闭；账号、云档案、知识各自判断。
// 云档案只认微信目标构建，且必须显式开启独立开关，H5/离线不产生任何账号请求。
// #ifdef MP-WEIXIN
const wechatTarget = true;
// #endif

export const releaseFeatures = {
  serverEnabled: flag(import.meta.env?.VITE_ENABLE_SERVER),
  h5AuthEnabled: flag(import.meta.env?.VITE_ENABLE_H5_AUTH),
  // H5账号与微信云档案均可单独开启，不隐式启用全局知识能力。
  get accountEnabled() {
    return this.serverEnabled || this.cloudRecordsEnabled || this.h5AuthEnabled;
  },
  get accountRoutesEnabled() {
    return this.serverEnabled || this.h5AuthEnabled || this.cloudRecordsEnabled;
  },

  knowledgeEnabled: flag(import.meta.env?.VITE_ENABLE_SERVER),
  // H5/本机包为 false；微信包的 Vite define 在构建时注入常量以消除云代码。
  cloudRecordsEnabled:
    wechatTarget &&
    import.meta.env?.VITE_ENABLE_WECHAT_CLOUD_RECORDS === "true",
  // 云档案构建的小程序游客数据仅驻留内存；H5 即使开启同步仍保留本机副本。
  cloudRecordsVolatile: flag(import.meta.env?.VITE_CLOUD_RECORDS_VOLATILE),
};

/** 本机首版只公开已完成的日期、测量记录与档案流程；旧深链也使用相同范围。 */
export function isReleaseRouteAvailable(url: string) {
  return routeAvailable(url, releaseFeatures.accountRoutesEnabled);
}
