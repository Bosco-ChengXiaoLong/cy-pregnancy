import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { checkMpPackage } from "./check-mp-package.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
// 固定本次提交范围，避免本机保留的联网环境配置进入发行包。
for (const args of [
  ["scripts/uni.mjs", "build", "-p", "mp-weixin"],
  ["scripts/check-wxss.mjs"],
]) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_ENABLE_SERVER: "false",
      VITE_ENABLE_WECHAT_CLOUD_RECORDS: "false",
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const output = resolve(root, "unpackage/dist/build/mp-weixin");
checkMpPackage(output);
const forbidden =
  /chooseAvatar|chooseImage|nicknamereview|requestSubscribeMessage/;
function inspect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) inspect(path);
    else if (
      /\.(js|wxml)$/.test(entry.name) &&
      forbidden.test(readFileSync(path, "utf8"))
    )
      throw new Error(`本机发行包包含未开放的隐私接口：${path}`);
  }
}
inspect(output);
console.log(
  "本机发行包检查通过：未包含头像选择、选图、昵称快捷填写或订阅消息接口。",
);
