import type { WardrobeState } from "@/types/wardrobe";

export interface CloudUser {
  id: string;
  email: string;
  displayName: string;
}

export interface CloudSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: CloudUser;
}

export interface PairingStatus {
  paired: boolean;
  inviteCode: string;
  coupleId: string;
  partnerId: string;
  partnerName: string;
}

export interface CollaborationSpace {
  id: string;
  inviteCode: string;
  paired: boolean;
  partnerId: string;
  partnerName: string;
  title: string;
  updatedAt: string;
}

export interface CollaborationLog {
  id: number;
  space_id: string;
  actor_id: string;
  action: string;
  target_type: string;
  target_id: string;
  target_name: string;
  details: Record<string, unknown>;
  created_at: string;
  actor?: {
    display_name?: string;
  } | null;
}

export interface CloudSnapshot {
  owner_id: string;
  payload: WardrobeState;
  updated_at: string;
}

export type SyncStatus =
  | "local"
  | "idle"
  | "syncing"
  | "synced"
  | "error";
