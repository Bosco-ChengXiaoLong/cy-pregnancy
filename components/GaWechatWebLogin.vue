<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import GaButton from "./GaButton.vue";
import GaNotice from "./GaNotice.vue";
import { ApiError, request } from "../api/http";
import { useAccountStore } from "../store/account";
import type { Tokens } from "../types/account";
import {
  classifyWebLoginEnvironment,
  terminalLoginStatusText,
  webLoginReturnPath,
} from "../utils/wechat-web-login";

const props = withDefaults(defineProps<{ binding?: boolean }>(), { binding: false });

interface LoginTransaction {
  transactionId: string;
  pollToken: string;
  qrUrl: string | null;
  expiresAt: string;
  authorizationUrl?: string;
}
interface LoginStatus {
  status: "WAITING" | "PROCESSING" | "READY" | "CANCELLED" | "EXPIRED" | "FAILED" | "CONSUMED" | "BOUND";
  tokens?: Tokens;
}
const PENDING_KEY = "cy:wechat:web-login:v1";
const account = useAccountStore();
const transaction = ref<LoginTransaction | null>(null);
const busy = ref(false);
const error = ref("");
const bindingSuccess = ref(false);
const statusText = ref("使用微信扫码登录");
const environment = classifyWebLoginEnvironment(navigator.userAgent);
const inWechat = environment === "wechat-mobile";
const needsSecondDevice = computed(() => environment === "external-mobile");
let timer: ReturnType<typeof setInterval> | null = null;
let accepting = false;

function savePending(value: LoginTransaction | null) {
  transaction.value = value;
  try {
    if (value) sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    error.value = "浏览器无法保存临时登录状态，请刷新页面后重试";
  }
}

async function poll() {
  const current = transaction.value;
  if (!current || accepting) return;
  try {
    const result = await request<LoginStatus>("/auth/wechat-web/qr/status", "POST", {
      transactionId: current.transactionId,
      pollToken: current.pollToken,
    });
    if (result.status === "BOUND") {
      stopPolling();
      savePending(null);
      bindingSuccess.value = true;
      statusText.value = "微信身份绑定成功";
      return;
    }
    if (result.status === "READY" && result.tokens) {
      accepting = true;
      statusText.value = "登录成功，正在恢复账号";
      if (await account.loginWithWebTokens(result.tokens)) {
        stopPolling();
        savePending(null);
      } else {
        accepting = false;
        error.value = account.error || "登录未完成，请重试";
      }
      return;
    }
    if (["CANCELLED", "EXPIRED", "FAILED", "CONSUMED"].includes(result.status)) {
      stopPolling();
      savePending(null);
      statusText.value = terminalLoginStatusText(result.status as "CANCELLED" | "EXPIRED" | "FAILED" | "CONSUMED");
      return;
    }
    statusText.value = result.status === "PROCESSING" ? "正在验证微信身份" : "等待微信确认";
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 410) {
      stopPolling();
      savePending(null);
      statusText.value = "二维码已过期，请重新获取";
    } else {
      error.value = cause instanceof Error ? cause.message : "登录状态暂时无法读取";
    }
  }
}

function startPolling() {
  stopPolling();
  void poll();
  timer = setInterval(() => void poll(), 3000);
}
function stopPolling() {
  if (timer) clearInterval(timer);
  timer = null;
}

async function beginLogin() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const path = props.binding
      ? "/auth/wechat-web/bind"
      : inWechat
        ? "/auth/wechat-web/mobile"
        : "/auth/wechat-web/qr";
    const result = await request<LoginTransaction>(
      path,
      "POST",
      props.binding
        ? {
            mobile: inWechat,
            returnPath: webLoginReturnPath(window.location),
          }
        : inWechat
          ? {
              returnPath: webLoginReturnPath(window.location),
            }
          : undefined,
    );
    savePending(result);
    if (inWechat) {
      if (!result.authorizationUrl) throw new Error("微信网页授权暂不可用，请稍后重试");
      window.location.assign(result.authorizationUrl);
      return;
    }
    startPolling();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "无法创建微信登录请求";
  } finally {
    busy.value = false;
  }
}

function continueAfterWechatReturn() {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as LoginTransaction;
    if (saved.transactionId && saved.pollToken) {
      transaction.value = saved;
      startPolling();
    }
  } catch {
    savePending(null);
  }
}

async function cancel() {
  const current = transaction.value;
  stopPolling();
  if (current) {
    try {
      await request("/auth/wechat-web/qr/cancel", "POST", {
        transactionId: current.transactionId,
        pollToken: current.pollToken,
      });
    } catch {}
  }
  savePending(null);
  statusText.value = "登录已取消";
}

onMounted(continueAfterWechatReturn);
onUnmounted(stopPolling);
</script>

<template>
  <view class="ga-stack web-login">
    <GaNotice
      v-if="bindingSuccess"
      title="微信身份绑定成功"
      text="以后使用该微信网站应用登录时，将进入当前账号。"
    />
    <template v-else-if="needsSecondDevice">
      <GaNotice
        title="手机浏览器需要微信确认"
        text="请在微信中打开本页面登录，或在另一台设备上打开本页面并使用微信扫描二维码。"
      />
      <GaButton :loading="busy" @click="beginLogin">{{ binding ? "在另一设备扫码绑定" : "显示扫码登录" }}</GaButton>
    </template>
    <template v-else-if="transaction">
      <text class="login-status">{{ statusText }}</text>
      <iframe
        v-if="!inWechat"
        class="wechat-frame"
        :src="transaction.qrUrl || ''"
        title="微信扫码登录"
        referrerpolicy="no-referrer"
      />
      <GaButton variant="secondary" :disabled="busy" @click="cancel">{{ binding ? "取消绑定" : "取消登录" }}</GaButton>
    </template>
    <GaButton v-else :loading="busy" @click="beginLogin">{{ binding ? "绑定微信身份" : "微信登录" }}</GaButton>
    <GaNotice v-if="error" title="登录未完成" :text="error" />
  </view>
</template>

<style scoped>
.web-login {
  align-items: center;
}
.login-status {
  text-align: center;
}
.wechat-frame {
  width: 320px;
  max-width: 100%;
  height: 420px;
  border: 0;
  background: white;
}
</style>
