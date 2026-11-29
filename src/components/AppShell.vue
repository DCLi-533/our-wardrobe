<script setup lang="ts">
defineProps<{
  active: "wardrobe" | "shared" | "outfits" | "add" | "diary" | "profile";
  title: string;
  subtitle?: string;
}>();

let weixinHeaderTop = "";

// #ifdef MP-WEIXIN
try {
  const menuButton = uni.getMenuButtonBoundingClientRect();
  weixinHeaderTop = `${menuButton.bottom + 8}px`;
} catch (error) {
  console.warn("无法读取微信胶囊按钮位置，使用默认顶部间距", error);
}
// #endif

const navigation = [
  { key: "wardrobe", label: "衣柜", icon: "◉", url: "/pages/wardrobe/index" },
  { key: "shared", label: "共享衣柜", icon: "♥", url: "/pages/shared/index" },
  { key: "add", label: "添加", icon: "＋", url: "/pages/add/index" },
  { key: "diary", label: "穿搭日记", icon: "▣", url: "/pages/diary/index" },
  { key: "profile", label: "我的", icon: "☺", url: "/pages/profile/index" },
] as const;
</script>

<template>
  <view class="app-frame">
    <aside class="desktop-sidebar">
      <view class="brand">
        <image
          class="brand-mark"
          src="/static/wardrobe-icon.png"
          mode="aspectFill"
        />
        <view>
          <text class="brand-title">我们的衣柜</text>
          <text class="brand-caption">两个人的小小衣橱</text>
        </view>
      </view>

      <view class="desktop-nav">
        <navigator
          v-for="item in navigation"
          :key="item.key"
          :url="item.url"
          open-type="reLaunch"
          class="desktop-nav-item"
          :class="{ active: active === item.key }"
        >
          <text class="nav-icon">{{ item.icon }}</text>
          <text>{{ item.label }}</text>
        </navigator>
      </view>

      <view class="sidebar-note">
        <text class="sidebar-note-title">今日小提示</text>
        <text class="sidebar-note-body">先记录，再慢慢搭配。衣柜不需要一天整理完。</text>
      </view>
    </aside>

    <main class="main-area">
      <header
        class="page-header"
        :style="weixinHeaderTop ? { paddingTop: weixinHeaderTop } : {}"
      >
        <view class="page-heading">
          <image
            class="page-brand-icon"
            src="/static/wardrobe-icon.png"
            mode="aspectFill"
          />
          <view class="page-heading-copy">
            <text class="page-title">{{ title }}</text>
            <text v-if="subtitle" class="page-subtitle">{{ subtitle }}</text>
          </view>
        </view>
        <view class="header-actions">
          <slot name="actions" />
        </view>
      </header>

      <view class="page-content">
        <slot />
      </view>
    </main>

    <nav class="mobile-tabs">
      <navigator
        v-for="item in navigation"
        :key="item.key"
        :url="item.url"
        open-type="reLaunch"
        class="mobile-tab"
        :class="{ active: active === item.key, add: item.key === 'add' }"
      >
        <text class="mobile-tab-icon">{{ item.icon }}</text>
        <text class="mobile-tab-label">{{ item.label }}</text>
      </navigator>
    </nav>
  </view>
</template>

<style scoped>
.app-frame {
  min-height: 100vh;
  background: #fffaf0;
  color: #3f3a2f;
}

.desktop-sidebar {
  display: none;
}

.main-area {
  min-height: 100vh;
  padding-bottom: calc(160rpx + env(safe-area-inset-bottom));
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24rpx;
  padding: calc(28rpx + var(--status-bar-height)) 32rpx 22rpx;
  background: rgba(255, 250, 240, 0.94);
}

.page-heading {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 16rpx;
}

.page-brand-icon {
  width: 68rpx;
  height: 68rpx;
  flex: none;
  border: 3rpx solid rgba(255, 255, 255, 0.9);
  border-radius: 20rpx;
  box-shadow: 0 7rpx 18rpx rgba(104, 74, 25, 0.12);
}

.page-heading-copy {
  min-width: 0;
}

.page-title,
.page-subtitle {
  display: block;
}

.page-title {
  font-size: 44rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
}

.page-subtitle {
  margin-top: 8rpx;
  color: #8a806e;
  font-size: 24rpx;
}

.header-actions {
  flex: none;
}

.page-content {
  padding: 8rpx 28rpx 40rpx;
}

.mobile-tabs {
  position: fixed;
  z-index: 50;
  right: 20rpx;
  bottom: calc(18rpx + env(safe-area-inset-bottom));
  left: 20rpx;
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  min-height: 108rpx;
  padding: 12rpx 10rpx;
  border: 1rpx solid rgba(129, 112, 64, 0.12);
  border-radius: 36rpx;
  background: rgba(255, 255, 252, 0.96);
  box-shadow: 0 18rpx 52rpx rgba(91, 74, 33, 0.14);
  backdrop-filter: blur(16px);
}

.mobile-tab {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  color: #a59c8b;
  font-size: 20rpx;
}

.mobile-tab-icon,
.mobile-tab-label {
  display: block;
}

.mobile-tab-icon {
  margin-bottom: 6rpx;
  font-size: 34rpx;
  line-height: 1;
}

.mobile-tab.active {
  color: #78642d;
  font-weight: 700;
}

.mobile-tab.add .mobile-tab-icon {
  width: 72rpx;
  height: 72rpx;
  margin-top: -38rpx;
  border: 8rpx solid #fff;
  border-radius: 50%;
  background: #f6cc5d;
  color: #51451f;
  font-size: 52rpx;
  line-height: 68rpx;
  text-align: center;
  box-shadow: 0 10rpx 28rpx rgba(198, 152, 37, 0.3);
}

/* #ifdef MP-WEIXIN */
.page-header {
  padding-top: calc(74rpx + var(--status-bar-height));
}

.main-area {
  padding-bottom: calc(144rpx + env(safe-area-inset-bottom));
}

.mobile-tabs {
  right: 0;
  bottom: 0;
  left: 0;
  min-height: calc(108rpx + env(safe-area-inset-bottom));
  padding: 12rpx 20rpx calc(12rpx + env(safe-area-inset-bottom));
  border-right: 0;
  border-bottom: 0;
  border-left: 0;
  border-radius: 34rpx 34rpx 0 0;
  background: #fffffc;
  box-shadow: 0 -10rpx 36rpx rgba(91, 74, 33, 0.1);
}
/* #endif */

@media (min-width: 900px) {
  .app-frame {
    display: grid;
    grid-template-columns: 248px minmax(0, 1fr);
  }

  .desktop-sidebar {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    height: 100vh;
    padding: 34px 24px 26px;
    box-sizing: border-box;
    border-right: 1px solid #eee5cf;
    background: #fffdf7;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 38px;
  }

  .brand-mark {
    width: 46px;
    height: 46px;
    border-radius: 16px;
    box-shadow: 0 6px 16px rgba(104, 74, 25, 0.12);
  }

  .brand-title,
  .brand-caption,
  .sidebar-note-title,
  .sidebar-note-body {
    display: block;
  }

  .brand-title {
    color: #3d372b;
    font-size: 18px;
    font-weight: 800;
  }

  .brand-caption {
    margin-top: 3px;
    color: #a19784;
    font-size: 11px;
  }

  .desktop-nav {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .desktop-nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 13px 16px;
    border-radius: 14px;
    color: #777061;
    font-size: 15px;
  }

  .desktop-nav-item.active {
    background: #ffedaa;
    color: #55461f;
    font-weight: 700;
  }

  .nav-icon {
    width: 22px;
    font-size: 20px;
    text-align: center;
  }

  .sidebar-note {
    margin-top: auto;
    padding: 16px;
    border-radius: 18px;
    background: #edf4da;
  }

  .sidebar-note-title {
    margin-bottom: 7px;
    color: #596238;
    font-size: 13px;
    font-weight: 700;
  }

  .sidebar-note-body {
    color: #7a8160;
    font-size: 12px;
    line-height: 1.65;
  }

  .main-area {
    min-width: 0;
    padding-bottom: 0;
  }

  .page-header,
  .page-content {
    width: min(1100px, calc(100% - 80px));
    margin: 0 auto;
  }

  .page-header {
    box-sizing: border-box;
    padding: 46px 0 22px;
  }

  .page-title {
    font-size: 30px;
  }

  .page-subtitle {
    margin-top: 7px;
    font-size: 14px;
  }

  .page-content {
    box-sizing: border-box;
    padding: 8px 0 50px;
  }

  .mobile-tabs {
    display: none;
  }
}
</style>
