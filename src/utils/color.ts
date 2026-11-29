/**
 * 衣物颜色选项与色块。颜色由用户手动点选，不做自动识别。
 */

export const COLOR_OPTIONS = [
  "黑色",
  "白色",
  "灰色",
  "米色",
  "棕色",
  "红色",
  "粉色",
  "橙色",
  "黄色",
  "绿色",
  "蓝色",
  "紫色",
] as const;

export type ColorName = (typeof COLOR_OPTIONS)[number];

export const COLOR_SWATCHES: Record<string, string> = {
  黑色: "#2b2b2b",
  白色: "#ffffff",
  灰色: "#9a9a9a",
  米色: "#e3d3ae",
  棕色: "#8a5a33",
  红色: "#d64541",
  粉色: "#f2a7bb",
  橙色: "#ee8a3a",
  黄色: "#f2c531",
  绿色: "#5da85f",
  蓝色: "#4a7fc9",
  紫色: "#8a63c9",
};
