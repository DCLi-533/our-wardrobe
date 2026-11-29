<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { onPageScroll, onShow } from "@dcloudio/uni-app";
import AppShell from "@/components/AppShell.vue";
import { sessionStore } from "@/store/session";
import { sharedWardrobeStore } from "@/store/shared-wardrobe";
import { syncStore } from "@/store/sync";

type Density = "comfortable" | "compact";
type DropPlacement = "before" | "after";
type GarmentFilter = "all" | "starred";

const selectedWardrobeId = ref("");
const selectedCategoryId = ref("all");
const selectedSubcategoryId = ref("all");
const searchText = ref("");
const garmentFilter = ref<GarmentFilter>("all");
const loading = ref(false);
const sortMode = ref(false);
const sortSourceId = ref("");
const draggingId = ref("");
const dropTargetId = ref("");
const dropPlacement = ref<DropPlacement>("before");
const dragOriginX = ref(0);
const dragOriginY = ref(0);
const dragOffsetX = ref(0);
const dragOffsetY = ref(0);
const pageScrollTop = ref(0);
let lastAutoScrollAt = 0;
let suppressClickUntil = 0;
const cardRects = ref<
  Array<{ id: string; left: number; right: number; top: number; bottom: number }>
>([]);
const density = ref<Density>(
  uni.getStorageSync("our-wardrobe:shared-density") || "comfortable",
);

const spaces = computed(() => syncStore.pairedSpaces.value);
const activeSpace = computed(() => syncStore.activeSpace.value);
const activeSpaceIndex = computed(() =>
  Math.max(0, spaces.value.findIndex((item) => item.id === activeSpace.value?.id)),
);
const wardrobes = computed(() => sharedWardrobeStore.sortedWardrobes());
const categories = computed(() => sharedWardrobeStore.sortedCategories());
const activeWardrobe = computed(() =>
  wardrobes.value.find((item) => item.id === selectedWardrobeId.value),
);
const activeCategory = computed(() =>
  categories.value.find((item) => item.id === selectedCategoryId.value),
);
const wardrobeGarments = computed(() =>
  sharedWardrobeStore.activeGarments.value.filter(
    (item) => item.wardrobeId === selectedWardrobeId.value,
  ),
);
const garmentNumbers = computed(() => {
  const numbers = new Map<string, number>();
  wardrobeGarments.value.forEach((garment, index) => {
    numbers.set(garment.id, index + 1);
  });
  return numbers;
});
const pathGarments = computed(() => {
  if (selectedCategoryId.value === "all") return wardrobeGarments.value;
  if (selectedCategoryId.value === "unclassified") {
    return wardrobeGarments.value.filter((item) => !item.categoryId);
  }
  const categoryItems = wardrobeGarments.value.filter(
    (item) => item.categoryId === selectedCategoryId.value,
  );
  if (selectedSubcategoryId.value === "all") return categoryItems;
  return categoryItems.filter(
    (item) => item.subcategoryId === selectedSubcategoryId.value,
  );
});
const garments = computed(() => {
  const keyword = searchText.value.trim().toLocaleLowerCase();
  return pathGarments.value.filter((item) => {
    if (garmentFilter.value === "starred" && !item.starred) return false;
    if (!keyword) return true;
    const category = categories.value.find(
      (entry) => entry.id === item.categoryId,
    );
    const subcategory = category?.subcategories.find(
      (entry) => entry.id === item.subcategoryId,
    );
    return [
      item.name,
      item.brand,
      item.size,
      item.note,
      ...item.tags,
      category?.name || "",
      subcategory?.name || "",
    ].some((value) => value.toLocaleLowerCase().includes(keyword));
  });
});
const filtering = computed(
  () => Boolean(searchText.value.trim()) || garmentFilter.value !== "all",
);
const addUrl = computed(
  () =>
    `/pages/add/index?sharedSpaceId=${encodeURIComponent(
      activeSpace.value?.id || "",
    )}`,
);
const logs = computed(() => syncStore.state.activityLogs);

function resetPath() {
  const first = wardrobes.value[0];
  selectedWardrobeId.value = first?.id || "";
  selectedCategoryId.value = "all";
  selectedSubcategoryId.value = "all";
}

function selectWardrobe(id: string) {
  selectedWardrobeId.value = id;
  selectedCategoryId.value = "all";
  selectedSubcategoryId.value = "all";
}

function selectCategory(id: string) {
  selectedCategoryId.value = id;
  selectedSubcategoryId.value = "all";
}

function garmentPath(categoryId: string, subcategoryId: string) {
  const category = categories.value.find((item) => item.id === categoryId);
  if (!category) return "未分类";
  const subcategory = category.subcategories.find(
    (item) => item.id === subcategoryId,
  );
  return subcategory
    ? `${category.name} › ${subcategory.name}`
    : `${category.name} › 未分小类`;
}

function wardrobeCount(wardrobeId: string) {
  return sharedWardrobeStore.activeGarments.value.filter(
    (item) => item.wardrobeId === wardrobeId,
  ).length;
}

function toggleDensity() {
  density.value = density.value === "comfortable" ? "compact" : "comfortable";
  uni.setStorageSync("our-wardrobe:shared-density", density.value);
  uni.showToast({
    title: density.value === "compact" ? "已缩小衣物卡片" : "已放大衣物卡片",
    icon: "none",
  });
}

function openGarment(id: string) {
  if (Date.now() < suppressClickUntil || sortMode.value) return;
  if (!activeSpace.value) return;
  uni.navigateTo({
    url: `/pages/garment/index?id=${encodeURIComponent(
      id,
    )}&sharedSpaceId=${encodeURIComponent(activeSpace.value.id)}`,
  });
}

function captureCardRects() {
  nextTick(() => {
    uni
      .createSelectorQuery()
      .selectAll(".garment-card")
      .boundingClientRect((rects: any) => {
        cardRects.value = (Array.isArray(rects) ? rects : []).map(
          (rect: any, index: number) => ({
            id: garments.value[index]?.id || "",
            left: Number(rect.left) || 0,
            right: Number(rect.right) || 0,
            top: Number(rect.top) || 0,
            bottom: Number(rect.bottom) || 0,
          }),
        );
      })
      .exec();
  });
}

function startSorting(id: string, event: any) {
  if (filtering.value) {
    uni.showToast({ title: "请先清除搜索和筛选再排序", icon: "none" });
    return;
  }
  const touch = event.touches?.[0] || event.changedTouches?.[0];
  sortMode.value = true;
  sortSourceId.value = id;
  draggingId.value = id;
  dropTargetId.value = "";
  dragOriginX.value = Number(touch?.clientX ?? touch?.pageX) || 0;
  dragOriginY.value = Number(touch?.clientY ?? touch?.pageY) || 0;
  dragOffsetX.value = 0;
  dragOffsetY.value = 0;
  suppressClickUntil = Date.now() + 600;
  captureCardRects();
  uni.vibrateShort?.({ type: "light" } as any);
}

function handleDragMove(event: any) {
  if (!sortMode.value || !draggingId.value) return;
  const touch = event.touches?.[0] || event.changedTouches?.[0];
  if (!touch) return;
  const x = Number(touch.clientX ?? touch.pageX);
  const y = Number(touch.clientY ?? touch.pageY);
  dragOffsetX.value = x - dragOriginX.value;
  dragOffsetY.value = y - dragOriginY.value;
  const candidates = cardRects.value.filter(
    (rect) => rect.id && rect.id !== sortSourceId.value,
  );
  const target = candidates.reduce<(typeof candidates)[number] | null>(
    (nearest, rect) => {
      const centerX = (rect.left + rect.right) / 2;
      const centerY = (rect.top + rect.bottom) / 2;
      const distance = Math.hypot(x - centerX, y - centerY);
      if (!nearest) return rect;
      const nearestX = (nearest.left + nearest.right) / 2;
      const nearestY = (nearest.top + nearest.bottom) / 2;
      return distance < Math.hypot(x - nearestX, y - nearestY)
        ? rect
        : nearest;
    },
    null,
  );
  if (target) {
    const centerX = (target.left + target.right) / 2;
    const centerY = (target.top + target.bottom) / 2;
    const sameRow =
      y >= target.top + (target.bottom - target.top) * 0.25 &&
      y <= target.bottom - (target.bottom - target.top) * 0.25;
    dropTargetId.value = target.id;
    dropPlacement.value =
      sameRow ? (x < centerX ? "before" : "after") : y < centerY ? "before" : "after";
  }
  maybeAutoScroll(y);
}

function finishDragging() {
  if (!draggingId.value) return;
  if (
    sortSourceId.value &&
    dropTargetId.value &&
    sortSourceId.value !== dropTargetId.value
  ) {
    sharedWardrobeStore.moveGarmentRelative(
      sortSourceId.value,
      dropTargetId.value,
      dropPlacement.value,
    );
    uni.vibrateShort?.({ type: "light" } as any);
  }
  suppressClickUntil = Date.now() + 450;
  draggingId.value = "";
  sortSourceId.value = "";
  dropTargetId.value = "";
  dragOffsetX.value = 0;
  dragOffsetY.value = 0;
  captureCardRects();
}

function maybeAutoScroll(clientY: number) {
  const now = Date.now();
  if (now - lastAutoScrollAt < 140) return;
  const windowHeight = uni.getSystemInfoSync().windowHeight || 700;
  const edge = 90;
  const delta =
    clientY > windowHeight - edge ? 125 : clientY < edge ? -125 : 0;
  if (!delta) return;
  lastAutoScrollAt = now;
  uni.pageScrollTo({
    scrollTop: Math.max(0, pageScrollTop.value + delta),
    duration: 120,
    complete: captureCardRects,
  });
}

function dragCardStyle(id: string) {
  if (draggingId.value !== id) return "";
  return `transform: translate3d(${dragOffsetX.value}px, ${dragOffsetY.value}px, 0) scale(1.055); transition: none;`;
}

function clearSearchFilters() {
  searchText.value = "";
  garmentFilter.value = "all";
}

function stopSorting() {
  sortMode.value = false;
  sortSourceId.value = "";
  draggingId.value = "";
  dropTargetId.value = "";
  dragOffsetX.value = 0;
  dragOffsetY.value = 0;
  uni.showToast({ title: "共享衣柜顺序已保存", icon: "none" });
}

onPageScroll((event) => {
  pageScrollTop.value = Number(event.scrollTop) || 0;
});

function toggleStar(id: string) {
  sharedWardrobeStore.toggleGarmentStar(id);
}

function formatTime(value: string) {
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? `今天 ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : date.toLocaleString();
}

function actorName(actorId: string) {
  if (actorId === sessionStore.state.session?.user.id) {
    return sessionStore.state.session?.user.displayName || "我";
  }
  return activeSpace.value?.partnerName || "共享成员";
}

async function changeSpace(event: any) {
  const target = spaces.value[Number(event.detail.value)];
  if (!target || target.id === activeSpace.value?.id) return;
  loading.value = true;
  try {
    await syncStore.selectSpace(target.id);
    resetPath();
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : "切换失败",
      icon: "none",
    });
  } finally {
    loading.value = false;
  }
}

async function refresh() {
  if (!sessionStore.authenticated.value) return;
  loading.value = true;
  try {
    await syncStore.fetchSpaces();
    if (syncStore.state.activeSpaceId) {
      await syncStore.pullShared();
      if (
        !selectedWardrobeId.value ||
        !wardrobes.value.some((item) => item.id === selectedWardrobeId.value)
      ) {
        resetPath();
      }
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : "同步失败",
      icon: "none",
    });
  } finally {
    loading.value = false;
  }
}

onShow(refresh);
</script>

<template>
  <AppShell
    active="shared"
    :title="activeSpace?.title || '共享衣柜'"
    subtitle="一个双方都能整理、修改和记录的独立空间"
  >
    <template #actions>
      <view class="header-actions">
        <button class="density-button" @click="toggleDensity">
          {{ density === "comfortable" ? "缩小 ▦" : "放大 ▣" }}
        </button>
        <button v-if="sortMode" class="sort-done" @click="stopSorting">
          排序完成
        </button>
      </view>
    </template>

    <view v-if="!sessionStore.authenticated.value" class="empty card">
      <text class="empty-icon">☁</text>
      <text class="empty-title">登录后使用共享衣柜</text>
      <navigator url="/pages/profile/index" open-type="reLaunch">
        前往“我的”登录
      </navigator>
    </view>

    <view
      v-else-if="!spaces.length"
      class="empty card"
    >
      <text class="empty-icon">💛</text>
      <text class="empty-title">还没有绑定共享成员</text>
      <text class="empty-copy">在“我的”页面展开绑定管理，生成或填写邀请码。</text>
      <navigator url="/pages/profile/index" open-type="reLaunch">
        去绑定成员
      </navigator>
    </view>

    <template v-else>
      <view class="space-hero card">
        <view class="space-avatars">
          <view class="avatar mine">{{
            sessionStore.state.session?.user.displayName.slice(0, 1)
          }}</view>
          <text>♥</text>
          <view class="avatar partner">{{
            activeSpace?.partnerName.slice(0, 1) || "TA"
          }}</view>
        </view>
        <view class="space-copy">
          <text class="space-title">{{ activeSpace?.title }}</text>
          <text class="space-note">双方都可以添加、修改、归档和删除</text>
        </view>
        <picker
          v-if="spaces.length > 1"
          :range="spaces"
          range-key="title"
          :value="activeSpaceIndex"
          @change="changeSpace"
        >
          <view class="space-picker">切换成员⌄</view>
        </picker>
        <button
          v-else
          class="refresh-button"
          :disabled="loading"
          @click="refresh"
        >
          {{ loading ? "同步中…" : "刷新" }}
        </button>
      </view>

      <view class="shared-actions">
        <navigator :url="addUrl" class="primary-button">
          ＋ 直接添加到共享衣柜
        </navigator>
        <navigator
          url="/pages/wardrobe/index"
          open-type="reLaunch"
          class="secondary-button"
        >
          从个人衣柜选择共享
        </navigator>
      </view>

      <scroll-view scroll-x class="wardrobe-scroll" :show-scrollbar="false">
        <view class="wardrobe-list">
          <button
            v-for="wardrobe in wardrobes"
            :key="wardrobe.id"
            class="wardrobe-item"
            :class="{ active: selectedWardrobeId === wardrobe.id }"
            @click="selectWardrobe(wardrobe.id)"
          >
            <image
              v-if="wardrobe.iconType === 'image'"
              :src="wardrobe.iconValue"
              mode="aspectFill"
            />
            <text v-else class="wardrobe-icon">{{ wardrobe.iconValue }}</text>
            <view>
              <text>{{ wardrobe.name }}</text>
              <text>{{ wardrobeCount(wardrobe.id) }} 件</text>
            </view>
          </button>
        </view>
      </scroll-view>

      <view v-if="wardrobes.length" class="closet card">
        <view class="closet-head">
          <view>
          <text class="section-title">衣柜分区</text>
            <text class="section-copy">
              {{ sortMode ? "拖动衣物调整双方共同的顺序" : "保留完整分类路径，长按衣物可排序" }}
            </text>
          </view>
          <text class="count">{{ wardrobeGarments.length }} 件</text>
        </view>
        <view class="wood-rail" />

        <scroll-view scroll-x class="category-scroll" :show-scrollbar="false">
          <view class="category-list">
            <button
              class="category-item"
              :class="{ active: selectedCategoryId === 'all' }"
              @click="selectCategory('all')"
            >
              <text class="category-icon">✨</text>
              <text>全部</text>
            </button>
            <button
              v-for="category in categories"
              :key="category.id"
              class="category-item"
              :class="{ active: selectedCategoryId === category.id }"
              @click="selectCategory(category.id)"
            >
              <image
                v-if="category.iconType === 'image'"
                :src="category.iconValue"
                mode="aspectFill"
              />
              <text v-else class="category-icon">{{ category.iconValue }}</text>
              <text>{{ category.name }}</text>
            </button>
            <button
              class="category-item"
              :class="{ active: selectedCategoryId === 'unclassified' }"
              @click="selectCategory('unclassified')"
            >
              <text class="category-icon">📦</text>
              <text>未分类</text>
            </button>
          </view>
        </scroll-view>

        <view
          v-if="activeCategory?.subcategories.length"
          class="subcategory-panel"
        >
          <text class="subcategory-title">{{ activeCategory.name }}的小分类</text>
          <scroll-view scroll-x :show-scrollbar="false">
            <view class="subcategory-list">
              <button
                class="subcategory-item"
                :class="{ active: selectedSubcategoryId === 'all' }"
                @click="selectedSubcategoryId = 'all'"
              >
                <text>🪄</text>
                <text>全部{{ activeCategory.name }}</text>
              </button>
              <button
                v-for="subcategory in [...activeCategory.subcategories].sort(
                  (a, b) => a.order - b.order,
                )"
                :key="subcategory.id"
                class="subcategory-item"
                :class="{ active: selectedSubcategoryId === subcategory.id }"
                @click="selectedSubcategoryId = subcategory.id"
              >
                <image
                  v-if="subcategory.iconType === 'image'"
                  :src="subcategory.iconValue"
                  mode="aspectFill"
                />
                <text v-else>{{ subcategory.iconValue }}</text>
                <text>{{ subcategory.name }}</text>
              </button>
            </view>
          </scroll-view>
        </view>

        <view class="shared-search">
          <view class="search-box">
            <text>⌕</text>
            <input
              v-model="searchText"
              confirm-type="search"
              maxlength="50"
              placeholder="搜索名称、品牌、标签、尺码"
            />
            <button v-if="searchText" @click="searchText = ''">×</button>
          </view>
          <view class="shared-filter-row">
            <button
              :class="{ active: garmentFilter === 'all' }"
              @click="garmentFilter = 'all'"
            >
              全部
            </button>
            <button
              :class="{ active: garmentFilter === 'starred' }"
              @click="garmentFilter = 'starred'"
            >
              ★ 只看星标
            </button>
            <text>{{ garments.length }} 件</text>
            <button v-if="filtering" class="filter-clear" @click="clearSearchFilters">
              清除
            </button>
          </view>
        </view>

        <view
          v-if="garments.length"
          class="garment-grid"
          :class="{ compact: density === 'compact' }"
        >
          <view
            v-for="garment in garments"
            :key="garment.id"
            class="garment-card"
            :class="{
              sorting: sortMode,
              dragging: draggingId === garment.id,
              'drop-before':
                dropTargetId === garment.id && dropPlacement === 'before',
              'drop-after':
                dropTargetId === garment.id && dropPlacement === 'after',
            }"
            :style="dragCardStyle(garment.id)"
            @longpress.stop="startSorting(garment.id, $event)"
            @touchmove.stop.prevent="handleDragMove"
            @touchend.stop="finishDragging"
            @touchcancel.stop="finishDragging"
            @click="openGarment(garment.id)"
          >
            <view class="garment-photo">
              <text class="garment-number">{{
                garmentNumbers.get(garment.id)
              }}</text>
              <button
                class="star-button"
                :class="{ active: garment.starred }"
                @click.stop="toggleStar(garment.id)"
              >
                {{ garment.starred ? "★" : "☆" }}
              </button>
              <image
                v-if="garment.photos[0]"
                :src="garment.photos[0]"
                mode="aspectFill"
              />
              <text v-else>👗</text>
            </view>
            <view class="garment-info">
              <text class="garment-name">{{ garment.name }}</text>
              <text v-if="garment.brand" class="garment-brand">
                {{ garment.brand }}
              </text>
              <text class="garment-path">{{
                garmentPath(garment.categoryId, garment.subcategoryId)
              }}</text>
              <text class="garment-extra">
                ¥{{ garment.price.toFixed(2) }} ·
                {{ garment.references.length }} 搭配 ·
                {{ garment.wearPhotos.length }} 日记
              </text>
            </view>
          </view>
        </view>
        <view v-else class="closet-empty">
          <text>🧺</text>
          <text>{{
            filtering ? "没有找到符合条件的衣物" : "这个分区还没有衣物"
          }}</text>
          <button v-if="filtering" @click="clearSearchFilters">清除筛选</button>
          <navigator :url="addUrl">添加第一件共享衣物</navigator>
        </view>
      </view>

      <view class="log-card card">
        <view class="log-head">
          <view>
            <text class="section-title">协作日志</text>
            <text class="section-copy">双方对共享衣柜的操作都会记录在这里</text>
          </view>
          <text class="count">最近 {{ logs.length }} 条</text>
        </view>
        <view v-if="logs.length" class="log-list">
          <view v-for="log in logs" :key="log.id" class="log-row">
            <view class="log-dot" />
            <view class="log-copy">
              <text>
                <text class="log-actor">{{ actorName(log.actor_id) }}</text>
                {{ log.action }}
                <template v-if="log.target_name">“{{ log.target_name }}”</template>
              </text>
              <text class="log-time">{{ formatTime(log.created_at) }}</text>
            </view>
          </view>
        </view>
        <view v-else class="log-empty">第一次共同整理会从这里开始。</view>
      </view>
    </template>
  </AppShell>
</template>

<style scoped>
.header-actions {
  display: flex;
  gap: 8rpx;
}

.density-button,
.sort-done,
.refresh-button {
  min-height: 62rpx;
  margin: 0;
  padding: 0 20rpx;
  border-radius: 18rpx;
  background: #fff0b2;
  color: #6f5925;
  font-size: 22rpx;
  line-height: 62rpx;
}

.sort-done {
  background: #ffe18a;
  color: #654f17;
  font-weight: 800;
}

.space-hero {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 16rpx;
  padding: 24rpx;
  background: linear-gradient(135deg, #ffedaa, #eef5d9);
}

.space-avatars {
  display: flex;
  align-items: center;
  gap: 5rpx;
  color: #cb8168;
}

.avatar {
  display: grid;
  width: 56rpx;
  height: 56rpx;
  place-items: center;
  border: 3rpx solid #fff;
  border-radius: 50%;
  font-size: 22rpx;
  font-weight: 800;
}

.mine {
  background: #f3cc62;
}

.partner {
  background: #dbe9b8;
}

.space-title,
.space-note,
.wardrobe-item text,
.section-copy,
.garment-name,
.garment-path,
.garment-extra,
.empty-title,
.empty-copy {
  display: block;
}

.space-title {
  font-size: 27rpx;
  font-weight: 850;
}

.space-note,
.section-copy {
  margin-top: 4rpx;
  color: #8f826b;
  font-size: 20rpx;
}

.space-picker {
  padding: 15rpx 17rpx;
  border-radius: 16rpx;
  background: rgba(255, 255, 255, 0.78);
  color: #705e34;
  font-size: 21rpx;
}

.shared-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 18rpx;
}

.shared-actions navigator {
  display: grid;
  min-height: 76rpx;
  place-items: center;
  padding: 0 12rpx;
  font-size: 22rpx;
  text-align: center;
}

.wardrobe-scroll,
.category-scroll {
  width: 100%;
  margin-top: 18rpx;
  white-space: nowrap;
}

.wardrobe-list,
.category-list,
.subcategory-list {
  display: inline-flex;
  gap: 12rpx;
  padding: 2rpx;
}

.wardrobe-item {
  display: inline-flex;
  min-width: 250rpx;
  min-height: 102rpx;
  align-items: center;
  gap: 14rpx;
  margin: 0;
  padding: 14rpx;
  border: 2rpx solid transparent;
  border-radius: 22rpx;
  background: #fffdf7;
  color: #746a56;
  font-size: 22rpx;
  text-align: left;
}

.wardrobe-item.active {
  border-color: #e3b83d;
  background: #fff0b4;
}

.wardrobe-item image,
.wardrobe-icon {
  width: 66rpx;
  height: 66rpx;
  border-radius: 18rpx;
  font-size: 38rpx;
  line-height: 66rpx;
  text-align: center;
}

.wardrobe-item view text:first-child {
  font-weight: 800;
}

.wardrobe-item view text:last-child {
  margin-top: 4rpx;
  color: #9a8c6c;
  font-size: 19rpx;
}

.closet,
.log-card {
  margin-top: 20rpx;
  padding: 24rpx;
}

.closet {
  border-color: #dfc993;
  background:
    linear-gradient(90deg, rgba(126, 80, 36, 0.035) 50%, transparent 50%),
    linear-gradient(145deg, #fff9eb, #f2e4c7);
  background-size: 64rpx 100%, auto;
}

.closet-head,
.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.count {
  flex: none;
  padding: 7rpx 12rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.75);
  color: #8c7956;
  font-size: 19rpx;
}

.wood-rail {
  height: 13rpx;
  margin: 18rpx 0;
  border-radius: 999rpx;
  background: linear-gradient(#b9864d, #825329);
  box-shadow: 0 5rpx 8rpx rgba(82, 50, 23, 0.18);
}

.category-item,
.subcategory-item {
  display: inline-flex;
  width: 132rpx;
  min-height: 142rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7rpx;
  margin: 0;
  padding: 9rpx;
  border: 2rpx solid transparent;
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.82);
  color: #776c58;
  font-size: 20rpx;
  line-height: 1.2;
}

.category-item.active,
.subcategory-item.active {
  border-color: #deaf37;
  background: #ffedaa;
  color: #5c491e;
  font-weight: 750;
}

.category-item image,
.category-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 18rpx;
  font-size: 42rpx;
  line-height: 72rpx;
}

.subcategory-panel {
  margin-top: 16rpx;
  padding: 17rpx;
  border-radius: 22rpx;
  background: rgba(255, 253, 245, 0.8);
}

.subcategory-title {
  display: block;
  margin-bottom: 12rpx;
  color: #715b39;
  font-size: 22rpx;
  font-weight: 800;
}

.subcategory-item {
  width: 116rpx;
  min-height: 122rpx;
  background: #f1f5e4;
}

.subcategory-item image,
.subcategory-item > text:first-child {
  width: 60rpx;
  height: 60rpx;
  border-radius: 16rpx;
  font-size: 34rpx;
  line-height: 60rpx;
}

.shared-search {
  margin-top: 18rpx;
  padding: 17rpx;
  border: 1rpx solid #e2dac4;
  border-radius: 20rpx;
  background: #fffdf7;
}

.search-box {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 11rpx;
  min-height: 70rpx;
  padding: 0 16rpx;
  border-radius: 17rpx;
  background: #f7f4eb;
  color: #8c7951;
  font-size: 34rpx;
}

.search-box input {
  height: 70rpx;
  color: #5c5548;
  font-size: 23rpx;
}

.search-box button,
.shared-filter-row button {
  min-height: 50rpx;
  margin: 0;
  padding: 0 15rpx;
  border-radius: 999rpx;
  background: #eeeade;
  color: #817764;
  font-size: 20rpx;
  line-height: 50rpx;
}

.shared-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9rpx;
  margin-top: 13rpx;
  color: #948976;
  font-size: 20rpx;
}

.shared-filter-row button.active {
  background: #ffe99b;
  color: #5b491e;
  font-weight: 750;
}

.shared-filter-row > text {
  margin-left: auto;
}

.shared-filter-row .filter-clear {
  background: transparent;
  color: #99792a;
}

.garment-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 15rpx;
  margin-top: 22rpx;
}

.garment-grid.compact {
  grid-template-columns: repeat(3, minmax(0, 192rpx));
  justify-content: space-between;
  gap: 9rpx;
}

.garment-card {
  position: relative;
  min-width: 0;
  overflow: hidden;
  border: 1rpx solid rgba(117, 78, 36, 0.12);
  border-radius: 21rpx;
  background: #fffdf8;
  transition:
    transform 0.28s cubic-bezier(0.22, 0.72, 0.25, 1),
    box-shadow 0.24s ease,
    opacity 0.2s ease;
  will-change: transform;
}

.garment-card.sorting {
  border-style: dashed;
  cursor: grab;
}

.garment-card.dragging {
  z-index: 20;
  opacity: 0.96;
  outline: 5rpx solid #efc342;
  box-shadow: 0 28rpx 58rpx rgba(70, 49, 19, 0.28);
}

.garment-card.drop-before {
  box-shadow: inset 0 9rpx 0 #e3ae21;
}

.garment-card.drop-after {
  box-shadow: inset 0 -9rpx 0 #e3ae21;
}

.garment-photo {
  position: relative;
  display: grid;
  aspect-ratio: 4 / 5;
  place-items: center;
  overflow: hidden;
  background: #f6f0df;
  font-size: 50rpx;
}

.garment-number {
  position: absolute;
  top: 10rpx;
  left: 10rpx;
  z-index: 3;
  display: grid;
  min-width: 44rpx;
  height: 44rpx;
  padding: 0 8rpx;
  place-items: center;
  border: 3rpx solid #fff;
  border-radius: 999rpx;
  background: rgba(84, 69, 34, 0.82);
  color: #fff;
  font-size: 19rpx;
  font-weight: 850;
  line-height: 44rpx;
}

.star-button {
  position: absolute;
  top: 9rpx;
  right: 9rpx;
  z-index: 4;
  display: grid;
  width: 64rpx;
  height: 64rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border: 2rpx solid rgba(255, 255, 255, 0.86);
  border-radius: 50%;
  background: rgba(255, 253, 247, 0.92);
  color: #9d947e;
  font-size: 28rpx;
  line-height: 64rpx;
}

.star-button.active {
  background: #ffea8d;
  color: #9a7108;
}

.garment-photo image {
  width: 100%;
  height: 100%;
}

.garment-info {
  padding: 15rpx;
}

.compact .garment-info {
  padding: 10rpx;
}

.garment-name {
  overflow: hidden;
  font-size: 24rpx;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.garment-brand {
  display: block;
  margin-top: 4rpx;
  overflow: hidden;
  color: #776943;
  font-size: 19rpx;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compact .garment-name {
  font-size: 20rpx;
}

.garment-path {
  overflow: hidden;
  margin-top: 5rpx;
  color: #806c48;
  font-size: 19rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.garment-extra {
  margin-top: 6rpx;
  color: #a0947e;
  font-size: 17rpx;
  line-height: 1.4;
}

.compact .garment-extra {
  display: none;
}

.closet-empty,
.empty {
  display: flex;
  min-height: 280rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  color: #938875;
  text-align: center;
}

.closet-empty > text:first-child,
.empty-icon {
  font-size: 55rpx;
}

.closet-empty navigator,
.empty navigator {
  margin-top: 10rpx;
  color: #806522;
  font-weight: 800;
}

.empty {
  margin-top: 20rpx;
  padding: 35rpx;
}

.empty-title {
  color: #5f5647;
  font-size: 29rpx;
  font-weight: 800;
}

.empty-copy {
  color: #948a79;
  font-size: 22rpx;
}

.log-list {
  margin-top: 20rpx;
}

.log-row {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 13rpx;
  padding: 15rpx 0;
  border-bottom: 1rpx solid #eee6d7;
}

.log-row:last-child {
  border-bottom: 0;
}

.log-dot {
  width: 14rpx;
  height: 14rpx;
  margin-top: 10rpx;
  border: 4rpx solid #fff2b8;
  border-radius: 50%;
  background: #d3a62f;
}

.log-copy text {
  display: block;
  color: #655c4d;
  font-size: 22rpx;
  line-height: 1.55;
}

.log-copy .log-time {
  margin-top: 3rpx;
  color: #a19889;
  font-size: 18rpx;
}

.log-actor {
  color: #5d4a20;
  font-weight: 850;
}

.log-empty {
  padding: 35rpx 0 15rpx;
  color: #9b917f;
  font-size: 21rpx;
  text-align: center;
}

@media (min-width: 900px) {
  .space-hero,
  .closet,
  .log-card {
    padding: 22px;
  }

  .garment-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
  }

  .garment-grid.compact {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 10px;
  }
}
</style>
