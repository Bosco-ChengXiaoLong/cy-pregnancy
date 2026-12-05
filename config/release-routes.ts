/** 构建插件与页面导航共同使用的公开范围，避免两端规则不一致。 */
export function isReleaseRouteAvailable(url: string, serverEnabled: boolean) {
  if (serverEnabled) return true;
  const route = url.replace(/^\//, "").split("?")[0];
  return !/^(pages\/(tools|knowledge|services)\/|pages\/mine\/(account|feedback|feedback-history)$)/.test(
    route,
  );
}

/** 云档案与本地档案共用旧路由；只有 build gate 打开时这些路由才有云能力。 */
export function isCloudRecordsRoute(url: string) {
  const route = url.replace(/^\//, "").split("?")[0];
  return [
    "pages/profile/index",
    "pages/profile/detail",
    "pages/profile/manage",
    "pages/pregnancy/edd",
    "pages/pregnancy/dates",
    "pages/growth/biometry",
    "pages/growth/chart",
    "pages/timeline/index",
    "pages/timeline/detail",
  ].includes(route);
}
