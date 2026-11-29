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

const garmentId = ref("");
const sharedSpaceId = ref("");
const editing = ref(false);
const name = ref("");
const brand = ref("");
const price = ref("");
const size = ref("");
const note = ref("");
const starred = ref(false);
const quickSize = ref("");
const quickNote = ref("");
const purchaseDate = ref("");
const wardrobeIndex = ref(0);
const categoryIndex = ref(0);
const subcategoryIndex = ref(0);
const tagText = ref("");
const color = ref("");
const shared = ref(false);
const photos = ref<string[]>([]);
const photoAssetOverrides = ref<Record<string, GarmentPhotoAsset>>({});
const selectedShareSpaceIds = ref<string[]>([]);

const wearComposerOpen = ref(false);
const wearDrafts = ref<string[]>([]);
const wornOn = ref(new Date().toISOString().slice(0, 10));
const wearNote = ref("");
const wearShared = ref(false);
const referenceImporting = ref(false);

const isSharedSpace = computed(() => Boolean(sharedSpaceId.value));
const dataStore = () =>
  isSharedSpace.value ? sharedWardrobeStore : wardrobeStore;
const garment = computed(() =>
  dataStore().state.garments.find((item) => item.id === garmentId.value),
);
const wardrobes = computed(() => dataStore().sortedWardrobes());
const pairedSpaces = computed(() => syncStore.pairedSpaces.value);
const selectedWardrobe = computed(
  () => wardrobes.value[wardrobeIndex.value] || wardrobes.value[0],
);
const categoryOptions = computed(() => [
  {
    id: "",
    name: "未分类",
    iconType: "emoji" as const,
    iconValue: "📦",
    isPrivate: false,
    subcategories: [],
    order: -1,
  },
  ...dataStore().sortedCategories(),
]);
const selectedCategory = computed(
  () => categoryOptions.value[categoryIndex.value] || categoryOptions.value[0],
);
const subcategoryOptions = computed(() => [
  {
    id: "",
    name: "不选择小分类",
    iconType: "emoji" as const,
    iconValue: "✨",
    order: -1,
  },
  ...selectedCategory.value.subcategories,
]);
const selectedSubcategory = computed(
  () =>
    subcategoryOptions.value[subcategoryIndex.value] ||
    subcategoryOptions.value[0],
);
const currentWardrobe = computed(
  () =>
    wardrobes.value.find((item) => item.id === garment.value?.wardrobeId) ||
    wardrobes.value[0],
);
const currentCategory = computed(() =>
  categoryOptions.value.find((item) => item.id === garment.value?.categoryId),
);
const currentSubcategory = computed(() =>
  currentCategory.value?.subcategories.find(
    (item) => item.id === garment.value?.subcategoryId,
  ),
);
const favoriteReferences = computed(() =>
  isSharedSpace.value
    ? garment.value?.references || []
    : garment.value?.references.filter((item) => item.liked) || [],
);

function pickColor(option: string) {
  color.value = color.value === option ? "" : option;
}

function hydrateForm() {
  const item = garment.value;
  if (!item) return;
  name.value = item.name;
  brand.value = item.brand || "";
  price.value = String(item.price || "");
  size.value = item.size || "";
  note.value = item.note || "";
  starred.value = Boolean(item.starred);
  quickSize.value = item.size || "";
  quickNote.value = item.note || "";
  purchaseDate.value = item.purchaseDate || new Date().toISOString().slice(0, 10);
  tagText.value = item.tags.join("，");
  color.value = item.color || "";
  shared.value = item.shared;
  selectedShareSpaceIds.value = [...(item.sharedSpaceIds || [])];
  if (
    !isSharedSpace.value &&
    item.shared &&
    !selectedShareSpaceIds.value.length &&
    syncStore.state.activeSpaceId
  ) {
    selectedShareSpaceIds.value = [syncStore.state.activeSpaceId];
  }
  photos.value = [...item.photos];
  photoAssetOverrides.value = {};
  wardrobeIndex.value = Math.max(
    0,
    wardrobes.value.findIndex((wardrobe) => wardrobe.id === item.wardrobeId),
  );
  categoryIndex.value = Math.max(
    0,
    categoryOptions.value.findIndex((category) => category.id === item.categoryId),
  );
  subcategoryIndex.value = Math.max(
    0,
    subcategoryOptions.value.findIndex(
      (subcategory) => subcategory.id === item.subcategoryId,
    ),
  );
}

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
  garmentId.value = decodeURIComponent(String(options?.id || ""));
  hydrateForm();
});

function goBack() {
  uni.navigateBack({
    fail() {
      uni.reLaunch({
        url: isSharedSpace.value
          ? "/pages/shared/index"
          : "/pages/wardrobe/index",
      });
    },
  });
}

function startEditing() {
  hydrateForm();
  editing.value = true;
}

function cancelEditing() {
  hydrateForm();
  editing.value = false;
}

function choosePhotos() {
  uni.chooseImage({
    count: Math.max(1, 6 - photos.value.length),
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      const paths = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths
        : [result.tempFilePaths];
      const savedPaths = await persistLocalImages(paths);
      photos.value = [...photos.value, ...savedPaths].slice(0, 6);
    },
  });
}

function previewPhoto(index: number) {
  const urls = editing.value ? photos.value : garment.value?.photos || [];
  if (urls[index]) uni.previewImage({ current: urls[index], urls });
}

function removePhoto(index: number) {
  const url = photos.value[index];
  if (url && photoAssetOverrides.value[url]) {
    const next = { ...photoAssetOverrides.value };
    delete next[url];
    photoAssetOverrides.value = next;
  }
  photos.value = photos.value.filter((_, itemIndex) => itemIndex !== index);
}

async function cropPhoto(index: number) {
  const currentUrl = photos.value[index];
  if (!currentUrl) return;
  try {
    const croppedPath = await cropWardrobeImage(currentUrl);
    if (!croppedPath) return;
    const [savedPath] = await persistLocalImages([croppedPath]);
    if (!savedPath) return;
    const existing =
      photoAssetOverrides.value[currentUrl] ||
      garment.value?.photoAssets?.find(
        (asset) =>
          asset.currentUrl === currentUrl || asset.originalUrl === currentUrl,
      );
    const id =
      existing?.id ||
      `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const originalVersion = {
      id: `${id}-original`,
      kind: "original" as const,
      url: currentUrl,
      createdAt: new Date().toISOString(),
      aiGenerated: false as const,
    };
    const nextOverrides = { ...photoAssetOverrides.value };
    delete nextOverrides[currentUrl];
    nextOverrides[savedPath] = {
      id,
      originalUrl: existing?.originalUrl || currentUrl,
      currentUrl: savedPath,
      versions: [
        ...(existing?.versions?.length ? existing.versions : [originalVersion]),
        {
          id: `${id}-crop-${Date.now()}`,
          kind: "cropped",
          url: savedPath,
          createdAt: new Date().toISOString(),
          aiGenerated: false,
        },
      ],
    };
    photoAssetOverrides.value = nextOverrides;
    photos.value[index] = savedPath;
    photos.value = [...photos.value];
    uni.showToast({ title: "裁剪已保存", icon: "success" });
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : "图片裁剪失败",
      icon: "none",
    });
  }
}

function setCover(index: number) {
  if (index === 0) return;
  const ordered = [...photos.value];
  const [target] = ordered.splice(index, 1);
  ordered.unshift(target);
  photos.value = ordered;
  uni.showToast({ title: "已设为封面", icon: "none" });
}

function handleCategoryChange(event: any) {
  categoryIndex.value = Number(event.detail.value);
  subcategoryIndex.value = 0;
  if (selectedCategory.value.isPrivate) {
    shared.value = false;
    selectedShareSpaceIds.value = [];
  }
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

function toggleShareTarget(spaceId: string) {
  selectedShareSpaceIds.value = selectedShareSpaceIds.value.includes(spaceId)
    ? selectedShareSpaceIds.value.filter((id) => id !== spaceId)
    : [...selectedShareSpaceIds.value, spaceId];
  shared.value = selectedShareSpaceIds.value.length > 0;
}

function handleStarChange(event: any) {
  starred.value = Boolean(event.detail.value);
}

function handleWornOnChange(event: any) {
  wornOn.value = String(event.detail.value);
}

function handleWearSharedChange(event: any) {
  wearShared.value = Boolean(event.detail.value);
}

function photoAssets(): GarmentPhotoAsset[] {
  const existing = garment.value?.photoAssets || [];
  return photos.value.map((url, index) => {
    if (photoAssetOverrides.value[url]) return photoAssetOverrides.value[url];
    const saved = existing.find(
      (asset) =>
        asset.currentUrl === url ||
        asset.originalUrl === url,
    );
    if (saved) return saved;
    const id = `photo-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;
    return {
      id,
      originalUrl: url,
      currentUrl: url,
      versions: [
        {
          id: `${id}-original`,
          kind: "original",
          url,
          createdAt: new Date().toISOString(),
          aiGenerated: false,
        },
      ],
    };
  });
}

async function saveChanges() {
  const item = garment.value;
  if (!item || !selectedWardrobe.value) return;
  if (!name.value.trim() && !photos.value.length) {
    uni.showToast({ title: "请保留名称或至少一张照片", icon: "none" });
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
  const previousSpaceIds = new Set(item.sharedSpaceIds || []);
  const nextSpaceIds =
    !isSharedSpace.value && shared.value
      ? [...selectedShareSpaceIds.value]
      : [];
  dataStore().updateGarment(item.id, {
    name: name.value,
    brand: brand.value,
    wardrobeId: selectedWardrobe.value.id,
    photos: [...photos.value],
    photoAssets: photoAssets(),
    categoryId: selectedCategory.value.id,
    subcategoryId: selectedSubcategory.value.id,
    tags: tagText.value
      .split(/[,，、]/)
      .map((item) => item.trim())
      .filter(Boolean),
    color: color.value,
    price: Number(price.value) || 0,
    purchaseDate: purchaseDate.value,
    size: size.value,
    note: note.value,
    starred: starred.value,
    shared: isSharedSpace.value || shared.value,
    sharedSpaceIds: nextSpaceIds,
  });
  if (!isSharedSpace.value) {
    try {
      for (const spaceId of nextSpaceIds.filter(
        (id) => !previousSpaceIds.has(id),
      )) {
        await syncStore.sharePersonalGarments(spaceId, [item.id]);
      }
      for (const spaceId of Array.from(previousSpaceIds).filter(
        (id) => !nextSpaceIds.includes(id),
      )) {
        await syncStore.unsharePersonalGarments(spaceId, [item.id]);
      }
    } catch (error) {
      uni.showToast({
        title: error instanceof Error ? error.message : "共享设置同步失败",
        icon: "none",
      });
      return;
    }
  }
  editing.value = false;
  hydrateForm();
  uni.showToast({ title: "衣物资料已保存", icon: "success" });
}

function saveQuickNotes() {
  const item = garment.value;
  if (!item) return;
  dataStore().updateGarment(item.id, {
    name: item.name,
    wardrobeId: item.wardrobeId,
    photos: [...item.photos],
    photoAssets: item.photoAssets ? [...item.photoAssets] : [],
    categoryId: item.categoryId,
    subcategoryId: item.subcategoryId,
    tags: [...item.tags],
    brand: item.brand,
    price: item.price,
    purchaseDate: item.purchaseDate,
    size: quickSize.value,
    note: quickNote.value,
    starred: item.starred,
    shared: isSharedSpace.value || item.shared,
    sharedSpaceIds: item.sharedSpaceIds || [],
  });
  hydrateForm();
  uni.showToast({ title: "尺码和备注已保存", icon: "success" });
}

function toggleStar() {
  const item = garment.value;
  if (!item) return;
  dataStore().toggleGarmentStar(item.id);
}

function chooseWearPhotos(count: number) {
  uni.chooseImage({
    count,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      const paths = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths
        : [result.tempFilePaths];
      wearDrafts.value = await persistLocalImages(paths);
      wearComposerOpen.value = true;
    },
  });
}

function removeWearDraft(index: number) {
  wearDrafts.value = wearDrafts.value.filter((_, itemIndex) => itemIndex !== index);
}

function saveWearPhotos() {
  const item = garment.value;
  if (!item || !wearDrafts.value.length) {
    uni.showToast({ title: "请先选择穿搭照片", icon: "none" });
    return;
  }
  wearDrafts.value.forEach((photo) => {
    dataStore().addWearPhoto(item.id, {
      photo,
      wornOn: wornOn.value,
      note: wearNote.value.trim(),
      shared: isSharedSpace.value || (item.shared && wearShared.value),
    });
  });
  const count = wearDrafts.value.length;
  wearDrafts.value = [];
  wearNote.value = "";
  wearShared.value = false;
  wearComposerOpen.value = false;
  uni.showToast({ title: `已保存${count}张穿搭照片`, icon: "success" });
}

function previewWearPhoto(index: number) {
  const urls = garment.value?.wearPhotos.map((item) => item.photo) || [];
  if (urls[index]) uni.previewImage({ current: urls[index], urls });
}

async function removeWearPhoto(id: string) {
  if (!garment.value) return;
  const result = await uni.showModal({
    title: "删除这张穿搭照片？",
    content: "只会删除这一条穿着记录。",
    confirmText: "删除",
    confirmColor: "#ad604d",
  });
  if (result.confirm) dataStore().deleteWearPhoto(garment.value.id, id);
}

function toggleReferenceLike(referenceId: string) {
  if (!garment.value) return;
  dataStore().toggleOutfitReferenceLiked(garment.value.id, referenceId);
}

function previewFavoriteReference(index: number) {
  const references = favoriteReferences.value;
  const urls = references.map((item) => item.image).filter(Boolean);
  const current = references[index]?.image;
  if (current) uni.previewImage({ current, urls });
}

async function toggleArchive() {
  const item = garment.value;
  if (!item) return;
  const nextStatus = item.status === "active" ? "archived" : "active";
  const result = await uni.showModal({
    title: nextStatus === "archived" ? "放入丢弃归档？" : "恢复到衣柜？",
    content:
      nextStatus === "archived"
        ? "衣物资料、收藏搭配和穿搭照片都会保留。"
        : "衣物会重新出现在所属衣柜中。",
    confirmText: nextStatus === "archived" ? "归档" : "恢复",
  });
  if (result.confirm) {
    dataStore().setGarmentStatus(item.id, nextStatus);
    uni.showToast({
      title: nextStatus === "archived" ? "已归档" : "已恢复",
      icon: "success",
    });
    setTimeout(goBack, 400);
  }
}

async function deletePermanently() {
  const item = garment.value;
  if (!item) return;
  const result = await uni.showModal({
    title: `永久删除“${item.name}”？`,
    content: "衣物信息、搭配参考和穿着记录都会删除，无法恢复。",
    confirmText: "永久删除",
    confirmColor: "#b14f41",
  });
  if (result.confirm) {
    dataStore().deleteGarment(item.id);
    uni.showToast({ title: "已删除", icon: "none" });
    setTimeout(goBack, 350);
  }
}

function chooseReferencePhotos(count: number) {
  const item = garment.value;
  if (!item || referenceImporting.value) return;
  uni.chooseImage({
    count,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      referenceImporting.value = true;
      try {
        const paths = Array.isArray(result.tempFilePaths)
          ? result.tempFilePaths
          : [result.tempFilePaths];
        const savedPaths = await persistLocalImages(paths);
        const startIndex = item.references.length + 1;
        savedPaths.forEach((image, index) => {
          dataStore().addOutfitReference(item.id, {
            title: `搭配图片 ${startIndex + index}`,
            image,
            liked: true,
          });
        });
        uni.showToast({
          title: `已上传${savedPaths.length}张搭配图片`,
          icon: "success",
        });
      } finally {
        referenceImporting.value = false;
      }
    },
  });
}

async function removeReference(referenceId: string) {
  const item = garment.value;
  if (!item) return;
  const result = await uni.showModal({
    title: "删除这张搭配图片？",
    content: "删除后共享空间中的双方都不再看到它。",
    confirmText: "删除",
    confirmColor: "#ad604d",
  });
  if (result.confirm) {
    dataStore().deleteOutfitReference(item.id, referenceId);
  }
}
</script>

<template>
  <AppShell
    :active="isSharedSpace ? 'shared' : 'wardrobe'"
    :title="isSharedSpace ? '共享衣物抽屉' : '衣物专属抽屉'"
    :subtitle="
      isSharedSpace
        ? '双方看到相同资料，并且都可以修改'
        : '资料、穿搭照片和喜欢的搭配都收在这里'
    "
  >
    <template #actions>
      <button class="back-button" @click="goBack">
        {{ isSharedSpace ? "返回共享衣柜" : "返回衣柜" }}
      </button>
    </template>

    <view v-if="garment" class="detail-layout">
      <view class="garment-showcase card">
        <view class="showcase-head">
          <view>
            <text class="garment-title">{{ garment.name }}</text>
            <text class="showcase-copy">属于这件衣服的专属空间</text>
          </view>
          <button v-if="!editing" class="edit-entry" @click="startEditing">
            ✎ 编辑衣物信息
          </button>
        </view>

        <view class="hero-photo">
          <image
            v-if="(editing ? photos : garment.photos)[0]"
            :src="(editing ? photos : garment.photos)[0]"
            mode="aspectFit"
            @click="previewPhoto(0)"
          />
          <text v-else>👗</text>
          <view class="hanger-line" />
          <button
            v-if="!editing"
            class="detail-star"
            :class="{ active: garment.starred }"
            @click.stop="toggleStar"
          >
            {{ garment.starred ? "★" : "☆" }}
          </button>
          <text class="hero-label">{{ currentWardrobe?.name }}</text>
        </view>

        <view v-if="editing" class="photo-editor">
          <text class="photo-editor-hint">点击照片预览，可换封面或删除</text>
          <view class="photo-grid">
            <view
              v-for="(photo, index) in photos"
              :key="`${photo}-${index}`"
              class="photo-cell"
            >
              <image :src="photo" mode="aspectFill" @click="previewPhoto(index)" />
              <view class="photo-actions">
                <button v-if="index !== 0" @click="setCover(index)">设封面</button>
                <text v-else>封面</text>
                <button @click="cropPhoto(index)">裁剪</button>
                <button class="remove" @click="removePhoto(index)">删除</button>
              </view>
            </view>
            <button v-if="photos.length < 6" class="add-photo" @click="choosePhotos">
              <text>＋</text>
              <text>拍照 / 相册</text>
            </button>
          </view>
        </view>
      </view>

      <view v-if="!editing" class="info-display card">
        <view class="section-head">
          <view>
            <text class="section-title">衣物资料</text>
            <text class="section-copy">已按照你填写的信息整理展示</text>
          </view>
          <button class="small-edit" @click="startEditing">修改</button>
        </view>

        <view class="info-grid">
          <view class="info-cell">
            <text class="info-icon">¥</text>
            <text class="info-label">价格</text>
            <text class="info-value">{{ garment.price.toFixed(2) }}</text>
          </view>
          <view class="info-cell">
            <text class="info-icon">◷</text>
            <text class="info-label">购买日期</text>
            <text class="info-value">{{ garment.purchaseDate || "未填写" }}</text>
          </view>
          <view class="info-cell">
            <text class="info-icon">尺</text>
            <text class="info-label">尺码</text>
            <text class="info-value">{{ garment.size || "未填写" }}</text>
          </view>
          <view class="info-cell">
            <text class="info-icon">牌</text>
            <text class="info-label">品牌</text>
            <text class="info-value">{{ garment.brand || "未填写" }}</text>
          </view>
          <view class="info-cell category-info-cell">
            <view class="info-category-icon">
              <image
                v-if="currentCategory?.iconType === 'image'"
                :src="currentCategory.iconValue"
                mode="aspectFill"
              />
              <text v-else>{{ currentCategory?.iconValue || "📦" }}</text>
            </view>
            <text class="info-label">分类</text>
            <text class="info-value">
              {{ currentCategory?.name || "未分类" }}
              <template v-if="currentSubcategory">
                · {{ currentSubcategory.name }}
              </template>
            </text>
          </view>
          <view class="info-cell">
            <text class="info-icon">{{ isSharedSpace || garment.shared ? "♡" : "♙" }}</text>
            <text class="info-label">可见范围</text>
            <text class="info-value">
              {{
                isSharedSpace
                  ? "共享成员可见并可编辑"
                  : garment.shared
                    ? "已放入共享衣柜"
                    : "仅自己"
              }}
            </text>
          </view>
        </view>

        <view v-if="garment.tags.length" class="tag-row">
          <text v-for="tag in garment.tags" :key="tag"># {{ tag }}</text>
        </view>
        <view class="closet-breadcrumb">
          <text>🪵</text>
          <text>{{ currentWardrobe?.name }}</text>
          <text>›</text>
          <text>{{ currentCategory?.name || "未分类" }}</text>
          <template v-if="currentSubcategory">
            <text>›</text>
            <text>{{ currentSubcategory.name }}</text>
          </template>
        </view>
      </view>

      <view v-if="!editing" class="quick-note-card card">
        <view class="section-head">
          <view>
            <text class="section-title">尺码与备注</text>
            <text class="section-copy">随时补充，不需要展开完整编辑页</text>
          </view>
          <button class="small-edit" @click="saveQuickNotes">保存</button>
        </view>
        <view class="quick-size-field">
          <text>尺码</text>
          <input
            v-model="quickSize"
            maxlength="30"
            placeholder="例如：M、38、均码"
          />
        </view>
        <textarea
          v-model="quickNote"
          maxlength="500"
          class="quick-note-input"
          placeholder="记录版型、面料、洗护方式，或任何想记住的细节"
        />
        <text class="note-count">{{ quickNote.length }}/500</text>
      </view>

      <view v-else class="form-card card">
        <view class="section-head">
          <view>
            <text class="section-title">编辑衣物信息</text>
            <text class="section-copy">保存后会重新整理成资料卡片</text>
          </view>
          <button class="cancel-edit" @click="cancelEditing">取消</button>
        </view>

        <view class="field">
          <text class="field-label">名称</text>
          <input v-model="name" maxlength="30" class="field-input" placeholder="衣物名称" />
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
              <input v-model="price" type="digit" class="money" placeholder="0.00" />
            </view>
          </view>
          <view class="field">
            <text class="field-label">购买日期</text>
            <picker mode="date" :value="purchaseDate" @change="handleDateChange">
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
          <view class="field star-edit-field">
            <view>
              <text class="field-label">星标衣物</text>
              <text class="field-tip">会显示在衣物卡片右上角</text>
            </view>
            <switch
              :checked="starred"
              color="#e6b934"
              @change="handleStarChange"
            />
          </view>
        </view>

        <view class="field">
          <view class="label-row">
            <text class="field-label">所属衣柜</text>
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
            <view class="picker-value closet-value">
              <view class="mini-closet-icon">
                <image
                  v-if="selectedWardrobe.iconType === 'image'"
                  :src="selectedWardrobe.iconValue"
                  mode="aspectFill"
                />
                <text v-else>{{ selectedWardrobe.iconValue }}</text>
              </view>
              <text>{{ selectedWardrobe.name }}</text>
              <text class="picker-arrow">⌄</text>
            </view>
          </picker>
        </view>

        <view class="field-row">
          <view class="field">
            <view class="label-row">
              <text class="field-label">大分类</text>
              <navigator
                v-if="!isSharedSpace"
                url="/pages/categories/index"
                class="field-link"
              >
                管理
              </navigator>
            </view>
            <picker
              :range="categoryOptions"
              range-key="name"
              :value="categoryIndex"
              @change="handleCategoryChange"
            >
              <view class="picker-value">{{ selectedCategory.name }} <text>⌄</text></view>
            </picker>
          </view>
          <view class="field">
            <text class="field-label">小分类</text>
            <picker
              :range="subcategoryOptions"
              range-key="name"
              :value="subcategoryIndex"
              @change="subcategoryIndex = Number($event.detail.value)"
            >
              <view class="picker-value">{{ selectedSubcategory.name }} <text>⌄</text></view>
            </picker>
          </view>
        </view>

        <view class="field">
          <text class="field-label">标签</text>
          <input
            v-model="tagText"
            maxlength="80"
            class="field-input"
            placeholder="用逗号隔开，例如：约会，黄色，春季"
          />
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
        </view>

        <view class="field">
          <text class="field-label">备注</text>
          <textarea
            v-model="note"
            maxlength="500"
            class="form-note-input"
            placeholder="记录这件衣物的版型、面料、洗护或其他信息"
          />
        </view>

        <view class="share-row">
          <view>
            <text class="share-title">
              {{ isSharedSpace ? "共享空间权限" : "共享给成员" }}
            </text>
            <text class="share-copy">
              {{
                isSharedSpace
                  ? "双方都可以查看和修改完整衣物资料"
                  : selectedCategory.isPrivate
                  ? "当前分类是私密的，不能共享"
                  : "放入共享衣柜后双方都能修改"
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
          <text class="field-tip">
            已选择 {{ selectedShareSpaceIds.length }} 人，保存后会同步到对应共享衣柜
          </text>
        </view>

        <button class="save-button" @click="saveChanges">保存衣物资料</button>
      </view>

      <view class="wear-card card">
        <view class="section-head">
          <view>
            <text class="section-title">
              {{ isSharedSpace ? "共享穿搭照片" : "我的穿搭照片" }}
            </text>
            <text class="section-copy">
              {{
                isSharedSpace
                  ? "双方上传的穿着照片都会完整显示在这里"
                  : "下滑就能看到这件衣服真正穿过的样子"
              }}
            </text>
          </view>
          <text class="section-count">{{ garment.wearPhotos.length }} 张</text>
        </view>

        <view class="upload-actions">
          <button @click="chooseWearPhotos(1)">📷 上传单张</button>
          <button @click="chooseWearPhotos(9)">▦ 批量上传</button>
        </view>

        <view v-if="wearComposerOpen" class="wear-composer">
          <view class="wear-draft-grid">
            <view
              v-for="(photo, index) in wearDrafts"
              :key="`${photo}-${index}`"
              class="wear-draft"
            >
              <image :src="photo" mode="aspectFill" />
              <button @click="removeWearDraft(index)">×</button>
            </view>
          </view>
          <view class="wear-fields">
            <picker
              mode="date"
              :value="wornOn"
              @change="handleWornOnChange"
            >
              <view class="wear-control">穿着日期　{{ wornOn }}⌄</view>
            </picker>
            <input
              v-model="wearNote"
              class="wear-control"
              maxlength="80"
              placeholder="备注：约会、旅行、上班……"
            />
          </view>
          <view v-if="!isSharedSpace" class="wear-share">
            <text>这些照片共享给另一半</text>
            <switch
              :checked="wearShared"
              :disabled="!garment.shared"
              color="#e6b934"
              @change="handleWearSharedChange"
            />
          </view>
          <view class="composer-actions">
            <button @click="wearComposerOpen = false">取消</button>
            <button class="save-wear" @click="saveWearPhotos">
              保存{{ wearDrafts.length }}张照片
            </button>
          </view>
        </view>

        <view v-if="garment.wearPhotos.length" class="wear-gallery">
          <view
            v-for="(entry, index) in garment.wearPhotos"
            :key="entry.id"
            class="wear-item"
          >
            <image
              :src="entry.photo"
              mode="aspectFill"
              @click="previewWearPhoto(index)"
            />
            <view class="wear-overlay">
              <text>{{ entry.wornOn }}</text>
              <text>
                {{
                  isSharedSpace
                    ? "♡ 共享成员可见"
                    : entry.shared
                      ? "♡ 两人可见"
                      : "仅自己"
                }}
              </text>
            </view>
            <button class="delete-wear" @click="removeWearPhoto(entry.id)">×</button>
            <text v-if="entry.note" class="wear-note">{{ entry.note }}</text>
          </view>
        </view>
        <view v-else class="soft-empty">
          <text>📸</text>
          <text>还没有穿搭照片，第一次记录会出现在这里。</text>
        </view>
      </view>

      <view class="favorite-card card">
        <view class="section-head">
          <view>
            <text class="section-title">
              {{ isSharedSpace ? "共享搭配图片" : "喜欢的搭配" }}
            </text>
            <text class="section-copy">
              {{
                isSharedSpace
                  ? "双方上传和收藏的搭配图片会显示相同内容"
                  : "收藏的搭配图片会放到这里"
              }}
            </text>
          </view>
          <navigator
            v-if="!isSharedSpace"
            url="/pages/outfits/index"
            open-type="reLaunch"
            class="find-more"
          >
            找搭配 →
          </navigator>
        </view>

        <view class="upload-actions">
          <button @click="chooseReferencePhotos(1)">🖼 上传单张搭配</button>
          <button @click="chooseReferencePhotos(9)">▦ 批量上传搭配</button>
        </view>

        <view v-if="favoriteReferences.length" class="favorite-grid">
          <view
            v-for="(reference, index) in favoriteReferences"
            :key="reference.id"
            class="favorite-item"
          >
            <view class="favorite-image" @click="previewFavoriteReference(index)">
              <image
                v-if="reference.image"
                :src="reference.image"
                mode="aspectFill"
              />
              <text v-else>💡</text>
              <button
                class="heart-button liked"
                @click.stop="toggleReferenceLike(reference.id)"
              >
                ♥
              </button>
            </view>
            <text class="favorite-title">{{ reference.title }}</text>
            <button
              v-if="isSharedSpace"
              class="delete-reference"
              @click="removeReference(reference.id)"
            >
              删除
            </button>
          </view>
        </view>
        <view v-else class="soft-empty">
          <text>♡</text>
          <text>上传喜欢的搭配图片，它们会保存在这件衣服下面。</text>
        </view>
      </view>

      <view class="management-card card">
        <text class="management-title">衣物管理</text>
        <view class="danger-actions">
          <button class="archive-button" @click="toggleArchive">
            {{ garment.status === "active" ? "放入丢弃归档" : "恢复到衣柜" }}
          </button>
          <button class="delete-button" @click="deletePermanently">永久删除</button>
        </view>
      </view>
    </view>

    <view v-else class="not-found card">
      <text class="not-found-icon">🧺</text>
      <text class="not-found-title">没有找到这件衣物</text>
      <button class="primary-button" @click="goBack">返回衣柜</button>
    </view>
  </AppShell>
</template>

<style scoped>
.back-button,
.edit-entry,
.small-edit,
.cancel-edit {
  min-height: 62rpx;
  margin: 0;
  padding: 0 20rpx;
  border-radius: 18rpx;
  font-size: 23rpx;
  line-height: 62rpx;
}

.back-button,
.cancel-edit {
  background: #f2eddf;
  color: #6d6659;
}

.detail-layout {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.garment-showcase,
.info-display,
.quick-note-card,
.form-card,
.wear-card,
.favorite-card,
.management-card {
  padding: 26rpx;
}

.showcase-head,
.section-head,
.label-row,
.share-row,
.wear-share,
.composer-actions,
.danger-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
}

.garment-title,
.showcase-copy,
.section-copy,
.info-label,
.info-value,
.wear-note,
.favorite-title,
.management-title {
  display: block;
}

.garment-title {
  font-size: 34rpx;
  font-weight: 850;
}

.showcase-copy,
.section-copy {
  margin-top: 6rpx;
  color: #9a907e;
  font-size: 21rpx;
}

.edit-entry {
  background: #ffeaa0;
  color: #6c5520;
  font-weight: 750;
}

.hero-photo {
  position: relative;
  display: grid;
  aspect-ratio: 4 / 5;
  max-height: 820rpx;
  margin-top: 22rpx;
  overflow: hidden;
  place-items: center;
  border: 8rpx solid #ead4a7;
  border-radius: 28rpx 28rpx 18rpx 18rpx;
  background:
    linear-gradient(90deg, rgba(127, 82, 37, 0.04) 50%, transparent 50%),
    linear-gradient(145deg, #f5ead4, #fff9e9);
  background-size: 66rpx 100%, auto;
  box-shadow: inset 0 -15rpx 0 rgba(110, 67, 28, 0.09);
  font-size: 100rpx;
}

.hero-photo image {
  z-index: 1;
  width: 100%;
  height: 100%;
}

.hanger-line {
  position: absolute;
  top: 28rpx;
  right: 40rpx;
  left: 40rpx;
  height: 11rpx;
  border-radius: 999rpx;
  background: #8d6239;
  box-shadow: 0 5rpx 8rpx rgba(76, 45, 20, 0.2);
}

.hero-label {
  position: absolute;
  right: 16rpx;
  bottom: 16rpx;
  z-index: 2;
  padding: 8rpx 14rpx;
  border-radius: 999rpx;
  background: rgba(255, 248, 224, 0.94);
  color: #6e592d;
  font-size: 20rpx;
}

.detail-star {
  position: absolute;
  top: 17rpx;
  right: 17rpx;
  z-index: 3;
  display: grid;
  width: 62rpx;
  height: 62rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border: 2rpx solid rgba(255, 255, 255, 0.8);
  border-radius: 50%;
  background: rgba(255, 253, 247, 0.92);
  color: #ad9b72;
  font-size: 36rpx;
  line-height: 62rpx;
  box-shadow: 0 7rpx 20rpx rgba(74, 55, 25, 0.16);
}

.detail-star.active {
  background: #ffec94;
  color: #9d7410;
}

.photo-editor {
  margin-top: 18rpx;
}

.photo-editor-hint {
  color: #978a72;
  font-size: 21rpx;
}

.photo-grid,
.wear-draft-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 12rpx;
}

.photo-cell,
.add-photo,
.wear-draft {
  min-width: 0;
  overflow: hidden;
  border-radius: 18rpx;
  background: #f5f1e8;
}

.photo-cell image,
.wear-draft image {
  width: 100%;
  aspect-ratio: 1;
}

.photo-actions {
  display: flex;
  flex-wrap: wrap;
  min-height: 48rpx;
  align-items: center;
  justify-content: space-between;
  padding: 5rpx 7rpx;
  color: #8b7b54;
  font-size: 18rpx;
}

.photo-actions button {
  min-height: 42rpx;
  margin: 0;
  padding: 0 7rpx;
  background: transparent;
  color: #8b7131;
  font-size: 17rpx;
  line-height: 42rpx;
}

.photo-actions .remove {
  color: #ad6351;
}

.add-photo {
  display: flex;
  aspect-ratio: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: 0;
  border: 2rpx dashed #dfd2b0;
  background: #fffaf0;
  color: #8e7945;
  font-size: 21rpx;
  line-height: 1.5;
}

.small-edit,
.cancel-edit {
  min-height: 52rpx;
  padding: 0 17rpx;
  line-height: 52rpx;
}

.small-edit {
  background: #fff0b0;
  color: #745d24;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 22rpx;
}

.info-cell {
  position: relative;
  min-width: 0;
  padding: 20rpx;
  border-radius: 21rpx;
  background: linear-gradient(145deg, #faf6eb, #fffdf8);
}

.info-icon,
.info-category-icon {
  display: grid;
  width: 56rpx;
  height: 56rpx;
  place-items: center;
  overflow: hidden;
  border-radius: 17rpx;
  background: #ffedaa;
  color: #7b632b;
  font-size: 29rpx;
  font-weight: 850;
}

.info-category-icon image {
  width: 100%;
  height: 100%;
}

.info-label {
  margin-top: 11rpx;
  color: #9a8e78;
  font-size: 20rpx;
}

.info-value {
  margin-top: 3rpx;
  overflow: hidden;
  color: #5e5441;
  font-size: 24rpx;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 9rpx;
  margin-top: 18rpx;
}

.tag-row text {
  padding: 8rpx 13rpx;
  border-radius: 999rpx;
  background: #edf3da;
  color: #687344;
  font-size: 20rpx;
}

.closet-breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
  margin-top: 17rpx;
  padding: 16rpx 18rpx;
  border: 1rpx solid #eadcc0;
  border-radius: 17rpx;
  background: #fff8e7;
  color: #7d6a49;
  font-size: 21rpx;
}

.quick-size-field {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 18rpx;
  margin-top: 22rpx;
  color: #75694f;
  font-size: 23rpx;
  font-weight: 700;
}

.quick-size-field input {
  height: 72rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5dcc8;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 24rpx;
}

.quick-note-input,
.form-note-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 170rpx;
  margin-top: 16rpx;
  padding: 20rpx;
  border: 1rpx solid #e5dcc8;
  border-radius: 19rpx;
  background: #fffdf8;
  font-size: 24rpx;
  line-height: 1.65;
}

.form-note-input {
  margin-top: 0;
}

.note-count,
.field-tip {
  display: block;
  margin-top: 7rpx;
  color: #a39882;
  font-size: 20rpx;
}

.note-count {
  text-align: right;
}

.star-edit-field {
  display: flex;
  min-height: 108rpx;
  align-items: center;
  justify-content: space-between;
  gap: 15rpx;
  padding: 0 17rpx;
  border: 1rpx solid #e5dcc8;
  border-radius: 18rpx;
  background: #fffbeb;
}

.star-edit-field .field-label {
  margin-bottom: 0;
}

.form-card > .section-head {
  margin-bottom: 24rpx;
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14rpx;
}

.field {
  min-width: 0;
  margin-bottom: 23rpx;
}

.field-label {
  display: block;
  margin-bottom: 10rpx;
  color: #6b6458;
  font-size: 23rpx;
  font-weight: 700;
}

.field-link {
  margin-bottom: 10rpx;
  color: #94752b;
  font-size: 21rpx;
}

.field-input,
.money-input,
.picker-value {
  width: 100%;
  height: 76rpx;
  padding: 0 21rpx;
  border: 1rpx solid #e5dcc8;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 25rpx;
}

.money-input,
.picker-value,
.closet-value {
  display: flex;
  align-items: center;
}

.money-input {
  gap: 8rpx;
}

.money {
  height: 70rpx;
  flex: 1;
}

.picker-value {
  justify-content: space-between;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.closet-value {
  justify-content: flex-start;
  gap: 12rpx;
}

.picker-arrow {
  margin-left: auto;
}

.mini-closet-icon {
  display: grid;
  width: 50rpx;
  height: 50rpx;
  flex: none;
  overflow: hidden;
  place-items: center;
  border-radius: 14rpx;
  background: #fff1ba;
  font-size: 28rpx;
}

.mini-closet-icon image {
  width: 100%;
  height: 100%;
}

.share-row,
.wear-share {
  padding: 20rpx 22rpx;
  border-radius: 20rpx;
  background: #eff5dd;
}

.share-title,
.share-copy {
  display: block;
}

.share-title {
  color: #5d663d;
  font-size: 25rpx;
  font-weight: 800;
}

.share-copy {
  margin-top: 5rpx;
  color: #7f8568;
  font-size: 20rpx;
}

.share-target-panel {
  margin-top: 15rpx;
  padding: 20rpx;
  border: 1rpx solid #dfd8be;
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
  height: 84rpx;
  margin: 22rpx 0 0;
  border-radius: 22rpx;
  background: #efc348;
  color: #4e411c;
  font-size: 28rpx;
  font-weight: 800;
  line-height: 84rpx;
}

.section-count {
  color: #907c55;
  font-size: 22rpx;
}

.upload-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 20rpx;
}

.upload-actions button {
  min-height: 72rpx;
  margin: 0;
  border-radius: 19rpx;
  background: #fff0b3;
  color: #6d5724;
  font-size: 23rpx;
  line-height: 72rpx;
}

.wear-composer {
  margin-top: 18rpx;
  padding: 18rpx;
  border: 1rpx solid #e5d8bd;
  border-radius: 22rpx;
  background: #fffaf0;
}

.wear-draft {
  position: relative;
}

.wear-draft button,
.delete-wear {
  position: absolute;
  top: 7rpx;
  right: 7rpx;
  display: grid;
  width: 40rpx;
  height: 40rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border-radius: 50%;
  background: rgba(69, 55, 38, 0.78);
  color: #fff;
  font-size: 24rpx;
  line-height: 40rpx;
}

.wear-fields {
  display: grid;
  gap: 10rpx;
  margin-top: 15rpx;
}

.wear-control {
  display: flex;
  height: 70rpx;
  align-items: center;
  padding: 0 18rpx;
  border: 1rpx solid #e6dcc9;
  border-radius: 17rpx;
  background: #fff;
  color: #706652;
  font-size: 22rpx;
}

.wear-share {
  margin-top: 13rpx;
  font-size: 22rpx;
}

.composer-actions {
  margin-top: 14rpx;
}

.composer-actions button {
  min-height: 66rpx;
  flex: 1;
  margin: 0;
  border-radius: 17rpx;
  background: #f0ece3;
  color: #7c7263;
  font-size: 22rpx;
  line-height: 66rpx;
}

.composer-actions .save-wear {
  background: #efc64e;
  color: #594718;
  font-weight: 750;
}

.wear-gallery,
.favorite-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13rpx;
  margin-top: 20rpx;
}

.wear-item,
.favorite-item {
  position: relative;
  min-width: 0;
  overflow: hidden;
  border-radius: 21rpx;
  background: #f6f1e7;
}

.wear-item > image {
  width: 100%;
  aspect-ratio: 4 / 5;
}

.wear-overlay {
  position: absolute;
  right: 8rpx;
  bottom: 48rpx;
  left: 8rpx;
  display: flex;
  justify-content: space-between;
  padding: 8rpx 10rpx;
  border-radius: 12rpx;
  background: rgba(55, 46, 36, 0.66);
  color: #fff;
  font-size: 17rpx;
}

.wear-note {
  padding: 11rpx 13rpx;
  overflow: hidden;
  color: #746b5b;
  font-size: 20rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.find-more {
  color: #94732b;
  font-size: 22rpx;
}

.favorite-image {
  position: relative;
  display: grid;
  aspect-ratio: 4 / 5;
  place-items: center;
  overflow: hidden;
  background: linear-gradient(145deg, #fff0b7, #eff4db);
  font-size: 62rpx;
}

.favorite-image image {
  width: 100%;
  height: 100%;
}

.heart-button {
  position: absolute;
  top: 10rpx;
  right: 10rpx;
  display: grid;
  width: 54rpx;
  height: 54rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  color: #d16f62;
  font-size: 29rpx;
  line-height: 54rpx;
  box-shadow: 0 5rpx 14rpx rgba(50, 38, 25, 0.12);
}

.favorite-title {
  padding: 12rpx 13rpx 14rpx;
  overflow: hidden;
  font-size: 22rpx;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.delete-reference {
  min-height: 46rpx;
  margin: 0 12rpx 12rpx;
  border-radius: 13rpx;
  background: #f7e8e1;
  color: #a45f50;
  font-size: 18rpx;
  line-height: 46rpx;
}

.soft-empty {
  display: flex;
  min-height: 200rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  margin-top: 18rpx;
  border: 2rpx dashed #e4d8bd;
  border-radius: 21rpx;
  background: #fffcf4;
  color: #938875;
  font-size: 22rpx;
  text-align: center;
}

.soft-empty text:first-child {
  color: #e0aa45;
  font-size: 51rpx;
}

.management-card {
  background: #f8f4eb;
}

.management-title {
  color: #766d5f;
  font-size: 24rpx;
  font-weight: 750;
}

.danger-actions {
  margin-top: 15rpx;
}

.archive-button,
.delete-button {
  min-height: 68rpx;
  flex: 1;
  margin: 0;
  border-radius: 18rpx;
  font-size: 22rpx;
  line-height: 68rpx;
}

.archive-button {
  background: #fff2bd;
  color: #816729;
}

.delete-button {
  background: #fff0eb;
  color: #ad604d;
}

.not-found {
  display: flex;
  min-height: 500rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18rpx;
  padding: 40rpx;
  text-align: center;
}

.not-found-icon {
  font-size: 72rpx;
}

.not-found-title {
  font-size: 30rpx;
  font-weight: 800;
}

@media (min-width: 900px) {
  .detail-layout {
    display: grid;
    grid-template-columns: minmax(360px, 0.9fr) minmax(440px, 1.1fr);
    align-items: start;
    gap: 20px;
  }

  .garment-showcase {
    position: sticky;
    top: 24px;
    grid-row: span 4;
  }

  .garment-showcase,
  .info-display,
  .form-card,
  .wear-card,
  .favorite-card,
  .management-card {
    padding: 24px;
  }

  .garment-title {
    font-size: 21px;
  }

  .showcase-copy,
  .section-copy,
  .info-label {
    font-size: 12px;
  }

  .edit-entry {
    min-height: 40px;
    padding: 0 15px;
    border-radius: 12px;
    font-size: 13px;
    line-height: 40px;
  }

  .hero-photo {
    max-height: 680px;
    margin-top: 18px;
    border-width: 5px;
    border-radius: 18px 18px 12px 12px;
  }

  .info-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin-top: 18px;
  }

  .info-cell {
    padding: 14px;
    border-radius: 13px;
  }

  .info-icon,
  .info-category-icon {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    font-size: 18px;
  }

  .info-value {
    font-size: 13px;
  }

  .field-row {
    gap: 12px;
  }

  .field {
    margin-bottom: 17px;
  }

  .field-label,
  .share-title {
    font-size: 13px;
  }

  .field-input,
  .money-input,
  .picker-value {
    height: 48px;
    padding: 0 14px;
    border-radius: 11px;
    font-size: 13px;
  }

  .wear-gallery,
  .favorite-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  .upload-actions button {
    min-height: 44px;
    border-radius: 12px;
    font-size: 13px;
    line-height: 44px;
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
</style>
