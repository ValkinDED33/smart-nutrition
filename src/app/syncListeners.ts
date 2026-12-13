import { createListenerMiddleware, isAnyOf } from "@reduxjs/toolkit";
import {
  createRemoteMealEntries,
  createRemoteMealTemplate,
  deleteRemoteMealEntry,
  deleteRemoteMealProduct,
  deleteRemoteMealTemplate,
  isCloudSyncActive,
  syncRemoteFridgeState,
  type RemoteSyncResult,
  saveRemoteMealProduct,
  syncRemoteMealState,
  syncRemoteProfileState,
  syncRemoteWaterState,
} from "../shared/api/auth";
import { resolveCloudSyncFailureMessage } from "../shared/lib/cloudSyncErrors";
import type { AppSnapshotMeta } from "../shared/types/appSnapshot";
import {
  hydrateSyncOutbox,
  setCloudMeta,
  markSyncError,
  markSyncStarted,
  markSyncSuccess,
} from "../features/auth/authSlice";
import {
  removeFridgeItem,
  updateFridgeItemQuantity,
  upsertFridgeItem,
} from "../features/fridge/fridgeSlice";
import {
  addMealEntries,
  addProduct,
  applyMealTemplate,
  clearMeal,
  deleteMealTemplate,
  removeProduct,
  rememberRecentProduct,
  removeSavedProduct,
  saveMealTemplate,
  saveProduct,
  updateMealEntry,
  replaceMealState,
  type MealState,
} from "../features/meal/mealSlice";
import {
  applyProfileTargets,
  activatePremiumPlan,
  addProgressPhoto,
  cancelPremiumSubscription,
  setAdaptiveCalories,
  setDailyCalories,
  setGoal,
  setMaintenanceCalories,
  recordMeasurementCheckIn,
  removeProgressPhoto,
  setAssistantCustomization,
  setProfileLanguage,
  updateNotificationPreferences,
  updatePersonalDetails,
  updateWomenHealth,
  updateWeight,
  startPremiumTrial,
  type ProfileState,
} from "../features/profile/profileSlice";
import {
  incrementWater,
  resetWaterTracker,
  setWaterConsumed,
  setWaterGlassSize,
  setWaterReminders,
  setWaterTarget,
  syncWaterTargetFromWeight,
  type WaterState,
} from "../features/water/waterSlice";
import { getSyncOutboxMeta, enqueueSyncOutbox } from "../shared/lib/syncOutbox";
import type { CompanionState } from "../companion";
import {
  calculateAdaptiveCalorieTarget,
  calculateAverageDailyCalories,
} from "@domain/profile/adaptiveGoal";
import { captureRemoteStateOwner, isCurrentRemoteStateMeta } from "../shared/lib/remoteStateCache";
import { createRemoteProfileSaveScope, type RemoteProfileSaveScope } from "../shared/api/authRemote";
import { hydrateCanonicalCompanion } from "../features/companion/companionCloudSync";

type SyncState = {
  auth: {
    cloudMeta: AppSnapshotMeta | null;
    user: { id: string } | null;
    isAuthenticated: boolean;
    activeSyncRequestId?: string | null;
  };
  profile: ProfileState;
  meal: MealState;
  water: WaterState;
  fridge: unknown;
  community: unknown;
  companion: CompanionState;
};

const getStateSnapshot = (state: unknown) => state as SyncState;

type RemoteSyncListenerApi = Parameters<
  typeof remoteSyncListenerMiddleware.startListening
>[0]["effect"] extends (
  action: infer _Action,
  api: infer Api
) => unknown
  ? Api
  : never;

type CloudSyncTask = (state: SyncState, scope: RemoteProfileSaveScope) => Promise<RemoteSyncResult>;

const syncWholeMealState = (state: SyncState, scope: RemoteProfileSaveScope) => {
  return syncRemoteMealState(state.meal, scope);
};

const maybeApplyAutomaticAdaptiveTarget = (
  listenerApi: RemoteSyncListenerApi
) => {
  const state = getStateSnapshot(listenerApi.getState());

  if (state.profile.adaptiveMode !== "automatic" || state.profile.maintenanceCalories <= 0) {
    return;
  }

  const averageIntake = calculateAverageDailyCalories(state.meal.items);
  const firstWeight = state.profile.weightHistory[0]?.weight ?? 0;
  const lastWeight = state.profile.weightHistory.at(-1)?.weight ?? 0;
  const suggestedCalories = calculateAdaptiveCalorieTarget({
    maintenanceCalories: state.profile.maintenanceCalories,
    goal: state.profile.goal,
    averageIntake,
    weightChange: lastWeight - firstWeight,
  });
  const currentTarget = state.profile.adaptiveCalories ?? state.profile.dailyCalories;

  if (Math.abs(suggestedCalories - currentTarget) >= 25) {
    listenerApi.dispatch(setAdaptiveCalories(suggestedCalories));
  }
};

export const remoteSyncListenerMiddleware = createListenerMiddleware<SyncState>();
let listenersRegistered = false;

const SYNC_ERROR_MESSAGE = "Cloud sync could not save the latest change.";
const WATER_SYNC_DEBOUNCE_MS = 250;
let cloudSyncQueue: Promise<void> = Promise.resolve();
let pendingSyncs = 0;
let pendingMealSyncs = 0;

const getRemoteSyncErrorMessage = (result: RemoteSyncResult) =>
  resolveCloudSyncFailureMessage({
    code: result.code,
    message: result.message,
    conflictMessage:
      "Cloud data changed on another device. Use the latest cloud version before retrying.",
    fallbackMessage: SYNC_ERROR_MESSAGE,
  });

const runCloudSync = async (
  listenerApi: RemoteSyncListenerApi,
  task: CloudSyncTask,
  expectsMeal = false
) => {
  const ownerId = captureRemoteStateOwner().ownerUserId;
  if (!ownerId) return;
  const scope = createRemoteProfileSaveScope(ownerId, undefined, () => {
    const state = getStateSnapshot(listenerApi.getState());
    return state.auth.isAuthenticated && state.auth.user?.id === ownerId;
  });
  const execute = async () => {
    try { scope.assertCurrent(); } catch { return; }
    if (!isCloudSyncActive()) return;
    if (getStateSnapshot(listenerApi.getState()).auth.activeSyncRequestId) {
      const outbox = enqueueSyncOutbox(SYNC_ERROR_MESSAGE);
      listenerApi.dispatch(hydrateSyncOutbox(outbox));
      listenerApi.dispatch(markSyncError(SYNC_ERROR_MESSAGE));
      return;
    }
    listenerApi.dispatch(markSyncStarted());

    try {
      const stateBeforeSync = getStateSnapshot(listenerApi.getState());
      const result = await task(stateBeforeSync, scope);
      scope.assertCurrent();

      if (result.ok) {
        if (!isCurrentRemoteStateMeta(result.meta) || (expectsMeal && !result.meal)) throw new Error(SYNC_ERROR_MESSAGE);
        const stateAfterSync = getStateSnapshot(listenerApi.getState());
        const unchanged = stateAfterSync.profile === stateBeforeSync.profile && stateAfterSync.meal === stateBeforeSync.meal &&
          stateAfterSync.water === stateBeforeSync.water && stateAfterSync.fridge === stateBeforeSync.fridge &&
          stateAfterSync.community === stateBeforeSync.community && stateAfterSync.companion === stateBeforeSync.companion;
        if (expectsMeal && pendingMealSyncs === 1 && stateAfterSync.meal === stateBeforeSync.meal) {
          hydrateCanonicalCompanion(listenerApi.dispatch, result.companion);
          listenerApi.dispatch(replaceMealState(result.meal));
        }
        scope.assertCurrent();
        const outbox = !unchanged && pendingSyncs === 1
          ? enqueueSyncOutbox(SYNC_ERROR_MESSAGE) : getSyncOutboxMeta();
        listenerApi.dispatch(hydrateSyncOutbox(outbox));
        listenerApi.dispatch(setCloudMeta(result.meta ?? null));
        if (outbox.pendingChanges === 0 && unchanged && pendingSyncs === 1) listenerApi.dispatch(markSyncSuccess(result.meta?.updatedAt ?? undefined));
        return;
      }

      const nextOutbox = enqueueSyncOutbox(getRemoteSyncErrorMessage(result));
      listenerApi.dispatch(hydrateSyncOutbox(nextOutbox));
      listenerApi.dispatch(markSyncError(nextOutbox.lastError ?? getRemoteSyncErrorMessage(result)));
    } catch (error) {
      void error;
      try { scope.assertCurrent(); } catch { return; }
      const nextOutbox = enqueueSyncOutbox(SYNC_ERROR_MESSAGE);
      listenerApi.dispatch(hydrateSyncOutbox(nextOutbox));
      listenerApi.dispatch(markSyncError(nextOutbox.lastError ?? SYNC_ERROR_MESSAGE));
    }
  };

  pendingSyncs += 1;
  if (expectsMeal) pendingMealSyncs += 1;
  const queuedSync = cloudSyncQueue.catch(() => undefined).then(async () => {
    try { await execute(); } finally {
      pendingSyncs -= 1;
      if (expectsMeal) pendingMealSyncs -= 1;
    }
  });
  cloudSyncQueue = queuedSync.catch(() => undefined);
  await queuedSync;
};

export const registerRemoteSyncListeners = () => {
  if (listenersRegistered) {
    return;
  }

  listenersRegistered = true;

  remoteSyncListenerMiddleware.startListening({
    matcher: isAnyOf(
      setDailyCalories,
      setMaintenanceCalories,
      setGoal,
      updateWeight,
      recordMeasurementCheckIn,
      addProgressPhoto,
      removeProgressPhoto,
      applyProfileTargets,
      setAssistantCustomization,
      updatePersonalDetails,
      updateWomenHealth,
      setProfileLanguage,
      updateNotificationPreferences,
      startPremiumTrial,
      activatePremiumPlan,
      cancelPremiumSubscription
    ),
    effect: async (_, listenerApi) => {
      maybeApplyAutomaticAdaptiveTarget(listenerApi);

      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (state, scope) => syncRemoteProfileState(state.profile, scope));
    },
  });

  remoteSyncListenerMiddleware.startListening({
    matcher: isAnyOf(
      setWaterTarget,
      syncWaterTargetFromWeight,
      setWaterGlassSize,
      setWaterReminders,
      setWaterConsumed,
      incrementWater,
      resetWaterTracker
    ),
    effect: async (_, listenerApi) => {
      const owner = captureRemoteStateOwner();
      listenerApi.cancelActiveListeners();
      await listenerApi.delay(WATER_SYNC_DEBOUNCE_MS);

      if (!isCloudSyncActive() || !owner.isCurrent()) {
        return;
      }

      await runCloudSync(listenerApi, (state, scope) => syncRemoteWaterState(state.water, scope));
    },
  });

  remoteSyncListenerMiddleware.startListening({
    matcher: isAnyOf(upsertFridgeItem, updateFridgeItemQuantity, removeFridgeItem),
    effect: async (_, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (state, scope) => syncRemoteFridgeState(state.fridge, scope));
    },
  });

  remoteSyncListenerMiddleware.startListening({
    matcher: isAnyOf(
      addProduct,
      addMealEntries,
      removeProduct,
      updateMealEntry,
      applyMealTemplate,
      clearMeal
    ),
    effect: async (_, listenerApi) => {
      maybeApplyAutomaticAdaptiveTarget(listenerApi);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: setAdaptiveCalories,
    effect: async (_, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (state, scope) => syncRemoteProfileState(state.profile, scope));
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: addProduct,
    effect: async (_, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      const entry = getStateSnapshot(listenerApi.getState()).meal.items[0];
      await runCloudSync(listenerApi, (_state, scope) => {
        if (!entry) throw new Error(SYNC_ERROR_MESSAGE);
        return createRemoteMealEntries([entry], scope);
      }, true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: addMealEntries,
    effect: async (action, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (_state, scope) => createRemoteMealEntries(action.payload, scope), true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: removeProduct,
    effect: async (action, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (_state, scope) => deleteRemoteMealEntry(action.payload, scope), true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: saveMealTemplate,
    effect: async (_, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      const template = getStateSnapshot(listenerApi.getState()).meal.templates[0];
      await runCloudSync(listenerApi, (_state, scope) => {
        if (!template) throw new Error(SYNC_ERROR_MESSAGE);
        return createRemoteMealTemplate(template, scope);
      }, true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: deleteMealTemplate,
    effect: async (action, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (_state, scope) => deleteRemoteMealTemplate(action.payload, scope), true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    matcher: isAnyOf(applyMealTemplate, clearMeal, updateMealEntry),
    effect: async (_, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, syncWholeMealState, true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: saveProduct,
    effect: async (action, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (_state, scope) => saveRemoteMealProduct("saved", action.payload, scope), true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: removeSavedProduct,
    effect: async (action, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (_state, scope) => deleteRemoteMealProduct("saved", action.payload, scope), true);
    },
  });

  remoteSyncListenerMiddleware.startListening({
    actionCreator: rememberRecentProduct,
    effect: async (action, listenerApi) => {
      if (!isCloudSyncActive()) {
        return;
      }

      await runCloudSync(listenerApi, (_state, scope) => saveRemoteMealProduct("recent", action.payload, scope), true);
    },
  });
};
