import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { CompanionState } from "../../companion";
import type { AppSnapshot, AppSnapshotMeta } from "../../shared/types/appSnapshot";
import type { User } from "@domain/user/types";
import {
  AuthApiError,
  getAuthRuntimeInfo,
  pullRemoteAppSnapshot,
  restoreSession,
  syncRemoteFridgeState,
  type RemoteSyncResult,
  syncRemoteMealState,
  syncRemoteProfileState,
  syncRemoteWaterState,
} from "../../shared/api/auth";
import { getSnapshotMetaFromSnapshot } from "@domain/appSnapshot";
import { createRemoteProfileSaveScope, type RemoteProfileSaveScope } from "@shared/api/authRemote";
import {
  readCachedRemoteMeta,
  captureRemoteStateOwner,
  isCurrentRemoteStateMeta,
  writeCachedRemoteSnapshot,
} from "../../shared/lib/remoteStateCache";
import {
  clearSyncOutbox,
  createEmptySyncOutboxMeta,
  getSyncOutboxMeta,
  type SyncOutboxMeta,
} from "../../shared/lib/syncOutbox";
import { hasRecentAuthSessionHint } from "../../shared/lib/authSessionHint";
import type { CommunityState } from "../community/communitySlice";
import type { FridgeState } from "../fridge/fridgeSlice";
import type { ProfileState } from "../profile/profileSlice";
import type { MealState } from "../meal/mealSlice";
import type { WaterState } from "../water/waterSlice";
import {
  applyRemoteSnapshotToStore,
  applyRemoteSnapshotWithSyncPolicy,
} from "./sessionSnapshot";

const REMOTE_CLOUD_SYNC_MODE = "remote-cloud";
type SyncMode = typeof REMOTE_CLOUD_SYNC_MODE;
type SyncStatus = "syncing" | "synced" | "error";
type SessionRestoreStatus = "idle" | "checking" | "unavailable";
type RestoreRaceResult =
  | { kind: "remote"; data: Awaited<ReturnType<typeof restoreSession>> }
  | { kind: "timeout" };

const STARTUP_SESSION_TIMEOUT_MS = 3_500;
const RETURNING_SESSION_TIMEOUT_MS = 9_000;

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  syncMode: SyncMode;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  cloudMeta: AppSnapshotMeta | null;
  syncOutbox: SyncOutboxMeta;
  syncToast: { id: number; kind: "retry-success" } | null;
  hasSessionHint: boolean;
  sessionRestoreStatus: SessionRestoreStatus;
  activeSyncRequestId: string | null;
  activePullRequestId: string | null;
}

interface AuthRootState {
  auth: AuthState;
  profile: ProfileState;
  meal: MealState;
  water: WaterState;
  fridge: FridgeState;
  community: CommunityState;
  companion: CompanionState;
}

const getQueuedSyncMessage = (pendingChanges: number) =>
  pendingChanges <= 1
    ? "1 unsynced change is waiting for cloud confirmation."
    : `${pendingChanges} unsynced changes are waiting for cloud confirmation.`;

const getSyncStatus = (syncOutbox: SyncOutboxMeta): SyncStatus =>
  syncOutbox.pendingChanges > 0 ? "error" : "synced";

const getSyncError = (syncOutbox: SyncOutboxMeta) =>
  syncOutbox.pendingChanges > 0
    ? sanitizeSyncErrorMessage(syncOutbox.lastError) ??
      getQueuedSyncMessage(syncOutbox.pendingChanges)
    : null;

const SYNC_SAVE_FAILED_MESSAGE =
  "Cloud sync could not save the latest app data.";
const SYNC_CHANGE_FAILED_MESSAGE =
  "Cloud sync could not save the latest change.";
const SYNC_PULL_FAILED_MESSAGE = "Could not pull the latest cloud data.";
const SYNC_INACTIVE_MESSAGE = "Cloud sync is not active for this account.";
const SYNC_CONFLICT_MESSAGE =
  "Cloud data changed on another device. Use the latest cloud version before retrying.";

const sanitizeSyncErrorMessage = (message: string | null | undefined) => {
  if (!message) {
    return null;
  }

  if (/another device/i.test(message)) {
    return SYNC_CONFLICT_MESSAGE;
  }

  if (/latest cloud (?:snapshot|data)|pull/i.test(message)) {
    return SYNC_PULL_FAILED_MESSAGE;
  }

  if (/not enabled|not active/i.test(message)) {
    return SYNC_INACTIVE_MESSAGE;
  }

  return SYNC_SAVE_FAILED_MESSAGE;
};

const getSyncErrorMessage = (result: RemoteSyncResult) =>
  result.code === "STATE_CONFLICT"
    ? SYNC_CONFLICT_MESSAGE
    : sanitizeSyncErrorMessage(result.message) ?? SYNC_SAVE_FAILED_MESSAGE;

const getActionSyncErrorMessage = (message: string | undefined) =>
  sanitizeSyncErrorMessage(message) ?? SYNC_CHANGE_FAILED_MESSAGE;

const sameSnapshotState = (current: AuthRootState, baseline: AuthRootState) =>
  current.profile === baseline.profile && current.meal === baseline.meal && current.water === baseline.water &&
  current.fridge === baseline.fridge && current.community === baseline.community && current.companion === baseline.companion;

const initialState: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  isInitialized: false,
  error: null,
  syncMode: REMOTE_CLOUD_SYNC_MODE,
  syncStatus: "synced",
  lastSyncedAt: null,
  syncError: null,
  cloudMeta: null,
  syncOutbox: createEmptySyncOutboxMeta(),
  syncToast: null,
  hasSessionHint: hasRecentAuthSessionHint(),
  sessionRestoreStatus: "idle",
  activeSyncRequestId: null,
  activePullRequestId: null,
};

export const initializeAuth = createAsyncThunk<
  {
    user: User;
    syncMode: SyncMode;
    syncOutbox: SyncOutboxMeta;
    cloudMeta: AppSnapshotMeta | null;
  },
  void,
  { state: AuthRootState; rejectValue: string | null }
>(
  "auth/initialize",
  async (_, { dispatch, rejectWithValue }) => {
    const applySessionData = (
      data: NonNullable<Awaited<ReturnType<typeof restoreSession>>>
    ) => {
      const syncOutbox = getSyncOutboxMeta();
      const hydrationResult = applyRemoteSnapshotWithSyncPolicy(
        dispatch,
        data.snapshot,
        syncOutbox
      );
      const cloudMeta =
        hydrationResult.cloudMeta ?? readCachedRemoteMeta({ allowStale: true });

      if (data.snapshot) {
        writeCachedRemoteSnapshot(data.snapshot);
      }

      return {
        user: data.user,
        syncMode: getAuthRuntimeInfo().mode,
        syncOutbox: hydrationResult.syncOutbox,
        cloudMeta,
      };
    };

    let startupTimeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;

    try {
      const hasSessionHint = hasRecentAuthSessionHint();
      const startupTimeoutMs = hasSessionHint
        ? RETURNING_SESSION_TIMEOUT_MS
        : STARTUP_SESSION_TIMEOUT_MS;
      const sessionAbortController = new AbortController();
      const sessionPromise = restoreSession({
        signal: sessionAbortController.signal,
        timeoutMs: startupTimeoutMs,
      });
      const timeoutPromise = new Promise<RestoreRaceResult>((resolve) => {
        startupTimeoutId = globalThis.setTimeout(() => {
          sessionAbortController.abort();
          resolve({ kind: "timeout" });
        }, startupTimeoutMs);
      });
      const startupResult = await Promise.race<RestoreRaceResult>([
        sessionPromise.then((data) => ({ kind: "remote", data })),
        timeoutPromise,
      ]);

      if (startupResult.kind === "timeout") {
        return rejectWithValue("REMOTE_API_UNAVAILABLE");
      }

      if (!startupResult.data) {
        return rejectWithValue(null);
      }

      return applySessionData(startupResult.data);
    } catch (error) {
      const errorCode =
        error instanceof AuthApiError
          ? error.code === "INVALID_CREDENTIALS"
            ? "SESSION_EXPIRED"
            : error.code === "REMOTE_API_UNAVAILABLE"
              ? "REMOTE_API_UNAVAILABLE"
              : null
          : null;

      return rejectWithValue(errorCode);
    } finally {
      if (startupTimeoutId !== null) {
        globalThis.clearTimeout(startupTimeoutId);
      }
    }
  },
  {
    condition: (_, { getState }) => {
      const state = getState() as AuthRootState;

      return (
        !state.auth.isLoading &&
        (!state.auth.isInitialized ||
          (state.auth.error === "REMOTE_API_UNAVAILABLE" &&
            state.auth.hasSessionHint))
      );
    },
  }
);

const pushCurrentStateToCloud = async (state: AuthRootState, scope: RemoteProfileSaveScope, assertCurrent: () => void) => {
  let version = readCachedRemoteMeta({ allowStale: true })?.updatedAt;
  let result: RemoteSyncResult = { ok: false };
  for (const save of [
    () => syncRemoteProfileState(state.profile, scope),
    () => syncRemoteMealState(state.meal, scope),
    () => syncRemoteWaterState(state.water, scope),
    () => syncRemoteFridgeState(state.fridge, scope),
  ]) {
    assertCurrent();
    if (readCachedRemoteMeta({ allowStale: true })?.updatedAt !== version) throw new Error(SYNC_SAVE_FAILED_MESSAGE);
    result = await save();
    assertCurrent();
    if (!result.ok) return result;
    if (!result.meta?.updatedAt || readCachedRemoteMeta({ allowStale: true })?.updatedAt !== result.meta.updatedAt ||
      !isCurrentRemoteStateMeta(result.meta)) throw new Error(SYNC_SAVE_FAILED_MESSAGE);
    version = result.meta.updatedAt;
  }
  return result;
};

export const retryCloudSync = createAsyncThunk<
  { syncedAt: string; syncOutbox: SyncOutboxMeta; cloudMeta: AppSnapshotMeta | null },
  void,
  { state: AuthRootState; rejectValue: string }
>("auth/retryCloudSync", async (_, { dispatch, getState, rejectWithValue, signal, requestId }) => {
  const state = getState();
  const ownerId = state.auth.user?.id;
  if (!ownerId) return rejectWithValue(SYNC_INACTIVE_MESSAGE);
  const scope = createRemoteProfileSaveScope(ownerId, signal, () =>
    getState().auth.user?.id === ownerId && getState().auth.isAuthenticated && getState().auth.activeSyncRequestId === requestId);
  const outboxBaseline = JSON.stringify(getSyncOutboxMeta());
  const assertCurrent = () => {
    scope.assertCurrent();
    if (!sameSnapshotState(getState(), state) || JSON.stringify(getSyncOutboxMeta()) !== outboxBaseline) throw new Error(SYNC_SAVE_FAILED_MESSAGE);
  };
  let syncResult: RemoteSyncResult;
  try { syncResult = await pushCurrentStateToCloud(state, scope, assertCurrent); }
  catch { return rejectWithValue(SYNC_SAVE_FAILED_MESSAGE); }

  if (!syncResult.ok) {
    return rejectWithValue(getSyncErrorMessage(syncResult));
  }

  const snapshot = await pullRemoteAppSnapshot({ force: true, scope, cacheResult: false });
  try { assertCurrent(); } catch { return rejectWithValue(SYNC_SAVE_FAILED_MESSAGE); }
  if (!snapshot?.updatedAt || !isCurrentRemoteStateMeta(snapshot) ||
    [snapshot.profile, snapshot.meal, snapshot.water, snapshot.fridge].some((value) => !value || typeof value !== "object" || Array.isArray(value))) {
    return rejectWithValue(SYNC_SAVE_FAILED_MESSAGE);
  }
  applyRemoteSnapshotToStore(dispatch, snapshot);
  scope.assertCurrent();
  writeCachedRemoteSnapshot(snapshot);

  return {
    syncedAt: snapshot.updatedAt,
    syncOutbox: clearSyncOutbox(),
    cloudMeta: getSnapshotMetaFromSnapshot(snapshot),
  };
}, { condition: (_, { getState }) => {
  const state = getState();
  return state.auth.isAuthenticated && state.auth.syncStatus !== "syncing" &&
    !state.auth.activeSyncRequestId && !state.auth.activePullRequestId &&
    state.auth.user?.id === captureRemoteStateOwner().ownerUserId;
} });

type SnapshotPullOptions = {
  discardQueuedChanges?: boolean;
  preserveLocalChanges?: boolean;
  expectedUserId?: string;
  requiredSlices?: Array<"profile" | "meal" | "water" | "fridge">;
};

const hasRequiredSnapshotSlice = (snapshot: AppSnapshot, slice: NonNullable<SnapshotPullOptions["requiredSlices"]>[number]) => {
  const value = slice === "profile" ? snapshot.profile : slice === "meal" ? snapshot.meal : slice === "water" ? snapshot.water : snapshot.fridge;
  return value !== null && typeof value === "object" && !Array.isArray(value);
};

export const pullLatestCloudSnapshot = createAsyncThunk<
  { syncedAt: string; syncOutbox: SyncOutboxMeta; cloudMeta: AppSnapshotMeta | null },
  SnapshotPullOptions | void,
  { state: AuthRootState; rejectValue: string }
>(
  "auth/pullLatestCloudSnapshot",
  async (payload, { dispatch, getState, rejectWithValue, signal, requestId }) => {
    const baseline = getState();
    const protectedRead = payload?.preserveLocalChanges === true;
    const ownerId = payload?.expectedUserId ?? baseline.auth.user?.id;
    const scope = ownerId
      ? createRemoteProfileSaveScope(ownerId, signal, () => getState().auth.user?.id === ownerId &&
        getState().auth.isAuthenticated && getState().auth.activePullRequestId === requestId)
      : undefined;
    if (!scope) return rejectWithValue(SYNC_PULL_FAILED_MESSAGE);
    const outboxBaseline = JSON.stringify(getSyncOutboxMeta());
    const snapshot = await pullRemoteAppSnapshot({ force: true, scope, cacheResult: false });
    try { scope.assertCurrent(); } catch { return rejectWithValue(SYNC_PULL_FAILED_MESSAGE); }
    const latest = getState();
    if (!sameSnapshotState(latest, baseline) || latest.auth.cloudMeta !== baseline.auth.cloudMeta ||
      JSON.stringify(getSyncOutboxMeta()) !== outboxBaseline || (snapshot && !isCurrentRemoteStateMeta(snapshot))) {
      return rejectWithValue(SYNC_PULL_FAILED_MESSAGE);
    }

    if (protectedRead) {
      try { scope?.assertCurrent(); } catch { return rejectWithValue(SYNC_PULL_FAILED_MESSAGE); }
      const current = getState();
      // Reconcile only an unchanged store; a late read must never overwrite a newer write.
      if (!scope || !snapshot || current.auth.syncStatus === "syncing" ||
        current.auth.syncOutbox.pendingChanges > 0 || getSyncOutboxMeta().pendingChanges > 0 ||
        current.profile !== baseline.profile || current.meal !== baseline.meal || current.water !== baseline.water ||
        current.fridge !== baseline.fridge || current.community !== baseline.community || current.companion !== baseline.companion ||
        current.auth.cloudMeta !== baseline.auth.cloudMeta ||
        payload?.requiredSlices?.some((slice) => !hasRequiredSnapshotSlice(snapshot, slice))) {
        return rejectWithValue(SYNC_PULL_FAILED_MESSAGE);
      }
    }

    if (!snapshot?.updatedAt) {
      return rejectWithValue("Could not pull the latest cloud snapshot.");
    }

    applyRemoteSnapshotToStore(dispatch, snapshot);
    writeCachedRemoteSnapshot(snapshot);

    const syncOutbox = payload?.discardQueuedChanges
      ? clearSyncOutbox()
      : getSyncOutboxMeta();

    return {
      syncedAt: snapshot.updatedAt,
      syncOutbox,
      cloudMeta: getSnapshotMetaFromSnapshot(snapshot),
    };
  },
  {
    condition: (payload, { getState }) => {
      const state = getState() as AuthRootState;

      return (
        state.auth.isAuthenticated &&
        state.auth.syncMode === REMOTE_CLOUD_SYNC_MODE &&
        !state.auth.activeSyncRequestId &&
        state.auth.syncStatus !== "syncing" &&
        (!payload?.preserveLocalChanges || (
          !payload.discardQueuedChanges && state.auth.user?.id === payload.expectedUserId &&
          state.auth.syncOutbox.pendingChanges === 0 && getSyncOutboxMeta().pendingChanges === 0
        ))
      );
    },
  }
);

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    clearSavedSessionHint(state) {
      state.activeSyncRequestId = null;
      state.activePullRequestId = null;
      state.user = null;
      state.isAuthenticated = false;
      state.isLoading = false;
      state.isInitialized = true;
      state.error = null;
      state.hasSessionHint = false;
      state.sessionRestoreStatus = "idle";
    },
    setUser(state, action: PayloadAction<User>) {
      if (state.user?.id !== action.payload.id) {
        state.activeSyncRequestId = null;
        state.activePullRequestId = null;
      }
      state.user = action.payload;
      state.isAuthenticated = true;
      state.hasSessionHint = true;
      state.sessionRestoreStatus = "idle";
    },
    setCredentials(
      state,
      action: PayloadAction<{
        user: User;
        syncMode: SyncMode;
        syncOutbox: SyncOutboxMeta;
        cloudMeta?: AppSnapshotMeta | null;
      }>
    ) {
      state.activeSyncRequestId = null;
      state.activePullRequestId = null;
      state.user = action.payload.user;
      state.isAuthenticated = true;
      state.isLoading = false;
      state.isInitialized = true;
      state.error = null;
      state.syncMode = action.payload.syncMode;
      state.syncOutbox = action.payload.syncOutbox;
      state.syncStatus = getSyncStatus(action.payload.syncOutbox);
      state.lastSyncedAt =
        action.payload.syncOutbox.pendingChanges === 0
          ? new Date().toISOString()
          : null;
      state.syncError = getSyncError(action.payload.syncOutbox);
      state.cloudMeta = action.payload.cloudMeta ?? null;
      state.syncToast = null;
      state.hasSessionHint = true;
      state.sessionRestoreStatus = "idle";
    },
    markSyncStarted(state) {
      if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
        return;
      }

      state.syncStatus = "syncing";
      state.syncError = null;
    },
    markSyncSuccess(state, action: PayloadAction<string | undefined>) {
      if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
        return;
      }

      state.syncStatus = "synced";
      state.lastSyncedAt = action.payload ?? new Date().toISOString();
      state.syncError = null;
      state.syncOutbox = createEmptySyncOutboxMeta();
    },
    markSyncError(state, action: PayloadAction<string | undefined>) {
      if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
        return;
      }

      state.syncStatus = "error";
      state.syncError = getActionSyncErrorMessage(action.payload);
    },
    hydrateSyncOutbox(state, action: PayloadAction<SyncOutboxMeta>) {
      state.syncOutbox = action.payload;

      if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
        return;
      }

      if (action.payload.pendingChanges > 0) {
        state.syncStatus = "error";
        state.syncError = getSyncError(action.payload);
        return;
      }

      if (state.syncStatus !== "syncing") {
        state.syncStatus = "synced";
      }

      state.syncError = null;
    },
    setCloudMeta(state, action: PayloadAction<AppSnapshotMeta | null>) {
      state.cloudMeta = action.payload;
    },
    clearSyncToast(state) {
      state.syncToast = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(initializeAuth.pending, (state) => {
        state.activeSyncRequestId = null;
        state.activePullRequestId = null;
        state.isLoading = true;
        state.error = null;
        state.hasSessionHint = hasRecentAuthSessionHint();
        state.sessionRestoreStatus = state.hasSessionHint ? "checking" : "idle";
      })
      .addCase(initializeAuth.fulfilled, (state, action) => {
        state.activeSyncRequestId = null;
        state.activePullRequestId = null;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.isLoading = false;
        state.isInitialized = true;
        state.syncMode = action.payload.syncMode;
        state.syncOutbox = action.payload.syncOutbox;
        state.syncStatus = getSyncStatus(action.payload.syncOutbox);
        state.lastSyncedAt =
          action.payload.syncOutbox.pendingChanges === 0
            ? new Date().toISOString()
            : null;
        state.syncError = getSyncError(action.payload.syncOutbox);
        state.cloudMeta = action.payload.cloudMeta;
        state.syncToast = null;
        state.hasSessionHint = true;
        state.sessionRestoreStatus = "idle";
      })
      .addCase(initializeAuth.rejected, (state, action) => {
        state.activeSyncRequestId = null;
        state.activePullRequestId = null;
        const syncMode = getAuthRuntimeInfo().mode;
        const syncOutbox = getSyncOutboxMeta();

        state.user = null;
        state.isAuthenticated = false;
        state.isLoading = false;
        state.isInitialized = true;
        state.error = action.payload ?? null;
        state.syncMode = syncMode;
        state.syncStatus = getSyncStatus(syncOutbox);
        state.lastSyncedAt = null;
        state.syncError = getSyncError(syncOutbox);
        state.cloudMeta = null;
        state.syncOutbox = syncOutbox;
        state.syncToast = null;
        state.hasSessionHint =
          action.payload === "REMOTE_API_UNAVAILABLE"
            ? state.hasSessionHint || hasRecentAuthSessionHint()
            : false;
        state.sessionRestoreStatus =
          action.payload === "REMOTE_API_UNAVAILABLE" && state.hasSessionHint
            ? "unavailable"
            : "idle";
      })
      .addCase(retryCloudSync.pending, (state, action) => {
        state.activeSyncRequestId = action.meta.requestId;
        if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
          return;
        }

        state.syncStatus = "syncing";
        state.syncError = null;
      })
      .addCase(retryCloudSync.fulfilled, (state, action) => {
        if (state.activeSyncRequestId !== action.meta.requestId) return;
        state.activeSyncRequestId = null;
        if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
          return;
        }

        state.syncStatus = "synced";
        state.lastSyncedAt = action.payload.syncedAt;
        state.syncError = null;
        state.syncOutbox = action.payload.syncOutbox;
        state.cloudMeta = action.payload.cloudMeta;
        state.syncToast = { id: Date.now(), kind: "retry-success" };
      })
      .addCase(retryCloudSync.rejected, (state, action) => {
        if (state.activeSyncRequestId !== action.meta.requestId) return;
        state.activeSyncRequestId = null;
        if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
          return;
        }

        state.syncStatus = "error";
        state.syncError =
          sanitizeSyncErrorMessage(action.payload) ?? SYNC_SAVE_FAILED_MESSAGE;
      })
      .addCase(pullLatestCloudSnapshot.pending, (state, action) => {
        state.activePullRequestId = action.meta.requestId;
        if (action.meta.arg?.preserveLocalChanges) return;
        if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
          return;
        }

        state.syncStatus = "syncing";
        state.syncError = null;
      })
      .addCase(pullLatestCloudSnapshot.fulfilled, (state, action) => {
        if (state.activePullRequestId !== action.meta.requestId) return;
        state.activePullRequestId = null;
        if (action.meta.arg?.preserveLocalChanges && state.user?.id !== action.meta.arg.expectedUserId) return;
        if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
          return;
        }

        state.syncStatus = "synced";
        state.lastSyncedAt = action.payload.syncedAt;
        state.syncError = null;
        state.syncOutbox = action.payload.syncOutbox;
        state.cloudMeta = action.payload.cloudMeta;
      })
      .addCase(pullLatestCloudSnapshot.rejected, (state, action) => {
        if (state.activePullRequestId !== action.meta.requestId) return;
        state.activePullRequestId = null;
        if (action.meta.arg?.preserveLocalChanges) return;
        if (!state.isAuthenticated || state.syncMode !== REMOTE_CLOUD_SYNC_MODE) {
          return;
        }

        state.syncStatus = "error";
        state.syncError =
          sanitizeSyncErrorMessage(action.payload) ?? SYNC_PULL_FAILED_MESSAGE;
      });
  },
});

export const {
  clearSavedSessionHint,
  setUser,
  setCredentials,
  markSyncStarted,
  markSyncSuccess,
  markSyncError,
  hydrateSyncOutbox,
  setCloudMeta,
  clearSyncToast,
} = authSlice.actions;
export const selectAuth = (state: AuthRootState) => state.auth;

export default authSlice.reducer;
