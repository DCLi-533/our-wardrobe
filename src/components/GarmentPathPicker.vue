<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { wardrobeStore } from "@/store/wardrobe";
import type { Garment } from "@/types/wardrobe";

const UNCLASSIFIED = "__unclassified__";
const NO_SUBCATEGORY = "__no_subcategory__";

const props = defineProps<{
  modelValue: string;
  storageKey: string;
}>();

const emit = defineEmits<{
  (event: "update:modelValue", value: string): void;
}>();

const selectedWardrobeId = ref("");
const selectedCategoryId = ref("");
const selectedSubcategoryId = ref("");
const currentGarmentId = ref("");

const wardrobes = computed(() => wardrobeStore.sortedWardrobes());
const categories = computed(() => wardrobeStore.sortedCategories());
const activeGarments = computed(() => wardrobeStore.activeGarments.value);
const wardrobeIndex = computed(() =>
  Math.max(
    0,
    wardrobes.value.findIndex((item) => item.id === selectedWardrobeId.value),
  ),
);
const selectedWardrobe = computed(() =>
  wardrobes.value.find((item) => item.id === selectedWardrobeId.value),
);
const wardrobeGarments = computed(() =>
  activeGarments.value.filter(
    (item) => item.wardrobeId === selectedWardrobeId.value,
  ),
);
const categoryBranches = computed(() => {
  const branches = categories.value
    .filter((category) =>
      wardrobeGarments.value.some((garment) => garment.categoryId === category.id),
    )
    .map((category) => ({
      id: category.id,
      name: category.name,
      iconType: category.iconType,
      iconValue: category.iconValue,
      count: wardrobeGarments.value.filter(
        (garment) => garment.categoryId === category.id,
      ).length,
    }));
  const unclassifiedCount = wardrobeGarments.value.filter(
    (garment) => !garment.categoryId,
  ).length;
  if (unclassifiedCount) {
    branches.push({
      id: UNCLASSIFIED,
      name: "未分类",
      iconType: "emoji",
      iconValue: "📦",
      count: unclassifiedCount,
    });
  }
  return branches;
});
const selectedCategory = computed(() =>
  categories.value.find((item) => item.id === selectedCategoryId.value),
);
const subcategoryBranches = computed(() => {
  if (
    !selectedCategory.value ||
    selectedCategoryId.value === UNCLASSIFIED
  ) {
    return [];
  }
  const categoryGarments = wardrobeGarments.value.filter(
    (item) => item.categoryId === selectedCategoryId.value,
  );
  const branches = [...selectedCategory.value.subcategories]
    .sort((a, b) => a.order - b.order)
    .filter((subcategory) =>
      categoryGarments.some(
        (garment) => garment.subcategoryId === subcategory.id,
      ),
    )
    .map((subcategory) => ({
      id: subcategory.id,
      name: subcategory.name,
      iconType: subcategory.iconType,
      iconValue: subcategory.iconValue,
      count: categoryGarments.filter(
        (garment) => garment.subcategoryId === subcategory.id,
      ).length,
    }));
  const noSubcategoryCount = categoryGarments.filter(
    (garment) => !garment.subcategoryId,
  ).length;
  if (noSubcategoryCount) {
    branches.push({
      id: NO_SUBCATEGORY,
      name: "未分小类",
      iconType: "emoji",
      iconValue: "🧺",
      count: noSubcategoryCount,
    });
  }
  return branches;
});
const selectedSubcategory = computed(() =>
  selectedCategory.value?.subcategories.find(
    (item) => item.id === selectedSubcategoryId.value,
  ),
);
const exactGarments = computed(() => {
  if (selectedCategoryId.value === UNCLASSIFIED) {
    return wardrobeGarments.value.filter((item) => !item.categoryId);
  }
  if (!selectedCategoryId.value || !selectedSubcategoryId.value) return [];
  if (selectedSubcategoryId.value === NO_SUBCATEGORY) {
    return wardrobeGarments.value.filter(
      (item) =>
        item.categoryId === selectedCategoryId.value && !item.subcategoryId,
    );
  }
  return wardrobeGarments.value.filter(
    (item) =>
      item.categoryId === selectedCategoryId.value &&
      item.subcategoryId === selectedSubcategoryId.value,
  );
});
const pathText = computed(() => {
  const parts = [selectedWardrobe.value?.name || "未选择衣柜"];
  if (selectedCategoryId.value === UNCLASSIFIED) {
    parts.push("未分类");
  } else if (selectedCategory.value) {
    parts.push(selectedCategory.value.name);
    parts.push(selectedSubcategory.value?.name || "未分小类");
  }
  return parts.join("　›　");
});

function persist(garmentId: string) {
  uni.setStorageSync(props.storageKey, {
    wardrobeId: selectedWardrobeId.value,
    categoryId: selectedCategoryId.value,
    subcategoryId: selectedSubcategoryId.value,
    garmentId,
  });
}

function selectGarment(id: string) {
  currentGarmentId.value = id;
  persist(id);
  emit("update:modelValue", id);
}

function setPathFromGarment(garment: Garment, notify = true) {
  selectedWardrobeId.value = garment.wardrobeId;
  selectedCategoryId.value = garment.categoryId || UNCLASSIFIED;
  selectedSubcategoryId.value = garment.categoryId
    ? garment.subcategoryId || NO_SUBCATEGORY
    : "";
  currentGarmentId.value = garment.id;
  persist(garment.id);
  if (notify) emit("update:modelValue", garment.id);
}

async function handleWardrobeChange(event: any) {
  const wardrobe = wardrobes.value[Number(event.detail.value)];
  if (!wardrobe) return;
  selectedWardrobeId.value = wardrobe.id;
  selectedCategoryId.value = "";
  selectedSubcategoryId.value = "";
  currentGarmentId.value = "";
  await nextTick();
  const first = wardrobeGarments.value[0];
  if (first) setPathFromGarment(first);
  else emit("update:modelValue", "");
}

async function chooseCategory(id: string) {
  selectedCategoryId.value = id;
  selectedSubcategoryId.value = "";
  currentGarmentId.value = "";
  await nextTick();
  if (id === UNCLASSIFIED) {
    const first = exactGarments.value[0];
    if (first) selectGarment(first.id);
    return;
  }
  const firstBranch = subcategoryBranches.value[0];
  if (firstBranch) await chooseSubcategory(firstBranch.id);
}

async function chooseSubcategory(id: string) {
  selectedSubcategoryId.value = id;
  currentGarmentId.value = "";
  await nextTick();
  const first = exactGarments.value[0];
  if (first) selectGarment(first.id);
}

function initialize() {
  const saved = uni.getStorageSync(props.storageKey);
  const candidateIds = [
    props.modelValue,
    saved && typeof saved === "object" ? saved.garmentId : "",
  ].filter(Boolean);
  const candidate = candidateIds
    .map((id) => activeGarments.value.find((item) => item.id === id))
    .find(Boolean);
  if (candidate) {
    setPathFromGarment(candidate);
    return;
  }
  const first = activeGarments.value[0];
  if (first) setPathFromGarment(first);
}

watch(
  () => props.modelValue,
  (id) => {
    if (!id || id === currentGarmentId.value) return;
    const garment = activeGarments.value.find((item) => item.id === id);
    if (garment) setPathFromGarment(garment, false);
  },
);

onMounted(initialize);
</script>

<template>
  <view class="path-browser">
    <view class="path-header">
      <view>
        <text class="path-title">按衣柜路径选择</text>
        <text class="path-copy">分类中的衣服只会出现在它所属的小分类里</text>
      </view>
      <text class="path-badge">精确筛选</text>
    </view>

    <picker
      :range="wardrobes"
      range-key="name"
      :value="wardrobeIndex"
      @change="handleWardrobeChange"
    >
      <view class="wardrobe-control">
        <view class="wardrobe-icon">
          <image
            v-if="selectedWardrobe?.iconType === 'image'"
            :src="selectedWardrobe.iconValue"
            mode="aspectFill"
          />
          <text v-else>{{ selectedWardrobe?.iconValue || "🧺" }}</text>
        </view>
        <view>
          <text class="control-label">第 1 步 · 选择衣柜</text>
          <text class="control-value">{{ selectedWardrobe?.name || "没有衣柜" }}</text>
        </view>
        <text class="control-arrow">⌄</text>
      </view>
    </picker>

    <view class="breadcrumb">
      <text>当前位置</text>
      <text>{{ pathText }}</text>
    </view>

    <view v-if="categoryBranches.length" class="branch-section">
      <text class="branch-title">第 2 步 · 选择大分类</text>
      <scroll-view scroll-x class="branch-scroll" :show-scrollbar="false">
        <view class="branch-list">
          <button
            v-for="category in categoryBranches"
            :key="category.id"
            class="branch-tile category-branch"
            :class="{ active: selectedCategoryId === category.id }"
            @click="chooseCategory(category.id)"
          >
            <view class="branch-icon">
              <image
                v-if="category.iconType === 'image'"
                :src="category.iconValue"
                mode="aspectFill"
              />
              <text v-else>{{ category.iconValue }}</text>
            </view>
            <text class="branch-name">{{ category.name }}</text>
            <text class="branch-count">{{ category.count }} 件</text>
          </button>
        </view>
      </scroll-view>
    </view>

    <view
      v-if="selectedCategoryId !== UNCLASSIFIED && subcategoryBranches.length"
      class="branch-section subcategory-section"
    >
      <text class="branch-title">
        第 3 步 · 选择“{{ selectedCategory?.name }}”里面的小分类
      </text>
      <scroll-view scroll-x class="branch-scroll" :show-scrollbar="false">
        <view class="branch-list">
          <button
            v-for="subcategory in subcategoryBranches"
            :key="subcategory.id"
            class="branch-tile subcategory-branch"
            :class="{ active: selectedSubcategoryId === subcategory.id }"
            @click="chooseSubcategory(subcategory.id)"
          >
            <view class="branch-icon">
              <image
                v-if="subcategory.iconType === 'image'"
                :src="subcategory.iconValue"
                mode="aspectFill"
              />
              <text v-else>{{ subcategory.iconValue }}</text>
            </view>
            <text class="branch-name">{{ subcategory.name }}</text>
            <text class="branch-count">{{ subcategory.count }} 件</text>
          </button>
        </view>
      </scroll-view>
    </view>

    <view v-if="exactGarments.length" class="garment-section">
      <text class="branch-title">最后一步 · 选择具体衣物</text>
      <view class="garment-list">
        <button
          v-for="garment in exactGarments"
          :key="garment.id"
          class="garment-choice"
          :class="{ active: currentGarmentId === garment.id }"
          @click="selectGarment(garment.id)"
        >
          <view class="garment-thumb">
            <image
              v-if="garment.photos[0]"
              :src="garment.photos[0]"
              mode="aspectFill"
            />
            <text v-else>👗</text>
          </view>
          <text class="garment-name">{{ garment.name }}</text>
          <text class="choice-mark">
            {{ currentGarmentId === garment.id ? "✓" : "" }}
          </text>
        </button>
      </view>
    </view>

    <view v-else class="path-empty">
      <text>🧺</text>
      <text>这个精确路径下还没有衣物</text>
    </view>
  </view>
</template>

<style scoped>
.path-browser {
  margin-top: 20rpx;
  padding: 20rpx;
  border: 1rpx solid #e3d5b7;
  border-radius: 24rpx;
  background:
    linear-gradient(90deg, rgba(125, 79, 34, 0.035) 50%, transparent 50%),
    linear-gradient(145deg, #fffaf0, #f4ead5);
  background-size: 60rpx 100%, auto;
}

.path-header,
.wardrobe-control,
.breadcrumb,
.path-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.path-title,
.path-copy,
.control-label,
.control-value,
.branch-title,
.branch-name,
.branch-count,
.garment-name {
  display: block;
}

.path-title {
  color: #5b4527;
  font-size: 27rpx;
  font-weight: 850;
}

.path-copy {
  margin-top: 4rpx;
  color: #9a8263;
  font-size: 19rpx;
}

.path-badge {
  flex: none;
  padding: 7rpx 12rpx;
  border-radius: 999rpx;
  background: #e6efca;
  color: #667142;
  font-size: 18rpx;
}

.wardrobe-control {
  margin-top: 16rpx;
  padding: 14rpx;
  border: 1rpx solid rgba(132, 87, 42, 0.13);
  border-radius: 19rpx;
  background: rgba(255, 255, 255, 0.84);
}

.wardrobe-icon {
  display: grid;
  width: 66rpx;
  height: 66rpx;
  flex: none;
  overflow: hidden;
  place-items: center;
  border-radius: 18rpx;
  background: #ffedaa;
  font-size: 34rpx;
}

.wardrobe-icon image,
.branch-icon image,
.garment-thumb image {
  width: 100%;
  height: 100%;
}

.wardrobe-control > view:nth-child(2) {
  min-width: 0;
  flex: 1;
}

.control-label {
  color: #9a8b73;
  font-size: 19rpx;
}

.control-value {
  margin-top: 3rpx;
  font-size: 25rpx;
  font-weight: 800;
}

.control-arrow {
  color: #8c7651;
  font-size: 28rpx;
}

.breadcrumb {
  justify-content: flex-start;
  margin-top: 12rpx;
  padding: 12rpx 15rpx;
  border-radius: 15rpx;
  background: #fff2bc;
  color: #715b2d;
  font-size: 20rpx;
}

.breadcrumb text:first-child {
  flex: none;
  color: #a08958;
}

.branch-section,
.garment-section {
  margin-top: 18rpx;
}

.branch-title {
  margin-bottom: 11rpx;
  color: #665437;
  font-size: 22rpx;
  font-weight: 750;
}

.branch-scroll {
  width: 100%;
  white-space: nowrap;
}

.branch-list {
  display: inline-flex;
  gap: 10rpx;
  padding: 1rpx 1rpx 5rpx;
}

.branch-tile {
  display: inline-flex;
  width: 112rpx;
  min-height: 128rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5rpx;
  margin: 0;
  padding: 9rpx;
  border: 2rpx solid transparent;
  border-radius: 19rpx;
  background: rgba(255, 255, 255, 0.82);
  color: #746750;
  line-height: 1.2;
}

.branch-tile.active {
  border-color: #d7a92f;
  background: #ffedaa;
  color: #574319;
}

.subcategory-branch {
  background: #edf3db;
}

.subcategory-branch.active {
  border-color: #91a95d;
  background: #dfeaba;
  color: #526032;
}

.branch-icon {
  display: grid;
  width: 62rpx;
  height: 62rpx;
  overflow: hidden;
  place-items: center;
  border-radius: 17rpx;
  background: rgba(255, 255, 255, 0.85);
  font-size: 33rpx;
}

.branch-name {
  max-width: 94rpx;
  overflow: hidden;
  font-size: 21rpx;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.branch-count {
  color: #998b73;
  font-size: 17rpx;
}

.garment-list {
  display: grid;
  gap: 9rpx;
}

.garment-choice {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 12rpx;
  min-height: 78rpx;
  margin: 0;
  padding: 9rpx 13rpx;
  border: 2rpx solid transparent;
  border-radius: 18rpx;
  background: rgba(255, 255, 255, 0.84);
  color: #665d4e;
  line-height: 1.2;
  text-align: left;
}

.garment-choice.active {
  border-color: #dfb43e;
  background: #fff5cc;
}

.garment-thumb {
  display: grid;
  width: 58rpx;
  height: 58rpx;
  overflow: hidden;
  place-items: center;
  border-radius: 15rpx;
  background: #f5eddb;
  font-size: 28rpx;
}

.garment-name {
  min-width: 0;
  overflow: hidden;
  font-size: 23rpx;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.choice-mark {
  display: grid;
  width: 34rpx;
  height: 34rpx;
  place-items: center;
  border-radius: 50%;
  background: #efc64f;
  color: #584718;
  font-size: 20rpx;
  font-weight: 900;
}

.path-empty {
  display: flex;
  min-height: 150rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7rpx;
  margin-top: 17rpx;
  border: 2rpx dashed #dfd2b7;
  border-radius: 18rpx;
  background: rgba(255, 255, 255, 0.5);
  color: #958873;
  font-size: 20rpx;
}

.path-empty text:first-child {
  font-size: 38rpx;
}

@media (min-width: 900px) {
  .path-browser {
    margin-top: 18px;
    padding: 18px;
    border-radius: 16px;
  }

  .path-title {
    font-size: 15px;
  }

  .path-copy,
  .control-label,
  .path-badge,
  .breadcrumb,
  .branch-count {
    font-size: 11px;
  }

  .wardrobe-control {
    margin-top: 12px;
    padding: 10px;
    border-radius: 12px;
  }

  .wardrobe-icon {
    width: 44px;
    height: 44px;
    border-radius: 11px;
    font-size: 23px;
  }

  .control-value {
    font-size: 14px;
  }

  .branch-section,
  .garment-section {
    margin-top: 14px;
  }

  .branch-title {
    margin-bottom: 8px;
    font-size: 12px;
  }

  .branch-tile {
    width: 78px;
    min-height: 90px;
    border-radius: 12px;
  }

  .branch-icon {
    width: 43px;
    height: 43px;
    border-radius: 11px;
    font-size: 23px;
  }

  .branch-name {
    max-width: 66px;
    font-size: 12px;
  }

  .garment-choice {
    min-height: 54px;
    padding: 6px 9px;
    border-radius: 11px;
  }

  .garment-thumb {
    width: 40px;
    height: 40px;
    border-radius: 10px;
  }

  .garment-name {
    font-size: 13px;
  }
}
</style>
