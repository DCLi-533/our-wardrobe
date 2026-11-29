<script setup lang="ts">
import { computed, ref } from "vue";
import AppShell from "@/components/AppShell.vue";
import { wardrobeStore } from "@/store/wardrobe";
import { persistLocalImage } from "@/utils/local-image";

const newName = ref("");
const newEmoji = ref("🧺");
const wardrobes = computed(() => wardrobeStore.sortedWardrobes());
const emojiPresets = ["🧺", "👩", "👨", "💛", "🌼", "🏠", "✈️", "✨"];

function garmentCount(id: string) {
  return wardrobeStore.state.garments.filter((item) => item.wardrobeId === id).length;
}

function createWardrobe() {
  if (!wardrobeStore.addWardrobe(newName.value, newEmoji.value)) {
    uni.showToast({ title: "名称为空或已经存在", icon: "none" });
    return;
  }
  newName.value = "";
  newEmoji.value = "🧺";
  uni.showToast({ title: "新衣柜创建好了", icon: "success" });
}

async function renameWardrobe(id: string, currentName: string) {
  const result = await uni.showModal({
    title: "修改衣柜名称",
    content: currentName,
    editable: true,
    placeholderText: "输入衣柜名称",
  });
  if (
    result.confirm &&
    !wardrobeStore.renameWardrobe(id, result.content || "")
  ) {
    uni.showToast({ title: "名称为空或已经存在", icon: "none" });
  }
}

async function editEmoji(id: string, current: string) {
  const result = await uni.showModal({
    title: "设置 Emoji 图标",
    content: current,
    editable: true,
    placeholderText: "例如：👗",
  });
  if (result.confirm) {
    const value = (result.content || "").trim();
    if (!wardrobeStore.setWardrobeIcon(id, "emoji", value)) {
      uni.showToast({ title: "请输入一个 Emoji", icon: "none" });
    }
  }
}

function chooseIconImage(id: string) {
  uni.chooseImage({
    count: 1,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      const path = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths[0]
        : result.tempFilePaths;
      if (path) {
        wardrobeStore.setWardrobeIcon(id, "image", await persistLocalImage(path));
      }
    },
  });
}

async function confirmDelete(id: string, name: string) {
  if (wardrobes.value.length <= 1) {
    uni.showToast({ title: "至少要保留一个衣柜", icon: "none" });
    return;
  }
  const result = await uni.showModal({
    title: `删除“${name}”？`,
    content: "里面的衣物不会删除，会自动移动到另一个衣柜。",
    confirmText: "删除衣柜",
    confirmColor: "#b15c48",
  });
  if (result.confirm) wardrobeStore.deleteWardrobe(id);
}
</script>

<template>
  <AppShell
    active="wardrobe"
    title="管理衣柜"
    subtitle="按成员、季节或用途建立多个衣柜，衣物可以随时移动"
  >
    <template #actions>
      <navigator url="/pages/wardrobe/index" open-type="reLaunch" class="back-link">
        返回主页
      </navigator>
    </template>

    <view class="create-card card">
      <view>
        <text class="create-title">新建一个衣柜</text>
        <text class="create-copy">例如“我的衣柜”“她的衣柜”“旅行衣柜”</text>
      </view>
      <view class="emoji-presets">
        <button
          v-for="emoji in emojiPresets"
          :key="emoji"
          class="emoji-choice"
          :class="{ active: newEmoji === emoji }"
          @click="newEmoji = emoji"
        >
          {{ emoji }}
        </button>
      </view>
      <view class="create-row">
        <input
          v-model="newName"
          maxlength="16"
          class="name-input"
          placeholder="衣柜名称"
          @confirm="createWardrobe"
        />
        <button class="primary-button" @click="createWardrobe">＋ 创建</button>
      </view>
    </view>

    <view class="wardrobe-grid">
      <view
        v-for="(wardrobe, index) in wardrobes"
        :key="wardrobe.id"
        class="wardrobe-card card"
      >
        <view class="wardrobe-cover">
          <image
            v-if="wardrobe.iconType === 'image'"
            :src="wardrobe.iconValue"
            mode="aspectFill"
          />
          <text v-else class="wardrobe-emoji">{{ wardrobe.iconValue }}</text>
          <view class="count-pill">{{ garmentCount(wardrobe.id) }} 件</view>
        </view>
        <text class="wardrobe-name">{{ wardrobe.name }}</text>
        <view class="icon-actions">
          <button @click="editEmoji(wardrobe.id, wardrobe.iconValue)">Emoji</button>
          <button @click="chooseIconImage(wardrobe.id)">上传图片</button>
        </view>
        <view class="card-actions">
          <button
            :disabled="index === 0"
            @click="wardrobeStore.moveWardrobe(wardrobe.id, -1)"
          >
            ↑
          </button>
          <button
            :disabled="index === wardrobes.length - 1"
            @click="wardrobeStore.moveWardrobe(wardrobe.id, 1)"
          >
            ↓
          </button>
          <button @click="renameWardrobe(wardrobe.id, wardrobe.name)">改名</button>
          <button class="danger" @click="confirmDelete(wardrobe.id, wardrobe.name)">
            删除
          </button>
        </view>
      </view>
    </view>
  </AppShell>
</template>

<style scoped>
.back-link {
  padding: 14rpx 20rpx;
  border-radius: 18rpx;
  background: #f2eedf;
  color: #716a5c;
  font-size: 24rpx;
}

.create-card {
  padding: 28rpx;
}

.create-title,
.create-copy,
.wardrobe-name {
  display: block;
}

.create-title {
  font-size: 31rpx;
  font-weight: 800;
}

.create-copy {
  margin-top: 7rpx;
  color: #968d7c;
  font-size: 23rpx;
}

.emoji-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 22rpx;
}

.emoji-choice {
  width: 62rpx;
  height: 62rpx;
  margin: 0;
  padding: 0;
  border: 2rpx solid transparent;
  border-radius: 18rpx;
  background: #f7f2e6;
  font-size: 31rpx;
  line-height: 58rpx;
}

.emoji-choice.active {
  border-color: #e7b82f;
  background: #ffeda9;
}

.create-row {
  display: flex;
  gap: 14rpx;
  margin-top: 20rpx;
}

.name-input {
  height: 76rpx;
  flex: 1;
  min-width: 0;
  padding: 0 22rpx;
  border: 1rpx solid #e4dbc6;
  border-radius: 20rpx;
  background: #fffdf8;
}

.wardrobe-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
  margin-top: 22rpx;
}

.wardrobe-card {
  min-width: 0;
  overflow: hidden;
  padding: 14rpx;
}

.wardrobe-cover {
  position: relative;
  display: grid;
  aspect-ratio: 1.25;
  overflow: hidden;
  place-items: center;
  border-radius: 24rpx;
  background: linear-gradient(145deg, #fff0ad, #f4f7df);
}

.wardrobe-cover image {
  width: 100%;
  height: 100%;
}

.wardrobe-emoji {
  font-size: 76rpx;
}

.count-pill {
  position: absolute;
  right: 10rpx;
  bottom: 10rpx;
  padding: 7rpx 12rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.9);
  color: #766a4b;
  font-size: 19rpx;
}

.wardrobe-name {
  margin: 16rpx 6rpx 12rpx;
  overflow: hidden;
  font-size: 27rpx;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.icon-actions,
.card-actions {
  display: flex;
  gap: 8rpx;
}

.icon-actions button,
.card-actions button {
  min-height: 54rpx;
  flex: 1;
  margin: 0;
  padding: 0 6rpx;
  border-radius: 14rpx;
  background: #f5f1e7;
  color: #766d5d;
  font-size: 20rpx;
  line-height: 54rpx;
}

.card-actions {
  margin-top: 8rpx;
}

.card-actions button {
  min-width: 0;
  background: #fffaf0;
}

.card-actions button[disabled] {
  opacity: 0.3;
}

.card-actions button.danger {
  color: #b15c48;
}

@media (min-width: 900px) {
  .create-card {
    max-width: 760px;
    padding: 24px;
  }

  .wardrobe-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 18px;
    max-width: 900px;
    margin-top: 20px;
  }

  .wardrobe-card {
    padding: 12px;
  }

  .wardrobe-cover {
    border-radius: 16px;
  }

  .wardrobe-emoji {
    font-size: 46px;
  }
}
</style>
