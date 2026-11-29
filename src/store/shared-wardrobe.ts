import { computed, reactive } from "vue";
import type {
  Garment,
  NewGarmentInput,
  OutfitReference,
  UpdateGarmentInput,
  WardrobeState,
  WearPhoto,
} from "@/types/wardrobe";

export interface SharedChange {
  action: string;
  targetType: "garment" | "photo" | "outfit" | "wardrobe";
  targetId: string;
  targetName: string;
  details?: Record<string, unknown>;
}

const emptyState = (): WardrobeState => ({
  wardrobes: [],
  categories: [],
  garments: [],
  wearPlans: [],
});

const state = reactive<WardrobeState>(emptyState());
const listeners = new Set<(change: SharedChange) => void>();
let activeSpaceId = "";

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function storageKey(spaceId = activeSpaceId) {
  return `our-wardrobe:collaboration:${spaceId}`;
}

function persist(change?: SharedChange) {
  if (activeSpaceId) {
    uni.setStorageSync(storageKey(), exportState());
  }
  if (change) {
    listeners.forEach((listener) => listener(change));
  }
}

function normalize(next: WardrobeState): WardrobeState {
  return {
    wardrobes: Array.isArray(next?.wardrobes) ? clone(next.wardrobes) : [],
    categories: Array.isArray(next?.categories)
      ? clone(next.categories).map((category) => ({
          ...category,
          isPrivate: false,
          subcategories: category.subcategories || [],
        }))
      : [],
    garments: Array.isArray(next?.garments)
      ? clone(next.garments).map((garment, index) => ({
          ...garment,
          shared: true,
          sharedSpaceIds: [],
          status: garment.status || "active",
          photoAssets: garment.photoAssets || [],
          brand: garment.brand || "",
          size: garment.size || "",
          note: garment.note || "",
          order: Number.isFinite(garment.order) ? garment.order : index,
          starred: Boolean(garment.starred),
          references: garment.references || [],
          wearPhotos: (garment.wearPhotos || []).map((photo) => ({
            ...photo,
            shared: true,
          })),
        }))
      : [],
    wearPlans: [],
  };
}

function exportState() {
  return clone({
    wardrobes: state.wardrobes,
    categories: state.categories,
    garments: state.garments,
    wearPlans: [],
  });
}

function replaceState(next: WardrobeState, notify = false) {
  const safe = normalize(next);
  state.wardrobes.splice(0, state.wardrobes.length, ...safe.wardrobes);
  state.categories.splice(0, state.categories.length, ...safe.categories);
  state.garments.splice(0, state.garments.length, ...safe.garments);
  persist(
    notify
      ? {
          action: "更新了共享衣柜",
          targetType: "wardrobe",
          targetId: activeSpaceId,
          targetName: "共享衣柜",
        }
      : undefined,
  );
}

function setActiveSpace(spaceId: string, payload?: WardrobeState | null) {
  activeSpaceId = spaceId;
  if (payload) {
    replaceState(payload, false);
    return;
  }
  const local = uni.getStorageSync(storageKey(spaceId));
  replaceState(local || emptyState(), false);
}

function reset() {
  activeSpaceId = "";
  replaceState(emptyState(), false);
}

function onChange(listener: (change: SharedChange) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function sortedWardrobes() {
  return [...state.wardrobes].sort((a, b) => a.order - b.order);
}

function sortedCategories() {
  return [...state.categories].sort((a, b) => a.order - b.order);
}

function ensureStructure(source: WardrobeState) {
  let changed = false;
  for (const wardrobe of source.wardrobes) {
    if (!state.wardrobes.some((item) => item.id === wardrobe.id)) {
      state.wardrobes.push(clone(wardrobe));
      changed = true;
    }
  }
  for (const category of source.categories) {
    if (
      !category.isPrivate &&
      !state.categories.some((item) => item.id === category.id)
    ) {
      state.categories.push({ ...clone(category), isPrivate: false });
      changed = true;
    }
  }
  if (changed) persist();
  return changed;
}

function importPersonalGarments(
  source: WardrobeState,
  garmentIds: string[],
  ownerId: string,
) {
  const wanted = new Set(garmentIds);
  const shareableGarments = source.garments.filter((garment) => {
    if (!wanted.has(garment.id) || garment.status !== "active") return false;
    const category = source.categories.find(
      (item) => item.id === garment.categoryId,
    );
    return !category?.isPrivate;
  });
  const neededWardrobeIds = new Set(
    shareableGarments.map((garment) => garment.wardrobeId),
  );
  const neededCategoryIds = new Set(
    shareableGarments.map((garment) => garment.categoryId).filter(Boolean),
  );
  ensureStructure({
    wardrobes: source.wardrobes.filter((item) =>
      neededWardrobeIds.has(item.id),
    ),
    categories: source.categories.filter((item) =>
      neededCategoryIds.has(item.id),
    ),
    garments: [],
    wearPlans: [],
  });
  const additions: Garment[] = [];
  for (const garment of shareableGarments) {
    const alreadyAdded = state.garments.some(
      (item) =>
        item.originOwnerId === ownerId &&
        item.originGarmentId === garment.id,
    );
    if (alreadyAdded) continue;
    additions.push({
      ...clone(garment),
      id: `shared-${ownerId.slice(0, 8)}-${garment.id}`,
      originOwnerId: ownerId,
      originGarmentId: garment.id,
      shared: true,
      sharedSpaceIds: [],
      order:
        Math.max(
          -1,
          ...state.garments.map((item) => Number(item.order) || 0),
          ...additions.map((item) => Number(item.order) || 0),
        ) + 1,
      wearPhotos: clone(garment.wearPhotos || []).filter(
        (photo) => photo.shared,
      ),
    });
  }
  if (!additions.length) return 0;
  state.garments.push(...additions);
  persist({
    action: `共享了 ${additions.length} 件衣物`,
    targetType: "garment",
    targetId: additions[0].id,
    targetName:
      additions.length === 1 ? additions[0].name : `${additions.length} 件衣物`,
    details: { count: additions.length },
  });
  return additions.length;
}

function removeImportedGarments(
  ownerId: string,
  originGarmentIds: string[],
) {
  const wanted = new Set(originGarmentIds);
  const removed = state.garments.filter(
    (item) =>
      item.originOwnerId === ownerId &&
      Boolean(item.originGarmentId && wanted.has(item.originGarmentId)),
  );
  if (!removed.length) return 0;
  const removedIds = new Set(removed.map((item) => item.id));
  state.garments.splice(
    0,
    state.garments.length,
    ...state.garments.filter((item) => !removedIds.has(item.id)),
  );
  persist({
    action: `取消共享 ${removed.length} 件衣物`,
    targetType: "garment",
    targetId: removed[0].id,
    targetName: removed.length === 1 ? removed[0].name : `${removed.length} 件衣物`,
    details: { count: removed.length },
  });
  return removed.length;
}

function addGarment(input: NewGarmentInput) {
  const wardrobes = sortedWardrobes();
  const category = state.categories.find((item) => item.id === input.categoryId);
  const garment: Garment = {
    id: makeId("shared-garment"),
    name: input.name.trim() || "未命名衣物",
    wardrobeId:
      state.wardrobes.find((item) => item.id === input.wardrobeId)?.id ||
      wardrobes[0]?.id ||
      "",
    photos: [...input.photos],
    photoAssets: input.photoAssets ? [...input.photoAssets] : [],
    categoryId: category?.id || "",
    subcategoryId:
      category?.subcategories.some((item) => item.id === input.subcategoryId)
        ? input.subcategoryId
        : "",
    tags: [...input.tags],
    color: input.color?.trim() || "",
    brand: input.brand?.trim() || "",
    price: Math.max(0, Number(input.price) || 0),
    purchaseDate: input.purchaseDate,
    size: input.size?.trim() || "",
    note: input.note?.trim() || "",
    order:
      Math.max(-1, ...state.garments.map((item) => Number(item.order) || 0)) + 1,
    starred: Boolean(input.starred),
    shared: true,
    sharedSpaceIds: [],
    status: "active",
    references: [],
    wearPhotos: [],
    createdAt: new Date().toISOString(),
  };
  state.garments.push(garment);
  persist({
    action: "添加了衣物",
    targetType: "garment",
    targetId: garment.id,
    targetName: garment.name,
  });
  return garment;
}

function updateGarment(id: string, input: UpdateGarmentInput) {
  const garment = state.garments.find((item) => item.id === id);
  if (!garment) return false;
  const category = state.categories.find((item) => item.id === input.categoryId);
  garment.name = input.name.trim() || "未命名衣物";
  garment.wardrobeId =
    state.wardrobes.find((item) => item.id === input.wardrobeId)?.id ||
    sortedWardrobes()[0]?.id ||
    "";
  garment.photos = [...input.photos];
  garment.photoAssets = input.photoAssets ? [...input.photoAssets] : [];
  garment.categoryId = category?.id || "";
  garment.subcategoryId =
    category?.subcategories.some((item) => item.id === input.subcategoryId)
      ? input.subcategoryId
      : "";
  garment.tags = [...input.tags];
  garment.color =
    input.color !== undefined ? input.color.trim() : garment.color || "";
  garment.brand = input.brand?.trim() || "";
  garment.price = Math.max(0, Number(input.price) || 0);
  garment.purchaseDate = input.purchaseDate;
  garment.size = input.size?.trim() || "";
  garment.note = input.note?.trim() || "";
  garment.starred = Boolean(input.starred);
  garment.shared = true;
  persist({
    action: "修改了衣物资料",
    targetType: "garment",
    targetId: garment.id,
    targetName: garment.name,
  });
  return true;
}

function setGarmentStatus(id: string, status: Garment["status"]) {
  const garment = state.garments.find((item) => item.id === id);
  if (!garment) return false;
  garment.status = status;
  persist({
    action: status === "archived" ? "归档了衣物" : "恢复了衣物",
    targetType: "garment",
    targetId: garment.id,
    targetName: garment.name,
  });
  return true;
}

function deleteGarment(id: string) {
  const index = state.garments.findIndex((item) => item.id === id);
  if (index < 0) return false;
  const [garment] = state.garments.splice(index, 1);
  persist({
    action: "删除了衣物",
    targetType: "garment",
    targetId: garment.id,
    targetName: garment.name,
  });
  return true;
}

function toggleGarmentStar(id: string) {
  const garment = state.garments.find((item) => item.id === id);
  if (!garment) return false;
  garment.starred = !garment.starred;
  persist({
    action: garment.starred ? "星标了衣物" : "取消了衣物星标",
    targetType: "garment",
    targetId: garment.id,
    targetName: garment.name,
  });
  return garment.starred;
}

function moveGarmentBefore(id: string, targetId: string) {
  if (id === targetId) return false;
  const ordered = [...state.garments].sort((a, b) => a.order - b.order);
  const fromIndex = ordered.findIndex((item) => item.id === id);
  const targetIndex = ordered.findIndex((item) => item.id === targetId);
  if (fromIndex < 0 || targetIndex < 0) return false;
  const [moving] = ordered.splice(fromIndex, 1);
  const insertIndex = ordered.findIndex((item) => item.id === targetId);
  ordered.splice(insertIndex < 0 ? ordered.length : insertIndex, 0, moving);
  ordered.forEach((item, index) => {
    item.order = index;
  });
  state.garments.splice(0, state.garments.length, ...ordered);
  persist({
    action: "调整了衣物顺序",
    targetType: "garment",
    targetId: moving.id,
    targetName: moving.name,
  });
  return true;
}

function moveGarmentRelative(
  id: string,
  targetId: string,
  placement: "before" | "after",
) {
  if (id === targetId) return false;
  const ordered = [...state.garments].sort((a, b) => a.order - b.order);
  const fromIndex = ordered.findIndex((item) => item.id === id);
  if (fromIndex < 0 || !ordered.some((item) => item.id === targetId)) return false;
  const [moving] = ordered.splice(fromIndex, 1);
  const targetIndex = ordered.findIndex((item) => item.id === targetId);
  ordered.splice(targetIndex + (placement === "after" ? 1 : 0), 0, moving);
  ordered.forEach((item, index) => {
    item.order = index;
  });
  state.garments.splice(0, state.garments.length, ...ordered);
  persist({
    action: "调整了衣物顺序",
    targetType: "garment",
    targetId: moving.id,
    targetName: moving.name,
  });
  return true;
}

function setGarmentsShared() {
  return true;
}

function addOutfitReference(
  garmentId: string,
  input: Omit<OutfitReference, "id" | "createdAt">,
) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  const reference = {
    ...input,
    id: makeId("shared-reference"),
    createdAt: new Date().toISOString(),
  };
  garment.references.unshift(reference);
  persist({
    action: "上传了搭配图片",
    targetType: "outfit",
    targetId: reference.id,
    targetName: garment.name,
  });
  return true;
}

function toggleOutfitReferenceLiked(garmentId: string, referenceId: string) {
  const garment = state.garments.find((item) => item.id === garmentId);
  const reference = garment?.references.find((item) => item.id === referenceId);
  if (!reference || !garment) return false;
  reference.liked = !reference.liked;
  persist({
    action: reference.liked ? "收藏了搭配图片" : "取消收藏搭配图片",
    targetType: "outfit",
    targetId: reference.id,
    targetName: garment.name,
  });
  return reference.liked;
}

function deleteOutfitReference(garmentId: string, referenceId: string) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  const index = garment.references.findIndex((item) => item.id === referenceId);
  if (index < 0) return false;
  garment.references.splice(index, 1);
  persist({
    action: "删除了搭配图片",
    targetType: "outfit",
    targetId: referenceId,
    targetName: garment.name,
  });
  return true;
}

function addWearPhoto(
  garmentId: string,
  input: Omit<WearPhoto, "id" | "createdAt">,
) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  const photo = {
    ...input,
    shared: true,
    id: makeId("shared-wear"),
    createdAt: new Date().toISOString(),
  };
  garment.wearPhotos.unshift(photo);
  persist({
    action: "上传了穿搭日记",
    targetType: "photo",
    targetId: photo.id,
    targetName: garment.name,
  });
  return true;
}

function deleteWearPhoto(garmentId: string, wearPhotoId: string) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  const index = garment.wearPhotos.findIndex((item) => item.id === wearPhotoId);
  if (index < 0) return false;
  garment.wearPhotos.splice(index, 1);
  persist({
    action: "删除了穿搭照片",
    targetType: "photo",
    targetId: wearPhotoId,
    targetName: garment.name,
  });
  return true;
}

const activeGarments = computed(() =>
  state.garments
    .filter((item) => item.status === "active")
    .sort((a, b) => a.order - b.order),
);

export const sharedWardrobeStore = {
  state,
  activeGarments,
  exportState,
  replaceState,
  setActiveSpace,
  reset,
  onChange,
  sortedWardrobes,
  sortedCategories,
  ensureStructure,
  importPersonalGarments,
  removeImportedGarments,
  addGarment,
  updateGarment,
  toggleGarmentStar,
  moveGarmentBefore,
  moveGarmentRelative,
  setGarmentStatus,
  deleteGarment,
  setGarmentsShared,
  addOutfitReference,
  toggleOutfitReferenceLiked,
  deleteOutfitReference,
  addWearPhoto,
  deleteWearPhoto,
};
