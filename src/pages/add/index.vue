<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import AppShell from "@/components/AppShell.vue";
import { sharedWardrobeStore } from "@/store/shared-wardrobe";
import { syncStore } from "@/store/sync";
import { wardrobeStore } from "@/store/wardrobe";
import type { GarmentPhotoAsset } from "@/types/wardrobe";
import { cropWardrobeImage } from "@/utils/crop-image";
import { persistLocalImages } from "@/utils/local-image";
import { COLOR_OPTIONS, COLOR_SWATCHES } from "@/utils/color";

type PhotoDraft = GarmentPhotoAsset;

const name = ref("");
const brand = ref("");
const price = ref("");
const size = ref("");
const note = ref("");
const starred = ref(false);
const purchaseDate = ref(new Date().toISOString().slice(0, 10));
const wardrobeIndex = ref(0);
const categoryIndex = ref(0);
const subcategoryIndex = ref(0);
const tagText = ref("");
const color = ref("");
const shared = ref(false);
const sharedSpaceId = ref("");
const selectedShareSpaceIds = ref<string[]>(
  syncStore.state.activeSpaceId ? [syncStore.state.activeSpaceId] : [],
);
const photos = ref<PhotoDraft[]>([]);

const isSharedSpace = computed(() => Boolean(sharedSpaceId.value));
const dataStore = () =>
  isSharedSpace.value ? sharedWardrobeStore : wardrobeStore;
const categories = computed(() => dataStore().sortedCategories());
const wardrobes = computed(() => dataStore().sortedWardrobes());
const pairedSpaces = computed(() => syncStore.pairedSpaces.value);
const selectedWardrobe = computed(
  () =>
    wardrobes.value[wardrobeIndex.value] ||
    wardrobes.value[0] || {
      id: "",
      name: "默认衣柜",
      iconType: "emoji" as const,
      iconValue: "🧺",
      order: 0,
    },
);
const categoryOptions = computed(() => [
  { id: "", name: "未分类", isPrivate: false, subcategories: [] },
  ...categories.value,
]);
const selectedCategory = computed(
  () => categoryOptions.value[categoryIndex.value] || categoryOptions.value[0],
);
const subcategoryOptions = computed(() => [
  { id: "", name: "不选择小分类" },
  ...selectedCategory.value.subcategories,
]);
const selectedSubcategory = computed(
  () =>
    subcategoryOptions.value[subcategoryIndex.value] || subcategoryOptions.value[0],
);

onLoad(async (options) => {
  sharedSpaceId.value = decodeURIComponent(
    String(options?.sharedSpaceId || ""),
  );
  if (
    sharedSpaceId.value &&
    syncStore.state.activeSpaceId !== sharedSpaceId.value
  ) {
    try {
      await syncStore.selectSpace(sharedSpaceId.value);
    } catch (error) {
      uni.showToast({
        title: error instanceof Error ? error.message : "共享衣柜读取失败",
        icon: "none",
      });
    }
  }
  if (isSharedSpace.value) shared.value = true;
});

function makePhotoDraft(url: string): PhotoDraft {
  const now = new Date().toISOString();
  const id = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    originalUrl: url,
    currentUrl: url,
    versions: [
      {
        id: `${id}-original`,
        kind: "original",
        url,
        createdAt: now,
        aiGenerated: false,
      },
    ],
  };
}

function choosePhotos() {
  uni.chooseImage({
    count: Math.max(1, 4 - photos.value.length),
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      const paths = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths
        : [result.tempFilePaths];
      const savedPaths = await persistLocalImages(paths);
      const additions = savedPaths.map(makePhotoDraft);
      photos.value = [...photos.value, ...additions].slice(0, 4);
    },
    fail(error) {
      if (!String(error.errMsg || "").includes("cancel")) {
        uni.showToast({ title: "暂时无法读取照片", icon: "none" });
      }
    },
  });
}

function previewPhoto(index: number) {
  uni.previewImage({
    current: photos.value[index].currentUrl,
    urls: photos.value.map((photo) => photo.currentUrl),
  });
}

function removePhoto(index: number) {
  photos.value = photos.value.filter((_, photoIndex) => photoIndex !== index);
}

async function cropPhoto(index: number) {
  const photo = photos.value[index];
  if (!photo) return;
  try {
    const croppedPath = await cropWardrobeImage(photo.currentUrl);
    if (!croppedPath) return;
    const [savedPath] = await persistLocalImages([croppedPath]);
    if (!savedPath) return;
    photos.value[index] = {
      ...photo,
      currentUrl: savedPath,
      versions: [
        ...photo.versions,
        {
          id: `${photo.id}-crop-${Date.now()}`,
          kind: "cropped",
          url: savedPath,
          createdAt: new Date().toISOString(),
          aiGenerated: false,
        },
      ],
    };
    photos.value = [...photos.value];
    uni.showToast({ title: "裁剪已保存", icon: "success" });
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : "图片裁剪失败",
      icon: "none",
    });
  }
}

function handleCategoryChange(event: any) {
  categoryIndex.value = Number(event.detail.value);
  subcategoryIndex.value = 0;
  if (selectedCategory.value.isPrivate) {
    shared.value = false;
    selectedShareSpaceIds.value = [];
  }
}

function handleSubcategoryChange(event: any) {
  subcategoryIndex.value = Number(event.detail.value);
}

function handleDateChange(event: any) {
  purchaseDate.value = String(event.detail.value);
}

function handleSharedChange(event: any) {
  shared.value = Boolean(event.detail.value);
  if (!shared.value) {
    selectedShareSpaceIds.value = [];
  } else if (!selectedShareSpaceIds.value.length) {
    const fallbackId =
      syncStore.state.activeSpaceId || pairedSpaces.value[0]?.id || "";
    if (fallbackId) selectedShareSpaceIds.value = [fallbackId];
  }
}

function pickColor(option: string) {
  color.value = color.value === option ? "" : option;
}

const duplicateHint = computed(() => {
  if (!color.value || !selectedCategory.value.id) return "";
  const count = dataStore().state.garments.filter(
    (item) =>
      item.status === "active" &&
      item.categoryId === selectedCategory.value.id &&
      item.color === color.value,
  ).length;
  return count >= 2
    ? `衣柜里已经有 ${count} 件「${selectedCategory.value.name} · ${color.value}」了，确定还要添一件吗？`
    : "";
});

function handleStarChange(event: any) {
  starred.value = Boolean(event.detail.value);
}

function toggleShareTarget(spaceId: string) {
  selectedShareSpaceIds.value = selectedShareSpaceIds.value.includes(spaceId)
    ? selectedShareSpaceIds.value.filter((id) => id !== spaceId)
    : [...selectedShareSpaceIds.value, spaceId];
  shared.value = selectedShareSpaceIds.value.length > 0;
}

async function saveGarment() {
  if (!name.value.trim() && photos.value.length === 0) {
    uni.showToast({ title: "请填写名称或添加照片", icon: "none" });
    return;
  }

  if (
    !isSharedSpace.value &&
    shared.value &&
    !selectedShareSpaceIds.value.length
  ) {
    uni.showToast({ title: "请选择要共享给哪位成员", icon: "none" });
    return;
  }
  if (!selectedWardrobe.value.id) {
    uni.showToast({ title: "请先创建一个衣柜", icon: "none" });
    return;
  }

  const garment = dataStore().addGarment({
    name: name.value,
    wardrobeId: selectedWardrobe.value.id,
    photos: photos.value.map((photo) => photo.currentUrl),
    photoAssets: [...photos.value],
    categoryId: selectedCategory.value.id,
    subcategoryId: selectedSubcategory.value.id,
    tags: tagText.value
      .split(/[,，、]/)
      .map((item) => item.trim())
      .filter(Boolean),
    color: color.value,
    brand: brand.value,
    price: Number(price.value) || 0,
    purchaseDate: purchaseDate.value,
    size: size.value,
    note: note.value,
    starred: starred.value,
    shared: isSharedSpace.value || shared.value,
    sharedSpaceIds:
      !isSharedSpace.value && shared.value
        ? [...selectedShareSpaceIds.value]
        : [],
  });

  if (isSharedSpace.value) {
    await syncStore.pushShared();
  } else if (shared.value) {
    for (const targetSpaceId of selectedShareSpaceIds.value) {
      await syncStore.sharePersonalGarments(targetSpaceId, [garment.id]);
    }
  }

  uni.showToast({
    title: isSharedSpace.value ? "已放进共享衣柜" : "已经放进衣柜啦",
    icon: "success",
  });
  setTimeout(() => {
    uni.reLaunch({
      url: isSharedSpace.value
        ? "/pages/shared/index"
        : "/pages/wardrobe/index",
    });
  }, 450);
}
</script>

<template>
  <AppShell
    :active="isSharedSpace ? 'shared' : 'add'"
    :title="isSharedSpace ? '添加共享衣物' : '添加衣物'"
    :subtitle="
      isSharedSpace
        ? '直接放入双方共同编辑的共享空间'
        : '拍一张，或从手机相册里选择'
    "
  >
    <view class="form-layout">
      <view class="photo-card card">
        <view class="section-head">
          <view>
            <text class="section-title">衣物照片</text>
            <text class="section-caption">最多 4 张，第一张作封面，每张都可裁剪</text>
          </view>
          <text class="photo-count">{{ photos.length }}/4</text>
        </view>

        <view class="photo-grid">
          <view
            v-for="(photo, index) in photos"
            :key="photo.id"
            class="photo-item-shell"
          >
            <view class="photo-item">
              <image
                :src="photo.currentUrl"
                mode="aspectFill"
                class="photo-preview"
                @click="previewPhoto(index)"
              />
              <button class="remove-photo" @click.stop="removePhoto(index)">×</button>
              <button class="crop-photo" @click.stop="cropPhoto(index)">
                裁剪
              </button>
              <text v-if="index === 0" class="cover-badge">封面</text>
            </view>
          </view>
          <button
            v-if="photos.length < 4"
            class="photo-picker"
            @click="choosePhotos"
          >
            <text class="camera-icon">📷</text>
            <text>拍照 / 相册</text>
          </button>
        </view>

      </view>

      <view class="details-card card">
        <text class="section-title">基本信息</text>

        <view class="field">
          <text class="field-label">名称</text>
          <input
            v-model="name"
            maxlength="30"
            class="field-input"
            placeholder="例如：黄色针织开衫"
          />
        </view>

        <view class="field">
          <text class="field-label">品牌（可选）</text>
          <input
            v-model="brand"
            maxlength="50"
            class="field-input"
            placeholder="例如：优衣库、ZARA、自制"
          />
        </view>

        <view class="field-row">
          <view class="field">
            <text class="field-label">价格</text>
            <view class="money-input">
              <text>¥</text>
              <input
                v-model="price"
                type="digit"
                class="field-input money"
                placeholder="0.00"
              />
            </view>
          </view>
          <view class="field">
            <text class="field-label">购买日期</text>
            <picker
              mode="date"
              :value="purchaseDate"
              @change="handleDateChange"
            >
              <view class="picker-value">{{ purchaseDate }}</view>
            </picker>
          </view>
        </view>

        <view class="field-row">
          <view class="field">
            <text class="field-label">尺码</text>
            <input
              v-model="size"
              maxlength="30"
              class="field-input"
              placeholder="例如：M、38、均码"
            />
          </view>
          <view class="field star-field">
            <view>
              <text class="field-label">星标衣物</text>
              <text class="field-help">星标会显示在衣物右上角</text>
            </view>
            <switch
              :checked="starred"
              color="#e6b934"
              @change="handleStarChange"
            />
          </view>
        </view>

        <view class="field">
          <view class="field-label-row">
            <text class="field-label">放进哪个衣柜</text>
            <navigator
              v-if="!isSharedSpace"
              url="/pages/wardrobes/index"
              class="field-link"
            >
              管理衣柜
            </navigator>
          </view>
          <picker
            :range="wardrobes"
            range-key="name"
            :value="wardrobeIndex"
            @change="wardrobeIndex = Number($event.detail.value)"
          >
            <view class="picker-value">
              <text>
                {{ selectedWardrobe.iconType === "emoji" ? selectedWardrobe.iconValue : "🖼️" }}
                {{ selectedWardrobe.name }}
              </text>
              <text>⌄</text>
            </view>
          </picker>
        </view>

        <view class="field-row">
          <view class="field">
            <view class="field-label-row">
              <text class="field-label">大分类</text>
              <navigator
                v-if="!isSharedSpace"
                url="/pages/categories/index"
                class="field-link"
                >去管理</navigator
              >
            </view>
            <picker
              :range="categoryOptions"
              range-key="name"
              :value="categoryIndex"
              @change="handleCategoryChange"
            >
              <view class="picker-value">
                {{ selectedCategory.name }}
                <text>⌄</text>
              </view>
            </picker>
          </view>
          <view class="field">
            <text class="field-label">小分类（可选）</text>
            <picker
              :range="subcategoryOptions"
              range-key="name"
              :value="subcategoryIndex"
              @change="handleSubcategoryChange"
            >
              <view class="picker-value">
                {{ selectedSubcategory.name }}
                <text>⌄</text>
              </view>
            </picker>
          </view>
        </view>

        <view class="field">
          <text class="field-label">标签（可多选）</text>
          <input
            v-model="tagText"
            maxlength="80"
            class="field-input"
            placeholder="场景、季节、颜色，用逗号隔开"
          />
          <text class="field-help">例如：上班，春秋，黄色，小清新</text>
        </view>

        <view class="field">
          <text class="field-label">颜色</text>
          <view class="color-chips">
            <button
              v-for="option in COLOR_OPTIONS"
              :key="option"
              class="color-chip"
              :class="{ active: color === option }"
              @click="pickColor(option)"
            >
              <view
                class="color-dot"
                :style="{ background: COLOR_SWATCHES[option] }"
              ></view>
              <text>{{ option }}</text>
            </button>
          </view>
          <text v-if="duplicateHint" class="duplicate-hint">
            {{ duplicateHint }}
          </text>
        </view>

        <view class="field">
          <text class="field-label">备注</text>
          <textarea
            v-model="note"
            maxlength="500"
            class="note-input"
            placeholder="可以记录版型、面料、洗护方式，或任何想记住的细节"
          />
          <text class="field-help">{{ note.length }}/500</text>
        </view>

        <view class="share-row">
          <view>
            <text class="share-title">
              {{ isSharedSpace ? "共享空间可见范围" : "保存后放入共享衣柜" }}
            </text>
            <text class="share-caption">
              {{
                isSharedSpace
                  ? "空间中的成员都可以查看和修改完整资料"
                  : selectedCategory.isPrivate
                  ? "这个大分类已设为私密，不能共享"
                  : "共享成员可以查看和共同修改"
              }}
            </text>
          </view>
          <switch
            :checked="isSharedSpace || shared"
            :disabled="isSharedSpace || selectedCategory.isPrivate"
            color="#e6b934"
            @change="handleSharedChange"
          />
        </view>

        <view
          v-if="!isSharedSpace && shared && pairedSpaces.length"
          class="share-target-panel"
        >
          <text class="field-label">选择共享成员（可多选）</text>
          <view class="share-target-list">
            <button
              v-for="space in pairedSpaces"
              :key="space.id"
              class="share-target-chip"
              :class="{ active: selectedShareSpaceIds.includes(space.id) }"
              @click="toggleShareTarget(space.id)"
            >
              <text class="member-check">
                {{ selectedShareSpaceIds.includes(space.id) ? "✓" : "" }}
              </text>
              <text>{{ space.partnerName || "共享成员" }}</text>
            </button>
          </view>
          <text class="field-help">
            已选择 {{ selectedShareSpaceIds.length }} 人，将分别放入对应的共享衣柜
          </text>
        </view>

        <button class="save-button" @click="saveGarment">
          {{ isSharedSpace ? "保存到共享衣柜" : "保存到衣柜" }}
        </button>
      </view>
    </view>
  </AppShell>
</template>

<style scoped>
.form-layout {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.photo-card,
.details-card {
  padding: 28rpx;
}

.section-head,
.field-label-row,
.share-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.section-caption,
.photo-count,
.field-label,
.field-help,
.share-title,
.share-caption {
  display: block;
}

.section-caption {
  margin-top: 7rpx;
  color: #968c79;
  font-size: 22rpx;
}

.photo-count {
  color: #9b8e6c;
  font-size: 23rpx;
}

.photo-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14rpx;
  margin-top: 24rpx;
}

.photo-item,
.photo-picker {
  position: relative;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 22rpx;
}

.photo-item-shell {
  min-width: 0;
}

.photo-item {
  background: #f1eee6;
}

.photo-preview {
  width: 100%;
  height: 100%;
}

.remove-photo {
  position: absolute;
  top: 8rpx;
  right: 8rpx;
  width: 42rpx;
  height: 42rpx;
  margin: 0;
  padding: 0;
  border-radius: 50%;
  background: rgba(58, 50, 40, 0.7);
  color: #fff;
  font-size: 30rpx;
  line-height: 38rpx;
}

.crop-photo {
  position: absolute;
  right: 8rpx;
  bottom: 8rpx;
  min-height: 42rpx;
  margin: 0;
  padding: 0 13rpx;
  border-radius: 999rpx;
  background: rgba(255, 250, 231, 0.94);
  color: #6b5727;
  font-size: 19rpx;
  font-weight: 750;
  line-height: 42rpx;
}

.cover-badge {
  position: absolute;
  bottom: 8rpx;
  left: 8rpx;
  padding: 5rpx 10rpx;
  border-radius: 999rpx;
  background: rgba(247, 208, 91, 0.94);
  color: #5e4c1e;
  font-size: 19rpx;
}

.photo-picker {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: 0;
  border: 2rpx dashed #dfd2ae;
  background: #fffbec;
  color: #8e7c4d;
  font-size: 22rpx;
  line-height: 1.35;
}

.camera-icon {
  margin-bottom: 10rpx;
  font-size: 44rpx;
}

.details-card > .section-title {
  display: block;
  margin-bottom: 24rpx;
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.field {
  min-width: 0;
  margin-bottom: 24rpx;
}

.field-label {
  margin-bottom: 11rpx;
  color: #6f6759;
  font-size: 24rpx;
  font-weight: 650;
}

.field-link {
  margin-bottom: 11rpx;
  color: #9a7c2f;
  font-size: 21rpx;
}

.field-input,
.picker-value,
.money-input {
  width: 100%;
  height: 76rpx;
  padding: 0 22rpx;
  border: 1rpx solid #e6ddc7;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 25rpx;
}

.note-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 170rpx;
  padding: 20rpx 22rpx;
  border: 1rpx solid #e6ddc7;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 25rpx;
  line-height: 1.65;
}

.star-field {
  display: flex;
  min-height: 110rpx;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 0 18rpx;
  border: 1rpx solid #e6ddc7;
  border-radius: 18rpx;
  background: #fffbeb;
}

.star-field .field-label {
  margin-bottom: 0;
}

.picker-value,
.money-input {
  display: flex;
  align-items: center;
}

.picker-value {
  justify-content: space-between;
  overflow: hidden;
  color: #554e42;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.money-input {
  gap: 8rpx;
  color: #88753e;
}

.field-input.money {
  height: 72rpx;
  padding: 0;
  border: 0;
  background: transparent;
}

.field-help {
  margin-top: 8rpx;
  color: #a09888;
  font-size: 21rpx;
}

.share-row {
  align-items: center;
  margin-top: 2rpx;
  padding: 22rpx;
  border-radius: 20rpx;
  background: #f0f5df;
}

.share-title {
  color: #5d673e;
  font-size: 26rpx;
  font-weight: 700;
}

.share-caption {
  max-width: 480rpx;
  margin-top: 6rpx;
  color: #7d8563;
  font-size: 21rpx;
  line-height: 1.5;
}

.share-target-panel {
  margin-top: 15rpx;
  padding: 20rpx;
  border: 1rpx solid #e0d9bd;
  border-radius: 20rpx;
  background: #fffdf4;
}

.share-target-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.share-target-chip {
  display: inline-flex;
  min-height: 62rpx;
  align-items: center;
  gap: 10rpx;
  margin: 0;
  padding: 0 18rpx;
  border: 2rpx solid #e4ddc7;
  border-radius: 999rpx;
  background: #f8f5ec;
  color: #756d5e;
  font-size: 22rpx;
  line-height: 62rpx;
}

.share-target-chip.active {
  border-color: #ddba3c;
  background: #ffeba3;
  color: #5b491e;
  font-weight: 750;
}

.member-check {
  display: grid;
  width: 30rpx;
  height: 30rpx;
  place-items: center;
  border: 2rpx solid #d2c8aa;
  border-radius: 50%;
  background: #fff;
  font-size: 18rpx;
  line-height: 1;
}

.share-target-chip.active .member-check {
  border-color: #b78b13;
  background: #b78b13;
  color: #fff;
}

.save-button {
  height: 88rpx;
  margin: 28rpx 0 0;
  border-radius: 24rpx;
  background: #f2c64f;
  color: #4c401d;
  font-size: 29rpx;
  font-weight: 800;
  line-height: 88rpx;
  box-shadow: 0 12rpx 30rpx rgba(191, 143, 24, 0.2);
}

@media (min-width: 900px) {
  .form-layout {
    display: grid;
    grid-template-columns: minmax(300px, 0.8fr) minmax(460px, 1.2fr);
    align-items: start;
    gap: 20px;
  }

  .photo-card,
  .details-card {
    padding: 24px;
  }

  .section-caption,
  .photo-count {
    font-size: 12px;
  }

  .photo-grid {
    gap: 10px;
    margin-top: 20px;
  }

  .photo-item,
  .photo-picker {
    border-radius: 14px;
  }

  .photo-picker {
    font-size: 12px;
  }

  .camera-icon {
    margin-bottom: 6px;
    font-size: 30px;
  }

  .details-card > .section-title {
    margin-bottom: 20px;
  }

  .field-row {
    gap: 14px;
  }

  .field {
    margin-bottom: 18px;
  }

  .field-label {
    margin-bottom: 8px;
    font-size: 13px;
  }

  .field-link {
    margin-bottom: 8px;
    font-size: 12px;
  }

  .field-input,
  .picker-value,
  .money-input {
    height: 42px;
    padding: 0 14px;
    border-radius: 11px;
    font-size: 14px;
  }

  .note-input {
    min-height: 110px;
    padding: 14px;
    border-radius: 11px;
    font-size: 14px;
  }

  .star-field {
    min-height: 74px;
    border-radius: 11px;
  }

  .field-input.money {
    height: 40px;
  }

  .field-help,
  .share-caption {
    font-size: 12px;
  }

  .share-row {
    padding: 16px;
    border-radius: 13px;
  }

  .share-title {
    font-size: 14px;
  }

  .save-button {
    height: 48px;
    margin-top: 22px;
    border-radius: 14px;
    font-size: 16px;
    line-height: 48px;
  }
}

.color-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 6rpx;
}

.color-chip {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-height: 56rpx;
  margin: 0;
  padding: 0 18rpx;
  border: 2rpx solid transparent;
  border-radius: 999rpx;
  background: #f3f0e7;
  color: #7a7162;
  font-size: 22rpx;
  line-height: 56rpx;
}

.color-chip.active {
  border-color: #dcb63a;
  background: #ffe99b;
  color: #5b491e;
  font-weight: 700;
}

.color-dot {
  width: 22rpx;
  height: 22rpx;
  border: 1rpx solid rgba(0, 0, 0, 0.18);
  border-radius: 50%;
}

.duplicate-hint {
  display: block;
  margin-top: 10rpx;
  color: #b06f1e;
  font-size: 22rpx;
  line-height: 1.5;
}

</style>
