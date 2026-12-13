import type { ThunkDispatch, UnknownAction } from "@reduxjs/toolkit";
import type { CompanionCatalogItem, CompanionRewardEvent, CompanionState } from "../../companion";
import { companionApi, isCanonicalCompanionState, type CompanionProgressReceipt } from "@shared/api/companion";
import { readCachedRemoteMeta, readCachedRemoteSnapshot, writeCachedRemoteMeta, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { setCloudMeta } from "@features/auth/authSlice";
import { replaceProfileState, type ProfileState } from "@features/profile/profileSlice";
import { hydrateCompanionState } from "./model/store";
import { resolveCloudSyncFailureMessage } from "@shared/lib/cloudSyncErrors";
import type { AppSnapshotMeta } from "@shared/types/appSnapshot";

type CompanionSyncState = {
  auth: { user: { id: string } | null; cloudMeta: AppSnapshotMeta | null };
  profile: ProfileState;
  companion: CompanionState;
};
type CompanionSyncDispatch = ThunkDispatch<CompanionSyncState, unknown, UnknownAction>;

const requestReceipt = async (operation: () => Promise<CompanionProgressReceipt>) => {
  try { return await operation(); } catch (error) {
    const failure = error && typeof error === "object" ? error as { code?: string; message?: string } : {};
    throw new Error(resolveCloudSyncFailureMessage({ code: failure.code, message: failure.message,
      conflictMessage: "Companion progress changed. Refresh it before trying again.",
      fallbackMessage: "Companion progress could not be saved. Please try again." }));
  }
};

export const hydrateCanonicalCompanion = (dispatch: CompanionSyncDispatch, value: unknown) => {
  if (!isCanonicalCompanionState(value)) return false;
  return dispatch((innerDispatch, getState) => {
    const current = getState();
    if (current.auth.user?.id !== value.serverUserId ||
        (current.companion.serverUserId === value.serverUserId &&
          (current.companion.serverRevision ?? 0) > (value.serverRevision ?? 0))) return false;
    innerDispatch(hydrateCompanionState(value));
    const cached = readCachedRemoteSnapshot();
    const meta = readCachedRemoteMeta({ allowStale: true });
    if (cached) writeCachedRemoteSnapshot({ ...cached, companion: value });
    if (meta) writeCachedRemoteMeta(meta);
    return true;
  });
};

const assertOwner = (dispatch: CompanionSyncDispatch, userId: string) => dispatch((_innerDispatch, getState) => {
  if (!userId || getState().auth.user?.id !== userId) throw new Error("COMPANION_ACCOUNT_CHANGED");
});

const applyReceipt = (dispatch: CompanionSyncDispatch, receipt: CompanionProgressReceipt) => dispatch((innerDispatch, getState) => {
  assertOwner(dispatch, receipt.userId);
  if (!hydrateCanonicalCompanion(dispatch, receipt.companion)) throw new Error("COMPANION_RESPONSE_STALE");
  const current = getState();
  const cachedMeta = readCachedRemoteMeta({ allowStale: true });
  if (receipt.companionKind) {
    const profile = { ...current.profile, assistant: { ...current.profile.assistant,
      companionKind: receipt.companionKind, assistantAvatar: receipt.companionKind } };
    innerDispatch(replaceProfileState(profile));
    const cached = readCachedRemoteSnapshot();
    if (cached) writeCachedRemoteSnapshot({ ...cached, profile });
    if (cachedMeta) writeCachedRemoteMeta(cachedMeta);
  }
  const currentVersion = [current.auth.cloudMeta?.updatedAt, cachedMeta?.updatedAt].filter((value): value is string => Boolean(value)).sort().at(-1);
  if (receipt.meta && (!currentVersion ||
      (receipt.meta.updatedAt && receipt.meta.updatedAt >= currentVersion))) {
    innerDispatch(setCloudMeta(receipt.meta));
    writeCachedRemoteMeta(receipt.meta);
  }
});

export const applyCompanionShopSelectionInCloud = async (
  dispatch: CompanionSyncDispatch,
  state: { userId: string },
  item: Pick<CompanionCatalogItem, "id">,
) => {
  assertOwner(dispatch, state.userId);
  const receipt = await requestReceipt(() => companionApi.select(state.userId, item.id));
  assertOwner(dispatch, state.userId);
  if (receipt.userId !== state.userId) throw new Error("COMPANION_ACCOUNT_CHANGED");
  applyReceipt(dispatch, receipt);
  return receipt;
};

export const refreshCompanionProgressInCloud = async (
  dispatch: CompanionSyncDispatch,
  state: { userId: string },
  signal?: AbortSignal,
) => {
  assertOwner(dispatch, state.userId);
  const receipt = await requestReceipt(() => companionApi.progress(state.userId, signal));
  if (signal?.aborted) throw new Error("COMPANION_REQUEST_ABORTED");
  assertOwner(dispatch, state.userId);
  if (receipt.userId !== state.userId) throw new Error("COMPANION_ACCOUNT_CHANGED");
  applyReceipt(dispatch, receipt);
  return receipt;
};

export const applyCompanionRewardInCloud = async (
  dispatch: CompanionSyncDispatch, state: { userId: string }, event: CompanionRewardEvent,
) => {
  const receipt = await refreshCompanionProgressInCloud(dispatch, state);
  return { ...receipt, rewardConfirmed: receipt.awardedEvents.includes(event) };
};
