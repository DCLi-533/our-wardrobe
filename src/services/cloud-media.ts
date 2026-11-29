import {
  SUPABASE_KEY,
  SUPABASE_URL,
  SupabaseError,
  restRequest,
  supabaseRequest,
} from "@/services/supabase";
import type { WardrobeState } from "@/types/wardrobe";

const STORAGE_PREFIX = "wardrobe-storage://";
const BUCKET = "wardrobe-media";

interface SignedUrlResponse {
  signedURL?: string;
  signedUrl?: string;
}

interface MediaRecord {
  owner_id: string;
  object_path: string;
  shared: boolean;
}

function cloneState(state: WardrobeState) {
  return JSON.parse(JSON.stringify(state)) as WardrobeState;
}

function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function extension(value: string) {
  const match = value.split(/[?#]/)[0].match(/\.([a-zA-Z0-9]{2,5})$/);
  const ext = match?.[1]?.toLowerCase();
  return ext && ["jpg", "jpeg", "png", "webp"].includes(ext) ? ext : "jpg";
}

function storagePath(value: string) {
  if (value.startsWith(STORAGE_PREFIX)) {
    return value.slice(STORAGE_PREFIX.length);
  }
  const marker = `/object/sign/${BUCKET}/`;
  const index = value.indexOf(marker);
  if (index < 0) return "";
  return decodeURIComponent(
    value
      .slice(index + marker.length)
      .split("?")[0]
      .split("/")
      .map(decodeURIComponent)
      .join("/"),
  );
}

function isUploadableLocal(value: string) {
  return Boolean(
    value &&
      !value.startsWith("http://") &&
      !value.startsWith("https://") &&
      !value.startsWith("data:") &&
      !value.startsWith(STORAGE_PREFIX),
  );
}

function uploadFile(
  filePath: string,
  objectPath: string,
  accessToken: string,
) {
  return new Promise<void>((resolve, reject) => {
    uni.uploadFile({
      url: `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodePath(
        objectPath,
      )}`,
      filePath,
      name: "file",
      header: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${accessToken}`,
        "x-upsert": "true",
      },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve();
          return;
        }
        let details: unknown = response.data;
        try {
          details = JSON.parse(response.data);
        } catch {
          // 保留原始错误文本。
        }
        reject(
          new SupabaseError("图片上传失败", response.statusCode, details),
        );
      },
      fail(error) {
        reject(new SupabaseError(error.errMsg || "图片上传失败", 0, error));
      },
    });
  });
}

async function signedUrl(objectPath: string, accessToken: string) {
  const result = await supabaseRequest<SignedUrlResponse>(
    `/storage/v1/object/sign/${BUCKET}/${encodePath(objectPath)}`,
    {
      method: "POST",
      body: { expiresIn: 60 * 60 * 24 },
      accessToken,
    },
  );
  const relative = result.signedURL || result.signedUrl || "";
  if (!relative) throw new Error("云端图片地址生成失败");
  return relative.startsWith("http")
    ? relative
    : `${SUPABASE_URL}/storage/v1${relative}`;
}

export async function prepareStateForCloud(
  source: WardrobeState,
  accessToken: string,
  ownerId: string,
) {
  const state = cloneState(source);
  const sourceMap = new Map<string, string>();
  const media = new Map<string, MediaRecord>();
  const sharedWardrobeIds = new Set(
    state.garments.filter((item) => item.shared).map((item) => item.wardrobeId),
  );
  const sharedCategoryIds = new Set(
    state.garments.filter((item) => item.shared).map((item) => item.categoryId),
  );

  async function stage(
    value: string,
    relativePath: string,
    shared: boolean,
  ) {
    if (!value) return value;
    const existingPath = storagePath(value) || storagePath(sourceMap.get(value) || "");
    let objectPath = existingPath;

    if (!objectPath && isUploadableLocal(value)) {
      objectPath = `${ownerId}/${relativePath}.${extension(value)}`;
      await uploadFile(value, objectPath, accessToken);
    }
    if (!objectPath) return value;

    sourceMap.set(value, `${STORAGE_PREFIX}${objectPath}`);
    // 协作衣柜中可能包含另一位成员上传的图片。只能更新自己目录下
    // 的媒体元数据，否则会触碰对方的所有权记录并被 RLS 正确拒绝。
    if (objectPath.split("/")[0] === ownerId) {
      const existing = media.get(objectPath);
      media.set(objectPath, {
        owner_id: ownerId,
        object_path: objectPath,
        shared: Boolean(shared || existing?.shared),
      });
    }
    return `${STORAGE_PREFIX}${objectPath}`;
  }

  for (const wardrobe of state.wardrobes) {
    if (wardrobe.iconType === "image") {
      wardrobe.iconValue = await stage(
        wardrobe.iconValue,
        `wardrobes/${wardrobe.id}`,
        sharedWardrobeIds.has(wardrobe.id),
      );
    }
  }

  for (const category of state.categories) {
    const categoryShared =
      !category.isPrivate && sharedCategoryIds.has(category.id);
    if (category.iconType === "image") {
      category.iconValue = await stage(
        category.iconValue,
        `categories/${category.id}`,
        categoryShared,
      );
    }
    for (const subcategory of category.subcategories) {
      if (subcategory.iconType === "image") {
        subcategory.iconValue = await stage(
          subcategory.iconValue,
          `subcategories/${subcategory.id}`,
          categoryShared,
        );
      }
    }
  }

  for (const garment of state.garments) {
    for (let index = 0; index < garment.photos.length; index += 1) {
      const assetId = garment.photoAssets?.[index]?.id || `photo-${index}`;
      garment.photos[index] = await stage(
        garment.photos[index],
        `garments/${garment.id}/photos/${assetId}`,
        garment.shared,
      );
    }
    for (const asset of garment.photoAssets || []) {
      asset.originalUrl =
        sourceMap.get(asset.originalUrl) ||
        (await stage(
          asset.originalUrl,
          `garments/${garment.id}/photos/${asset.id}-original`,
          garment.shared,
        ));
      asset.currentUrl =
        sourceMap.get(asset.currentUrl) ||
        (await stage(
          asset.currentUrl,
          `garments/${garment.id}/photos/${asset.id}-current`,
          garment.shared,
        ));
      for (const version of asset.versions) {
        version.url =
          sourceMap.get(version.url) ||
          (await stage(
            version.url,
            `garments/${garment.id}/photos/${version.id}`,
            garment.shared,
          ));
      }
    }
    for (const reference of garment.references) {
      reference.image = await stage(
        reference.image,
        `garments/${garment.id}/references/${reference.id}`,
        garment.shared,
      );
    }
    for (const wearPhoto of garment.wearPhotos) {
      wearPhoto.photo = await stage(
        wearPhoto.photo,
        `garments/${garment.id}/wear/${wearPhoto.id}`,
        garment.shared && wearPhoto.shared,
      );
    }
  }

  if (media.size) {
    await restRequest("/media_files?on_conflict=object_path", {
      method: "POST",
      body: Array.from(media.values()),
      accessToken,
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
    });
  }
  return state;
}

export async function hydrateCloudState(
  source: WardrobeState,
  accessToken: string,
) {
  const state = cloneState(source);
  const signed = new Map<string, string>();

  async function hydrate(value: string) {
    const objectPath = storagePath(value);
    if (!objectPath) return value;
    if (!signed.has(objectPath)) {
      signed.set(objectPath, await signedUrl(objectPath, accessToken));
    }
    return signed.get(objectPath) || value;
  }

  for (const wardrobe of state.wardrobes) {
    if (wardrobe.iconType === "image") {
      wardrobe.iconValue = await hydrate(wardrobe.iconValue);
    }
  }
  for (const category of state.categories) {
    if (category.iconType === "image") {
      category.iconValue = await hydrate(category.iconValue);
    }
    for (const subcategory of category.subcategories) {
      if (subcategory.iconType === "image") {
        subcategory.iconValue = await hydrate(subcategory.iconValue);
      }
    }
  }
  for (const garment of state.garments) {
    garment.photos = await Promise.all(garment.photos.map(hydrate));
    for (const asset of garment.photoAssets || []) {
      asset.originalUrl = await hydrate(asset.originalUrl);
      asset.currentUrl = await hydrate(asset.currentUrl);
      for (const version of asset.versions) {
        version.url = await hydrate(version.url);
      }
    }
    for (const reference of garment.references) {
      reference.image = await hydrate(reference.image);
    }
    for (const wearPhoto of garment.wearPhotos) {
      wearPhoto.photo = await hydrate(wearPhoto.photo);
    }
  }
  return state;
}
