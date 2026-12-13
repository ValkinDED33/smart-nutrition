import type { AnyAction } from "@reduxjs/toolkit";
import { getSnapshotMetaFromSnapshot } from "@domain/appSnapshot";
import type { RemoteSyncResult } from "@shared/api/auth";
import { getSyncOutboxMeta } from "@shared/lib/syncOutbox";
import { captureRemoteStateOwner, readCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { createRemoteProfileSaveScope } from "@shared/api/authRemote";
import type { AppSnapshotMeta } from "@shared/types/appSnapshot";
import type { AppDispatch } from "@app/store";
import {
  hydrateSyncOutbox,
  markSyncError,
  markSyncSuccess,
  pullLatestCloudSnapshot,
  setCloudMeta,
} from "./authSlice";

type CloudConflictDispatch = (action: AnyAction) => unknown;

export const markCloudSliceSynced = (
  dispatch: CloudConflictDispatch,
  meta?: AppSnapshotMeta | null,
  confirmedAt?: string
) => {
  const outbox = getSyncOutboxMeta();
  dispatch(hydrateSyncOutbox(outbox));
  dispatch(setCloudMeta(meta ?? null));
  if (outbox.pendingChanges === 0) dispatch(markSyncSuccess(meta?.updatedAt ?? confirmedAt));
};

export const isCloudStateConflict = (
  result: Pick<RemoteSyncResult, "code" | "ok">
) => !result.ok && result.code === "STATE_CONFLICT";

export const recoverLatestCloudSnapshotAfterConflict = async (
  dispatch: CloudConflictDispatch,
  scope = createRemoteProfileSaveScope(captureRemoteStateOwner().ownerUserId ?? ""),
  requiredSlices?: ("profile" | "water" | "fridge")[]
) => {
  scope.assertCurrent();
  const message = "Cloud data changed on another device, but the latest cloud snapshot could not be loaded.";
  dispatch(markSyncError(message));
  const result = await (dispatch as AppDispatch)(pullLatestCloudSnapshot({
    expectedUserId: scope.expectedUserId, preserveLocalChanges: true, requiredSlices,
  }));
  scope.assertCurrent();
  const snapshot = readCachedRemoteSnapshot();
  if (!pullLatestCloudSnapshot.fulfilled.match(result) || !snapshot ||
    getSnapshotMetaFromSnapshot(snapshot)?.updatedAt !== result.payload.cloudMeta?.updatedAt) {
    throw new Error(message);
  }
  return snapshot;
};
