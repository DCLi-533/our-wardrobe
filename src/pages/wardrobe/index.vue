<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { onPageScroll } from "@dcloudio/uni-app";
import AppShell from "@/components/AppShell.vue";
import { syncStore } from "@/store/sync";
import { wardrobeStore } from "@/store/wardrobe";
import { COLOR_OPTIONS, COLOR_SWATCHES } from "@/utils/color";

type GarmentFilter = "all" | "starred" | "shared" | "unshared";
type DropPlacement = "before" | "after";

const selectedCategory = ref("all");
const selectedSubcategory = ref("all");
const searchText = ref("");
const garmentFilter = ref<GarmentFilter>("all");
const selectedColor = ref("");
const batchMode = ref(false);
const selectedIds = ref<string[]>([]);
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
const expensePeriod = ref<"year" | "month" | "day">("month");
const expenseDate = ref(new Date().toISOString().slice(0, 10));
const density = ref<"comfortable" | "compact">(
  uni.getStorageSync("our-wardrobe:grid-density") || "comfortable",
);
const batchShareSpaceIds = ref<string[]>(
  syncStore.state.activeSpaceId ? [syncStore.state.activeSpaceId] : [],
);

const wardrobes = computed(() => wardrobeStore.sortedWardrobes());
const pairedSpaces = computed(() => syncStore.pairedSpaces.value);
const selectedWardrobeId = ref(
  wardrobeStore.sortedWardrobes()[0]?.id || "",
);
const categories = computed(() => wardrobeStore.sortedCategories());
const pathGarments = computed(() => {
  const items = wardrobeStore.activeGarments.value.filter(
    (item) => item.wardrobeId === selectedWardrobeId.value,
  );
  if (selectedCategory.value === "all") return items;
  if (selectedCategory.value === "unclassified") {
    return items.filter((item) => !item.categoryId);
  }
  const categoryItems = items.filter(
    (item) => item.categoryId === selectedCategory.value,
  );
  if (selectedSubcategory.value === "all") return categoryItems;
  return categoryItems.filter(
    (item) => item.subcategoryId === selectedSubcategory.value,
  );
});
const garments = computed(() => {
  const keyword = searchText.value.trim().toLocaleLowerCase();
  return pathGarments.value.filter((item) => {
    if (garmentFilter.value === "starred" && !item.starred) return false;
    if (garmentFilter.value === "shared" && !item.shared) return false;
    if (garmentFilter.value === "unshared" && item.shared) return false;
    if (selectedColor.value && item.color !== selectedColor.value)
      return false;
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
      item.color || "",
      ...item.tags,
      category?.name || "",
      subcategory?.name || "",
    ].some((value) => value.toLocaleLowerCase().includes(keyword));
  });
});
const filtering = computed(
  () =>
    Boolean(searchText.value.trim()) ||
    garmentFilter.value !== "all" ||
    Boolean(selectedColor.value),
);
const wardrobeGarments = computed(() =>
  wardrobeStore.activeGarments.value.filter(
    (item) => item.wardrobeId === selectedWardrobeId.value,
  ),
);
const availableColors = computed(() => {
  const present = new Set(
    wardrobeGarments.value.map((item) => item.color).filter(Boolean),
  );
  return COLOR_OPTIONS.filter((option) => present.has(option));
});
const garmentNumbers = computed(() => {
  const numbers = new Map<string, number>();
  wardrobeGarments.value.forEach((garment, index) => {
    numbers.set(garment.id, index + 1);
  });
  return numbers;
});
const selectedStats = computed(() => {
  const monthKey = new Date().toISOString().slice(0, 7);
  const purchased = wardrobeGarments.value.filter(
    (item) => item.purchaseDate?.slice(0, 7) === monthKey,
  );
  return {
    count: purchased.length,
    total: purchased.reduce((sum, item) => sum + item.price, 0),
  };
});
const expenseStats = computed(() => {
  const value = expenseDate.value;
  const keyLength =
    expensePeriod.value === "year"
      ? 4
      : expensePeriod.value === "month"
        ? 7
        : 10;
  const key = value.slice(0, keyLength);
  const purchased = wardrobeStore.state.garments.filter(
    (item) => item.purchaseDate?.slice(0, keyLength) === key,
  );
  return {
    count: purchased.length,
    total: purchased.reduce((sum, item) => sum + item.price, 0),
  };
});
const expenseLabel = computed(() => {
  if (expensePeriod.value === "year") {
    return `${expenseDate.value.slice(0, 4)} 年`;
  }
  if (expensePeriod.value === "month") {
    return `${expenseDate.value.slice(0, 7).replace("-", " 年 ")} 月`;
  }
  return expenseDate.value;
});

const eligibleGarments = computed(() =>
  garments.value.filter((garment) => {
    const category = categories.value.find((item) => item.id === garment.categoryId);
    return !category?.isPrivate;
  }),
);
const activeCategory = computed(() =>
  categories.value.find((item) => item.id === selectedCategory.value),
);
const activeWardrobe = computed(() =>
  wardrobes.value.find((item) => item.id === selectedWardrobeId.value),
);

const allEligibleSelected = computed(
  () =>
    eligibleGarments.value.length > 0 &&
    eligibleGarments.value.every((item) => selectedIds.value.includes(item.id)),
);

function categoryName(categoryId: string) {
  return categories.value.find((item) => item.id === categoryId)?.name || "未分类";
}

function garmentCategoryLabel(categoryId: string, subcategoryId: string) {
  const category = categories.value.find((item) => item.id === categoryId);
  if (!category) return "未分类";
  const subcategory = category.subcategories.find(
    (item) => item.id === subcategoryId,
  );
  return subcategory ? `${category.name} · ${subcategory.name}` : category.name;
}

function wardrobeCount(wardrobeId: string) {
  return wardrobeStore.activeGarments.value.filter(
    (item) => item.wardrobeId === wardrobeId,
  ).length;
}

function selectWardrobe(id: string) {
  selectedWardrobeId.value = id;
  selectedCategory.value = "all";
  selectedSubcategory.value = "all";
  selectedColor.value = "";
  selectedIds.value = [];
  batchMode.value = false;
}

function selectCategory(id: string) {
  selectedCategory.value = id;
  selectedSubcategory.value = "all";
}

function openGarment(id: string, categoryId: string) {
  if (Date.now() < suppressClickUntil || sortMode.value) return;
  if (batchMode.value) {
    toggleSelection(id, categoryId);
    return;
  }
  uni.navigateTo({ url: `/pages/garment/index?id=${encodeURIComponent(id)}` });
}

function isPrivate(categoryId: string) {
  return Boolean(categories.value.find((item) => item.id === categoryId)?.isPrivate);
}

function toggleBatchMode() {
  if (sortMode.value) stopSorting();
  batchMode.value = !batchMode.value;
  selectedIds.value = [];
  if (batchMode.value && !batchShareSpaceIds.value.length) {
    const fallbackId =
      syncStore.state.activeSpaceId || pairedSpaces.value[0]?.id || "";
    if (fallbackId) batchShareSpaceIds.value = [fallbackId];
  }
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
  if (batchMode.value) return;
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
    wardrobeStore.moveGarmentRelative(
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

function stopSorting() {
  sortMode.value = false;
  sortSourceId.value = "";
  draggingId.value = "";
  dropTargetId.value = "";
  dragOffsetX.value = 0;
  dragOffsetY.value = 0;
  uni.showToast({ title: "衣物顺序已保存", icon: "none" });
}

onPageScroll((event) => {
  pageScrollTop.value = Number(event.scrollTop) || 0;
});

function toggleStar(id: string) {
  wardrobeStore.toggleGarmentStar(id);
}

function setExpensePeriod(value: "year" | "month" | "day") {
  expensePeriod.value = value;
}

function handleExpenseDate(event: any) {
  const value = String(event.detail.value || "");
  expenseDate.value =
    value.length === 4
      ? `${value}-01-01`
      : value.length === 7
        ? `${value}-01`
        : value;
}

function toggleSelection(id: string, categoryId: string) {
  if (isPrivate(categoryId)) {
    uni.showToast({ title: "私密分组不可共享", icon: "none" });
    return;
  }

  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id];
}

function toggleSelectAll() {
  if (allEligibleSelected.value) {
    selectedIds.value = [];
  } else {
    selectedIds.value = eligibleGarments.value.map((item) => item.id);
  }
}

function toggleBatchShareTarget(spaceId: string) {
  batchShareSpaceIds.value = batchShareSpaceIds.value.includes(spaceId)
    ? batchShareSpaceIds.value.filter((id) => id !== spaceId)
    : [...batchShareSpaceIds.value, spaceId];
}

function clearSearchFilters() {
  searchText.value = "";
  garmentFilter.value = "all";
  selectedColor.value = "";
  selectedIds.value = [];
}

function toggleDensity() {
  density.value = density.value === "comfortable" ? "compact" : "comfortable";
  uni.setStorageSync("our-wardrobe:grid-density", density.value);
  uni.showToast({
    title: density.value === "compact" ? "衣物卡片已缩小" : "衣物卡片已放大",
    icon: "none",
  });
}

async function applySharing(value: boolean) {
  const visibleEligibleIds = new Set(
    eligibleGarments.value.map((item) => item.id),
  );
  const garmentIds = selectedIds.value.filter((id) =>
    visibleEligibleIds.has(id),
  );
  if (!garmentIds.length) {
    uni.showToast({ title: "请先选择衣物", icon: "none" });
    return;
  }
  const validSpaceIds = new Set(pairedSpaces.value.map((space) => space.id));
  const targetIds = batchShareSpaceIds.value.filter((id) =>
    validSpaceIds.has(id),
  );
  if (!targetIds.length) {
    uni.showToast({ title: "请选择要共享给哪位成员", icon: "none" });
    return;
  }
  try {
    for (const targetId of targetIds) {
      if (value) {
        await syncStore.sharePersonalGarments(targetId, garmentIds);
      } else {
        await syncStore.unsharePersonalGarments(targetId, garmentIds);
      }
    }
    uni.showToast({
      title: value
        ? `已共享${garmentIds.length}件给${targetIds.length}人`
        : `已取消${garmentIds.length}件共享`,
      icon: "none",
    });
    selectedIds.value = [];
    batchMode.value = false;
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : "共享失败",
      icon: "none",
    });
  }
}
</script>

<template>
  <AppShell
    active="wardrobe"
    title="我们的衣柜"
    subtitle="把喜欢的衣服，好好记下来"
  >
    <template #actions>
      <view class="header-buttons">
        <button class="density-entry" @click="toggleDensity">
          {{ density === "comfortable" ? "缩小" : "放大" }}
        </button>
        <button
          class="batch-entry"
          @click="sortMode ? stopSorting() : toggleBatchMode()"
        >
          {{ sortMode ? "排序完成" : batchMode ? "完成" : "多选" }}
        </button>
      </view>
    </template>

    <view class="wardrobe-heading">
      <view>
        <text class="section-title">选择衣柜</text>
        <text class="wardrobe-hint">衣物可以在衣柜之间随时移动</text>
      </view>
      <navigator url="/pages/wardrobes/index" class="manage-link">
        管理衣柜 →
      </navigator>
    </view>

    <scroll-view scroll-x class="wardrobe-scroll" :show-scrollbar="false">
      <view class="wardrobe-list">
        <button
          v-for="wardrobe in wardrobes"
          :key="wardrobe.id"
          class="wardrobe-option"
          :class="{ active: selectedWardrobeId === wardrobe.id }"
          @click="selectWardrobe(wardrobe.id)"
        >
          <view class="wardrobe-option-icon">
            <image
              v-if="wardrobe.iconType === 'image'"
              :src="wardrobe.iconValue"
              mode="aspectFill"
            />
            <text v-else>{{ wardrobe.iconValue }}</text>
          </view>
          <view class="wardrobe-option-copy">
            <text class="wardrobe-option-name">{{ wardrobe.name }}</text>
            <text class="wardrobe-option-count">{{ wardrobeCount(wardrobe.id) }} 件</text>
          </view>
        </button>
        <navigator url="/pages/wardrobes/index" class="wardrobe-add">
          <text>＋</text>
          <text>新建衣柜</text>
        </navigator>
      </view>
    </scroll-view>

    <view class="summary card">
      <view>
        <text class="summary-label">衣物总数</text>
        <text class="summary-value">{{ wardrobeGarments.length }}</text>
      </view>
      <view class="summary-divider" />
      <view>
        <text class="summary-label">本月新入</text>
        <text class="summary-value"
          >{{ selectedStats.count }} 件</text
        >
      </view>
      <view class="summary-divider" />
      <view>
        <text class="summary-label">本月花费</text>
        <text class="summary-value"
          >¥{{ selectedStats.total.toFixed(2) }}</text
        >
      </view>
    </view>

    <view class="expense-card card">
      <view class="expense-head">
        <view>
          <text class="section-title">花费记账</text>
          <text class="expense-caption">查看全部衣柜在指定时间买了多少</text>
        </view>
        <text class="expense-total">¥{{ expenseStats.total.toFixed(2) }}</text>
      </view>
      <view class="period-tabs">
        <button
          :class="{ active: expensePeriod === 'year' }"
          @click="setExpensePeriod('year')"
        >
          按年
        </button>
        <button
          :class="{ active: expensePeriod === 'month' }"
          @click="setExpensePeriod('month')"
        >
          按月
        </button>
        <button
          :class="{ active: expensePeriod === 'day' }"
          @click="setExpensePeriod('day')"
        >
          按日
        </button>
      </view>
      <picker
        mode="date"
        :fields="expensePeriod"
        :value="expenseDate"
        @change="handleExpenseDate"
      >
        <view class="expense-picker">
          <text>📅 {{ expenseLabel }}</text>
          <text>{{ expenseStats.count }} 件　⌄</text>
        </view>
      </picker>
    </view>

    <view class="closet-category-section">
      <view class="cabinet-crown">
        <view>
          <text class="section-title">衣柜分区</text>
          <text class="cabinet-caption">先选大分类，再选里面的小分类</text>
        </view>
        <navigator url="/pages/categories/index" class="manage-link">
          管理分类 →
        </navigator>
      </view>
      <view class="wood-rail"><view /></view>

      <scroll-view scroll-x class="category-scroll" :show-scrollbar="false">
        <view class="category-list">
        <button
          class="category-tile"
          :class="{ active: selectedCategory === 'all' }"
          @click="selectCategory('all')"
        >
          <view class="category-icon all-icon">✨</view>
          <text>全部</text>
        </button>
        <button
          v-for="category in categories"
          :key="category.id"
          class="category-tile"
          :class="{ active: selectedCategory === category.id }"
          @click="selectCategory(category.id)"
        >
          <view class="category-icon">
            <image
              v-if="category.iconType === 'image'"
              :src="category.iconValue"
              mode="aspectFill"
            />
            <text v-else>{{ category.iconValue }}</text>
            <text v-if="category.isPrivate" class="category-lock">🔒</text>
          </view>
          <text>{{ category.name }}</text>
        </button>
        <button
          class="category-tile"
          :class="{ active: selectedCategory === 'unclassified' }"
          @click="selectCategory('unclassified')"
        >
          <view class="category-icon">📦</view>
          <text>未分类</text>
        </button>
        </view>
      </scroll-view>

      <view
        v-if="activeCategory?.subcategories.length"
        class="subcategory-shelf"
      >
        <view class="subcategory-head">
          <text>{{ activeCategory.name }}的小分类</text>
          <text>请选择</text>
        </view>
        <scroll-view scroll-x class="subcategory-scroll" :show-scrollbar="false">
          <view class="subcategory-list">
            <button
              class="subcategory-tile"
              :class="{ active: selectedSubcategory === 'all' }"
              @click="selectedSubcategory = 'all'"
            >
              <view class="subcategory-icon">🪄</view>
              <text>全部{{ activeCategory.name }}</text>
            </button>
            <button
              v-for="subcategory in [...activeCategory.subcategories].sort(
                (a, b) => a.order - b.order,
              )"
              :key="subcategory.id"
              class="subcategory-tile"
              :class="{ active: selectedSubcategory === subcategory.id }"
              @click="selectedSubcategory = subcategory.id"
            >
              <view class="subcategory-icon">
                <image
                  v-if="subcategory.iconType === 'image'"
                  :src="subcategory.iconValue"
                  mode="aspectFill"
                />
                <text v-else>{{ subcategory.iconValue }}</text>
              </view>
              <text>{{ subcategory.name }}</text>
            </button>
          </view>
        </scroll-view>
      </view>
    </view>

    <view class="search-card card">
      <view class="search-box">
        <text class="search-icon">⌕</text>
        <input
          v-model="searchText"
          confirm-type="search"
          maxlength="50"
          placeholder="搜索名称、品牌、标签、尺码"
        />
        <button v-if="searchText" class="clear-search" @click="searchText = ''">
          ×
        </button>
      </view>
      <scroll-view scroll-x class="filter-scroll" :show-scrollbar="false">
        <view class="filter-list">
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
          <button
            :class="{ active: garmentFilter === 'shared' }"
            @click="garmentFilter = 'shared'"
          >
            已共享
          </button>
          <button
            :class="{ active: garmentFilter === 'unshared' }"
            @click="garmentFilter = 'unshared'"
          >
            未共享
          </button>
        </view>
      </scroll-view>
      <scroll-view
        v-if="availableColors.length"
        scroll-x
        class="filter-scroll"
        :show-scrollbar="false"
      >
        <view class="filter-list">
          <button
            :class="{ active: !selectedColor }"
            @click="selectedColor = ''"
          >
            全部颜色
          </button>
          <button
            v-for="option in availableColors"
            :key="option"
            :class="{ active: selectedColor === option }"
            @click="selectedColor = selectedColor === option ? '' : option"
          >
            <view
              class="color-dot"
              :style="{ background: COLOR_SWATCHES[option] }"
            ></view>
            {{ option }}
          </button>
        </view>
      </scroll-view>
      <view class="search-summary">
        <text>找到 {{ garments.length }} 件衣物</text>
        <button v-if="filtering" @click="clearSearchFilters">清除筛选</button>
      </view>
    </view>

    <view v-if="batchMode" class="batch-bar card">
      <view>
        <text class="batch-title">已选 {{ selectedIds.length }} 件</text>
        <text class="batch-caption">全选当前结果，并自动排除私密分组</text>
      </view>
      <view v-if="pairedSpaces.length" class="batch-share-targets">
        <text class="batch-target-title">共享给（可多选）</text>
        <view class="batch-target-list">
          <button
            v-for="space in pairedSpaces"
            :key="space.id"
            :class="{ active: batchShareSpaceIds.includes(space.id) }"
            @click="toggleBatchShareTarget(space.id)"
          >
            <text>{{ batchShareSpaceIds.includes(space.id) ? "✓" : "" }}</text>
            {{ space.partnerName || "共享成员" }}
          </button>
        </view>
      </view>
      <view class="batch-actions">
        <button class="secondary-button mini" @click="toggleSelectAll">
          {{ allEligibleSelected ? "取消全选" : "全选当前结果" }}
        </button>
        <button class="primary-button mini" @click="applySharing(true)">共享</button>
        <button class="secondary-button mini" @click="applySharing(false)">
          取消共享
        </button>
      </view>
    </view>

    <view class="cabinet-section">
      <view class="cabinet-section-head">
        <view>
          <text class="cabinet-section-title">{{ activeWardrobe?.name }}</text>
          <text class="cabinet-section-copy">
            {{ sortMode ? "拖动衣服调整顺序，完成后点右上角" : "轻点打开，长按可拖动排序" }}
          </text>
        </view>
        <text class="hanger-count">{{ garments.length }} 件</text>
      </view>
      <view class="clothes-rail"><view /></view>

      <view
        v-if="garments.length"
        class="garment-grid"
        :class="{ compact: density === 'compact' }"
      >
        <view
          v-for="garment in garments"
          :key="garment.id"
          class="garment-card card"
          :class="{
            selected: selectedIds.includes(garment.id),
            locked: batchMode && isPrivate(garment.categoryId),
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
          @click="openGarment(garment.id, garment.categoryId)"
        >
          <view class="hanger-hook">⌒</view>
          <view class="garment-photo">
            <text class="garment-number">{{
              garmentNumbers.get(garment.id)
            }}</text>
            <button
              v-if="!batchMode"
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
              class="garment-image"
            />
            <text v-else class="photo-placeholder">👗</text>
            <view v-if="batchMode" class="selection-mark">
              {{
                isPrivate(garment.categoryId)
                  ? "🔒"
                  : selectedIds.includes(garment.id)
                    ? "✓"
                    : ""
              }}
            </view>
            <view v-else-if="garment.shared" class="shared-mark">已共享</view>
          </view>
          <view class="garment-info">
            <text class="garment-name">{{ garment.name }}</text>
            <text v-if="garment.brand" class="garment-brand">
              {{ garment.brand }}
            </text>
            <text class="garment-meta"
              >{{
                garmentCategoryLabel(garment.categoryId, garment.subcategoryId)
              }}
              · ¥{{ garment.price.toFixed(2) }}</text
            >
            <text v-if="!batchMode" class="edit-hint">打开专属抽屉 →</text>
          </view>
        </view>
      </view>

      <view v-else class="empty-state">
        <view class="empty-art">
          <text class="empty-sun">☀</text>
          <text class="empty-rack">👚　👗</text>
        </view>
        <text class="empty-title">
          {{ filtering ? "没有找到符合条件的衣物" : "这个衣柜分区还是空的" }}
        </text>
        <text class="empty-copy"
          >{{
            filtering
              ? "试试换一个关键词，或清除星标与共享筛选。"
              : "换个分类看看，或者把第一件衣服挂进这里。"
          }}</text
        >
        <view class="empty-actions">
          <button
            v-if="filtering"
            class="secondary-button"
            @click="clearSearchFilters"
          >
            清除筛选
          </button>
          <navigator url="/pages/categories/index" class="secondary-button">
            先建分类
          </navigator>
          <navigator url="/pages/add/index" open-type="reLaunch" class="primary-button">
            ＋ 添加衣物
          </navigator>
        </view>
      </view>
    </view>
  </AppShell>
</template>

<style scoped>
.header-buttons {
  display: flex;
  gap: 8rpx;
}

.batch-entry,
.density-entry {
  min-height: 66rpx;
  margin: 0;
  padding: 0 24rpx;
  border-radius: 20rpx;
  background: #fff0b6;
  color: #735f28;
  font-size: 25rpx;
  line-height: 66rpx;
}

.density-entry {
  padding: 0 18rpx;
  background: #eef3dc;
  color: #657044;
}

.wardrobe-heading,
.category-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.wardrobe-heading {
  margin: 4rpx 4rpx 16rpx;
}

.wardrobe-hint {
  display: block;
  margin-top: 5rpx;
  color: #9a907f;
  font-size: 21rpx;
}

.wardrobe-scroll,
.category-scroll {
  width: 100%;
  white-space: nowrap;
}

.wardrobe-list {
  display: inline-flex;
  gap: 14rpx;
  padding: 2rpx 4rpx 20rpx;
}

.wardrobe-option,
.wardrobe-add {
  display: inline-flex;
  width: 270rpx;
  min-height: 108rpx;
  align-items: center;
  gap: 14rpx;
  margin: 0;
  padding: 14rpx;
  border: 2rpx solid transparent;
  border-radius: 24rpx;
  background: #fffef9;
  color: #6f6758;
  text-align: left;
  box-shadow: 0 9rpx 24rpx rgba(91, 74, 33, 0.06);
}

.wardrobe-option.active {
  border-color: #e7b72e;
  background: linear-gradient(145deg, #fff0ae, #fff9dd);
}

.wardrobe-option-icon {
  display: grid;
  width: 76rpx;
  height: 76rpx;
  flex: none;
  overflow: hidden;
  place-items: center;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.82);
  font-size: 39rpx;
}

.wardrobe-option-icon image {
  width: 100%;
  height: 100%;
}

.wardrobe-option-name,
.wardrobe-option-count {
  display: block;
}

.wardrobe-option-name {
  max-width: 145rpx;
  overflow: hidden;
  font-size: 25rpx;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wardrobe-option-count {
  margin-top: 5rpx;
  color: #998a67;
  font-size: 20rpx;
}

.wardrobe-add {
  width: 180rpx;
  justify-content: center;
  border: 2rpx dashed #dfd3b3;
  background: #fffaf0;
  color: #8a7643;
  font-size: 22rpx;
  text-align: center;
}

.summary {
  display: grid;
  grid-template-columns: 1fr 1rpx 1fr 1rpx 1.15fr;
  align-items: center;
  margin-top: 8rpx;
  padding: 30rpx 26rpx;
  background: linear-gradient(135deg, #ffefad, #fff9df);
}

.summary > view:not(.summary-divider) {
  min-width: 0;
  text-align: center;
}

.summary-label,
.summary-value {
  display: block;
}

.summary-label {
  margin-bottom: 10rpx;
  color: #8b7952;
  font-size: 22rpx;
}

.summary-value {
  overflow: hidden;
  color: #514621;
  font-size: 30rpx;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-divider {
  height: 54rpx;
  background: rgba(109, 84, 28, 0.15);
}

.expense-card {
  margin-top: 18rpx;
  padding: 24rpx;
  background: linear-gradient(145deg, #fffdf8, #f1f6df);
}

.expense-head,
.period-tabs,
.expense-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.expense-caption {
  display: block;
  margin-top: 5rpx;
  color: #99907f;
  font-size: 20rpx;
}

.expense-total {
  color: #755d21;
  font-size: 31rpx;
  font-weight: 850;
}

.period-tabs {
  justify-content: flex-start;
  margin-top: 20rpx;
}

.period-tabs button {
  min-height: 57rpx;
  margin: 0;
  padding: 0 24rpx;
  border-radius: 999rpx;
  background: #f2eee4;
  color: #807767;
  font-size: 21rpx;
  line-height: 57rpx;
}

.period-tabs button.active {
  background: #ffe694;
  color: #624f1e;
  font-weight: 800;
}

.expense-picker {
  margin-top: 16rpx;
  padding: 19rpx 21rpx;
  border: 1rpx solid #e4dbc4;
  border-radius: 19rpx;
  background: #fffefb;
  color: #6d624e;
  font-size: 23rpx;
}

.manage-link {
  color: #8a7231;
  font-size: 25rpx;
}

.closet-category-section {
  margin-top: 36rpx;
  overflow: hidden;
  border: 2rpx solid #dfc998;
  border-radius: 30rpx;
  background:
    linear-gradient(90deg, rgba(139, 94, 45, 0.035) 50%, transparent 50%),
    linear-gradient(145deg, #fff9eb, #f2e4c6);
  background-size: 58rpx 100%, auto;
  box-shadow:
    inset 0 0 0 7rpx rgba(255, 255, 255, 0.45),
    0 16rpx 40rpx rgba(91, 66, 28, 0.08);
}

.cabinet-crown,
.cabinet-section-head,
.subcategory-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
}

.cabinet-crown {
  padding: 25rpx 27rpx 17rpx;
}

.cabinet-caption {
  display: block;
  margin-top: 5rpx;
  color: #9a7d58;
  font-size: 20rpx;
}

.wood-rail,
.clothes-rail {
  position: relative;
  height: 17rpx;
  margin: 0 26rpx 16rpx;
  border-radius: 999rpx;
  background: linear-gradient(#b9864d, #825329);
  box-shadow: 0 6rpx 8rpx rgba(82, 50, 23, 0.2);
}

.wood-rail::before,
.wood-rail::after,
.clothes-rail::before,
.clothes-rail::after {
  position: absolute;
  top: -6rpx;
  width: 22rpx;
  height: 29rpx;
  border-radius: 8rpx;
  background: #7d512c;
  content: "";
}

.wood-rail::before,
.clothes-rail::before {
  left: 13rpx;
}

.wood-rail::after,
.clothes-rail::after {
  right: 13rpx;
}

.category-list {
  display: inline-flex;
  gap: 16rpx;
  padding: 8rpx 26rpx 22rpx;
}

.category-tile {
  display: inline-flex;
  width: 156rpx;
  min-height: 174rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9rpx;
  margin: 0;
  padding: 12rpx;
  border: 2rpx solid #eee4ce;
  border-radius: 26rpx;
  background: rgba(255, 254, 249, 0.9);
  color: #7f7768;
  font-size: 22rpx;
  line-height: 1.2;
}

.category-tile.active {
  border-color: #f2c84f;
  background: #fff0b4;
  color: #55471e;
  font-weight: 700;
}

.category-icon {
  position: relative;
  display: grid;
  width: 96rpx;
  height: 96rpx;
  overflow: hidden;
  place-items: center;
  border-radius: 22rpx;
  background: linear-gradient(145deg, #f5f2e9, #fff);
  font-size: 51rpx;
}

.category-icon image {
  width: 100%;
  height: 100%;
}

.category-lock {
  position: absolute;
  right: 2rpx;
  bottom: 2rpx;
  font-size: 18rpx;
}

.all-icon {
  background: linear-gradient(145deg, #ffe78a, #f0f6d5);
}

.subcategory-shelf {
  margin: 0 20rpx 22rpx;
  padding: 18rpx 0 4rpx;
  border: 1rpx solid rgba(143, 96, 43, 0.16);
  border-radius: 23rpx;
  background: rgba(255, 253, 245, 0.78);
  box-shadow: inset 0 -8rpx 0 rgba(139, 91, 40, 0.07);
}

.subcategory-head {
  padding: 0 20rpx 14rpx;
  color: #6c512f;
  font-size: 24rpx;
  font-weight: 750;
}

.subcategory-head text:last-child {
  color: #a18d71;
  font-size: 20rpx;
  font-weight: 400;
}

.subcategory-list {
  display: inline-flex;
  gap: 13rpx;
  padding: 2rpx 18rpx 18rpx;
}

.subcategory-tile {
  display: inline-flex;
  width: 132rpx;
  min-height: 144rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  margin: 0;
  padding: 10rpx;
  border: 2rpx solid transparent;
  border-radius: 23rpx;
  background: #f6efe2;
  color: #77674f;
  font-size: 21rpx;
  line-height: 1.25;
}

.subcategory-tile.active {
  border-color: #dcad39;
  background: #ffedaa;
  color: #5d481d;
  font-weight: 750;
}

.subcategory-icon {
  display: grid;
  width: 78rpx;
  height: 78rpx;
  overflow: hidden;
  place-items: center;
  border-radius: 21rpx;
  background: rgba(255, 255, 255, 0.88);
  font-size: 42rpx;
}

.subcategory-icon image {
  width: 100%;
  height: 100%;
}

.search-card {
  margin-top: 18rpx;
  padding: 20rpx;
  background: linear-gradient(145deg, #fffdf8, #f1f6df);
}

.search-box {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12rpx;
  min-height: 76rpx;
  padding: 0 18rpx;
  border: 1rpx solid #e2dac4;
  border-radius: 20rpx;
  background: #fff;
}

.search-icon {
  color: #8c7951;
  font-size: 38rpx;
  transform: rotate(-15deg);
}

.search-box input {
  height: 76rpx;
  color: #5c5548;
  font-size: 24rpx;
}

.clear-search,
.search-summary button {
  min-height: 48rpx;
  margin: 0;
  padding: 0 13rpx;
  border-radius: 999rpx;
  background: #f0ecdf;
  color: #887d68;
  font-size: 22rpx;
  line-height: 48rpx;
}

.filter-scroll {
  width: 100%;
  margin-top: 16rpx;
  white-space: nowrap;
}

.filter-list {
  display: inline-flex;
  gap: 10rpx;
}

.filter-list button {
  min-height: 58rpx;
  margin: 0;
  padding: 0 20rpx;
  border: 2rpx solid transparent;
  border-radius: 999rpx;
  background: #f3f0e7;
  color: #7a7162;
  font-size: 21rpx;
  line-height: 58rpx;
}

.filter-list button.active {
  border-color: #dcb63a;
  background: #ffe99b;
  color: #5b491e;
  font-weight: 750;
}

.search-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 14rpx;
  color: #938976;
  font-size: 21rpx;
}

.batch-bar {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  margin: 16rpx 0 24rpx;
  padding: 24rpx;
}

.batch-title,
.batch-caption {
  display: block;
}

.batch-title {
  font-size: 27rpx;
  font-weight: 700;
}

.batch-caption {
  margin-top: 6rpx;
  color: #988e79;
  font-size: 22rpx;
}

.batch-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.batch-share-targets {
  padding: 18rpx;
  border-radius: 18rpx;
  background: #f1f5e4;
}

.batch-target-title {
  display: block;
  margin-bottom: 12rpx;
  color: #637044;
  font-size: 22rpx;
  font-weight: 750;
}

.batch-target-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.batch-target-list button {
  display: inline-flex;
  min-height: 58rpx;
  align-items: center;
  gap: 8rpx;
  margin: 0;
  padding: 0 17rpx;
  border: 2rpx solid #d8dec2;
  border-radius: 999rpx;
  background: #fffef9;
  color: #6e7557;
  font-size: 21rpx;
  line-height: 58rpx;
}

.batch-target-list button text {
  display: grid;
  width: 27rpx;
  height: 27rpx;
  place-items: center;
  border: 2rpx solid #c9cfb5;
  border-radius: 50%;
  font-size: 17rpx;
}

.batch-target-list button.active {
  border-color: #d1a82c;
  background: #ffe89a;
  color: #59491f;
  font-weight: 750;
}

.batch-target-list button.active text {
  border-color: #ab8010;
  background: #ab8010;
  color: #fff;
}

.mini {
  min-height: 62rpx;
  padding: 0 22rpx;
  font-size: 24rpx;
}

.garment-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
  margin-top: 0;
  padding: 0 20rpx 26rpx;
}

.garment-grid.compact {
  grid-template-columns: repeat(3, minmax(0, 192rpx));
  justify-content: space-between;
  gap: 9rpx;
}

.garment-grid.compact .garment-info {
  padding: 12rpx;
}

.garment-grid.compact .garment-name {
  font-size: 22rpx;
}

.garment-grid.compact .garment-meta {
  overflow: hidden;
  font-size: 18rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.garment-grid.compact .edit-hint {
  display: none;
}

.garment-card {
  position: relative;
  overflow: hidden;
  border: 2rpx solid rgba(116, 76, 33, 0.12);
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
  outline: 5rpx solid #f0c442;
  box-shadow: 0 28rpx 58rpx rgba(70, 49, 19, 0.28);
}

.garment-card.drop-before {
  box-shadow: inset 0 9rpx 0 #e3ae21;
}

.garment-card.drop-after {
  box-shadow: inset 0 -9rpx 0 #e3ae21;
}

.cabinet-section {
  margin-top: 26rpx;
  overflow: hidden;
  border: 2rpx solid #d9c18f;
  border-radius: 31rpx;
  background:
    linear-gradient(90deg, rgba(125, 79, 34, 0.045) 50%, transparent 50%),
    linear-gradient(145deg, #f4e5c9, #fff8e9);
  background-size: 70rpx 100%, auto;
  box-shadow:
    inset 0 0 0 8rpx rgba(255, 255, 255, 0.42),
    0 18rpx 46rpx rgba(86, 58, 24, 0.09);
}

.cabinet-section-head {
  padding: 26rpx 28rpx 17rpx;
}

.cabinet-section-title,
.cabinet-section-copy {
  display: block;
}

.cabinet-section-title {
  color: #594123;
  font-size: 29rpx;
  font-weight: 850;
}

.cabinet-section-copy {
  margin-top: 4rpx;
  color: #9c8260;
  font-size: 20rpx;
}

.hanger-count {
  padding: 8rpx 14rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.75);
  color: #7d623b;
  font-size: 21rpx;
}

.clothes-rail {
  margin-bottom: 30rpx;
}

.hanger-hook {
  position: absolute;
  top: -28rpx;
  left: 50%;
  z-index: 2;
  color: #8a6b45;
  font-size: 46rpx;
  line-height: 1;
  transform: translateX(-50%) rotate(90deg);
}

.garment-card.selected {
  outline: 5rpx solid #f3ca51;
}

.garment-card.locked {
  opacity: 0.58;
}

.garment-photo {
  position: relative;
  display: flex;
  aspect-ratio: 4 / 5;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: linear-gradient(145deg, #f4f1e7, #fff8dc);
}

.garment-number {
  position: absolute;
  top: 12rpx;
  left: 12rpx;
  z-index: 3;
  display: grid;
  min-width: 46rpx;
  height: 46rpx;
  padding: 0 9rpx;
  place-items: center;
  border: 3rpx solid #fff;
  border-radius: 999rpx;
  background: rgba(84, 69, 34, 0.82);
  color: #fff;
  font-size: 20rpx;
  font-weight: 850;
  line-height: 46rpx;
  box-shadow: 0 5rpx 14rpx rgba(61, 47, 21, 0.18);
}

.star-button {
  position: absolute;
  top: 11rpx;
  right: 11rpx;
  z-index: 4;
  display: grid;
  width: 66rpx;
  height: 66rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border: 2rpx solid rgba(255, 255, 255, 0.86);
  border-radius: 50%;
  background: rgba(255, 253, 247, 0.92);
  color: #9d947e;
  font-size: 29rpx;
  line-height: 66rpx;
  box-shadow: 0 4rpx 13rpx rgba(61, 47, 21, 0.14);
}

.star-button.active {
  background: #ffea8d;
  color: #9a7108;
}

.garment-image {
  width: 100%;
  height: 100%;
}

.photo-placeholder {
  font-size: 76rpx;
}

.selection-mark {
  position: absolute;
  top: 14rpx;
  right: 14rpx;
  display: grid;
  width: 48rpx;
  height: 48rpx;
  place-items: center;
  border: 3rpx solid #fff;
  border-radius: 50%;
  background: #f3cb55;
  color: #55451a;
  font-size: 26rpx;
  font-weight: 900;
  box-shadow: 0 4rpx 14rpx rgba(68, 53, 15, 0.18);
}

.shared-mark {
  position: absolute;
  right: 12rpx;
  bottom: 12rpx;
  padding: 7rpx 12rpx;
  border-radius: 999rpx;
  background: rgba(222, 239, 186, 0.94);
  color: #5e6c39;
  font-size: 20rpx;
}

.garment-info {
  padding: 20rpx;
}

.garment-name,
.garment-meta,
.garment-brand {
  display: block;
}

.garment-name {
  overflow: hidden;
  font-size: 28rpx;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.garment-meta {
  margin-top: 8rpx;
  color: #958b78;
  font-size: 22rpx;
}

.garment-brand {
  margin-top: 5rpx;
  overflow: hidden;
  color: #776943;
  font-size: 20rpx;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.edit-hint {
  display: block;
  margin-top: 9rpx;
  color: #9b7c2c;
  font-size: 20rpx;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 0 20rpx 24rpx;
  padding: 54rpx 36rpx 46rpx;
  text-align: center;
}

.empty-art {
  position: relative;
  display: flex;
  width: 250rpx;
  height: 170rpx;
  align-items: flex-end;
  justify-content: center;
  margin-bottom: 22rpx;
  border-radius: 100rpx 100rpx 34rpx 34rpx;
  background: #eff5db;
}

.empty-sun {
  position: absolute;
  top: 16rpx;
  right: 28rpx;
  color: #f4c850;
  font-size: 44rpx;
}

.empty-rack {
  margin-bottom: 36rpx;
  font-size: 50rpx;
}

.empty-title,
.empty-copy {
  display: block;
}

.empty-title {
  font-size: 33rpx;
  font-weight: 800;
}

.empty-copy {
  max-width: 560rpx;
  margin-top: 14rpx;
  color: #8e8574;
  font-size: 25rpx;
  line-height: 1.7;
}

.empty-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 30rpx;
}

@media (min-width: 900px) {
  .batch-entry {
    min-height: 40px;
    padding: 0 18px;
    border-radius: 12px;
    font-size: 14px;
    line-height: 40px;
  }

  .density-entry {
    min-height: 40px;
    padding: 0 14px;
    border-radius: 12px;
    font-size: 14px;
    line-height: 40px;
  }

  .wardrobe-heading {
    margin-top: 0;
  }

  .wardrobe-list {
    gap: 10px;
    padding-bottom: 16px;
  }

  .wardrobe-option {
    width: 210px;
    min-height: 78px;
    padding: 10px;
    border-radius: 16px;
  }

  .wardrobe-add {
    width: 135px;
    min-height: 78px;
  }

  .wardrobe-option-icon {
    width: 54px;
    height: 54px;
    border-radius: 14px;
    font-size: 28px;
  }

  .wardrobe-option-name {
    max-width: 118px;
    font-size: 14px;
  }

  .wardrobe-option-count,
  .wardrobe-hint {
    font-size: 12px;
  }

  .summary {
    grid-template-columns: 1fr 1px 1fr 1px 1fr;
    max-width: 720px;
    padding: 24px;
  }

  .summary-label {
    margin-bottom: 8px;
    font-size: 13px;
  }

  .summary-value {
    font-size: 22px;
  }

  .summary-divider {
    height: 42px;
  }

  .closet-category-section {
    margin-top: 30px;
    border-radius: 20px;
  }

  .manage-link,
  .category-tile {
    font-size: 14px;
  }

  .cabinet-crown {
    padding: 20px 24px 13px;
  }

  .cabinet-caption {
    font-size: 12px;
  }

  .wood-rail,
  .clothes-rail {
    height: 10px;
    margin: 0 24px 15px;
  }

  .category-list {
    gap: 12px;
    padding: 8px 24px 18px;
  }

  .category-tile {
    width: 112px;
    min-height: 124px;
    gap: 8px;
    padding: 10px;
    border-radius: 16px;
    font-size: 12px;
  }

  .category-icon {
    width: 72px;
    height: 72px;
    border-radius: 14px;
    font-size: 38px;
  }

  .subcategory-shelf {
    margin: 0 18px 18px;
    border-radius: 15px;
  }

  .subcategory-head {
    padding: 0 16px 10px;
    font-size: 13px;
  }

  .subcategory-head text:last-child {
    font-size: 11px;
  }

  .subcategory-list {
    gap: 9px;
    padding: 2px 14px 14px;
  }

  .subcategory-tile {
    width: 92px;
    min-height: 102px;
    border-radius: 14px;
    font-size: 12px;
  }

  .subcategory-icon {
    width: 58px;
    height: 58px;
    border-radius: 13px;
    font-size: 30px;
  }

  .batch-bar {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    margin: 12px 0 20px;
    padding: 18px 20px;
  }

  .batch-title {
    font-size: 15px;
  }

  .batch-caption {
    margin-top: 4px;
    font-size: 12px;
  }

  .batch-actions {
    gap: 8px;
  }

  .mini {
    min-height: 34px;
    padding: 0 14px;
    font-size: 13px;
  }

  .garment-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 18px;
    padding: 0 20px 24px;
  }

  .garment-grid.compact {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 10px;
  }

  .cabinet-section {
    margin-top: 22px;
    border-radius: 20px;
  }

  .cabinet-section-head {
    padding: 20px 24px 13px;
  }

  .cabinet-section-title {
    font-size: 17px;
  }

  .cabinet-section-copy,
  .hanger-count {
    font-size: 11px;
  }

  .garment-card.selected {
    outline-width: 3px;
  }

  .garment-info {
    padding: 15px;
  }

  .garment-name {
    font-size: 15px;
  }

  .garment-meta {
    margin-top: 6px;
    font-size: 12px;
  }

  .edit-hint {
    font-size: 11px;
  }

  .empty-state {
    margin-top: 20px;
    padding: 52px 40px 44px;
  }

  .empty-art {
    width: 170px;
    height: 115px;
    margin-bottom: 20px;
  }

  .empty-title {
    font-size: 20px;
  }

  .empty-copy {
    max-width: 420px;
    margin-top: 10px;
    font-size: 14px;
  }

  .empty-actions {
    gap: 10px;
    margin-top: 24px;
  }
}

.filter-list .color-dot {
  display: inline-block;
  width: 18rpx;
  height: 18rpx;
  margin-right: 8rpx;
  border: 1rpx solid rgba(0, 0, 0, 0.18);
  border-radius: 50%;
  vertical-align: -2rpx;
}
</style>
