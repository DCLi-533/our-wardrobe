<script setup lang="ts">
import { computed, ref } from "vue";
import AppShell from "@/components/AppShell.vue";
import { sessionStore } from "@/store/session";
import { syncStore } from "@/store/sync";
import { wardrobeStore } from "@/store/wardrobe";
import { buildInsights } from "@/utils/insights";

const theme = ref(uni.getStorageSync("our-wardrobe:theme") || "sunny");
const partnerCode = ref("");
const bindingOpen = ref(false);
const bindingMode = ref<"invite" | "join">("invite");
const authMode = ref<"login" | "register">("login");
const account = ref("");
const password = ref("");
const newPassword = ref("");
const displayName = ref("");
const editingName = ref(false);
const nameDraft = ref("");
const authenticated = computed(() => sessionStore.authenticated.value);
const inviteCode = computed(
  () =>
    syncStore.state.latestInviteCode ||
    syncStore.state.pairing.inviteCode,
);
const pairedSpaces = computed(() => syncStore.pairedSpaces.value);
const activeSpaceIndex = computed(() =>
  Math.max(
    0,
    pairedSpaces.value.findIndex(
      (item) => item.id === syncStore.state.activeSpaceId,
    ),
  ),
);
const pairStatus = computed(() => {
  if (!authenticated.value) return "登录后即可绑定共享成员";
  if (pairedSpaces.value.length) {
    return `已绑定 ${pairedSpaces.value.length} 位成员`;
  }
  if (inviteCode.value) return "邀请码已生成，等待对方填写";
  return "尚未绑定共享成员";
});
const syncLabel = computed(() => {
  if (!authenticated.value) return "当前数据只保存在本机";
  if (syncStore.state.status === "syncing") return "正在同步…";
  if (syncStore.state.status === "error") {
    return `同步异常：${syncStore.state.error}`;
  }
  if (syncStore.state.lastSyncedAt) {
    const date = new Date(syncStore.state.lastSyncedAt);
    return `最近同步 ${date.toLocaleString()}`;
  }
  return "已登录，等待首次同步";
});

const stats = computed(() => {
  const garments = wardrobeStore.state.garments;
  return {
    total: garments.filter((item) => item.status === "active").length,
    shared: garments.filter((item) => item.shared && item.status === "active").length,
    archived: garments.filter((item) => item.status === "archived").length,
    spent: garments.reduce((sum, item) => sum + item.price, 0),
    wears: garments.reduce((sum, item) => sum + item.wearPhotos.length, 0),
  };
});

const insights = computed(() => buildInsights(wardrobeStore.state));

function fmtYuan(value: number) {
  return value >= 100 ? value.toFixed(0) : value.toFixed(1);
}

function chooseTheme(value: string) {
  theme.value = value;
  uni.setStorageSync("our-wardrobe:theme", value);
  uni.showToast({ title: "皮肤偏好已保存", icon: "none" });
}

function showError(error: unknown, fallback: string) {
  uni.showToast({
    title: error instanceof Error ? error.message : fallback,
    icon: "none",
    duration: 2800,
  });
}

async function submitAccount() {
  if (!account.value.trim() || password.value.length < 6) {
    uni.showToast({ title: "请填写邮箱或手机号和至少6位密码", icon: "none" });
    return;
  }
  try {
    const session =
      authMode.value === "register"
        ? await sessionStore.signUp(account.value, password.value, displayName.value)
        : await sessionStore.signIn(account.value, password.value);
    if (!session) {
      uni.showToast({ title: "注册成功，请直接登录", icon: "none" });
      authMode.value = "login";
      return;
    }
    await syncStore.afterSignIn();
    password.value = "";
    uni.showToast({ title: "登录成功", icon: "success" });
  } catch (error) {
    showError(error, authMode.value === "register" ? "注册失败" : "登录失败");
  }
}

async function onGetPhoneNumber(event: { detail?: { code?: string; errMsg?: string } }) {
  const code = event.detail?.code;
  if (!code) {
    uni.showModal({
      title: "未获得手机号授权",
      content: event.detail?.errMsg || "微信没有返回手机号 code",
      showCancel: false,
    });
    return;
  }
  try {
    const session = await sessionStore.signInWithWechatPhone(code);
    if (!session) {
      uni.showToast({ title: "微信手机号登录失败", icon: "none" });
      return;
    }
    await syncStore.afterSignIn();
    uni.showToast({ title: "登录成功", icon: "success" });
  } catch (error) {
    showError(error, "微信手机号登录失败");
  }
}

async function changePassword() {
  if (newPassword.value.length < 6) {
    uni.showToast({ title: "新密码至少6位", icon: "none" });
    return;
  }
  try {
    await sessionStore.updatePassword(newPassword.value);
    newPassword.value = "";
    uni.showToast({ title: "密码已更新", icon: "success" });
  } catch (error) {
    showError(error, "密码更新失败");
  }
}

async function generateInviteCode() {
  if (!authenticated.value) {
    uni.showToast({ title: "请先登录账号", icon: "none" });
    return;
  }
  try {
    await syncStore.createInvite();
    uni.showToast({ title: "邀请码已生成", icon: "success" });
  } catch (error) {
    showError(error, "邀请码生成失败");
  }
}

function copyInviteCode() {
  if (!inviteCode.value) generateInviteCode();
  uni.setClipboardData({ data: inviteCode.value });
}

async function joinPartner() {
  if (!authenticated.value) {
    uni.showToast({ title: "请先登录账号", icon: "none" });
    return;
  }
  const cleanCode = partnerCode.value.trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(cleanCode)) {
    uni.showToast({ title: "请输入6位邀请码", icon: "none" });
    return;
  }
  try {
    await syncStore.joinInvite(cleanCode);
    partnerCode.value = "";
    uni.showModal({
      title: "绑定成功",
      content: "已创建独立共享衣柜，双方都可以添加、修改和删除其中的衣物。",
      showCancel: false,
      confirmText: "知道了",
    });
  } catch (error) {
    showError(error, "绑定失败");
  }
}

async function changeActiveSpace(event: any) {
  const target = pairedSpaces.value[Number(event.detail.value)];
  if (!target) return;
  try {
    await syncStore.selectSpace(target.id);
    uni.showToast({ title: `已切换到${target.partnerName}`, icon: "none" });
  } catch (error) {
    showError(error, "切换失败");
  }
}

function startRename() {
  nameDraft.value = sessionStore.state.session?.user.displayName || "";
  editingName.value = true;
}

async function saveDisplayName() {
  try {
    await sessionStore.updateDisplayName(nameDraft.value);
    editingName.value = false;
    await syncStore.fetchSpaces();
    uni.showToast({ title: "用户名已更新", icon: "success" });
  } catch (error) {
    showError(error, "改名失败");
  }
}

async function syncNow() {
  try {
    await syncStore.pushNow();
    await syncStore.pullPartner();
    uni.showToast({ title: "同步完成", icon: "success" });
  } catch (error) {
    showError(error, "同步失败");
  }
}

async function signOut() {
  await sessionStore.signOut();
  syncStore.reset();
  uni.showToast({ title: "已退出账号", icon: "none" });
}

function showPlanned(title: string, content: string) {
  uni.showModal({
    title,
    content,
    showCancel: false,
    confirmText: "知道了",
  });
}
</script>

<template>
  <AppShell active="profile" title="我的" subtitle="两个人的设置与数据">
    <view class="profile-layout">
      <view class="profile-main">
        <view class="couple-card card">
          <view class="avatar pair-one">我</view>
          <view class="pair-line">
            <text>我们的衣柜</text>
            <view class="heart">♥</view>
            <text class="pair-status">{{ pairStatus }}</text>
          </view>
          <view class="avatar pair-two">
            {{ pairedSpaces.length || "TA" }}
          </view>

          <view v-if="pairedSpaces.length" class="bound-summary">
            <view class="member-stack">
              <view
                v-for="space in pairedSpaces.slice(0, 4)"
                :key="space.id"
                class="member-chip"
              >
                <text>{{ space.partnerName.slice(0, 1) || "TA" }}</text>
                <text>{{ space.partnerName }}</text>
              </view>
            </view>
            <picker
              v-if="pairedSpaces.length > 1"
              :range="pairedSpaces"
              range-key="partnerName"
              :value="activeSpaceIndex"
              @change="changeActiveSpace"
            >
              <view class="member-picker">
                当前：{{ syncStore.activeSpace.value?.partnerName }}　⌄
              </view>
            </picker>
          </view>

          <button
            class="binding-toggle"
            @click="bindingOpen = !bindingOpen"
          >
            <text>成员绑定与邀请码</text>
            <text>{{ bindingOpen ? "收起⌃" : "展开⌄" }}</text>
          </button>

          <view v-if="bindingOpen" class="binding-drawer">
            <view class="binding-tabs">
              <button
                :class="{ active: bindingMode === 'invite' }"
                @click="bindingMode = 'invite'"
              >
                邀请成员
              </button>
              <button
                :class="{ active: bindingMode === 'join' }"
                @click="bindingMode = 'join'"
              >
                我有邀请码
              </button>
            </view>

            <view v-if="bindingMode === 'invite'" class="invite-panel">
              <text class="pair-action-title">邀请一位共享成员</text>
              <text class="pair-action-copy"
                >每位成员都会拥有一个独立的双方协作衣柜</text
              >
              <view class="invite-code-box">
                <text>{{ inviteCode || "------" }}</text>
                <button v-if="inviteCode" @click="copyInviteCode">复制</button>
              </view>
              <button class="invite-button" @click="generateInviteCode">
                {{ inviteCode ? "生成新的邀请码" : "生成邀请码" }}
              </button>
            </view>

            <view v-else class="invite-panel join-panel">
              <text class="pair-action-title">填写对方的邀请码</text>
              <text class="pair-action-copy"
                >绑定后可以在共享衣柜页面随时切换成员</text
              >
              <input
                v-model="partnerCode"
                class="partner-code-input"
                maxlength="6"
                placeholder="输入6位邀请码"
              />
              <button class="join-button" @click="joinPartner">
                填写并绑定
              </button>
            </view>
          </view>

          <text class="pair-local-note">
            {{
              authenticated
                ? "绑定只负责建立共享空间；个人衣柜仍然保持独立。"
                : "先在下方免费注册或登录邮箱账号，再绑定共享成员。"
            }}
          </text>
        </view>

        <view class="stats-card card">
          <view class="stats-head">
            <text class="section-title">衣柜统计</text>
            <text class="month-label">全部记录</text>
          </view>
          <view class="stats-grid">
            <view>
              <text class="stat-value">{{ stats.total }}</text>
              <text class="stat-label">现有衣物</text>
            </view>
            <view>
              <text class="stat-value">{{ stats.shared }}</text>
              <text class="stat-label">已共享</text>
            </view>
            <view>
              <text class="stat-value">{{ stats.wears }}</text>
              <text class="stat-label">穿着记录</text>
            </view>
            <view>
              <text class="stat-value">¥{{ stats.spent.toFixed(0) }}</text>
              <text class="stat-label">累计花费</text>
            </view>
          </view>
        </view>

        <view class="insights-card card">
          <view class="stats-head">
            <text class="section-title">衣柜洞察</text>
            <text class="month-label">基于你的穿着记录</text>
          </view>

          <template v-if="insights.bestValue.length">
            <text class="insight-subtitle">💰 单次成本最划算</text>
            <view
              v-for="entry in insights.bestValue"
              :key="entry.garment.id"
              class="insight-row"
            >
              <text class="insight-name">{{ entry.garment.name }}</text>
              <text class="insight-meta">
                穿 {{ entry.wears }} 次 · 每次 ¥{{ fmtYuan(entry.costPerWear) }}
              </text>
            </view>
          </template>

          <template v-if="insights.worstValue.length">
            <text class="insight-subtitle">🧊 还没穿回本</text>
            <view
              v-for="entry in insights.worstValue"
              :key="entry.garment.id"
              class="insight-row"
            >
              <text class="insight-name">{{ entry.garment.name }}</text>
              <text class="insight-meta">
                穿 {{ entry.wears }} 次 · 每次 ¥{{ fmtYuan(entry.costPerWear) }}
              </text>
            </view>
          </template>

          <template v-if="insights.idle.length">
            <text class="insight-subtitle">
              ⏰ 闲置提醒 · {{ insights.idle.length }} 件（闲置率 {{ insights.idleRate }}%）
            </text>
            <view
              v-for="entry in insights.idle.slice(0, 5)"
              :key="entry.garment.id"
              class="insight-row"
            >
              <text class="insight-name">{{ entry.garment.name }}</text>
              <text class="insight-meta">
                {{ entry.neverWorn ? "买来还没穿过" : `已经 ${entry.idleDays} 天没穿` }}
              </text>
            </view>
            <text v-if="insights.idle.length > 5" class="insight-more">
              还有 {{ insights.idle.length - 5 }} 件闲置衣物
            </text>
          </template>

          <template v-if="insights.categoryShares.length > 1">
            <text class="insight-subtitle">🧺 分类占比</text>
            <view
              v-for="share in insights.categoryShares"
              :key="share.id"
              class="share-row"
            >
              <text class="insight-name">{{ share.name }}</text>
              <view class="share-bar">
                <view
                  class="share-fill"
                  :style="{ width: share.percent + '%' }"
                ></view>
              </view>
              <text class="insight-meta">{{ share.count }} 件 · {{ share.percent }}%</text>
            </view>
          </template>

          <text
            v-if="!insights.bestValue.length && !insights.idle.length"
            class="insight-empty"
          >
            给衣物记录几次穿着，这里就会出现单次成本、闲置提醒和分类占比。
          </text>
        </view>

        <view class="settings-card card">
          <text class="section-title settings-title">衣柜设置</text>
          <navigator url="/pages/categories/index" class="setting-row">
            <view class="setting-icon yellow">▦</view>
            <view class="setting-text">
              <text class="setting-name">分类管理</text>
              <text class="setting-copy">添加、改名、删除和排序大小分类</text>
            </view>
            <text class="chevron">›</text>
          </navigator>
          <view
            class="setting-row"
            @click="
              showPlanned(
                '丢掉归档',
                '下一步会增加归档列表：衣物不会被删除，可查看历史价格和穿着记录。',
              )
            "
          >
            <view class="setting-icon green">♻</view>
            <view class="setting-text">
              <text class="setting-name">丢掉归档</text>
              <text class="setting-copy">{{ stats.archived }} 件已归档</text>
            </view>
            <text class="chevron">›</text>
          </view>
          <view
            class="setting-row"
            @click="authenticated ? syncNow() : showPlanned('数据备份', '请先登录邮箱账号。')"
          >
            <view class="setting-icon blue">☁</view>
            <view class="setting-text">
              <text class="setting-name">数据备份</text>
              <text class="setting-copy">{{ syncLabel }}</text>
            </view>
            <text class="chevron">›</text>
          </view>
          <view
            class="setting-row"
            @click="
              showPlanned(
                'AI 试穿',
                '会使用你这台 M3 Mac 在本地免费运行开源模型，人物照和结果默认仅自己可见。',
              )
            "
          >
            <view class="setting-icon pink">✦</view>
            <view class="setting-text">
              <text class="setting-name">AI 试穿</text>
              <text class="setting-copy">本地免费方案 · 准备中</text>
            </view>
            <text class="chevron">›</text>
          </view>
        </view>
      </view>

      <view class="profile-side">
        <view class="theme-card card">
          <text class="section-title">换个皮肤</text>
          <text class="theme-caption">首版先保存偏好，后续会替换整套颜色和装饰。</text>
          <view class="theme-list">
            <button
              class="theme-item sunny"
              :class="{ active: theme === 'sunny' }"
              @click="chooseTheme('sunny')"
            >
              <text class="theme-preview">☀ 🌼</text>
              <text>奶油晴天</text>
            </button>
            <button
              class="theme-item mint"
              :class="{ active: theme === 'mint' }"
              @click="chooseTheme('mint')"
            >
              <text class="theme-preview">☁ 🌿</text>
              <text>薄荷小岛</text>
            </button>
            <button
              class="theme-item peach"
              :class="{ active: theme === 'peach' }"
              @click="chooseTheme('peach')"
            >
              <text class="theme-preview">♡ 🍑</text>
              <text>蜜桃日记</text>
            </button>
          </view>
        </view>

        <view class="privacy-card card">
          <text class="privacy-badge">隐私原则</text>
          <text class="privacy-title">个人空间和共享空间互不混放</text>
          <text class="privacy-copy"
            >个人衣柜默认只有自己能修改。主动放入共享衣柜的衣物、搭配图片和穿搭日记由空间成员共同查看与整理，所有修改都会进入协作日志。</text
          >
        </view>

        <view class="account-card card">
          <text class="section-title">免费云账号</text>
          <template v-if="!authenticated">
            <view class="auth-tabs">
              <button
                :class="{ active: authMode === 'login' }"
                @click="authMode = 'login'"
              >
                登录
              </button>
              <button
                :class="{ active: authMode === 'register' }"
                @click="authMode = 'register'"
              >
                注册
              </button>
            </view>
            <input
              v-if="authMode === 'register'"
              v-model="displayName"
              class="account-input"
              placeholder="昵称，例如：小黄"
            />
            <input
              v-model="account"
              class="account-input"
              type="text"
              placeholder="手机号或邮箱"
            />
            <input
              v-model="password"
              class="account-input"
              type="password"
              placeholder="密码（至少6位）"
            />
            <button
              class="primary-button account-submit"
              :disabled="sessionStore.state.busy"
              @click="submitAccount()"
            >
              {{
                sessionStore.state.busy
                  ? "请稍候…"
                  : authMode === "register"
                    ? "免费注册"
                    : "登录衣柜"
              }}
            </button>
            <text class="account-copy"
              >填写手机号或邮箱加密码即可注册登录，注册后直接使用。</text
            >
          </template>
          <view v-else class="signed-account">
            <view class="signed-avatar">{{
              sessionStore.state.session?.user.displayName.slice(0, 1)
            }}</view>
            <view class="signed-copy">
              <text>{{ sessionStore.state.session?.user.displayName }}</text>
              <text>{{ sessionStore.state.session?.user.email }}</text>
            </view>
            <button
              v-if="!editingName"
              class="rename-entry"
              @click="startRename"
            >
              修改用户名
            </button>
            <view v-else class="rename-form">
              <input
                v-model="nameDraft"
                maxlength="24"
                class="account-input rename-input"
                placeholder="新的用户名"
              />
              <button class="primary-button" @click="saveDisplayName">保存</button>
              <button class="secondary-button" @click="editingName = false">
                取消
              </button>
            </view>
            <text class="account-sync-copy">{{ syncLabel }}</text>
            <view class="rename-form">
              <input
                v-model="newPassword"
                class="account-input rename-input"
                type="password"
                placeholder="设置新密码（至少6位）"
              />
              <button class="secondary-button" @click="changePassword">
                修改密码
              </button>
            </view>
            <view class="signed-actions">
              <button class="primary-button" @click="syncNow">立即同步</button>
              <button class="secondary-button" @click="signOut">退出登录</button>
            </view>
          </view>
        </view>
      </view>
    </view>
  </AppShell>
</template>

<style scoped>
.profile-layout,
.profile-main,
.profile-side {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.couple-card {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 18rpx;
  padding: 28rpx;
  background: linear-gradient(135deg, #ffedaa, #fff7da);
}

.avatar {
  display: grid;
  width: 78rpx;
  height: 78rpx;
  place-items: center;
  border: 5rpx solid rgba(255, 255, 255, 0.8);
  border-radius: 50%;
  font-size: 25rpx;
  font-weight: 800;
}

.pair-one {
  background: #f2c657;
  color: #5b481c;
}

.pair-two {
  background: #dce9b8;
  color: #5b6840;
}

.pair-line {
  min-width: 0;
  text-align: center;
}

.pair-line text,
.stat-value,
.stat-label,
.setting-name,
.setting-copy,
.theme-caption,
.theme-preview,
.privacy-badge,
.privacy-title,
.privacy-copy,
.account-copy {
  display: block;
}

.pair-line > text:first-child {
  font-size: 29rpx;
  font-weight: 800;
}

.heart {
  margin: 5rpx 0;
  color: #d68d72;
  font-size: 24rpx;
}

.pair-status {
  color: #8d7d57;
  font-size: 21rpx;
}

.invite-button {
  min-height: 70rpx;
  margin: 12rpx 0 0;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.72);
  color: #725d2b;
  font-size: 25rpx;
  line-height: 70rpx;
}

.pair-actions {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: minmax(0, 1fr);
  gap: 14rpx;
  margin-top: 8rpx;
}

.bound-summary {
  display: flex;
  grid-column: 1 / -1;
  flex-direction: column;
  gap: 12rpx;
  width: 100%;
}

.member-stack {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 9rpx;
}

.member-chip {
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 8rpx 14rpx 8rpx 8rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.72);
  color: #71603a;
  font-size: 20rpx;
}

.member-chip text:first-child {
  display: grid;
  width: 38rpx;
  height: 38rpx;
  place-items: center;
  border-radius: 50%;
  background: #dce9b4;
  font-weight: 800;
}

.member-picker {
  padding: 15rpx;
  border-radius: 17rpx;
  background: rgba(255, 255, 255, 0.7);
  color: #6f5b31;
  font-size: 22rpx;
  font-weight: 750;
  text-align: center;
}

.binding-toggle {
  display: flex;
  grid-column: 1 / -1;
  width: 100%;
  min-height: 70rpx;
  align-items: center;
  justify-content: space-between;
  margin: 4rpx 0 0;
  padding: 0 20rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.76);
  color: #6b5728;
  font-size: 23rpx;
  font-weight: 800;
  line-height: 70rpx;
}

.binding-drawer {
  grid-column: 1 / -1;
  width: 100%;
  padding: 14rpx;
  border: 1rpx solid rgba(136, 95, 34, 0.12);
  border-radius: 23rpx;
  background: rgba(255, 255, 255, 0.48);
}

.binding-tabs {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 7rpx;
  padding: 5rpx;
  border-radius: 16rpx;
  background: #f2ead2;
}

.binding-tabs button {
  min-height: 58rpx;
  margin: 0;
  border-radius: 13rpx;
  background: transparent;
  color: #948364;
  font-size: 21rpx;
  line-height: 58rpx;
}

.binding-tabs button.active {
  background: #fffdf6;
  color: #604c20;
  font-weight: 800;
  box-shadow: 0 5rpx 13rpx rgba(94, 71, 20, 0.09);
}

.binding-drawer .invite-panel {
  margin-top: 12rpx;
}

.invite-panel {
  min-width: 0;
  padding: 20rpx;
  border: 1rpx solid rgba(136, 95, 34, 0.12);
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.62);
}

.join-panel {
  background: rgba(239, 247, 218, 0.72);
}

.pair-action-title,
.pair-action-copy,
.pair-local-note {
  display: block;
}

.pair-action-title {
  color: #5d4d2a;
  font-size: 25rpx;
  font-weight: 800;
}

.pair-action-copy {
  margin-top: 4rpx;
  color: #95825e;
  font-size: 20rpx;
}

.invite-code-box {
  display: flex;
  height: 72rpx;
  align-items: center;
  justify-content: space-between;
  margin-top: 14rpx;
  padding: 0 12rpx 0 18rpx;
  border: 2rpx dashed #d6ad4d;
  border-radius: 17rpx;
  background: #fff9df;
}

.invite-code-box > text {
  color: #5b461a;
  font-size: 29rpx;
  font-weight: 900;
  letter-spacing: 4rpx;
}

.invite-code-box button {
  min-height: 46rpx;
  margin: 0;
  padding: 0 13rpx;
  border-radius: 12rpx;
  background: #f3d36d;
  color: #65501f;
  font-size: 19rpx;
  line-height: 46rpx;
}

.partner-code-input {
  height: 72rpx;
  margin-top: 14rpx;
  padding: 0 17rpx;
  border: 1rpx solid #dce7bd;
  border-radius: 17rpx;
  background: #fff;
  font-size: 25rpx;
  letter-spacing: 3rpx;
}

.join-button {
  min-height: 70rpx;
  margin: 12rpx 0 0;
  border-radius: 20rpx;
  background: #dce9b4;
  color: #536033;
  font-size: 24rpx;
  font-weight: 700;
  line-height: 70rpx;
}

.pair-local-note {
  grid-column: 1 / -1;
  color: #9b865e;
  font-size: 19rpx;
  line-height: 1.5;
  text-align: center;
}

.partner-wardrobe-link {
  grid-column: 1 / -1;
  padding: 17rpx;
  border-radius: 18rpx;
  background: rgba(255, 255, 255, 0.75);
  color: #745d28;
  font-size: 23rpx;
  font-weight: 800;
  text-align: center;
}

.stats-card,
.insights-card,
.settings-card,
.theme-card,
.privacy-card,
.account-card {
  padding: 28rpx;
}

.stats-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.month-label {
  color: #958b78;
  font-size: 22rpx;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12rpx;
  margin-top: 22rpx;
}

.stats-grid > view {
  padding: 20rpx;
  border-radius: 18rpx;
  background: #f7f4eb;
}

.stat-value {
  overflow: hidden;
  color: #544a31;
  font-size: 31rpx;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stat-label {
  margin-top: 5rpx;
  color: #958b78;
  font-size: 21rpx;
}

.settings-title {
  display: block;
  margin-bottom: 10rpx;
}

.setting-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx 2rpx;
  border-bottom: 1rpx solid #eee7d8;
}

.setting-row:last-child {
  border-bottom: 0;
}

.setting-icon {
  display: grid;
  width: 64rpx;
  height: 64rpx;
  place-items: center;
  border-radius: 19rpx;
  font-size: 28rpx;
}

.setting-icon.yellow {
  background: #fff0b5;
  color: #80671f;
}

.setting-icon.green {
  background: #e5efd0;
  color: #657243;
}

.setting-icon.blue {
  background: #e1eef0;
  color: #527276;
}

.setting-icon.pink {
  background: #f9e4df;
  color: #9b6256;
}

.setting-name {
  font-size: 26rpx;
  font-weight: 700;
}

.setting-copy {
  margin-top: 4rpx;
  color: #99907f;
  font-size: 21rpx;
  line-height: 1.45;
}

.chevron {
  color: #b4aa98;
  font-size: 40rpx;
}

.theme-caption,
.account-copy {
  margin-top: 7rpx;
  color: #978e7e;
  font-size: 22rpx;
  line-height: 1.55;
}

.theme-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10rpx;
  margin-top: 20rpx;
}

.theme-item {
  display: flex;
  min-height: 128rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9rpx;
  margin: 0;
  border: 4rpx solid transparent;
  border-radius: 20rpx;
  color: #625b4f;
  font-size: 21rpx;
  line-height: 1.2;
}

.theme-item.sunny {
  background: #fff0ad;
}

.theme-item.mint {
  background: #deedcf;
}

.theme-item.peach {
  background: #f9dfd3;
}

.theme-item.active {
  border-color: #806a2d;
}

.theme-preview {
  font-size: 30rpx;
}

.privacy-card {
  background: #eff5df;
}

.privacy-badge {
  width: max-content;
  padding: 6rpx 11rpx;
  border-radius: 999rpx;
  background: #d9e8b9;
  color: #61703c;
  font-size: 19rpx;
}

.privacy-title {
  margin-top: 13rpx;
  color: #566039;
  font-size: 28rpx;
  font-weight: 800;
}

.privacy-copy {
  margin-top: 9rpx;
  color: #77805f;
  font-size: 22rpx;
  line-height: 1.7;
}

.account-methods {
  display: flex;
  gap: 10rpx;
  margin-top: 18rpx;
}

.account-methods text {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: #f5f1e6;
  color: #736c5e;
  font-size: 22rpx;
}

.auth-tabs {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8rpx;
  margin-top: 20rpx;
  padding: 6rpx;
  border-radius: 18rpx;
  background: #f4f0e5;
}

.auth-tabs button {
  min-height: 60rpx;
  margin: 0;
  border-radius: 14rpx;
  background: transparent;
  color: #8c826f;
  font-size: 23rpx;
  line-height: 60rpx;
}

.auth-tabs button.active {
  background: #fffdf6;
  color: #5f512c;
  font-weight: 800;
  box-shadow: 0 5rpx 14rpx rgba(105, 84, 31, 0.1);
}

.account-input {
  height: 76rpx;
  margin-top: 13rpx;
  padding: 0 19rpx;
  border: 1rpx solid #e9e1cf;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 24rpx;
}

.account-submit {
  width: 100%;
  margin-top: 16rpx;
}

.signed-account {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 15rpx;
  margin-top: 20rpx;
}

.rename-entry {
  min-height: 54rpx;
  margin: 0;
  padding: 0 15rpx;
  border-radius: 15rpx;
  background: #fff0b3;
  color: #735d28;
  font-size: 20rpx;
  line-height: 54rpx;
}

.rename-form {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: 1fr auto auto;
  gap: 9rpx;
  align-items: center;
}

.rename-input {
  height: 66rpx;
  margin-top: 0;
}

.rename-form button {
  min-height: 62rpx;
  margin: 0;
  padding: 0 16rpx;
  font-size: 21rpx;
  line-height: 62rpx;
}

.signed-avatar {
  display: grid;
  width: 68rpx;
  height: 68rpx;
  place-items: center;
  border-radius: 22rpx;
  background: #f4d371;
  color: #65501e;
  font-size: 27rpx;
  font-weight: 900;
}

.signed-copy text,
.account-sync-copy {
  display: block;
}

.signed-copy text:first-child {
  color: #544a35;
  font-size: 25rpx;
  font-weight: 800;
}

.signed-copy text:last-child,
.account-sync-copy {
  color: #978e7e;
  font-size: 20rpx;
}

.account-sync-copy {
  grid-column: 1 / -1;
  padding: 15rpx 17rpx;
  border-radius: 15rpx;
  background: #f7f3e9;
  line-height: 1.5;
}

.signed-actions {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: repeat(2, 1fr);
  gap: 10rpx;
}

.signed-actions button {
  width: 100%;
}

@media (min-width: 900px) {
  .profile-layout {
    display: grid;
    grid-template-columns: minmax(460px, 1.2fr) minmax(310px, 0.8fr);
    align-items: start;
    gap: 20px;
  }

  .profile-main,
  .profile-side {
    gap: 18px;
  }

  .couple-card,
  .stats-card,
  .settings-card,
  .theme-card,
  .privacy-card,
  .account-card {
    padding: 24px;
  }

  .avatar {
    width: 52px;
    height: 52px;
    border-width: 3px;
    font-size: 14px;
  }

  .pair-line > text:first-child {
    font-size: 18px;
  }

  .pair-status,
  .month-label,
  .stat-label,
  .setting-copy,
  .theme-caption,
  .privacy-copy,
  .account-copy {
    font-size: 12px;
  }

  .invite-button {
    min-height: 40px;
    border-radius: 12px;
    font-size: 13px;
    line-height: 40px;
  }

  .pair-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .invite-panel {
    padding: 16px;
    border-radius: 14px;
  }

  .pair-action-title {
    font-size: 14px;
  }

  .pair-action-copy,
  .pair-local-note {
    font-size: 11px;
  }

  .invite-code-box,
  .partner-code-input {
    height: 42px;
    margin-top: 10px;
    border-radius: 10px;
  }

  .stats-grid {
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-top: 18px;
  }

  .stats-grid > view {
    padding: 15px;
    border-radius: 12px;
  }

  .stat-value {
    font-size: 19px;
  }

  .setting-row {
    gap: 12px;
    padding: 15px 2px;
  }

  .setting-icon {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    font-size: 16px;
  }

  .setting-name {
    font-size: 14px;
  }

  .theme-list {
    gap: 8px;
    margin-top: 16px;
  }

  .theme-item {
    min-height: 85px;
    border-width: 2px;
    border-radius: 13px;
    font-size: 11px;
  }

  .theme-preview {
    font-size: 20px;
  }

  .privacy-title {
    font-size: 16px;
  }

  .account-methods text {
    padding: 6px 11px;
    font-size: 12px;
  }

  .auth-tabs {
    gap: 5px;
    margin-top: 14px;
    padding: 4px;
    border-radius: 12px;
  }

  .auth-tabs button {
    min-height: 36px;
    border-radius: 9px;
    font-size: 13px;
    line-height: 36px;
  }

  .account-input {
    height: 42px;
    margin-top: 10px;
    padding: 0 13px;
    border-radius: 10px;
    font-size: 13px;
  }

  .signed-avatar {
    width: 46px;
    height: 46px;
    border-radius: 14px;
    font-size: 16px;
  }

  .signed-copy text:first-child {
    font-size: 14px;
  }

  .signed-copy text:last-child,
  .account-sync-copy {
    font-size: 11px;
  }
}

.insight-subtitle {
  display: block;
  margin-top: 26rpx;
  color: #544a31;
  font-size: 25rpx;
  font-weight: 800;
}

.insight-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 14rpx 2rpx;
  border-bottom: 1rpx solid #eee7d8;
}

.insight-row:last-child {
  border-bottom: 0;
}

.insight-name {
  overflow: hidden;
  color: #544a31;
  font-size: 24rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.insight-meta {
  flex-shrink: 0;
  color: #958b78;
  font-size: 22rpx;
}

.insight-more,
.insight-empty {
  display: block;
  margin-top: 12rpx;
  color: #958b78;
  font-size: 22rpx;
}

.share-row {
  display: grid;
  grid-template-columns: 120rpx 1fr auto;
  align-items: center;
  gap: 14rpx;
  padding: 12rpx 2rpx;
}

.share-bar {
  height: 14rpx;
  overflow: hidden;
  border-radius: 7rpx;
  background: #f1ebdb;
}

.share-fill {
  height: 100%;
  border-radius: 7rpx;
  background: #e3ac2e;
}
</style>
