<script setup lang="ts">
import { computed, ref } from "vue";
import AppShell from "@/components/AppShell.vue";
import GarmentPathPicker from "@/components/GarmentPathPicker.vue";
import { wardrobeStore } from "@/store/wardrobe";
import { persistLocalImages } from "@/utils/local-image";

const selectedGarmentId = ref("");
const importing = ref(false);

const garments = computed(() => wardrobeStore.activeGarments.value);
const selectedGarment = computed(() =>
  garments.value.find((item) => item.id === selectedGarmentId.value),
);
const likedCount = computed(
  () => selectedGarment.value?.references.filter((item) => item.liked).length || 0,
);

function chooseInspirationImages(count: number) {
  const garment = selectedGarment.value;
  if (!garment || importing.value) return;
  uni.chooseImage({
    count,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      importing.value = true;
      try {
        const paths = Array.isArray(result.tempFilePaths)
          ? result.tempFilePaths
          : [result.tempFilePaths];
        const images = await persistLocalImages(paths);
        const startIndex = garment.references.length + 1;
        images.forEach((image, index) => {
          wardrobeStore.addOutfitReference(garment.id, {
            title: `搭配图片 ${startIndex + index}`,
            image,
            liked: false,
          });
        });
        uni.showToast({ title: `已保存${images.length}张搭配图`, icon: "success" });
      } finally {
        importing.value = false;
      }
    },
  });
}

function toggleLike(referenceId: string) {
  const garment = selectedGarment.value;
  if (!garment) return;
  const liked = wardrobeStore.toggleOutfitReferenceLiked(
    garment.id,
    referenceId,
  );
  uni.showToast({
    title: liked ? "已收藏到衣物下面" : "已取消爱心",
    icon: "none",
  });
}

function previewReference(index: number) {
  const references = selectedGarment.value?.references || [];
  const urls = references.map((item) => item.image).filter(Boolean);
  const current = references[index]?.image;
  if (current) uni.previewImage({ current, urls });
}

async function deleteReference(referenceId: string) {
  const garment = selectedGarment.value;
  if (!garment) return;
  const result = await uni.showModal({
    title: "删除这张搭配图片？",
    content: "图片和爱心收藏都会从这件衣服下面移除。",
    confirmText: "删除",
    confirmColor: "#ad604d",
  });
  if (result.confirm) {
    wardrobeStore.deleteOutfitReference(garment.id, referenceId);
  }
}
</script>

<template>
  <AppShell
    active="outfits"
    title="搭配图片收藏"
    subtitle="把保存到手机里的搭配图，归到对应衣物下面"
  >
    <view v-if="garments.length" class="outfit-layout">
      <view class="upload-card card">
        <text class="section-title">选择对应的衣物</text>
        <GarmentPathPicker
          v-model="selectedGarmentId"
          storage-key="our-wardrobe:outfit-path"
        />

        <view class="simple-flow">
          <view><text>1</text><text>先把喜欢的搭配图保存到手机</text></view>
          <view><text>2</text><text>回到这里从相册选择图片</text></view>
          <view><text>3</text><text>点爱心，收藏到衣物详情下面</text></view>
        </view>

        <view class="upload-actions">
          <button @click="chooseInspirationImages(1)">
            <text class="upload-icon">＋</text>
            <text>上传单张</text>
          </button>
          <button class="batch" @click="chooseInspirationImages(9)">
            <text class="upload-icon">▦</text>
            <text>批量上传</text>
          </button>
        </view>
        <text class="local-note">图片直接保存在自己的衣柜数据中，不需要粘贴任何链接。</text>
      </view>

      <view class="wall-card card">
        <view class="wall-head">
          <view>
            <text class="section-title">{{ selectedGarment?.name }}的搭配墙</text>
            <text class="wall-copy">点击图片可放大，点击爱心即可收藏</text>
          </view>
          <view class="wall-summary">
            <text>{{ selectedGarment?.references.length || 0 }} 张</text>
            <text>♥ {{ likedCount }}</text>
          </view>
        </view>

        <view v-if="selectedGarment?.references.length" class="inspiration-grid">
          <view
            v-for="(reference, index) in selectedGarment.references"
            :key="reference.id"
            class="inspiration-card"
          >
            <view class="inspiration-photo" @click="previewReference(index)">
              <image v-if="reference.image" :src="reference.image" mode="aspectFill" />
              <view v-else class="legacy-placeholder">
                <text>🖼️</text>
                <text>旧搭配记录</text>
              </view>
              <button
                class="heart-button"
                :class="{ liked: reference.liked }"
                @click.stop="toggleLike(reference.id)"
              >
                {{ reference.liked ? "♥" : "♡" }}
              </button>
            </view>
            <view class="inspiration-info">
              <text>{{ reference.title }}</text>
              <button @click="deleteReference(reference.id)">删除</button>
            </view>
          </view>
        </view>

        <view v-else class="wall-empty">
          <text>🖼️</text>
          <text>这件衣服还没有搭配图片</text>
          <text>点击“上传单张”或“批量上传”开始收藏。</text>
        </view>
      </view>
    </view>

    <view v-else class="empty-state card">
      <text class="empty-icon">💡</text>
      <text class="empty-title">先添加衣物，再收藏搭配</text>
      <text class="empty-copy">每张搭配图片都会归到对应的衣物下面。</text>
      <navigator url="/pages/add/index" open-type="reLaunch" class="primary-button">
        添加第一件衣物
      </navigator>
    </view>
  </AppShell>
</template>

<style scoped>
.outfit-layout {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.upload-card,
.wall-card {
  padding: 28rpx;
}

.garment-picker {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 18rpx;
  margin-top: 22rpx;
  padding: 16rpx;
  border-radius: 22rpx;
  background: #f7f3e7;
}

.mini-photo {
  display: grid;
  width: 92rpx;
  height: 92rpx;
  place-items: center;
  overflow: hidden;
  border-radius: 20rpx;
  background: #fff9df;
  font-size: 40rpx;
}

.mini-photo image {
  width: 100%;
  height: 100%;
}

.picker-label,
.picker-name,
.local-note,
.wall-copy,
.empty-title,
.empty-copy {
  display: block;
}

.picker-label {
  color: #9a907e;
  font-size: 21rpx;
}

.picker-name {
  margin-top: 5rpx;
  font-size: 28rpx;
  font-weight: 750;
}

.picker-arrow {
  padding: 16rpx;
  color: #83775e;
}

.simple-flow {
  display: grid;
  gap: 10rpx;
  margin-top: 18rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: #edf4dc;
}

.simple-flow > view {
  display: grid;
  grid-template-columns: 44rpx 1fr;
  align-items: center;
  gap: 12rpx;
  color: #697250;
  font-size: 22rpx;
}

.simple-flow > view > text:first-child {
  display: grid;
  width: 40rpx;
  height: 40rpx;
  place-items: center;
  border-radius: 50%;
  background: #d7e6b6;
  color: #5a663c;
  font-size: 19rpx;
  font-weight: 800;
}

.upload-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 18rpx;
}

.upload-actions button {
  display: flex;
  min-height: 112rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7rpx;
  margin: 0;
  border: 2rpx solid #ecc444;
  border-radius: 22rpx;
  background: #fff0b3;
  color: #66501d;
  font-size: 23rpx;
  font-weight: 750;
  line-height: 1.2;
}

.upload-actions button.batch {
  border-color: #cedca7;
  background: #edf4d9;
  color: #59663b;
}

.upload-icon {
  font-size: 35rpx;
}

.local-note {
  margin-top: 13rpx;
  color: #9a907e;
  font-size: 20rpx;
  text-align: center;
}

.wall-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
}

.wall-copy {
  margin-top: 6rpx;
  color: #968c7a;
  font-size: 21rpx;
}

.wall-summary {
  flex: none;
  text-align: right;
}

.wall-summary text {
  display: block;
  color: #8d7950;
  font-size: 21rpx;
}

.wall-summary text:last-child {
  margin-top: 3rpx;
  color: #cf7164;
}

.inspiration-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14rpx;
  margin-top: 20rpx;
}

.inspiration-card {
  min-width: 0;
  overflow: hidden;
  border: 1rpx solid #e7ddc9;
  border-radius: 21rpx;
  background: #fffdf8;
}

.inspiration-photo {
  position: relative;
  display: grid;
  aspect-ratio: 4 / 5;
  overflow: hidden;
  place-items: center;
  background: linear-gradient(145deg, #fff0b3, #edf4dc);
}

.inspiration-photo > image {
  width: 100%;
  height: 100%;
}

.legacy-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
  color: #8c7f65;
  font-size: 21rpx;
}

.legacy-placeholder text:first-child {
  font-size: 54rpx;
}

.heart-button {
  position: absolute;
  top: 10rpx;
  right: 10rpx;
  display: grid;
  width: 58rpx;
  height: 58rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  color: #a59a87;
  font-size: 32rpx;
  line-height: 58rpx;
  box-shadow: 0 5rpx 15rpx rgba(55, 42, 25, 0.13);
}

.heart-button.liked {
  color: #d66d63;
}

.inspiration-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8rpx;
  padding: 12rpx;
}

.inspiration-info > text {
  min-width: 0;
  overflow: hidden;
  font-size: 22rpx;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inspiration-info button {
  min-height: 42rpx;
  margin: 0;
  padding: 0 9rpx;
  background: transparent;
  color: #ad6959;
  font-size: 18rpx;
  line-height: 42rpx;
}

.wall-empty {
  display: flex;
  min-height: 300rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9rpx;
  margin-top: 20rpx;
  border: 2rpx dashed #e2d6bc;
  border-radius: 22rpx;
  background: #fffcf4;
  color: #958a78;
  font-size: 22rpx;
  text-align: center;
}

.wall-empty text:first-child {
  margin-bottom: 4rpx;
  font-size: 62rpx;
}

.wall-empty text:nth-child(2) {
  color: #706654;
  font-size: 26rpx;
  font-weight: 750;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 70rpx 32rpx;
  text-align: center;
}

.empty-icon {
  font-size: 68rpx;
}

.empty-title {
  margin-top: 18rpx;
  font-size: 32rpx;
  font-weight: 800;
}

.empty-copy {
  margin: 10rpx 0 28rpx;
  color: #948b7a;
  font-size: 24rpx;
}

@media (min-width: 900px) {
  .outfit-layout {
    display: grid;
    grid-template-columns: minmax(330px, 0.75fr) minmax(520px, 1.25fr);
    align-items: start;
    gap: 20px;
  }

  .upload-card {
    position: sticky;
    top: 20px;
  }

  .upload-card,
  .wall-card {
    padding: 24px;
  }

  .garment-picker {
    margin-top: 18px;
    padding: 12px;
    border-radius: 14px;
  }

  .mini-photo {
    width: 64px;
    height: 64px;
    border-radius: 13px;
  }

  .simple-flow {
    padding: 16px;
    border-radius: 13px;
  }

  .upload-actions button {
    min-height: 82px;
    border-radius: 14px;
    font-size: 13px;
  }

  .inspiration-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
}
</style>
