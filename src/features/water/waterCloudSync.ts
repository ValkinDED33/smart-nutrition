import type { AnyAction } from "@reduxjs/toolkit";
import {
  hydrateSyncOutbox,
  markSyncError,
  markSyncStarted,
  markSyncSuccess,
  setCloudMeta,
} from "@features/auth/authSlice";
import {
  isCloudStateConflict,
  recoverLatestCloudSnapshotAfterConflict,
  markCloudSliceSynced,
} from "@features/auth/cloudConflictRecovery";
import { syncRemoteWaterState, type RemoteProfileSaveScope } from "@shared/api/auth";
import { resolveCloudSyncFailureMessage } from "@shared/lib/cloudSyncErrors";
import type { WaterState } from "./waterSlice";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { createRemoteProfileSaveScope } from "@shared/api/authRemote";

type WaterSyncAction =
  | ReturnType<typeof hydrateSyncOutbox>
  | ReturnType<typeof markSyncError>
  | ReturnType<typeof markSyncStarted>
  | ReturnType<typeof markSyncSuccess>
  | ReturnType<typeof setCloudMeta>
  | AnyAction;

type WaterSyncDispatch = (action: WaterSyncAction) => unknown;

export class WaterStateConflictError extends Error {
  readonly recovered: boolean;

  constructor(recovered: boolean) {
    super(recovered
      ? "Cloud data changed on another device. The latest cloud version has been loaded; please log water again."
      : "Cloud data changed on another device, but the latest water state could not be loaded.");
    this.name = "WaterStateConflictError";
    this.recovered = recovered;
  }
}

const getWaterSyncErrorMessage = (result: {
  message?: string;
  code?: string;
}) =>
  resolveCloudSyncFailureMessage({
    code: result.code,
    message: result.message,
    conflictMessage:
      "Cloud data changed on another device. Pull the latest cloud version before saving water again.",
    fallbackMessage: "Cloud sync could not save the latest water data.",
  });

export const saveWaterStateToCloud = async (
  dispatch: WaterSyncDispatch,
  water: WaterState,
  confirmedAt = new Date().toISOString(),
  scope?: RemoteProfileSaveScope
) => {
  const ownerScope = scope ?? createRemoteProfileSaveScope(captureRemoteStateOwner().ownerUserId ?? "");
  ownerScope.assertCurrent();
  dispatch(markSyncStarted());
  const result = scope ? await syncRemoteWaterState(water, scope) : await syncRemoteWaterState(water);
  ownerScope.assertCurrent();

  if (!result.ok) {
    if (isCloudStateConflict(result)) {
      let recovered = false;
      try {
        const snapshot = await recoverLatestCloudSnapshotAfterConflict(dispatch, ownerScope, ["water"]);
        recovered = snapshot.water !== null && snapshot.water !== undefined;
      } catch {
        ownerScope.assertCurrent();
        recovered = false;
      }
      const conflictError = new WaterStateConflictError(recovered);
      if (!recovered) dispatch(markSyncError(conflictError.message));
      throw conflictError;
    }

    const message = getWaterSyncErrorMessage(result);
    dispatch(markSyncError(message));
    throw new Error(message);
  }

  markCloudSliceSynced(dispatch, result.meta, confirmedAt);

  return result;
};
