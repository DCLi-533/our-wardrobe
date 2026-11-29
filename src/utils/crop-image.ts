export type WardrobeCropScale =
  | "1:1"
  | "3:4"
  | "4:3"
  | "4:5"
  | "5:4"
  | "9:16"
  | "16:9";

declare const wx: {
  cropImage?: (options: {
    src: string;
    cropScale: WardrobeCropScale;
    success: (result: { tempFilePath: string }) => void;
    fail: (error: { errMsg?: string }) => void;
  }) => void;
};

async function selectCropScale(): Promise<WardrobeCropScale | null> {
  try {
    const result = await uni.showActionSheet({
      itemList: ["竖版 4:5（推荐）", "竖版 3:4", "正方形 1:1"],
    });
    return (["4:5", "3:4", "1:1"] as WardrobeCropScale[])[result.tapIndex] || null;
  } catch {
    return null;
  }
}

function ensureLocalPath(src: string): Promise<string> {
  if (!/^https?:\/\//i.test(src)) return Promise.resolve(src);
  return new Promise((resolve, reject) => {
    uni.downloadFile({
      url: src,
      success(result) {
        if (result.statusCode >= 200 && result.statusCode < 300) {
          resolve(result.tempFilePath);
          return;
        }
        reject(new Error("原图下载失败，请检查网络后重试"));
      },
      fail() {
        reject(new Error("原图下载失败，请检查网络后重试"));
      },
    });
  });
}

export async function cropWardrobeImage(src: string): Promise<string | null> {
  const cropScale = await selectCropScale();
  if (!cropScale) return null;

  // #ifdef MP-WEIXIN
  if (
    typeof wx === "undefined" ||
    typeof wx.cropImage !== "function" ||
    ("canIUse" in wx && !(wx as any).canIUse("cropImage"))
  ) {
    uni.showToast({
      title: "微信版本较旧，暂不支持裁剪",
      icon: "none",
    });
    return null;
  }
  const localSrc = await ensureLocalPath(src);
  return new Promise((resolve, reject) => {
    wx.cropImage?.({
      src: localSrc,
      cropScale,
      success(result) {
        resolve(result.tempFilePath);
      },
      fail(error) {
        if (String(error.errMsg || "").includes("cancel")) {
          resolve(null);
          return;
        }
        reject(new Error("图片裁剪失败，请重试"));
      },
    });
  });
  // #endif

  // #ifndef MP-WEIXIN
  return null;
  // #endif
}
