import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { checkMpPackage } from "./check-mp-package.mjs";
import { checkDirectory } from "./check-wxss.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const apiBase =
  process.env.VITE_API_BASE_URL || "https://api.chunyunc.top/api/v1";
if (!apiBase.startsWith("https://")) {
  throw new Error("微信联网发行包必须使用 HTTPS 的 VITE_API_BASE_URL");
}

const build = spawnSync(
  process.execPath,
  ["scripts/uni.mjs", "build", "-p", "mp-weixin"],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_ENABLE_SERVER: "false",
      VITE_ENABLE_WECHAT_CLOUD_RECORDS: "true",
      VITE_API_BASE_URL: apiBase,
    },
  },
);
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const output = resolve(root, "unpackage/dist/build/mp-weixin");
const packageCheck = checkMpPackage(output);
const featuresBundle = readFileSync(resolve(output, "config/features.js"), "utf8");
const apiBundle = readFileSync(resolve(output, "api/http.js"), "utf8");
if (!/cloudRecordsEnabled:\s*!0/.test(featuresBundle)) {
  throw new Error("微信联网发行包未启用云档案，请检查构建目标与云能力开关");
}
if (!apiBundle.includes(apiBase)) {
  throw new Error("微信联网发行包没有包含配置的 HTTPS API 地址");
}
const wxssCheck = checkDirectory(output);
if (wxssCheck.errors.length) {
  throw new Error(`微信 WXSS 检查失败：\n${wxssCheck.errors.join("\n")}`);
}
console.log(
  `微信联网发行包检查通过：${packageCheck.pages} 个页面，${packageCheck.componentReferences} 处组件引用，API ${apiBase}。`,
);
