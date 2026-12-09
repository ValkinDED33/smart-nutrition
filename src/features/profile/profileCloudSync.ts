import type { AnyAction } from "@reduxjs/toolkit";
import type { AppDispatch } from "@app/store";
import { hydrateCanonicalCompanion } from "@features/companion/companionCloudSync";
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
} from "@features/auth/cloudConflictRecovery";
import {
  syncRemoteProfileState,
  syncRemoteProfileWithUser,
  type RemoteProfileSaveScope,
} from "@shared/api/auth";
import { clearSyncOutbox } from "@shared/lib/syncOutbox";
import { resolveCloudSyncFailureMessage } from "@shared/lib/cloudSyncErrors";
import type { User } from "@domain/user/types";
import type { PartnerConnectionResult } from "@shared/api/authRemote";
import profileReducer, {
  normalizeProfileState,
  replaceProfileState,
  type ProfileState,
} from "./profileSlice";

type ProfileSyncAction =
  | ReturnType<typeof hydrateSyncOutbox>
  | ReturnType<typeof markSyncError>
  | ReturnType<typeof markSyncStarted>
  | ReturnType<typeof markSyncSuccess>
  | ReturnType<typeof setCloudMeta>
  | AnyAction;

type ProfileSyncDispatch = (action: ProfileSyncAction) => unknown;
const scopedDispatch = (dispatch: ProfileSyncDispatch, scope?: RemoteProfileSaveScope): ProfileSyncDispatch =>
  scope ? (action) => { scope.assertCurrent(); return dispatch(action); } : dispatch;

type ProfileConflictRebase = (freshProfile: ProfileState) => ProfileState;

export const applyPartnerConnectionResult = (
  dispatch: ProfileSyncDispatch,
  result: PartnerConnectionResult
) => {
  if (!result.ok || !isPlainObject(result.profile) ||
    !isPlainObject(result.profile.partnerSharing) ||
    !Array.isArray(result.profile.partnerSharing.links)) {
    throw new Error("Partner connection could not be synchronized. Try again.");
  }
  dispatch(replaceProfileState(result.profile));
  if (result.meta) {
    dispatch(setCloudMeta(result.meta));
  }
};

const PROFILE_CONFLICT_RETRY_MESSAGE =
  "Cloud data changed on another device. The latest cloud version has been loaded; please apply your profile change again.";

const getProfileSyncErrorMessage = (result: {
  message?: string;
  code?: string;
  status?: number;
  diagnostics?: {
    syncStage?: string;
    reasonCode?: string;
    requestId?: string;
  };
}) => {
  const safeMessage = resolveCloudSyncFailureMessage({
    code: result.code,
    message: result.message,
    conflictMessage:
      "Cloud data changed on another device. Pull the latest cloud version before saving again.",
    fallbackMessage: "Cloud sync could not save the latest profile data.",
  });
  const diagnosticParts = [
    result.code && !["STATE_CONFLICT", "SYNC_FAILED"].includes(result.code)
      ? result.code
      : null,
    Number.isFinite(result.status) ? `HTTP ${result.status}` : null,
    result.diagnostics?.syncStage ? `stage:${result.diagnostics.syncStage}` : null,
    result.diagnostics?.reasonCode ? `reason:${result.diagnostics.reasonCode}` : null,
    result.diagnostics?.requestId ? `request:${result.diagnostics.requestId}` : null,
  ].filter(Boolean);

  return diagnosticParts.length > 0
    ? `${safeMessage} (${diagnosticParts.join(" · ")})`
    : safeMessage;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const profileValuesEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) {
    return true;
  }

  return JSON.stringify(left) === JSON.stringify(right);
};

const applyProfileStateDelta = (
  baseValue: unknown,
  nextValue: unknown,
  freshValue: unknown
): unknown => {
  if (profileValuesEqual(baseValue, nextValue)) {
    return freshValue;
  }

  if (
    isPlainObject(baseValue) &&
    isPlainObject(nextValue) &&
    isPlainObject(freshValue)
  ) {
    const changedEntries = Object.entries(nextValue).flatMap(
      ([key, nextChildValue]) => {
        const baseChildValue = Object.getOwnPropertyDescriptor(baseValue, key)?.value;
        const freshChildValue = Object.getOwnPropertyDescriptor(freshValue, key)?.value;

        return profileValuesEqual(baseChildValue, nextChildValue)
          ? []
          : [
              [
                key,
                applyProfileStateDelta(
                  baseChildValue,
                  nextChildValue,
                  freshChildValue
                ),
              ],
            ];
      }
    );

    return Object.fromEntries([...Object.entries(freshValue), ...changedEntries]);
  }

  return nextValue;
};

export const rebaseProfileStateChange = (
  baseProfile: ProfileState,
  nextProfile: ProfileState,
  freshProfile: ProfileState
) =>
  normalizeProfileState(
    applyProfileStateDelta(baseProfile, nextProfile, freshProfile)
  );

export const saveProfileStateToCloud = async (
  dispatch: ProfileSyncDispatch,
  profile: ProfileState,
  confirmedAt = new Date().toISOString()
) => {
  dispatch(markSyncStarted());
  const result = await syncRemoteProfileState(profile);

  if (!result.ok) {
    if (isCloudStateConflict(result)) {
      await recoverLatestCloudSnapshotAfterConflict(dispatch);
      throw new Error(PROFILE_CONFLICT_RETRY_MESSAGE);
    }

    const message = getProfileSyncErrorMessage(result);
    dispatch(markSyncError(message));
    throw new Error(message);
  }

  dispatch(hydrateSyncOutbox(clearSyncOutbox()));
  dispatch(setCloudMeta(result.meta ?? null));
  dispatch(markSyncSuccess(result.meta?.updatedAt ?? confirmedAt));
  if (result.companion) hydrateCanonicalCompanion(dispatch as AppDispatch, result.companion);

  return result;
};

export const saveProfileStateToCloudWithConflictRebase = async (
  dispatch: ProfileSyncDispatch,
  baseProfile: ProfileState,
  nextProfile: ProfileState,
  rebaseProfile: ProfileConflictRebase = (freshProfile) =>
    rebaseProfileStateChange(baseProfile, nextProfile, freshProfile),
  confirmedAt = new Date().toISOString(),
  scope?: RemoteProfileSaveScope
) => {
  dispatch = scopedDispatch(dispatch, scope);
  dispatch(markSyncStarted());
  const result = scope ? await syncRemoteProfileState(nextProfile, scope) : await syncRemoteProfileState(nextProfile);
  scope?.assertCurrent();

  if (!result.ok) {
    if (!isCloudStateConflict(result)) {
      const message = getProfileSyncErrorMessage(result);
      dispatch(markSyncError(message));
      throw new Error(message);
    }

    const snapshot = scope ? await recoverLatestCloudSnapshotAfterConflict(dispatch, scope) : await recoverLatestCloudSnapshotAfterConflict(dispatch);
    const freshProfile = normalizeProfileState(snapshot.profile);
    const rebasedProfile = rebaseProfile(freshProfile);
    const rebasedResult = scope ? await syncRemoteProfileState(rebasedProfile, scope) : await syncRemoteProfileState(rebasedProfile);
    scope?.assertCurrent();

    if (!rebasedResult.ok) {
      if (isCloudStateConflict(rebasedResult)) {
        if (scope) await recoverLatestCloudSnapshotAfterConflict(dispatch, scope); else await recoverLatestCloudSnapshotAfterConflict(dispatch);
        throw new Error(PROFILE_CONFLICT_RETRY_MESSAGE);
      }

      const message = getProfileSyncErrorMessage(rebasedResult);
      dispatch(markSyncError(message));
      throw new Error(message);
    }

    if (scope && !isPlainObject(rebasedResult.profile)) throw new Error("Cloud sync could not save the latest profile data.");
    dispatch(hydrateSyncOutbox(clearSyncOutbox()));
    dispatch(setCloudMeta(rebasedResult.meta ?? null));
    dispatch(markSyncSuccess(rebasedResult.meta?.updatedAt ?? confirmedAt));
    if (rebasedResult.companion) hydrateCanonicalCompanion(dispatch as AppDispatch, rebasedResult.companion);

    return { profile: normalizeProfileState(rebasedResult.profile ?? rebasedProfile), result: rebasedResult };
  }

  if (scope && !isPlainObject(result.profile)) throw new Error("Cloud sync could not save the latest profile data.");
  dispatch(hydrateSyncOutbox(clearSyncOutbox()));
  dispatch(setCloudMeta(result.meta ?? null));
  dispatch(markSyncSuccess(result.meta?.updatedAt ?? confirmedAt));
  if (result.companion) hydrateCanonicalCompanion(dispatch as AppDispatch, result.companion);

  return { profile: normalizeProfileState(result.profile ?? nextProfile), result };
};

export const saveProfileAndUserToCloud = async (
  dispatch: ProfileSyncDispatch,
  user: User,
  profile: ProfileState,
  confirmedAt = new Date().toISOString()
) => {
  dispatch(markSyncStarted());
  const result = await syncRemoteProfileWithUser(user, profile);

  if (!result.ok || !result.user) {
    if (isCloudStateConflict(result)) {
      await recoverLatestCloudSnapshotAfterConflict(dispatch);
      throw new Error(PROFILE_CONFLICT_RETRY_MESSAGE);
    }

    const message = getProfileSyncErrorMessage(result);
    dispatch(markSyncError(message));
    throw new Error(message);
  }

  dispatch(hydrateSyncOutbox(clearSyncOutbox()));
  dispatch(setCloudMeta(result.meta ?? null));
  dispatch(markSyncSuccess(result.meta?.updatedAt ?? confirmedAt));
  if (result.companion) hydrateCanonicalCompanion(dispatch as AppDispatch, result.companion);

  return result.user;
};

export const saveProfileAndUserToCloudWithConflictRebase = async (
  dispatch: ProfileSyncDispatch,
  user: User,
  profile: ProfileState,
  rebaseProfile: ProfileConflictRebase,
  confirmedAt = new Date().toISOString(),
  scope?: RemoteProfileSaveScope
) => {
  dispatch = scopedDispatch(dispatch, scope);
  dispatch(markSyncStarted());
  const result = scope ? await syncRemoteProfileWithUser(user, profile, scope) : await syncRemoteProfileWithUser(user, profile);
  scope?.assertCurrent();

  if (!result.ok || !result.user) {
    if (!isCloudStateConflict(result)) {
      const message = getProfileSyncErrorMessage(result);
      dispatch(markSyncError(message));
      throw new Error(message);
    }

    const snapshot = scope ? await recoverLatestCloudSnapshotAfterConflict(dispatch, scope) : await recoverLatestCloudSnapshotAfterConflict(dispatch);
    const freshProfile = normalizeProfileState(snapshot.profile);
    const rebasedProfile = rebaseProfile(freshProfile);
    const rebasedResult = scope ? await syncRemoteProfileWithUser(user, rebasedProfile, scope) : await syncRemoteProfileWithUser(user, rebasedProfile);
    scope?.assertCurrent();

    if (!rebasedResult.ok || !rebasedResult.user) {
      if (isCloudStateConflict(rebasedResult)) {
        if (scope) await recoverLatestCloudSnapshotAfterConflict(dispatch, scope); else await recoverLatestCloudSnapshotAfterConflict(dispatch);
        throw new Error(PROFILE_CONFLICT_RETRY_MESSAGE);
      }

      const message = getProfileSyncErrorMessage(rebasedResult);
      dispatch(markSyncError(message));
      throw new Error(message);
    }

    if (scope && (rebasedResult.user?.id !== scope.expectedUserId || !isPlainObject(rebasedResult.profile))) throw new Error("Cloud sync could not save the latest profile data.");
    dispatch(hydrateSyncOutbox(clearSyncOutbox()));
    dispatch(setCloudMeta(rebasedResult.meta ?? null));
    dispatch(markSyncSuccess(rebasedResult.meta?.updatedAt ?? confirmedAt));
    if (rebasedResult.companion) hydrateCanonicalCompanion(dispatch as AppDispatch, rebasedResult.companion);

    return {
      user: rebasedResult.user,
      profile: normalizeProfileState(rebasedResult.profile ?? rebasedProfile),
    };
  }

  if (scope && (result.user?.id !== scope.expectedUserId || !isPlainObject(result.profile))) throw new Error("Cloud sync could not save the latest profile data.");
  dispatch(hydrateSyncOutbox(clearSyncOutbox()));
  dispatch(setCloudMeta(result.meta ?? null));
  dispatch(markSyncSuccess(result.meta?.updatedAt ?? confirmedAt));
  if (result.companion) hydrateCanonicalCompanion(dispatch as AppDispatch, result.companion);

  return { user: result.user, profile: normalizeProfileState(result.profile ?? profile) };
};

export const buildProfileStateAfterAction = (
  profile: ProfileState,
  action: AnyAction
) => profileReducer(profile, action);

export const applyProfileActionInCloud = async (
  dispatch: ProfileSyncDispatch,
  profile: ProfileState,
  action: AnyAction,
  confirmedAt = new Date().toISOString()
) => {
  const nextProfile = buildProfileStateAfterAction(profile, action);
  const saved = await saveProfileStateToCloudWithConflictRebase(
    dispatch,
    profile,
    nextProfile,
    (freshProfile) => buildProfileStateAfterAction(freshProfile, action),
    confirmedAt
  );

  dispatch(replaceProfileState(saved.profile));

  return saved.profile;
};
