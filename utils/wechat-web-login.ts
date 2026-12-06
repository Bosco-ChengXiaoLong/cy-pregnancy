export type WebLoginEnvironment =
  | "desktop"
  | "wechat-mobile"
  | "external-mobile";

export function classifyWebLoginEnvironment(userAgent: string): WebLoginEnvironment {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
  if (!mobile) return "desktop";
  return /MicroMessenger/i.test(userAgent) ? "wechat-mobile" : "external-mobile";
}

export function webLoginReturnPath(location: {
  pathname: string;
  search: string;
  hash: string;
}): string {
  return `${location.pathname}${location.search}${location.hash}`;
}

export function terminalLoginStatusText(
  status: "CANCELLED" | "EXPIRED" | "FAILED" | "CONSUMED",
): string {
  if (status === "EXPIRED") return "二维码已过期，请重新获取";
  if (status === "CANCELLED") return "登录已取消";
  return "微信验证未完成，请重新登录";
}
