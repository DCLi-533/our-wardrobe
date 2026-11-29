<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import AppShell from "@/components/AppShell.vue";
import { wardrobeStore } from "@/store/wardrobe";
import { persistLocalImage } from "@/utils/local-image";

const newCategoryName = ref("");
const subcategoryInputs = reactive<Record<string, string>>({});
const categories = computed(() => wardrobeStore.sortedCategories());

function showDuplicateToast() {
  uni.showToast({ title: "名称为空或已经存在", icon: "none" });
}

function createCategory() {
  if (!wardrobeStore.addCategory(newCategoryName.value)) {
    showDuplicateToast();
    return;
  }
  newCategoryName.value = "";
  uni.showToast({ title: "大分类已创建", icon: "success" });
}

function createSubcategory(categoryId: string) {
  if (!wardrobeStore.addSubcategory(categoryId, subcategoryInputs[categoryId] || "")) {
    showDuplicateToast();
    return;
  }
  subcategoryInputs[categoryId] = "";
  uni.showToast({ title: "小分类已添加", icon: "success" });
}

async function renameCategory(id: string, currentName: string) {
  const result = await uni.showModal({
    title: "重命名大分类",
    content: currentName,
    editable: true,
    placeholderText: "输入新的名称",
  });
  if (result.confirm && !wardrobeStore.renameCategory(id, result.content || "")) {
    showDuplicateToast();
  }
}

async function renameSubcategory(
  categoryId: string,
  subcategoryId: string,
  currentName: string,
) {
  const result = await uni.showModal({
    title: "重命名小分类",
    content: currentName,
    editable: true,
    placeholderText: "输入新的名称",
  });
  if (
    result.confirm &&
    !wardrobeStore.renameSubcategory(
      categoryId,
      subcategoryId,
      result.content || "",
    )
  ) {
    showDuplicateToast();
  }
}

async function confirmDeleteCategory(id: string, name: string) {
  const result = await uni.showModal({
    title: `删除“${name}”？`,
    content: "分类中的衣物不会被删除，会自动移到“未分类”，并取消共享。",
    confirmText: "删除分类",
    confirmColor: "#b15c48",
  });
  if (result.confirm) wardrobeStore.deleteCategory(id);
}

async function confirmDeleteSubcategory(
  categoryId: string,
  subcategoryId: string,
  name: string,
) {
  const result = await uni.showModal({
    title: `删除“${name}”？`,
    content: "衣物会保留在所属大分类中，小分类变为未选择。",
    confirmText: "删除",
    confirmColor: "#b15c48",
  });
  if (result.confirm) {
    wardrobeStore.deleteSubcategory(categoryId, subcategoryId);
  }
}

function handlePrivateChange(categoryId: string, event: any) {
  wardrobeStore.setCategoryPrivate(categoryId, Boolean(event.detail.value));
  if (event.detail.value) {
    uni.showToast({ title: "已设为私密并取消该组共享", icon: "none" });
  }
}

async function editCategoryEmoji(id: string, current: string) {
  const result = await uni.showModal({
    title: "设置分类 Emoji",
    content: current,
    editable: true,
    placeholderText: "例如：👗",
  });
  if (result.confirm) {
    const value = (result.content || "").trim();
    if (!wardrobeStore.setCategoryIcon(id, "emoji", value)) {
      uni.showToast({ title: "请输入一个 Emoji", icon: "none" });
    }
  }
}

function chooseCategoryImage(id: string) {
  uni.chooseImage({
    count: 1,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      const path = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths[0]
        : result.tempFilePaths;
      if (path) {
        wardrobeStore.setCategoryIcon(id, "image", await persistLocalImage(path));
      }
    },
  });
}

async function editSubcategoryEmoji(
  categoryId: string,
  subcategoryId: string,
  current: string,
) {
  const result = await uni.showModal({
    title: "设置小分类 Emoji",
    content: current,
    editable: true,
    placeholderText: "例如：🪭",
  });
  if (result.confirm) {
    const value = (result.content || "").trim();
    if (
      !wardrobeStore.setSubcategoryIcon(
        categoryId,
        subcategoryId,
        "emoji",
        value,
      )
    ) {
      uni.showToast({ title: "请输入一个 Emoji", icon: "none" });
    }
  }
}

function chooseSubcategoryImage(categoryId: string, subcategoryId: string) {
  uni.chooseImage({
    count: 1,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    async success(result) {
      const path = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths[0]
        : result.tempFilePaths;
      if (path) {
        wardrobeStore.setSubcategoryIcon(
          categoryId,
          subcategoryId,
          "image",
          await persistLocalImage(path),
        );
      }
    },
  });
}
</script>

<template>
  <AppShell
    active="wardrobe"
    title="管理分类"
    subtitle="大分类下面可以继续建立小分类，名称和顺序都由你决定"
  >
    <template #actions>
      <navigator url="/pages/wardrobe/index" open-type="reLaunch" class="back-link">
        返回衣柜
      </navigator>
    </template>

    <view class="rule-note">
      <text class="rule-icon">✦</text>
      <text
        >每件衣物选择 1 个大分类，小分类可以不选。删除任何分类都不会删除衣物。</text
      >
    </view>

    <view class="create-card card">
      <view>
        <text class="create-title">新建大分类</text>
        <text class="create-caption">例如“上衣”“外套”，也可以完全按自己的习惯命名</text>
      </view>
      <view class="create-row">
        <input
          v-model="newCategoryName"
          maxlength="12"
          class="name-input"
          placeholder="输入大分类名称"
          confirm-type="done"
          @confirm="createCategory"
        />
        <button class="primary-button create-button" @click="createCategory">
          ＋ 添加
        </button>
      </view>
    </view>

    <view v-if="categories.length" class="category-stack">
      <view
        v-for="(category, categoryIndex) in categories"
        :key="category.id"
        class="category-card card"
      >
        <view class="category-top">
          <view class="category-identity">
            <view class="category-icon-box">
              <image
                v-if="category.iconType === 'image'"
                :src="category.iconValue"
                mode="aspectFill"
              />
              <text v-else>{{ category.iconValue }}</text>
              <text class="category-number">{{ categoryIndex + 1 }}</text>
            </view>
            <view>
              <text class="category-name">{{ category.name }}</text>
              <text class="category-count"
                >{{ category.subcategories.length }} 个小分类</text
              >
              <view class="icon-edit-row">
                <button
                  @click="editCategoryEmoji(category.id, category.iconValue)"
                >
                  设 Emoji
                </button>
                <button @click="chooseCategoryImage(category.id)">上传图片</button>
              </view>
            </view>
          </view>

          <view class="category-tools">
            <button
              class="tool-button"
              :disabled="categoryIndex === 0"
              @click="wardrobeStore.moveCategory(category.id, -1)"
            >
              ↑
            </button>
            <button
              class="tool-button"
              :disabled="categoryIndex === categories.length - 1"
              @click="wardrobeStore.moveCategory(category.id, 1)"
            >
              ↓
            </button>
            <button
              class="tool-button wide"
              @click="renameCategory(category.id, category.name)"
            >
              改名
            </button>
            <button
              class="tool-button danger"
              @click="confirmDeleteCategory(category.id, category.name)"
            >
              删除
            </button>
          </view>
        </view>

        <view class="privacy-row">
          <view>
            <text class="privacy-title">私密分组</text>
            <text class="privacy-caption"
              >开启后，该分组不会被“全选共享”，已有共享也会取消</text
            >
          </view>
          <switch
            :checked="category.isPrivate"
            color="#e6b934"
            @change="handlePrivateChange(category.id, $event)"
          />
        </view>

        <view class="subcategory-area">
          <view class="subcategory-heading">
            <text>小分类</text>
            <text class="muted">可选</text>
          </view>

          <view v-if="category.subcategories.length" class="subcategory-list">
            <view
              v-for="(subcategory, subIndex) in [...category.subcategories].sort(
                (a, b) => a.order - b.order,
              )"
              :key="subcategory.id"
              class="subcategory-item"
            >
              <view class="subcategory-identity">
                <view class="subcategory-icon-box">
                  <image
                    v-if="subcategory.iconType === 'image'"
                    :src="subcategory.iconValue"
                    mode="aspectFill"
                  />
                  <text v-else>{{ subcategory.iconValue }}</text>
                </view>
                <view>
                  <text class="subcategory-name">{{ subcategory.name }}</text>
                  <view class="subcategory-icon-actions">
                    <button
                      @click="
                        editSubcategoryEmoji(
                          category.id,
                          subcategory.id,
                          subcategory.iconValue,
                        )
                      "
                    >
                      Emoji
                    </button>
                    <button
                      @click="
                        chooseSubcategoryImage(category.id, subcategory.id)
                      "
                    >
                      图片
                    </button>
                  </view>
                </view>
              </view>
              <view class="subcategory-tools">
                <button
                  class="tiny-button"
                  :disabled="subIndex === 0"
                  @click="
                    wardrobeStore.moveSubcategory(
                      category.id,
                      subcategory.id,
                      -1,
                    )
                  "
                >
                  ↑
                </button>
                <button
                  class="tiny-button"
                  :disabled="subIndex === category.subcategories.length - 1"
                  @click="
                    wardrobeStore.moveSubcategory(
                      category.id,
                      subcategory.id,
                      1,
                    )
                  "
                >
                  ↓
                </button>
                <button
                  class="tiny-button text"
                  @click="
                    renameSubcategory(
                      category.id,
                      subcategory.id,
                      subcategory.name,
                    )
                  "
                >
                  改
                </button>
                <button
                  class="tiny-button remove"
                  @click="
                    confirmDeleteSubcategory(
                      category.id,
                      subcategory.id,
                      subcategory.name,
                    )
                  "
                >
                  ×
                </button>
              </view>
            </view>
          </view>
          <text v-else class="no-subcategory">还没有小分类</text>

          <view class="subcategory-create">
            <input
              v-model="subcategoryInputs[category.id]"
              maxlength="12"
              class="subcategory-input"
              placeholder="输入小分类名称"
              confirm-type="done"
              @confirm="createSubcategory(category.id)"
            />
            <button
              class="secondary-button subcategory-add"
              @click="createSubcategory(category.id)"
            >
              添加小分类
            </button>
          </view>
        </view>
      </view>
    </view>

    <view v-else class="empty-category card">
      <text class="empty-icon">🧺</text>
      <text class="empty-title">还没有分类</text>
      <text class="empty-copy"
        >在上面输入你的第一个大分类。我们不会自动创建或限制名称。</text
      >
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

.rule-note {
  display: flex;
  gap: 14rpx;
  margin-bottom: 22rpx;
  padding: 20rpx 22rpx;
  border-radius: 20rpx;
  background: #edf4db;
  color: #697447;
  font-size: 24rpx;
  line-height: 1.6;
}

.rule-icon {
  flex: none;
  color: #8b9c54;
}

.create-card {
  padding: 30rpx;
}

.create-title,
.create-caption,
.category-name,
.category-count,
.privacy-title,
.privacy-caption,
.empty-title,
.empty-copy {
  display: block;
}

.create-title {
  font-size: 31rpx;
  font-weight: 800;
}

.create-caption {
  margin-top: 7rpx;
  color: #958c7b;
  font-size: 23rpx;
  line-height: 1.55;
}

.create-row {
  display: flex;
  gap: 14rpx;
  margin-top: 24rpx;
}

.name-input,
.subcategory-input {
  flex: 1;
  min-width: 0;
  height: 78rpx;
  padding: 0 24rpx;
  border: 1rpx solid #e7deca;
  border-radius: 20rpx;
  background: #fffdf7;
  font-size: 26rpx;
}

.create-button {
  flex: none;
}

.category-stack {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
  margin-top: 24rpx;
}

.category-card {
  overflow: hidden;
  padding: 28rpx;
}

.category-top {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.category-identity {
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.category-icon-box {
  position: relative;
  display: grid;
  width: 98rpx;
  height: 98rpx;
  flex: none;
  overflow: hidden;
  place-items: center;
  border-radius: 28rpx;
  background: linear-gradient(145deg, #ffedaa, #f2f6dc);
  color: #7d6425;
  font-size: 49rpx;
  font-weight: 800;
}

.category-icon-box image {
  width: 100%;
  height: 100%;
}

.category-number {
  position: absolute;
  right: 6rpx;
  bottom: 6rpx;
  display: grid;
  width: 29rpx;
  height: 29rpx;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  color: #806b33;
  font-size: 16rpx;
}

.icon-edit-row {
  display: flex;
  gap: 8rpx;
  margin-top: 10rpx;
}

.icon-edit-row button {
  min-height: 48rpx;
  margin: 0;
  padding: 0 14rpx;
  border-radius: 13rpx;
  background: #f6f1e4;
  color: #7b704f;
  font-size: 19rpx;
  line-height: 48rpx;
}

.category-name {
  font-size: 31rpx;
  font-weight: 800;
}

.category-count {
  margin-top: 6rpx;
  color: #9a907c;
  font-size: 22rpx;
}

.category-tools,
.subcategory-tools {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.tool-button,
.tiny-button {
  display: grid;
  width: 58rpx;
  height: 58rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border-radius: 16rpx;
  background: #f4f0e5;
  color: #777061;
  font-size: 25rpx;
  line-height: 58rpx;
}

.tool-button.wide {
  width: 92rpx;
  font-size: 23rpx;
}

.tool-button.danger {
  width: 92rpx;
  background: #fff0eb;
  color: #ad604d;
  font-size: 23rpx;
}

.tool-button[disabled],
.tiny-button[disabled] {
  opacity: 0.3;
}

.privacy-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  margin-top: 24rpx;
  padding: 20rpx 22rpx;
  border-radius: 18rpx;
  background: #fff9e4;
}

.privacy-title {
  font-size: 26rpx;
  font-weight: 700;
}

.privacy-caption {
  margin-top: 5rpx;
  color: #9a8d6d;
  font-size: 21rpx;
  line-height: 1.45;
}

.subcategory-area {
  margin-top: 26rpx;
  padding-top: 24rpx;
  border-top: 1rpx dashed #e6ddc8;
}

.subcategory-heading {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-bottom: 16rpx;
  font-size: 26rpx;
  font-weight: 700;
}

.subcategory-heading .muted {
  font-size: 21rpx;
  font-weight: 400;
}

.subcategory-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.subcategory-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 112rpx;
  padding: 12rpx;
  border: 1rpx solid #eadfc7;
  border-radius: 22rpx;
  background: linear-gradient(145deg, #fffdf7, #f4eddd);
}

.subcategory-identity {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 13rpx;
}

.subcategory-icon-box {
  display: grid;
  width: 78rpx;
  height: 78rpx;
  flex: none;
  overflow: hidden;
  place-items: center;
  border-radius: 21rpx;
  background: linear-gradient(145deg, #ffe9a1, #eef3d8);
  box-shadow: inset 0 0 0 2rpx rgba(255, 255, 255, 0.65);
  font-size: 39rpx;
}

.subcategory-icon-box image {
  width: 100%;
  height: 100%;
}

.subcategory-name {
  display: block;
  overflow: hidden;
  font-size: 25rpx;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subcategory-icon-actions {
  display: flex;
  gap: 7rpx;
  margin-top: 7rpx;
}

.subcategory-icon-actions button {
  min-height: 38rpx;
  margin: 0;
  padding: 0 10rpx;
  border-radius: 11rpx;
  background: rgba(255, 255, 255, 0.9);
  color: #8a7954;
  font-size: 17rpx;
  line-height: 38rpx;
}

.tiny-button {
  width: 48rpx;
  height: 48rpx;
  border-radius: 13rpx;
  background: #fffdf7;
  font-size: 22rpx;
  line-height: 48rpx;
}

.tiny-button.text {
  color: #826c31;
}

.tiny-button.remove {
  color: #b26755;
}

.no-subcategory {
  display: block;
  padding: 12rpx 4rpx;
  color: #a29a8b;
  font-size: 23rpx;
}

.subcategory-create {
  display: flex;
  gap: 12rpx;
  margin-top: 16rpx;
}

.subcategory-input {
  height: 70rpx;
  font-size: 24rpx;
}

.subcategory-add {
  min-height: 70rpx;
  flex: none;
  padding: 0 22rpx;
  font-size: 23rpx;
}

.empty-category {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 24rpx;
  padding: 48rpx 30rpx;
  text-align: center;
}

.empty-icon {
  font-size: 66rpx;
}

.empty-title {
  margin-top: 18rpx;
  font-size: 30rpx;
  font-weight: 800;
}

.empty-copy {
  max-width: 520rpx;
  margin-top: 10rpx;
  color: #938a79;
  font-size: 24rpx;
  line-height: 1.65;
}

@media (min-width: 900px) {
  .back-link {
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 13px;
  }

  .rule-note {
    max-width: 760px;
    margin-bottom: 18px;
    padding: 14px 16px;
    border-radius: 14px;
    font-size: 13px;
  }

  .create-card {
    max-width: 760px;
    padding: 24px;
  }

  .create-title {
    font-size: 19px;
  }

  .create-caption {
    font-size: 13px;
  }

  .create-row {
    margin-top: 18px;
  }

  .name-input,
  .subcategory-input {
    height: 42px;
    padding: 0 14px;
    border-radius: 12px;
    font-size: 14px;
  }

  .category-stack {
    gap: 16px;
    max-width: 760px;
    margin-top: 20px;
  }

  .category-card {
    padding: 22px;
  }

  .category-top {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .category-icon-box {
    width: 68px;
    height: 68px;
    border-radius: 18px;
    font-size: 34px;
  }

  .icon-edit-row button {
    min-height: 28px;
    padding: 0 9px;
    border-radius: 8px;
    font-size: 11px;
    line-height: 28px;
  }

  .category-name {
    font-size: 18px;
  }

  .category-count,
  .privacy-caption {
    font-size: 12px;
  }

  .tool-button {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    font-size: 13px;
    line-height: 34px;
  }

  .tool-button.wide,
  .tool-button.danger {
    width: 54px;
    font-size: 12px;
  }

  .privacy-row {
    margin-top: 18px;
    padding: 14px 16px;
    border-radius: 12px;
  }

  .privacy-title,
  .subcategory-heading {
    font-size: 14px;
  }

  .subcategory-area {
    margin-top: 20px;
    padding-top: 18px;
  }

  .subcategory-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .subcategory-item {
    min-height: 48px;
    padding: 6px 8px 6px 14px;
    border-radius: 12px;
  }

  .subcategory-name {
    font-size: 13px;
  }

  .tiny-button {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    font-size: 12px;
    line-height: 28px;
  }

  .subcategory-create {
    max-width: 500px;
    margin-top: 14px;
  }

  .subcategory-input {
    height: 38px;
  }

  .subcategory-add {
    min-height: 38px;
    font-size: 12px;
  }

  .empty-category {
    max-width: 760px;
    margin-top: 20px;
    padding: 40px;
  }

  .empty-icon {
    font-size: 42px;
  }

  .empty-title {
    margin-top: 14px;
    font-size: 18px;
  }

  .empty-copy {
    margin-top: 8px;
    font-size: 13px;
  }
}
</style>
