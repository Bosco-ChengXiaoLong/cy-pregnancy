import { defineConfig, loadEnv } from "vite";
import uni from "@dcloudio/vite-plugin-uni";
import { isReleaseRouteAvailable } from "./config/release-routes";
import { checkMpPackage } from "./scripts/check-mp-package.mjs";
export default defineConfig(({ mode }) => {
  const env = loadEnv(
    mode,
    process.env.UNI_INPUT_DIR || process.cwd(),
    "VITE_",
  );
  const serverEnabled =
    (process.env.VITE_ENABLE_SERVER ?? env.VITE_ENABLE_SERVER) === "true";
  const wechatTarget = process.env.UNI_PLATFORM === "mp-weixin";
  const cloudRecordsFlag =
    process.env.VITE_ENABLE_WECHAT_CLOUD_RECORDS ??
    env.VITE_ENABLE_WECHAT_CLOUD_RECORDS;
  // 普通微信目标默认连接云档案；只有专用本机版命令显式传 false 才关闭。
  const cloudRecordsEnabled = wechatTarget && cloudRecordsFlag !== "false";
  const apiBase =
    process.env.VITE_API_BASE_URL ||
    env.VITE_API_BASE_URL ||
    (cloudRecordsEnabled ? "https://api.chunyunc.top/api/v1" : "");
  const define = {
    "import.meta.env.VITE_ENABLE_SERVER": JSON.stringify(
      serverEnabled ? "true" : "false",
    ),
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify(apiBase),
    "import.meta.env.VITE_ENABLE_WECHAT_CLOUD_RECORDS": JSON.stringify(
      cloudRecordsEnabled ? "true" : "false",
    ),
  };
  return {
    define,
    plugins: [
      {
        name: "cloud-records-capability-gate",
        enforce: "pre",
        transform(source, id) {
          if (!cloudRecordsEnabled) {
            const path = id.split("?")[0].replace(/\\/g, "/");
            if (/\/components\/GaCloudRecords\.vue$/.test(path))
              return { code: "<template><view /></template>", map: null };
            if (/\/store\/cloud-records\.ts$/.test(path))
              return {
                code: "export const useCloudRecordsStore=()=>({clear(){}});",
                map: null,
              };
            if (/\/composables\/useCloudRecordsView\.ts$/.test(path))
              return {
                code: "export const cloudRecordsView=()=>null;",
                map: null,
              };
            if (/\/types\/cloud-records\.ts$/.test(path))
              return { code: "export {};", map: null };
            if (/\/utils\/cloud-records-ui\.ts$/.test(path))
              return {
                code: `export const cloudRecordsEnabled=()=>false;export const clearCloudDraft=()=>{};export const persistCloudConsent=async()=>false;`,
                map: null,
              };
          }
          return source;
        },
      },
      {
        name: "local-release-pages",
        enforce: "pre",
        transform(_source, id) {
          // 关闭页面不携带头像/选图接口和未审阅内容，旧深链保留返回入口。
          const page = id.replace(/\\/g, "/").match(/\/pages\/(.+)\.vue$/);
          if (
            page &&
            !isReleaseRouteAvailable("pages/" + page[1], serverEnabled)
          ) {
            return {
              code: '<script setup lang="ts">import GaPage from "@/components/GaPage.vue";</script><template><GaPage title="本机工具" back /></template>',
              map: null,
            };
          }
        },
      },
      uni(),
      {
        name: "verify-wechat-package",
        enforce: "post",
        writeBundle: {
          order: "post",
          handler(options) {
            if (process.env.UNI_PLATFORM === "mp-weixin" && options.dir) {
              const result = checkMpPackage(options.dir);
              console.log(
                `微信页面完整性检查通过：${result.pages} 个页面，${result.componentReferences} 处组件引用。`,
              );
            }
          },
        },
      },
    ],
    server: {
      host: "127.0.0.1",
      port: 5173,
      proxy: {
        "/api/v1": { target: "http://127.0.0.1:18731", changeOrigin: true },
      },
    },
  };
});
