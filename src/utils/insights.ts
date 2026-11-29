import type { Garment, WardrobeState } from "@/types/wardrobe";

/** 一件衣物的单次穿着成本条目 */
export interface CostPerWearEntry {
  garment: Garment;
  wears: number;
  costPerWear: number;
}

/** 一件闲置衣物的条目 */
export interface IdleEntry {
  garment: Garment;
  idleDays: number;
  neverWorn: boolean;
}

/** 一个大分类的占比条目 */
export interface CategoryShare {
  id: string;
  name: string;
  count: number;
  amount: number;
  percent: number;
}

export interface WardrobeInsights {
  /** 单次成本最低的 5 件（最划算） */
  bestValue: CostPerWearEntry[];
  /** 单次成本最高的 5 件（还没穿回本），仅当可比衣物超过 5 件时出现 */
  worstValue: CostPerWearEntry[];
  /** 90 天以上没穿（或买来 90 天从没穿过）的衣物，按闲置天数倒序 */
  idle: IdleEntry[];
  /** 闲置率 0-100 */
  idleRate: number;
  /** 各大分类件数占比，按件数倒序 */
  categoryShares: CategoryShare[];
  /** 全部可比衣物的平均单次成本，无数据时为 null */
  averageCostPerWear: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const IDLE_THRESHOLD_DAYS = 90;

function parseDay(value: string): number | null {
  if (!value) return null;
  const time = Date.parse(value.length <= 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(time) ? null : time;
}

export function wearCount(garment: Garment): number {
  return garment.wearPhotos?.length ?? 0;
}

export function lastWornAt(garment: Garment): number | null {
  let latest: number | null = null;
  for (const photo of garment.wearPhotos ?? []) {
    const time = parseDay(photo.wornOn);
    if (time !== null && (latest === null || time > latest)) latest = time;
  }
  return latest;
}

export function buildInsights(
  state: WardrobeState,
  now: Date = new Date(),
): WardrobeInsights {
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const active = state.garments.filter((item) => item.status === "active");

  const comparable: CostPerWearEntry[] = [];
  for (const garment of active) {
    const wears = wearCount(garment);
    if (garment.price > 0 && wears > 0) {
      comparable.push({ garment, wears, costPerWear: garment.price / wears });
    }
  }
  const byCostAsc = [...comparable].sort(
    (a, b) => a.costPerWear - b.costPerWear,
  );
  const bestValue = byCostAsc.slice(0, 5);
  const worstValue =
    comparable.length > 5
      ? [...byCostAsc]
          .slice(-5)
          .reverse()
          .filter((entry) => !bestValue.includes(entry))
      : [];
  const averageCostPerWear = comparable.length
    ? comparable.reduce((sum, entry) => sum + entry.costPerWear, 0) /
      comparable.length
    : null;

  const idle: IdleEntry[] = [];
  for (const garment of active) {
    const lastActivity =
      lastWornAt(garment) ??
      parseDay(garment.purchaseDate) ??
      parseDay(garment.createdAt);
    if (lastActivity === null) continue;
    const idleDays = Math.floor((today - lastActivity) / DAY_MS);
    if (idleDays >= IDLE_THRESHOLD_DAYS) {
      idle.push({ garment, idleDays, neverWorn: wearCount(garment) === 0 });
    }
  }
  idle.sort((a, b) => b.idleDays - a.idleDays);
  const idleRate = active.length
    ? Math.round((idle.length / active.length) * 100)
    : 0;

  const shareById = new Map<string, CategoryShare>();
  for (const garment of active) {
    const category = state.categories.find(
      (item) => item.id === garment.categoryId,
    );
    const id = category?.id ?? "uncategorized";
    const entry = shareById.get(id) ?? {
      id,
      name: category?.name ?? "未分类",
      count: 0,
      amount: 0,
      percent: 0,
    };
    entry.count += 1;
    entry.amount += garment.price || 0;
    shareById.set(id, entry);
  }
  const categoryShares = [...shareById.values()].sort(
    (a, b) => b.count - a.count,
  );
  for (const share of categoryShares) {
    share.percent = active.length
      ? Math.round((share.count / active.length) * 100)
      : 0;
  }

  return {
    bestValue,
    worstValue,
    idle,
    idleRate,
    categoryShares,
    averageCostPerWear,
  };
}
