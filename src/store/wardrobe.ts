import { computed, reactive } from "vue";
import type {
  Garment,
  NewGarmentInput,
  OutfitReference,
  UpdateGarmentInput,
  WearPhoto,
  WearPlan,
  WardrobeCategory,
  WardrobeSpace,
  WardrobeState,
} from "@/types/wardrobe";

const STORAGE_KEY = "our-wardrobe:local-data:v1";
const DEFAULT_WARDROBE_ID = "wardrobe-default";
const CATEGORY_EMOJIS = ["👚", "🧥", "👖", "👗", "👟", "👜", "🧢", "✨"];
const SUBCATEGORY_EMOJIS = ["🎀", "🌸", "🪡", "🧵", "🪭", "💛", "🍒", "⭐"];
const changeListeners = new Set<() => void>();

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadState(): WardrobeState {
  try {
    const saved = uni.getStorageSync(STORAGE_KEY);
    if (saved && Array.isArray(saved.categories) && Array.isArray(saved.garments)) {
      const wardrobes: WardrobeSpace[] =
        Array.isArray(saved.wardrobes) && saved.wardrobes.length
          ? saved.wardrobes.map((wardrobe: WardrobeSpace, index: number) => ({
              ...wardrobe,
              iconType: wardrobe.iconType || "emoji",
              iconValue: wardrobe.iconValue || "🧺",
              order: Number.isFinite(wardrobe.order) ? wardrobe.order : index,
            }))
          : [
              {
                id: DEFAULT_WARDROBE_ID,
                name: "我们的衣柜",
                iconType: "emoji",
                iconValue: "🧺",
                order: 0,
              },
            ];
      const wardrobeIds = new Set(wardrobes.map((item) => item.id));
      const fallbackWardrobeId = wardrobes[0].id;
      return {
        wardrobes,
        categories: saved.categories.map(
          (category: WardrobeCategory, index: number) => ({
          ...category,
          iconType: category.iconType || "emoji",
          iconValue:
            category.iconValue || CATEGORY_EMOJIS[index % CATEGORY_EMOJIS.length],
          isPrivate: Boolean(category.isPrivate),
          subcategories: (category.subcategories || []).map(
            (subcategory, subcategoryIndex: number) => ({
              ...subcategory,
              iconType: subcategory.iconType || "emoji",
              iconValue:
                subcategory.iconValue ||
                SUBCATEGORY_EMOJIS[
                  subcategoryIndex % SUBCATEGORY_EMOJIS.length
                ],
            }),
          ),
          }),
        ),
        garments: saved.garments.map((garment: Garment, index: number) => ({
          ...garment,
          wardrobeId: wardrobeIds.has(garment.wardrobeId)
            ? garment.wardrobeId
            : fallbackWardrobeId,
          purchaseDate:
            garment.purchaseDate || garment.createdAt?.slice(0, 10) || "",
          status: garment.status || "active",
          shared: Boolean(garment.shared),
          sharedSpaceIds: Array.isArray(garment.sharedSpaceIds)
            ? garment.sharedSpaceIds
            : [],
          photoAssets: garment.photoAssets || [],
          brand: garment.brand || "",
          size: garment.size || "",
          note: garment.note || "",
          order: Number.isFinite(garment.order) ? garment.order : index,
          starred: Boolean(garment.starred),
          references: (garment.references || []).map(
            (reference: OutfitReference) => ({
              ...reference,
              image: reference.image || "",
              liked: Boolean(reference.liked),
            }),
          ),
          wearPhotos: garment.wearPhotos || [],
        })),
        wearPlans: Array.isArray(saved.wearPlans)
          ? saved.wearPlans.map((plan: WearPlan) => ({
              ...plan,
              title: plan.title || "穿衣计划",
              plannedOn: plan.plannedOn || new Date().toISOString().slice(0, 10),
              note: plan.note || "",
              garmentIds: Array.isArray(plan.garmentIds) ? plan.garmentIds : [],
              updatedAt: plan.updatedAt || plan.createdAt || new Date().toISOString(),
            }))
          : [],
      } as WardrobeState;
    }
  } catch (error) {
    console.warn("衣柜本地数据读取失败", error);
  }

  return {
    wardrobes: [
      {
        id: DEFAULT_WARDROBE_ID,
        name: "我们的衣柜",
        iconType: "emoji",
        iconValue: "🧺",
        order: 0,
      },
    ],
    categories: [],
    garments: [],
    wearPlans: [],
  };
}

const state = reactive<WardrobeState>(loadState());

function persist(notify = true) {
  uni.setStorageSync(STORAGE_KEY, {
    wardrobes: state.wardrobes,
    categories: state.categories,
    garments: state.garments,
    wearPlans: state.wearPlans,
  });
  if (notify) {
    changeListeners.forEach((listener) => {
      try {
        listener();
      } catch (error) {
        console.warn("衣柜变更监听失败", error);
      }
    });
  }
}

function exportState(): WardrobeState {
  return JSON.parse(
    JSON.stringify({
      wardrobes: state.wardrobes,
      categories: state.categories,
      garments: state.garments,
      wearPlans: state.wearPlans,
    }),
  ) as WardrobeState;
}

function replaceState(next: WardrobeState, notify = false) {
  if (
    !next ||
    !Array.isArray(next.wardrobes) ||
    !Array.isArray(next.categories) ||
    !Array.isArray(next.garments)
  ) {
    return false;
  }
  state.wardrobes.splice(0, state.wardrobes.length, ...next.wardrobes);
  state.categories.splice(0, state.categories.length, ...next.categories);
  state.garments.splice(
    0,
    state.garments.length,
    ...next.garments.map((garment, index) => ({
      ...garment,
      brand: garment.brand || "",
      size: garment.size || "",
      note: garment.note || "",
      order: Number.isFinite(garment.order) ? garment.order : index,
      starred: Boolean(garment.starred),
    })),
  );
  state.wearPlans.splice(
    0,
    state.wearPlans.length,
    ...(Array.isArray(next.wearPlans) ? next.wearPlans : []),
  );
  persist(notify);
  return true;
}

function onChange(listener: () => void) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function normalizeOrders(items: Array<{ order: number }>) {
  items.forEach((item, index) => {
    item.order = index;
  });
}

function sortedWardrobes() {
  return [...state.wardrobes].sort((a, b) => a.order - b.order);
}

function addWardrobe(name: string, iconValue = "🧺") {
  const cleanName = name.trim();
  if (!cleanName) return false;
  if (state.wardrobes.some((item) => item.name === cleanName)) return false;
  state.wardrobes.push({
    id: makeId("wardrobe"),
    name: cleanName,
    iconType: "emoji",
    iconValue: iconValue.trim() || "🧺",
    order: state.wardrobes.length,
  });
  persist();
  return true;
}

function renameWardrobe(id: string, name: string) {
  const target = state.wardrobes.find((item) => item.id === id);
  const cleanName = name.trim();
  if (!target || !cleanName) return false;
  if (state.wardrobes.some((item) => item.id !== id && item.name === cleanName)) {
    return false;
  }
  target.name = cleanName;
  persist();
  return true;
}

function setWardrobeIcon(
  id: string,
  iconType: WardrobeSpace["iconType"],
  iconValue: string,
) {
  const target = state.wardrobes.find((item) => item.id === id);
  if (!target || !iconValue) return false;
  target.iconType = iconType;
  target.iconValue = iconValue;
  persist();
  return true;
}

function deleteWardrobe(id: string) {
  if (state.wardrobes.length <= 1) return false;
  const index = state.wardrobes.findIndex((item) => item.id === id);
  if (index < 0) return false;
  const fallback = state.wardrobes.find((item) => item.id !== id);
  if (!fallback) return false;
  state.wardrobes.splice(index, 1);
  state.garments.forEach((garment) => {
    if (garment.wardrobeId === id) garment.wardrobeId = fallback.id;
  });
  normalizeOrders(state.wardrobes);
  persist();
  return true;
}

function moveWardrobe(id: string, direction: -1 | 1) {
  const ordered = sortedWardrobes();
  const index = ordered.findIndex((item) => item.id === id);
  const swapIndex = index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= ordered.length) return;
  [ordered[index], ordered[swapIndex]] = [ordered[swapIndex], ordered[index]];
  normalizeOrders(ordered);
  state.wardrobes.splice(0, state.wardrobes.length, ...ordered);
  persist();
}

function sortedCategories() {
  return [...state.categories].sort((a, b) => a.order - b.order);
}

function addCategory(name: string) {
  const cleanName = name.trim();
  if (!cleanName) return false;
  if (state.categories.some((item) => item.name === cleanName)) return false;

  state.categories.push({
    id: makeId("category"),
    name: cleanName,
    iconType: "emoji",
    iconValue: CATEGORY_EMOJIS[state.categories.length % CATEGORY_EMOJIS.length],
    order: state.categories.length,
    isPrivate: false,
    subcategories: [],
  });
  persist();
  return true;
}

function setCategoryIcon(
  id: string,
  iconType: WardrobeCategory["iconType"],
  iconValue: string,
) {
  const target = state.categories.find((item) => item.id === id);
  if (!target || !iconValue) return false;
  target.iconType = iconType;
  target.iconValue = iconValue;
  persist();
  return true;
}

function renameCategory(id: string, name: string) {
  const cleanName = name.trim();
  const target = state.categories.find((item) => item.id === id);
  if (!target || !cleanName) return false;
  if (state.categories.some((item) => item.id !== id && item.name === cleanName)) {
    return false;
  }

  target.name = cleanName;
  persist();
  return true;
}

function deleteCategory(id: string) {
  const index = state.categories.findIndex((item) => item.id === id);
  if (index < 0) return;

  state.categories.splice(index, 1);
  state.garments.forEach((garment) => {
    if (garment.categoryId === id) {
      garment.categoryId = "";
      garment.subcategoryId = "";
      garment.shared = false;
      garment.sharedSpaceIds = [];
    }
  });
  normalizeOrders(state.categories);
  persist();
}

function moveCategory(id: string, direction: -1 | 1) {
  const ordered = sortedCategories();
  const index = ordered.findIndex((item) => item.id === id);
  const swapIndex = index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= ordered.length) return;

  [ordered[index], ordered[swapIndex]] = [ordered[swapIndex], ordered[index]];
  normalizeOrders(ordered);
  state.categories.splice(0, state.categories.length, ...ordered);
  persist();
}

function setCategoryPrivate(id: string, value: boolean) {
  const target = state.categories.find((item) => item.id === id);
  if (!target) return;

  target.isPrivate = value;
  if (value) {
    state.garments.forEach((garment) => {
      if (garment.categoryId === id) garment.shared = false;
      if (garment.categoryId === id) garment.sharedSpaceIds = [];
    });
  }
  persist();
}

function addSubcategory(categoryId: string, name: string) {
  const category = state.categories.find((item) => item.id === categoryId);
  const cleanName = name.trim();
  if (!category || !cleanName) return false;
  if (category.subcategories.some((item) => item.name === cleanName)) return false;

  category.subcategories.push({
    id: makeId("subcategory"),
    name: cleanName,
    iconType: "emoji",
    iconValue:
      SUBCATEGORY_EMOJIS[
        category.subcategories.length % SUBCATEGORY_EMOJIS.length
      ],
    order: category.subcategories.length,
  });
  persist();
  return true;
}

function setSubcategoryIcon(
  categoryId: string,
  subcategoryId: string,
  iconType: WardrobeCategory["iconType"],
  iconValue: string,
) {
  const category = state.categories.find((item) => item.id === categoryId);
  const target = category?.subcategories.find((item) => item.id === subcategoryId);
  if (!target || !iconValue) return false;
  target.iconType = iconType;
  target.iconValue = iconValue;
  persist();
  return true;
}

function renameSubcategory(categoryId: string, subcategoryId: string, name: string) {
  const category = state.categories.find((item) => item.id === categoryId);
  const cleanName = name.trim();
  const target = category?.subcategories.find((item) => item.id === subcategoryId);
  if (!category || !target || !cleanName) return false;
  if (
    category.subcategories.some(
      (item) => item.id !== subcategoryId && item.name === cleanName,
    )
  ) {
    return false;
  }

  target.name = cleanName;
  persist();
  return true;
}

function deleteSubcategory(categoryId: string, subcategoryId: string) {
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category) return;
  const index = category.subcategories.findIndex((item) => item.id === subcategoryId);
  if (index < 0) return;

  category.subcategories.splice(index, 1);
  state.garments.forEach((garment) => {
    if (garment.subcategoryId === subcategoryId) garment.subcategoryId = "";
  });
  normalizeOrders(category.subcategories);
  persist();
}

function moveSubcategory(
  categoryId: string,
  subcategoryId: string,
  direction: -1 | 1,
) {
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category) return;
  const ordered = [...category.subcategories].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((item) => item.id === subcategoryId);
  const swapIndex = index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= ordered.length) return;

  [ordered[index], ordered[swapIndex]] = [ordered[swapIndex], ordered[index]];
  normalizeOrders(ordered);
  category.subcategories.splice(0, category.subcategories.length, ...ordered);
  persist();
}

function addGarment(input: NewGarmentInput) {
  const category = state.categories.find((item) => item.id === input.categoryId);
  const canShare = !category?.isPrivate;
  const garment: Garment = {
    id: makeId("garment"),
    name: input.name.trim() || "未命名衣物",
    wardrobeId:
      state.wardrobes.find((item) => item.id === input.wardrobeId)?.id ||
      sortedWardrobes()[0].id,
    photos: [...input.photos],
    photoAssets: input.photoAssets ? [...input.photoAssets] : [],
    categoryId: category?.id || "",
    subcategoryId:
      category?.subcategories.some((item) => item.id === input.subcategoryId)
        ? input.subcategoryId
        : "",
    tags: input.tags,
    color: input.color?.trim() || "",
    brand: input.brand?.trim() || "",
    price: Math.max(0, Number(input.price) || 0),
    purchaseDate: input.purchaseDate,
    size: input.size?.trim() || "",
    note: input.note?.trim() || "",
    order:
      Math.max(-1, ...state.garments.map((item) => Number(item.order) || 0)) + 1,
    starred: Boolean(input.starred),
    shared: canShare && input.shared,
    sharedSpaceIds: canShare ? [...(input.sharedSpaceIds || [])] : [],
    status: "active",
    references: [],
    wearPhotos: [],
    createdAt: new Date().toISOString(),
  };
  state.garments.push(garment);
  persist();
  return garment;
}

function updateGarment(id: string, input: UpdateGarmentInput) {
  const garment = state.garments.find((item) => item.id === id);
  if (!garment) return false;
  const category = state.categories.find((item) => item.id === input.categoryId);
  const wardrobe =
    state.wardrobes.find((item) => item.id === input.wardrobeId) ||
    sortedWardrobes()[0];
  garment.name = input.name.trim() || "未命名衣物";
  garment.wardrobeId = wardrobe.id;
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
  garment.shared = !category?.isPrivate && input.shared;
  garment.sharedSpaceIds = !category?.isPrivate
    ? [...(input.sharedSpaceIds || garment.sharedSpaceIds || [])]
    : [];
  persist();
  return true;
}

function setGarmentStatus(id: string, status: Garment["status"]) {
  const garment = state.garments.find((item) => item.id === id);
  if (!garment) return false;
  garment.status = status;
  if (status === "archived") {
    garment.shared = false;
    garment.sharedSpaceIds = [];
  }
  persist();
  return true;
}

function deleteGarment(id: string) {
  const index = state.garments.findIndex((item) => item.id === id);
  if (index < 0) return false;
  state.garments.splice(index, 1);
  state.wearPlans.forEach((plan) => {
    plan.garmentIds = plan.garmentIds.filter((garmentId) => garmentId !== id);
  });
  persist();
  return true;
}

function toggleGarmentStar(id: string) {
  const garment = state.garments.find((item) => item.id === id);
  if (!garment) return false;
  garment.starred = !garment.starred;
  persist();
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
  normalizeOrders(ordered);
  state.garments.splice(0, state.garments.length, ...ordered);
  persist();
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
  normalizeOrders(ordered);
  state.garments.splice(0, state.garments.length, ...ordered);
  persist();
  return true;
}

function addWearPlan(input: Omit<WearPlan, "id" | "createdAt" | "updatedAt">) {
  const now = new Date().toISOString();
  const plan: WearPlan = {
    ...input,
    id: makeId("plan"),
    title: input.title.trim() || "穿衣计划",
    note: input.note.trim(),
    garmentIds: Array.from(new Set(input.garmentIds)),
    createdAt: now,
    updatedAt: now,
  };
  state.wearPlans.unshift(plan);
  persist();
  return plan;
}

function updateWearPlan(
  id: string,
  input: Omit<WearPlan, "id" | "createdAt" | "updatedAt">,
) {
  const plan = state.wearPlans.find((item) => item.id === id);
  if (!plan) return false;
  plan.title = input.title.trim() || "穿衣计划";
  plan.plannedOn = input.plannedOn;
  plan.note = input.note.trim();
  plan.garmentIds = Array.from(new Set(input.garmentIds));
  plan.updatedAt = new Date().toISOString();
  persist();
  return true;
}

function deleteWearPlan(id: string) {
  const index = state.wearPlans.findIndex((item) => item.id === id);
  if (index < 0) return false;
  state.wearPlans.splice(index, 1);
  persist();
  return true;
}

function setGarmentsShared(ids: string[], value: boolean) {
  const selected = new Set(ids);
  state.garments.forEach((garment) => {
    const category = state.categories.find((item) => item.id === garment.categoryId);
    if (selected.has(garment.id) && !category?.isPrivate) {
      garment.shared = value;
      if (!value) garment.sharedSpaceIds = [];
    }
  });
  persist();
}

function setGarmentsSharedToSpace(
  ids: string[],
  spaceId: string,
  value: boolean,
) {
  const selected = new Set(ids);
  state.garments.forEach((garment) => {
    const category = state.categories.find((item) => item.id === garment.categoryId);
    if (!selected.has(garment.id) || category?.isPrivate) return;
    const spaceIds = new Set(garment.sharedSpaceIds || []);
    if (value) spaceIds.add(spaceId);
    else spaceIds.delete(spaceId);
    garment.sharedSpaceIds = Array.from(spaceIds);
    garment.shared = garment.sharedSpaceIds.length > 0;
  });
  persist();
}

function addOutfitReference(
  garmentId: string,
  input: Omit<OutfitReference, "id" | "createdAt">,
) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  garment.references.unshift({
    ...input,
    id: makeId("reference"),
    createdAt: new Date().toISOString(),
  });
  persist();
  return true;
}

function toggleOutfitReferenceLiked(garmentId: string, referenceId: string) {
  const garment = state.garments.find((item) => item.id === garmentId);
  const reference = garment?.references.find((item) => item.id === referenceId);
  if (!reference) return false;
  reference.liked = !reference.liked;
  persist();
  return reference.liked;
}

function deleteOutfitReference(garmentId: string, referenceId: string) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  const index = garment.references.findIndex((item) => item.id === referenceId);
  if (index < 0) return false;
  garment.references.splice(index, 1);
  persist();
  return true;
}

function addWearPhoto(garmentId: string, input: Omit<WearPhoto, "id" | "createdAt">) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  garment.wearPhotos.unshift({
    ...input,
    id: makeId("wear"),
    createdAt: new Date().toISOString(),
  });
  persist();
  return true;
}

function deleteWearPhoto(garmentId: string, wearPhotoId: string) {
  const garment = state.garments.find((item) => item.id === garmentId);
  if (!garment) return false;
  const index = garment.wearPhotos.findIndex((item) => item.id === wearPhotoId);
  if (index < 0) return false;
  garment.wearPhotos.splice(index, 1);
  persist();
  return true;
}

const activeGarments = computed(() =>
  state.garments
    .filter((item) => item.status === "active")
    .sort((a, b) => a.order - b.order),
);

const currentMonthStats = computed(() => {
  const monthKey = new Date().toISOString().slice(0, 7);
  const purchased = state.garments.filter(
    (item) => item.purchaseDate?.slice(0, 7) === monthKey,
  );
  return {
    count: purchased.length,
    total: purchased.reduce((sum, item) => sum + item.price, 0),
  };
});

export const wardrobeStore = {
  state,
  activeGarments,
  currentMonthStats,
  exportState,
  replaceState,
  onChange,
  sortedWardrobes,
  addWardrobe,
  renameWardrobe,
  setWardrobeIcon,
  deleteWardrobe,
  moveWardrobe,
  sortedCategories,
  addCategory,
  renameCategory,
  setCategoryIcon,
  deleteCategory,
  moveCategory,
  setCategoryPrivate,
  addSubcategory,
  setSubcategoryIcon,
  renameSubcategory,
  deleteSubcategory,
  moveSubcategory,
  addGarment,
  updateGarment,
  toggleGarmentStar,
  moveGarmentBefore,
  moveGarmentRelative,
  setGarmentStatus,
  deleteGarment,
  setGarmentsShared,
  setGarmentsSharedToSpace,
  addOutfitReference,
  toggleOutfitReferenceLiked,
  deleteOutfitReference,
  addWearPhoto,
  deleteWearPhoto,
  addWearPlan,
  updateWearPlan,
  deleteWearPlan,
};
