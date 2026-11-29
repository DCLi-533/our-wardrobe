<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AppShell from "@/components/AppShell.vue";
import GarmentPathPicker from "@/components/GarmentPathPicker.vue";
import { wardrobeStore } from "@/store/wardrobe";
import type { Garment } from "@/types/wardrobe";

type DiarySection = "records" | "plans";

const activeSection = ref<DiarySection>("records");
const selectedGarmentId = ref("");
const photo = ref("");
const wornOn = ref(new Date().toISOString().slice(0, 10));
const note = ref("");
const shared = ref(false);
const planPickerGarmentId = ref("");
const planGarmentIds = ref<string[]>([]);
const planTitle = ref("周末穿搭");
const planDate = ref(nextSaturday());
const planNote = ref("");
const editingPlanId = ref("");

const garments = computed(() => wardrobeStore.activeGarments.value);
const selectedGarment = computed(() =>
  garments.value.find((item) => item.id === selectedGarmentId.value),
);
const diaryEntries = computed(() =>
  garments.value
    .flatMap((garment) =>
      garment.wearPhotos.map((entry) => ({
        ...entry,
        garmentId: garment.id,
        garmentName: garment.name,
      })),
    )
    .sort((a, b) => b.wornOn.localeCompare(a.wornOn)),
);
const selectedPlanGarment = computed(() =>
  garments.value.find((item) => item.id === planPickerGarmentId.value),
);
const selectedPlanGarments = computed(() =>
  planGarmentIds.value
    .map((id) => garments.value.find((item) => item.id === id))
    .filter((item): item is Garment => Boolean(item)),
);
const wearPlans = computed(() =>
  [...wardrobeStore.state.wearPlans].sort((a, b) =>
    a.plannedOn.localeCompare(b.plannedOn),
  ),
);

watch(selectedGarment, (garment) => {
  if (!garment?.shared) shared.value = false;
});

function choosePhoto() {
  uni.chooseImage({
    count: 1,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    success(result) {
      photo.value = result.tempFilePaths[0];
    },
  });
}

function handleDateChange(event: any) {
  wornOn.value = String(event.detail.value);
}

function handleSharedChange(event: any) {
  shared.value = Boolean(event.detail.value);
}

function saveEntry() {
  if (!selectedGarment.value) {
    uni.showToast({ title: "请先添加衣物", icon: "none" });
    return;
  }
  if (!photo.value) {
    uni.showToast({ title: "请添加一张穿着照片", icon: "none" });
    return;
  }

  wardrobeStore.addWearPhoto(selectedGarment.value.id, {
    photo: photo.value,
    wornOn: wornOn.value,
    note: note.value.trim(),
    shared: selectedGarment.value.shared && shared.value,
  });
  photo.value = "";
  note.value = "";
  shared.value = false;
  uni.showToast({ title: "穿搭日记已保存", icon: "success" });
}

function nextSaturday() {
  const date = new Date();
  const day = date.getDay();
  const offset = day === 6 ? 0 : 6 - day;
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
}

function addGarmentToPlan() {
  const garment = selectedPlanGarment.value;
  if (!garment) {
    uni.showToast({ title: "请先从衣柜选择一件衣服", icon: "none" });
    return;
  }
  if (planGarmentIds.value.includes(garment.id)) {
    uni.showToast({ title: "这件衣服已经加入计划", icon: "none" });
    return;
  }
  planGarmentIds.value = [...planGarmentIds.value, garment.id];
  uni.showToast({ title: `已加入${garment.name}`, icon: "none" });
}

function removeGarmentFromPlan(id: string) {
  planGarmentIds.value = planGarmentIds.value.filter((item) => item !== id);
}

function savePlan() {
  if (!planGarmentIds.value.length) {
    uni.showToast({ title: "请至少加入一件衣服", icon: "none" });
    return;
  }
  const input = {
    title: planTitle.value,
    plannedOn: planDate.value,
    note: planNote.value,
    garmentIds: [...planGarmentIds.value],
  };
  if (editingPlanId.value) {
    wardrobeStore.updateWearPlan(editingPlanId.value, input);
  } else {
    wardrobeStore.addWearPlan(input);
  }
  const message = editingPlanId.value ? "穿衣计划已更新" : "穿衣计划已保存";
  resetPlanForm();
  uni.showToast({ title: message, icon: "success" });
}

function editPlan(id: string) {
  const plan = wardrobeStore.state.wearPlans.find((item) => item.id === id);
  if (!plan) return;
  editingPlanId.value = plan.id;
  planTitle.value = plan.title;
  planDate.value = plan.plannedOn;
  planNote.value = plan.note;
  planGarmentIds.value = [...plan.garmentIds];
  planPickerGarmentId.value = plan.garmentIds[0] || "";
  uni.pageScrollTo({ scrollTop: 0, duration: 250 });
}

function resetPlanForm() {
  editingPlanId.value = "";
  planTitle.value = "周末穿搭";
  planDate.value = nextSaturday();
  planNote.value = "";
  planGarmentIds.value = [];
}

async function deletePlan(id: string) {
  const result = await uni.showModal({
    title: "删除这条穿衣计划？",
    content: "只会删除计划，不会删除衣柜里的衣服。",
    confirmText: "删除",
    confirmColor: "#ad604d",
  });
  if (result.confirm) wardrobeStore.deleteWearPlan(id);
}

function planGarments(ids: string[]) {
  return ids
    .map((id) => garments.value.find((item) => item.id === id))
    .filter((item): item is Garment => Boolean(item));
}

function handlePlanDate(event: any) {
  planDate.value = String(event.detail.value);
}

function openPlanGarment(id: string) {
  uni.navigateTo({ url: `/pages/garment/index?id=${encodeURIComponent(id)}` });
}
</script>

<template>
  <AppShell
    active="diary"
    title="穿搭日记"
    subtitle="记录真正穿过的，也安排即将穿的"
  >
    <view class="diary-tabs">
      <button
        :class="{ active: activeSection === 'records' }"
        @click="activeSection = 'records'"
      >
        📷 穿搭记录
      </button>
      <button
        :class="{ active: activeSection === 'plans' }"
        @click="activeSection = 'plans'"
      >
        📅 穿衣计划
      </button>
    </view>

    <view
      v-if="activeSection === 'records' && garments.length"
      class="diary-layout"
    >
      <view class="entry-card card">
        <text class="section-title">记录今天</text>

        <GarmentPathPicker
          v-model="selectedGarmentId"
          storage-key="our-wardrobe:diary-path"
        />

        <button class="wear-photo" @click="choosePhoto">
          <image v-if="photo" :src="photo" mode="aspectFill" />
          <view v-else>
            <text class="photo-icon">📸</text>
            <text class="photo-title">拍照或选择穿着照片</text>
            <text class="photo-copy">完整穿搭、镜子自拍都可以</text>
          </view>
        </button>

        <view class="field-row">
          <text class="field-label">穿着日期</text>
          <picker
            mode="date"
            :value="wornOn"
            @change="handleDateChange"
          >
            <view class="date-control">{{ wornOn }}　⌄</view>
          </picker>
        </view>

        <view class="field">
          <text class="field-label">备注（可选）</text>
          <textarea
            v-model="note"
            maxlength="120"
            class="note-input"
            placeholder="天气、场合、今天为什么喜欢这套……"
          />
        </view>

        <view class="share-row">
          <view>
            <text class="share-title">这张照片共享给对方</text>
            <text class="share-copy">
              {{
                selectedGarment?.shared
                  ? "每张穿着照片都单独决定是否共享"
                  : "这件衣物尚未共享，因此照片保持私密"
              }}
            </text>
          </view>
          <switch
            :checked="shared"
            :disabled="!selectedGarment?.shared"
            color="#e5b934"
            @change="handleSharedChange"
          />
        </view>

        <button class="primary-button save-entry" @click="saveEntry">
          保存这一天
        </button>
      </view>

      <view class="timeline-card card">
        <view class="timeline-head">
          <text class="section-title">我的记录</text>
          <text class="entry-count">{{ diaryEntries.length }} 次穿着</text>
        </view>

        <view v-if="diaryEntries.length" class="timeline">
          <view
            v-for="entry in diaryEntries"
            :key="entry.id"
            class="timeline-item"
          >
            <image :src="entry.photo" mode="aspectFill" class="timeline-photo" />
            <view class="timeline-content">
              <text class="timeline-date">{{ entry.wornOn }}</text>
              <text class="timeline-name">{{ entry.garmentName }}</text>
              <text v-if="entry.note" class="timeline-note">{{ entry.note }}</text>
              <text class="privacy-badge">{{
                entry.shared ? "两人可见" : "仅自己可见"
              }}</text>
            </view>
          </view>
        </view>

        <view v-else class="timeline-empty">
          <text>🌱</text>
          <text>第一张穿搭照片，会从这里开始生长。</text>
        </view>
      </view>
    </view>

    <view
      v-else-if="activeSection === 'plans' && garments.length"
      class="plan-layout"
    >
      <view class="plan-editor card">
        <view class="plan-editor-head">
          <view>
            <text class="section-title">
              {{ editingPlanId ? "编辑穿衣计划" : "新建穿衣计划" }}
            </text>
            <text class="plan-caption">从衣柜复制多件衣服，再写下时间和安排</text>
          </view>
          <button v-if="editingPlanId" class="cancel-plan" @click="resetPlanForm">
            取消编辑
          </button>
        </view>

        <view class="field">
          <text class="field-label">计划名称</text>
          <input
            v-model="planTitle"
            maxlength="40"
            class="plan-input"
            placeholder="例如：周末出门、旅行第一天"
          />
        </view>

        <view class="field-row plan-date-row">
          <view>
            <text class="field-label">准备哪天穿</text>
            <text class="plan-caption">默认选择最近的周六</text>
          </view>
          <picker mode="date" :value="planDate" @change="handlePlanDate">
            <view class="date-control">📅 {{ planDate }}　⌄</view>
          </picker>
        </view>

        <view class="plan-picker-block">
          <text class="field-label">从衣柜挑衣服</text>
          <text class="plan-caption">按衣柜 → 大分类 → 小分类精确找到衣服</text>
          <GarmentPathPicker
            v-model="planPickerGarmentId"
            storage-key="our-wardrobe:plan-path"
          />
          <button class="add-to-plan" @click="addGarmentToPlan">
            ＋ 把这件衣服复制到计划
          </button>
        </view>

        <view v-if="selectedPlanGarments.length" class="selected-plan-list">
          <view
            v-for="garment in selectedPlanGarments"
            :key="garment.id"
            class="selected-plan-garment"
          >
            <image
              v-if="garment.photos[0]"
              :src="garment.photos[0]"
              mode="aspectFill"
            />
            <text v-else class="plan-placeholder">👗</text>
            <text>{{ garment.name }}</text>
            <button @click="removeGarmentFromPlan(garment.id)">×</button>
          </view>
        </view>

        <view class="field">
          <text class="field-label">计划文字</text>
          <textarea
            v-model="planNote"
            maxlength="500"
            class="note-input plan-note"
            placeholder="例如：周六下午去公园，搭配白色小包；如果降温再带一件外套……"
          />
        </view>

        <button class="primary-button save-entry" @click="savePlan">
          {{ editingPlanId ? "保存修改" : "保存穿衣计划" }}
        </button>
      </view>

      <view class="plan-list-card card">
        <view class="timeline-head">
          <text class="section-title">我的计划</text>
          <text class="entry-count">{{ wearPlans.length }} 条</text>
        </view>
        <view v-if="wearPlans.length" class="plan-list">
          <view v-for="plan in wearPlans" :key="plan.id" class="plan-item">
            <view class="plan-item-head">
              <view>
                <text class="plan-date">{{ plan.plannedOn }}</text>
                <text class="plan-title">{{ plan.title }}</text>
              </view>
              <view class="plan-actions">
                <button @click="editPlan(plan.id)">编辑</button>
                <button class="delete-plan" @click="deletePlan(plan.id)">删除</button>
              </view>
            </view>
            <view class="plan-garment-grid">
              <view
                v-for="garment in planGarments(plan.garmentIds)"
                :key="garment.id"
                class="plan-garment"
                @click="openPlanGarment(garment.id)"
              >
                <image
                  v-if="garment.photos[0]"
                  :src="garment.photos[0]"
                  mode="aspectFill"
                />
                <text v-else>👗</text>
                <text>{{ garment.name }}</text>
              </view>
            </view>
            <text v-if="plan.note" class="plan-copy">{{ plan.note }}</text>
          </view>
        </view>
        <view v-else class="timeline-empty">
          <text>🗓️</text>
          <text>下一次想穿什么，可以先计划在这里。</text>
        </view>
      </view>
    </view>

    <view v-else class="empty-state card">
      <text class="empty-icon">📔</text>
      <text class="empty-title">先把衣服放进衣柜</text>
      <text class="empty-copy">
        有了衣服后，既能记录穿搭照片，也能安排未来的穿衣计划。
      </text>
      <navigator url="/pages/add/index" open-type="reLaunch" class="primary-button">
        添加第一件衣物
      </navigator>
    </view>
  </AppShell>
</template>

<style scoped>
.diary-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10rpx;
  margin-bottom: 22rpx;
  padding: 8rpx;
  border-radius: 23rpx;
  background: #f1ede2;
}

.diary-tabs button {
  min-height: 70rpx;
  margin: 0;
  border-radius: 18rpx;
  background: transparent;
  color: #8b8170;
  font-size: 24rpx;
  line-height: 70rpx;
}

.diary-tabs button.active {
  background: #ffedaa;
  color: #5d4c20;
  font-weight: 800;
  box-shadow: 0 7rpx 18rpx rgba(100, 76, 27, 0.08);
}

.diary-layout,
.plan-layout {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.entry-card,
.timeline-card,
.plan-editor,
.plan-list-card {
  padding: 28rpx;
}

.plan-editor-head,
.plan-item-head,
.plan-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.plan-caption,
.plan-date,
.plan-title,
.plan-copy {
  display: block;
}

.plan-caption {
  margin-top: 5rpx;
  color: #998f7c;
  font-size: 20rpx;
  line-height: 1.45;
}

.cancel-plan {
  min-height: 56rpx;
  margin: 0;
  padding: 0 16rpx;
  border-radius: 16rpx;
  background: #f1ede3;
  color: #756d60;
  font-size: 20rpx;
  line-height: 56rpx;
}

.plan-input {
  box-sizing: border-box;
  width: 100%;
  height: 76rpx;
  margin-top: 10rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5dcc8;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 24rpx;
}

.plan-date-row {
  margin-top: 20rpx;
  padding: 18rpx;
  border-radius: 19rpx;
  background: #f4f7e8;
}

.plan-picker-block {
  margin-top: 20rpx;
  padding: 20rpx;
  border: 1rpx solid #e4d8ba;
  border-radius: 22rpx;
  background: #fff9e9;
}

.add-to-plan {
  min-height: 68rpx;
  margin: 16rpx 0 0;
  border-radius: 18rpx;
  background: #ffe28a;
  color: #664f18;
  font-size: 23rpx;
  font-weight: 750;
  line-height: 68rpx;
}

.selected-plan-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-top: 16rpx;
}

.selected-plan-garment {
  display: grid;
  grid-template-columns: 68rpx minmax(0, 1fr) auto;
  align-items: center;
  gap: 14rpx;
  padding: 10rpx;
  border-radius: 18rpx;
  background: #f2f6e4;
  color: #625b4c;
  font-size: 23rpx;
  font-weight: 750;
}

.selected-plan-garment image,
.plan-placeholder {
  display: grid;
  width: 68rpx;
  height: 68rpx;
  place-items: center;
  border-radius: 15rpx;
  background: #fff;
  font-size: 34rpx;
}

.selected-plan-garment button {
  display: grid;
  width: 48rpx;
  height: 48rpx;
  margin: 0;
  padding: 0;
  place-items: center;
  border-radius: 50%;
  background: #fff;
  color: #a16655;
  font-size: 28rpx;
  line-height: 48rpx;
}

.plan-note {
  box-sizing: border-box;
  height: 170rpx;
}

.plan-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.plan-item {
  padding: 20rpx;
  border: 1rpx solid #e9dfc9;
  border-radius: 23rpx;
  background: linear-gradient(145deg, #fffdf8, #f3f7e7);
}

.plan-date {
  color: #907d50;
  font-size: 20rpx;
}

.plan-title {
  margin-top: 4rpx;
  color: #564d3d;
  font-size: 27rpx;
  font-weight: 850;
}

.plan-actions {
  justify-content: flex-end;
}

.plan-actions button {
  min-height: 50rpx;
  margin: 0;
  padding: 0 14rpx;
  border-radius: 14rpx;
  background: #fff0b7;
  color: #735d27;
  font-size: 19rpx;
  line-height: 50rpx;
}

.plan-actions .delete-plan {
  background: #f7ebe6;
  color: #a05d4b;
}

.plan-garment-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10rpx;
  margin-top: 16rpx;
}

.plan-garment {
  min-width: 0;
  overflow: hidden;
  border-radius: 17rpx;
  background: #fff;
  text-align: center;
}

.plan-garment image,
.plan-garment > text:first-child {
  display: grid;
  width: 100%;
  aspect-ratio: 1;
  place-items: center;
  background: #f3efe4;
  font-size: 40rpx;
}

.plan-garment > text:last-child {
  display: block;
  overflow: hidden;
  padding: 9rpx 6rpx;
  font-size: 19rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan-copy {
  margin-top: 15rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid #e6decb;
  color: #776f61;
  font-size: 21rpx;
  line-height: 1.6;
  white-space: pre-wrap;
}

.garment-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 22rpx;
  padding: 20rpx 22rpx;
  border-radius: 20rpx;
  background: #f6f2e6;
}

.picker-label,
.picker-value,
.photo-icon,
.photo-title,
.photo-copy,
.field-label,
.share-title,
.share-copy,
.entry-count,
.timeline-date,
.timeline-name,
.timeline-note,
.privacy-badge,
.empty-title,
.empty-copy {
  display: block;
}

.picker-label {
  color: #8d8577;
  font-size: 23rpx;
}

.picker-value {
  font-size: 25rpx;
  font-weight: 700;
}

.wear-photo {
  display: flex;
  width: 100%;
  aspect-ratio: 4 / 3;
  align-items: center;
  justify-content: center;
  margin: 18rpx 0 24rpx;
  overflow: hidden;
  border: 2rpx dashed #dfd2ad;
  border-radius: 24rpx;
  background: linear-gradient(145deg, #fff9df, #eef4db);
  color: #786d52;
  text-align: center;
  line-height: 1.4;
}

.wear-photo image {
  width: 100%;
  height: 100%;
}

.photo-icon {
  font-size: 54rpx;
}

.photo-title {
  margin-top: 12rpx;
  font-size: 27rpx;
  font-weight: 700;
}

.photo-copy {
  margin-top: 5rpx;
  color: #988f7d;
  font-size: 21rpx;
}

.field-row,
.share-row,
.timeline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.field {
  margin-top: 20rpx;
}

.field-label {
  color: #6e675a;
  font-size: 24rpx;
  font-weight: 650;
}

.date-control {
  padding: 16rpx 20rpx;
  border-radius: 16rpx;
  background: #f6f2e7;
  font-size: 23rpx;
}

.note-input {
  width: 100%;
  height: 140rpx;
  margin-top: 10rpx;
  padding: 18rpx 20rpx;
  border: 1rpx solid #e5dcc8;
  border-radius: 18rpx;
  background: #fffdf8;
  font-size: 24rpx;
  line-height: 1.55;
}

.share-row {
  margin-top: 20rpx;
  padding: 20rpx;
  border-radius: 18rpx;
  background: #f0f5df;
}

.share-title {
  color: #5f693e;
  font-size: 25rpx;
  font-weight: 700;
}

.share-copy {
  margin-top: 5rpx;
  color: #7c8563;
  font-size: 21rpx;
}

.save-entry {
  width: 100%;
  margin-top: 24rpx;
}

.timeline-head {
  margin-bottom: 20rpx;
}

.entry-count {
  color: #918774;
  font-size: 22rpx;
}

.timeline {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.timeline-item {
  display: grid;
  grid-template-columns: 150rpx minmax(0, 1fr);
  gap: 18rpx;
  padding: 14rpx;
  border-radius: 20rpx;
  background: #f8f5ec;
}

.timeline-photo {
  width: 150rpx;
  height: 176rpx;
  border-radius: 16rpx;
}

.timeline-content {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
}

.timeline-date {
  color: #9a8e73;
  font-size: 20rpx;
}

.timeline-name {
  margin-top: 5rpx;
  font-size: 26rpx;
  font-weight: 750;
}

.timeline-note {
  display: -webkit-box;
  overflow: hidden;
  margin-top: 7rpx;
  color: #827a6c;
  font-size: 21rpx;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.privacy-badge {
  margin-top: 10rpx;
  padding: 5rpx 10rpx;
  border-radius: 999rpx;
  background: #e7eed3;
  color: #667142;
  font-size: 18rpx;
}

.timeline-empty {
  display: flex;
  min-height: 260rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  color: #988f7d;
  font-size: 23rpx;
  text-align: center;
}

.timeline-empty text:first-child {
  font-size: 56rpx;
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
  .diary-tabs {
    max-width: 520px;
    margin: 0 auto 20px;
    padding: 5px;
    border-radius: 15px;
  }

  .diary-tabs button {
    min-height: 42px;
    border-radius: 11px;
    font-size: 13px;
    line-height: 42px;
  }

  .diary-layout,
  .plan-layout {
    display: grid;
    grid-template-columns: minmax(360px, 0.9fr) minmax(420px, 1.1fr);
    align-items: start;
    gap: 20px;
  }

  .entry-card,
  .timeline-card,
  .plan-editor,
  .plan-list-card {
    padding: 24px;
  }

  .garment-picker {
    margin-top: 18px;
    padding: 14px 16px;
    border-radius: 13px;
  }

  .picker-label,
  .photo-copy,
  .share-copy,
  .entry-count {
    font-size: 12px;
  }

  .picker-value,
  .field-label,
  .share-title {
    font-size: 13px;
  }

  .wear-photo {
    margin: 14px 0 18px;
    border-radius: 15px;
  }

  .photo-icon {
    font-size: 36px;
  }

  .photo-title {
    font-size: 14px;
  }

  .date-control {
    padding: 9px 12px;
    border-radius: 10px;
    font-size: 12px;
  }

  .field,
  .share-row {
    margin-top: 16px;
  }

  .note-input {
    height: 88px;
    padding: 12px 14px;
    border-radius: 12px;
    font-size: 13px;
  }

  .share-row {
    padding: 14px;
    border-radius: 12px;
  }

  .save-entry {
    margin-top: 18px;
  }

  .timeline-item {
    grid-template-columns: 100px minmax(0, 1fr);
    gap: 14px;
    padding: 10px;
    border-radius: 13px;
  }

  .timeline-photo {
    width: 100px;
    height: 118px;
    border-radius: 10px;
  }

  .timeline-date {
    font-size: 11px;
  }

  .timeline-name {
    font-size: 14px;
  }

  .timeline-note {
    font-size: 12px;
  }
}
</style>
