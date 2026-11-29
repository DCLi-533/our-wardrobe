import { computed, reactive } from "vue";
import {
  hydrateCloudState,
  prepareStateForCloud,
} from "@/services/cloud-media";
import { restRequest } from "@/services/supabase";
import { sessionStore } from "@/store/session";
import {
  sharedWardrobeStore,
  type SharedChange,
} from "@/store/shared-wardrobe";
import { wardrobeStore } from "@/store/wardrobe";
import type {
  CloudSnapshot,
  CollaborationLog,
  CollaborationSpace,
  PairingStatus,
  SyncStatus,
} from "@/types/cloud";
import type { WardrobeState } from "@/types/wardrobe";

const LAST_SYNC_KEY = "our-wardrobe:last-cloud-sync";
const ACTIVE_SPACE_KEY = "our-wardrobe:active-collaboration";

const emptyPairing = (): PairingStatus => ({
  paired: false,
  inviteCode: "",
  coupleId: "",
  partnerId: "",
  partnerName: "",
});

const state = reactive<{
  status: SyncStatus;
  lastSyncedAt: string;
  error: string;
  pairing: PairingStatus;
  spaces: CollaborationSpace[];
  activeSpaceId: string;
  latestInviteCode: string;
  activityLogs: CollaborationLog[];
  initialized: boolean;
}>({
  status: "local",
  lastSyncedAt: uni.getStorageSync(LAST_SYNC_KEY) || "",
  error: "",
  pairing: emptyPairing(),
  spaces: [],
  activeSpaceId: uni.getStorageSync(ACTIVE_SPACE_KEY) || "",
  latestInviteCode: "",
  activityLogs: [],
  initialized: false,
});

let privateSyncTimer: ReturnType<typeof setTimeout> | null = null;
let sharedSyncTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeWardrobe: (() => void) | null = null;
let unsubscribeShared: (() => void) | null = null;

function setError(error: unknown) {
  state.status = "error";
  state.error = error instanceof Error ? error.message : "同步失败";
}

async function tokenAndUser() {
  const token = await sessionStore.accessToken();
  const user = sessionStore.state.session?.user;
  if (!token || !user) throw new Error("请先登录");
  return { token, user };
}

function refreshPairingCompatibility() {
  const paired = state.spaces.find((item) => item.paired);
  const pending = state.spaces.find((item) => !item.paired);
  state.pairing = paired
    ? {
        paired: true,
        inviteCode: state.latestInviteCode || pending?.inviteCode || "",
        coupleId: paired.id,
        partnerId: paired.partnerId,
        partnerName: paired.partnerName,
      }
    : {
        ...emptyPairing(),
        inviteCode: state.latestInviteCode || pending?.inviteCode || "",
        coupleId: pending?.id || "",
      };
}

async function fetchSpaces() {
  const { token } = await tokenAndUser();
  const result = await restRequest<CollaborationSpace[]>(
    "/rpc/list_collaboration_spaces",
    {
      method: "POST",
      body: {},
      accessToken: token,
    },
  );
  state.spaces = Array.isArray(result) ? result : [];
  refreshPairingCompatibility();

  const activeStillExists = state.spaces.some(
    (item) => item.id === state.activeSpaceId && item.paired,
  );
  if (!activeStillExists) {
    state.activeSpaceId =
      state.spaces.find((item) => item.paired)?.id || "";
  }
  if (state.activeSpaceId) {
    uni.setStorageSync(ACTIVE_SPACE_KEY, state.activeSpaceId);
  } else {
    uni.removeStorageSync(ACTIVE_SPACE_KEY);
  }
  return state.spaces;
}

async function fetchPairing() {
  await fetchSpaces();
  return state.pairing;
}

async function createInvite() {
  const { token } = await tokenAndUser();
  const result = await restRequest<{
    spaceId: string;
    inviteCode: string;
  }>("/rpc/create_collaboration_invite", {
    method: "POST",
    body: {},
    accessToken: token,
  });
  state.latestInviteCode = result?.inviteCode || "";
  await fetchSpaces();
  return state.latestInviteCode;
}

async function joinInvite(inviteCode: string) {
  const { token } = await tokenAndUser();
  const result = await restRequest<{ paired: boolean; spaceId: string }>(
    "/rpc/join_collaboration_invite",
    {
      method: "POST",
      body: { p_invite_code: inviteCode.trim().toUpperCase() },
      accessToken: token,
    },
  );
  await fetchSpaces();
  if (result?.spaceId) {
    await selectSpace(result.spaceId);
  }
  return state.pairing;
}

async function pullOwn() {
  const { token, user } = await tokenAndUser();
  const rows = await restRequest<Array<Pick<CloudSnapshot, "payload" | "updated_at">>>(
    `/private_snapshots?owner_id=eq.${encodeURIComponent(
      user.id,
    )}&select=payload,updated_at&limit=1`,
    { accessToken: token },
  );
  if (!rows.length) {
    await pushNow();
    return false;
  }
  const hydrated = await hydrateCloudState(rows[0].payload, token);
  wardrobeStore.replaceState(hydrated, false);
  state.lastSyncedAt = rows[0].updated_at;
  uni.setStorageSync(LAST_SYNC_KEY, state.lastSyncedAt);
  return true;
}

async function fetchLogs(spaceId = state.activeSpaceId) {
  if (!spaceId) {
    state.activityLogs = [];
    return [];
  }
  const { token } = await tokenAndUser();
  const logs = await restRequest<CollaborationLog[]>(
    `/collaboration_logs?space_id=eq.${encodeURIComponent(
      spaceId,
    )}&select=*&order=created_at.desc&limit=80`,
    { accessToken: token },
  );
  if (spaceId === state.activeSpaceId) state.activityLogs = logs || [];
  return logs || [];
}

async function pullShared(spaceId = state.activeSpaceId) {
  if (!spaceId) {
    sharedWardrobeStore.reset();
    state.activityLogs = [];
    return null;
  }
  const { token } = await tokenAndUser();
  const rows = await restRequest<
    Array<{ payload: WardrobeState; updated_at: string }>
  >(
    `/collaboration_snapshots?space_id=eq.${encodeURIComponent(
      spaceId,
    )}&select=payload,updated_at&limit=1`,
    { accessToken: token },
  );
  if (spaceId !== state.activeSpaceId) return null;
  const payload = rows[0]?.payload
    ? await hydrateCloudState(rows[0].payload, token)
    : { wardrobes: [], categories: [], garments: [], wearPlans: [] };
  sharedWardrobeStore.setActiveSpace(spaceId, payload);
  const addedStructure = sharedWardrobeStore.ensureStructure(
    wardrobeStore.exportState(),
  );
  await fetchLogs(spaceId);
  if (addedStructure) await pushShared();
  return sharedWardrobeStore.exportState();
}

async function selectSpace(spaceId: string) {
  const target = state.spaces.find((item) => item.id === spaceId && item.paired);
  if (!target) throw new Error("没有找到这个共享衣柜");
  if (
    sharedSyncTimer &&
    state.activeSpaceId &&
    state.activeSpaceId !== target.id
  ) {
    clearTimeout(sharedSyncTimer);
    sharedSyncTimer = null;
    await pushShared();
  }
  state.activeSpaceId = target.id;
  uni.setStorageSync(ACTIVE_SPACE_KEY, target.id);
  sharedWardrobeStore.setActiveSpace(target.id);
  await pullShared(target.id);
  return target;
}

async function writeActivity(change: SharedChange, spaceId = state.activeSpaceId) {
  if (!spaceId || !sessionStore.authenticated.value) return;
  try {
    const { token, user } = await tokenAndUser();
    await restRequest("/collaboration_logs", {
      method: "POST",
      body: {
        space_id: spaceId,
        actor_id: user.id,
        action: change.action,
        target_type: change.targetType,
        target_id: change.targetId,
        target_name: change.targetName,
        details: change.details || {},
      },
      accessToken: token,
      headers: { Prefer: "return=minimal" },
    });
    await fetchLogs(spaceId);
  } catch (error) {
    console.warn("共享日志写入失败", error);
  }
}

async function pushShared() {
  if (!sessionStore.authenticated.value || !state.activeSpaceId) return;
  state.status = "syncing";
  try {
    const { token, user } = await tokenAndUser();
    const payload = await prepareStateForCloud(
      sharedWardrobeStore.exportState(),
      token,
      user.id,
    );
    await restRequest("/collaboration_snapshots?on_conflict=space_id", {
      method: "POST",
      body: {
        space_id: state.activeSpaceId,
        payload,
        updated_by: user.id,
      },
      accessToken: token,
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
    });
    state.status = "synced";
  } catch (error) {
    setError(error);
    throw error;
  }
}

function queueSharedSync(change: SharedChange) {
  if (!sessionStore.authenticated.value || !state.activeSpaceId) return;
  void writeActivity(change);
  if (sharedSyncTimer) clearTimeout(sharedSyncTimer);
  sharedSyncTimer = setTimeout(() => {
    pushShared().catch((error) =>
      console.warn("共享衣柜自动同步失败", error),
    );
  }, 900);
}

async function sharePersonalGarments(spaceId: string, garmentIds: string[]) {
  const { user } = await tokenAndUser();
  if (!state.spaces.some((item) => item.id === spaceId && item.paired)) {
    throw new Error("这个共享成员已失效，请刷新后重试");
  }
  const uniqueGarmentIds = Array.from(new Set(garmentIds));
  if (state.activeSpaceId !== spaceId) await selectSpace(spaceId);
  const count = sharedWardrobeStore.importPersonalGarments(
    wardrobeStore.exportState(),
    uniqueGarmentIds,
    user.id,
  );
  wardrobeStore.setGarmentsSharedToSpace(uniqueGarmentIds, spaceId, true);
  if (count) await pushShared();
  return count;
}

async function unsharePersonalGarments(spaceId: string, garmentIds: string[]) {
  const { user } = await tokenAndUser();
  if (!state.spaces.some((item) => item.id === spaceId && item.paired)) {
    throw new Error("这个共享成员已失效，请刷新后重试");
  }
  const uniqueGarmentIds = Array.from(new Set(garmentIds));
  if (state.activeSpaceId !== spaceId) await selectSpace(spaceId);
  const count = sharedWardrobeStore.removeImportedGarments(
    user.id,
    uniqueGarmentIds,
  );
  wardrobeStore.setGarmentsSharedToSpace(uniqueGarmentIds, spaceId, false);
  if (count) await pushShared();
  return count;
}

async function pushNow() {
  if (!sessionStore.authenticated.value) {
    state.status = "local";
    return;
  }
  state.status = "syncing";
  state.error = "";
  try {
    const { token, user } = await tokenAndUser();
    const payload = await prepareStateForCloud(
      wardrobeStore.exportState(),
      token,
      user.id,
    );
    await restRequest("/private_snapshots?on_conflict=owner_id", {
      method: "POST",
      body: { owner_id: user.id, payload },
      accessToken: token,
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
    });
    state.lastSyncedAt = new Date().toISOString();
    uni.setStorageSync(LAST_SYNC_KEY, state.lastSyncedAt);
    state.status = "synced";
  } catch (error) {
    setError(error);
    throw error;
  }
}

function queueSync() {
  if (!sessionStore.authenticated.value) {
    state.status = "local";
    return;
  }
  state.status = "idle";
  if (privateSyncTimer) clearTimeout(privateSyncTimer);
  privateSyncTimer = setTimeout(() => {
    pushNow().catch((error) => console.warn("衣柜自动同步失败", error));
  }, 1200);
}

async function afterSignIn() {
  state.status = "idle";
  state.error = "";
  try {
    await pullOwn();
    await fetchSpaces();
    if (state.activeSpaceId) await pullShared();
  } catch (error) {
    setError(error);
    throw error;
  }
}

async function initialize() {
  if (state.initialized) return;
  state.initialized = true;
  if (!unsubscribeWardrobe) {
    unsubscribeWardrobe = wardrobeStore.onChange(queueSync);
  }
  if (!unsubscribeShared) {
    unsubscribeShared = sharedWardrobeStore.onChange(queueSharedSync);
  }
  await sessionStore.initialize();
  if (sessionStore.authenticated.value) {
    await afterSignIn().catch((error) =>
      console.warn("衣柜云同步初始化失败", error),
    );
  }
}

function reset() {
  state.status = "local";
  state.error = "";
  state.pairing = emptyPairing();
  state.spaces = [];
  state.activeSpaceId = "";
  state.latestInviteCode = "";
  state.activityLogs = [];
  sharedWardrobeStore.reset();
  uni.removeStorageSync(ACTIVE_SPACE_KEY);
}

export const syncStore = {
  state,
  paired: computed(() => state.spaces.some((item) => item.paired)),
  pairedSpaces: computed(() => state.spaces.filter((item) => item.paired)),
  activeSpace: computed(() =>
    state.spaces.find((item) => item.id === state.activeSpaceId),
  ),
  initialize,
  afterSignIn,
  createInvite,
  joinInvite,
  fetchPairing,
  fetchSpaces,
  pullOwn,
  pullPartner: pullShared,
  pullShared,
  pushShared,
  selectSpace,
  fetchLogs,
  sharePersonalGarments,
  unsharePersonalGarments,
  pushNow,
  queueSync,
  reset,
};
