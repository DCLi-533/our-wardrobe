export type IconType = "emoji" | "image";

export interface GarmentPhotoVersion {
  id: string;
  kind: "original" | "cropped";
  url: string;
  createdAt: string;
  aiGenerated: false;
}

export interface GarmentPhotoAsset {
  id: string;
  originalUrl: string;
  currentUrl: string;
  versions: GarmentPhotoVersion[];
}

export interface WardrobeSpace {
  id: string;
  name: string;
  iconType: IconType;
  iconValue: string;
  order: number;
}

export interface WardrobeSubcategory {
  id: string;
  name: string;
  iconType: IconType;
  iconValue: string;
  order: number;
}

export interface WardrobeCategory {
  id: string;
  name: string;
  iconType: IconType;
  iconValue: string;
  order: number;
  isPrivate: boolean;
  subcategories: WardrobeSubcategory[];
}

export type GarmentStatus = "active" | "archived";

export interface OutfitReference {
  id: string;
  title: string;
  image: string;
  liked: boolean;
  createdAt: string;
}

export interface WearPhoto {
  id: string;
  photo: string;
  wornOn: string;
  note: string;
  shared: boolean;
  createdAt: string;
}

export interface WearPlan {
  id: string;
  title: string;
  plannedOn: string;
  note: string;
  garmentIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Garment {
  id: string;
  name: string;
  wardrobeId: string;
  photos: string[];
  photoAssets?: GarmentPhotoAsset[];
  categoryId: string;
  subcategoryId: string;
  tags: string[];
  color?: string;
  brand: string;
  price: number;
  purchaseDate: string;
  size: string;
  note: string;
  order: number;
  starred: boolean;
  shared: boolean;
  sharedSpaceIds?: string[];
  originOwnerId?: string;
  originGarmentId?: string;
  status: GarmentStatus;
  references: OutfitReference[];
  wearPhotos: WearPhoto[];
  createdAt: string;
}

export interface WardrobeState {
  wardrobes: WardrobeSpace[];
  categories: WardrobeCategory[];
  garments: Garment[];
  wearPlans: WearPlan[];
}

export interface NewGarmentInput {
  name: string;
  wardrobeId: string;
  photos: string[];
  photoAssets?: GarmentPhotoAsset[];
  categoryId: string;
  subcategoryId: string;
  tags: string[];
  color?: string;
  brand?: string;
  price: number;
  purchaseDate: string;
  size?: string;
  note?: string;
  starred?: boolean;
  shared: boolean;
  sharedSpaceIds?: string[];
}

export type UpdateGarmentInput = NewGarmentInput;
