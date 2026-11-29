import { computed, reactive } from "vue";
import type { CloudSession, CloudUser } from "@/types/cloud";
import {
  authRequest,
  cloudConfigured,
  functionsRequest,
  restRequest,
  supabaseRequest,
} from "@/services/supabase";

const SESSION_KEY = "our-wardrobe:cloud-session:v1";

interface AuthUserResponse {
  id: string;
  email?: string;
  phone?: string;
  user_metadata?: {
    display_name?: string;
  };
}

interface AuthSessionResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: AuthUserResponse;
}

const state = reactive<{
  session: CloudSession | null;
  ready: boolean;
  busy: boolean;
  error: string;
}>({
  session: null,
  ready: false,
  busy: false,
  error: "",
});

function normalizeUser(user: AuthUserResponse): CloudUser {
  return {
    id: user.id,
    email: user.email || user.phone || "",
    displayName:
      user.user_metadata?.display_name ||
      user.email?.split("@")[0] ||
      "衣柜成员",
  };
}

function saveSession(response: AuthSessionResponse) {
  if (
    !response.access_token ||
    !response.refresh_token ||
    !response.user
  ) {
    return null;
  }
  const session: CloudSession = {
    accessToken: response.access_token,
    refreshToken: response.refresh_token,
    expiresAt: Date.now() + (response.expires_in || 3600) * 1000,
    user: normalizeUser(response.user),
  };
  state.session = session;
  uni.setStorageSync(SESSION_KEY, session);
  return session;
}

async function initialize() {
  if (state.ready) return state.session;
  try {
    const saved = uni.getStorageSync(SESSION_KEY) as CloudSession | "";
    if (saved && saved.accessToken && saved.refreshToken) {
      state.session = saved;
      if (saved.expiresAt <= Date.now() + 60_000) {
        await refresh();
      }
    }
  } catch (error) {
    console.warn("云端账号读取失败", error);
  } finally {
    state.ready = true;
  }
  return state.session;
}

function toE164Phone(raw: string): string {
  const clean = raw.replace(/[\s-]/g, "");
  if (clean.startsWith("+")) return clean;
  if (/^1\d{10}$/.test(clean)) return `+86${clean}`;
  return clean;
}

function parseAccount(raw: string): { kind: "email" | "phone"; value: string } {
  const value = raw.trim();
  if (value.includes("@")) {
    return { kind: "email", value: value.toLowerCase() };
  }
  return { kind: "phone", value: toE164Phone(value) };
}

async function signUp(account: string, password: string, displayName: string) {
  state.busy = true;
  state.error = "";
  try {
    const parsed = parseAccount(account);
    const response = await authRequest<AuthSessionResponse>("/signup", {
      ...(parsed.kind === "email"
        ? { email: parsed.value }
        : { phone: parsed.value }),
      password,
      data: { display_name: displayName.trim() || "衣柜成员" },
    });
    return saveSession(response);
  } catch (error) {
    state.error = error instanceof Error ? error.message : "注册失败";
    throw error;
  } finally {
    state.busy = false;
  }
}

async function signIn(account: string, password: string) {
  state.busy = true;
  state.error = "";
  try {
    const parsed = parseAccount(account);
    const response = await authRequest<AuthSessionResponse>(
      "/token?grant_type=password",
      {
        ...(parsed.kind === "email"
          ? { email: parsed.value }
          : { phone: parsed.value }),
        password,
      },
    );
    return saveSession(response);
  } catch (error) {
    state.error = error instanceof Error ? error.message : "登录失败";
    throw error;
  } finally {
    state.busy = false;
  }
}

async function refresh() {
  const current = state.session;
  if (!current?.refreshToken) return null;
  try {
    const response = await authRequest<AuthSessionResponse>(
      "/token?grant_type=refresh_token",
      { refresh_token: current.refreshToken },
    );
    return saveSession(response);
  } catch (error) {
    clearSession();
    throw error;
  }
}

async function accessToken() {
  await initialize();
  if (!state.session) return "";
  if (state.session.expiresAt <= Date.now() + 60_000) {
    await refresh();
  }
  return state.session?.accessToken || "";
}

async function signOut() {
  const token = state.session?.accessToken;
  if (token) {
    try {
      await authRequest("/logout", {}, token);
    } catch (error) {
      console.warn("云端退出失败，已清除本机登录", error);
    }
  }
  clearSession();
}

async function updateDisplayName(displayName: string) {
  const cleanName = displayName.trim();
  if (!cleanName || cleanName.length > 24) {
    throw new Error("用户名需要填写1到24个字符");
  }
  const token = await accessToken();
  if (!token || !state.session) throw new Error("请先登录");

  const user = await supabaseRequest<AuthUserResponse>("/auth/v1/user", {
    method: "PUT",
    body: { data: { display_name: cleanName } },
    accessToken: token,
  });
  await restRequest<string>("/rpc/update_my_display_name", {
    method: "POST",
    body: { p_display_name: cleanName },
    accessToken: token,
  });

  state.session.user = normalizeUser(user);
  uni.setStorageSync(SESSION_KEY, state.session);
  return state.session.user;
}

async function signInWithWechatPhone(code: string) {
  state.busy = true;
  state.error = "";
  try {
    const result = await functionsRequest<{ token_hash?: string }>(
      "/wechat-phone-login",
      { code },
    );
    if (!result?.token_hash) {
      throw new Error("微信手机号登录未返回有效凭证");
    }
    const response = await authRequest<AuthSessionResponse>("/verify", {
      type: "magiclink",
      token_hash: result.token_hash,
    });
    return saveSession(response);
  } catch (error) {
    state.error = error instanceof Error ? error.message : "微信手机号登录失败";
    throw error;
  } finally {
    state.busy = false;
  }
}

async function updatePassword(newPassword: string) {
  if (newPassword.length < 6) {
    throw new Error("新密码至少6位");
  }
  const token = await accessToken();
  if (!token || !state.session) throw new Error("请先登录");
  const user = await supabaseRequest<AuthUserResponse>("/auth/v1/user", {
    method: "PUT",
    body: { password: newPassword },
    accessToken: token,
  });
  state.session.user = normalizeUser(user);
  uni.setStorageSync(SESSION_KEY, state.session);
  return state.session.user;
}

function clearSession() {
  state.session = null;
  uni.removeStorageSync(SESSION_KEY);
}

export const sessionStore = {
  state,
  configured: computed(() => cloudConfigured),
  authenticated: computed(() => Boolean(state.session)),
  initialize,
  signUp,
  signIn,
  signInWithWechatPhone,
  updatePassword,
  signOut,
  updateDisplayName,
  accessToken,
};
