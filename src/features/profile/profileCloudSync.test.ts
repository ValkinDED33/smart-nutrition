import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import profileReducer, { normalizeProfileState, setAssistantCustomization } from "./profileSlice";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { clearSyncOutbox } from "@shared/lib/syncOutbox";
import {
  applyProfileActionInCloud,
  applyPartnerConnectionResult,
  buildProfileStateAfterAction,
  rebaseProfileStateChange,
  saveProfileAndUserToCloud,
  saveProfileAndUserToCloudWithConflictRebase,
  saveProfileStateToCloud,
  saveProfileStateToCloudWithConflictRebase,
} from "./profileCloudSync";

const authApiMock = vi.hoisted(() => ({
  syncRemoteProfileState: vi.fn(),
  syncRemoteProfileWithUser: vi.fn(),
  pullRemoteAppSnapshot: vi.fn(),
}));

vi.mock("@shared/api/auth", () => authApiMock);

const ASSISTANT_NAME = "Alex";
const CLOUD_DEVICE_ID = "device-1";
const PROFILE_SYNC_FAILED_MESSAGE =
  "Cloud sync could not save the latest profile data.";
const PROFILE_SYNC_FAILED_DIAGNOSTIC_MESSAGE =
  "Cloud sync could not save the latest profile data. (STATE_SYNC_UNAVAILABLE · HTTP 503)";
const PROFILE_SYNC_FAILED_STAGE_MESSAGE =
  "Cloud sync could not save the latest profile data. (STATE_SYNC_UNAVAILABLE · HTTP 503 · stage:profile-state-finalize · reason:MongoServerError)";
const PROFILE_SYNC_FAILED_REQUEST_MESSAGE =
  "Cloud sync could not save the latest profile data. (STATE_SYNC_UNAVAILABLE · HTTP 503 · stage:profile-state-finalize · reason:MongoServerError · request:sn-request-123)";
const RAW_PROFILE_SYNC_ERROR = "Provider stack trace: profile database failed";
const PROFILE_RENDER_MODE_3D = "3d";
const PROFILE_CALORIES = 2100;
const PROFILE_REBASED_CALORIES = 2400;
const CLOUD_SNAPSHOT_UPDATED_AT = "2026-07-02T08:20:00.000Z";
const PROFILE_UPDATED_AT = "2026-07-01T08:20:00.000Z";
const PROFILE_PREVIOUS_UPDATED_AT = "2026-07-01T08:19:00.000Z";
const RECOVERY_UPDATED_AT = "2026-06-30T11:00:00.000Z";
const ACTION_SYNC_STARTED = "auth/markSyncStarted";
const ACTION_HYDRATE_SYNC_OUTBOX = "auth/hydrateSyncOutbox";
const ACTION_SET_CLOUD_META = "auth/setCloudMeta";
const ACTION_SYNC_SUCCESS = "auth/markSyncSuccess";
const ACTION_SYNC_ERROR = "auth/markSyncError";
const ACTION_REPLACE_PROFILE = "profile/replaceProfileState";
const USER_PROFILE_FIXTURE = {
  id: "user-1",
  email: "profile@example.com",
  name: "Profile User",
  age: 31,
  weight: 76,
  height: 176,
  gender: "male",
  activity: "moderate",
  goal: "maintain",
  role: "USER",
  createdAt: "2026-07-01T08:00:00.000Z",
} as const;

const conflictDispatch = () => {
  const store = configureStore({ reducer: { auth: authReducer, profile: profileReducer } });
  store.dispatch(setCredentials({ user: USER_PROFILE_FIXTURE, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
  return { store, dispatch: vi.fn(store.dispatch) };
};

describe("profileCloudSync", () => {
  beforeEach(() => {
    vi.resetAllMocks(); clearCachedRemoteState(); clearSyncOutbox(); setCachedRemoteStateOwner(USER_PROFILE_FIXTURE.id);
  });
  afterEach(() => { setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); });

  it("applies confirmed partner access before navigation and keeps its cloud version", () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({
      partnerSharing: {
        links: [{
          id: "link-1", partnerUserId: "owner-1", role: "partner",
          permissions: ["pregnancy_timeline"], status: "active",
          connectedAt: PROFILE_UPDATED_AT, revokedAt: null,
        }],
        invites: [{
          id: "invite-1", codeHash: "hash", codePreview: "1234",
          permissions: ["pregnancy_timeline"], createdAt: PROFILE_UPDATED_AT,
          expiresAt: CLOUD_SNAPSHOT_UPDATED_AT, acceptedAt: PROFILE_UPDATED_AT,
          acceptedByUserId: "partner-1",
        }],
      },
    });
    const meta = { updatedAt: CLOUD_SNAPSHOT_UPDATED_AT };
    applyPartnerConnectionResult(dispatch, { ok: true, profile, meta });

    expect(profile.familyLifecycleMode).toBe("partner");
    expect(profile.partnerSharing.invites[0]?.acceptedByUserId).toBe("partner-1");
    expect(dispatch.mock.calls).toEqual([
      [{ type: ACTION_REPLACE_PROFILE, payload: profile }],
      [{ type: ACTION_SET_CLOUD_META, payload: meta }],
    ]);
  });

  it.each([undefined, {}, { partnerSharing: {} }])("does not publish partner success with an incomplete saved profile: %j", (profile) => {
    const dispatch = vi.fn();
    expect(() => applyPartnerConnectionResult(dispatch, { ok: true, profile })).toThrow();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reuses the profile reducer to build the next cloud state", () => {
    const current = normalizeProfileState({});
    const next = buildProfileStateAfterAction(
      current,
      setAssistantCustomization({ name: ASSISTANT_NAME })
    );

    expect(next.assistant.name).toBe(ASSISTANT_NAME);
    expect(current.assistant.name).not.toBe(ASSISTANT_NAME);
  });

  it("rebases only the changed profile fields onto a fresh cloud snapshot", () => {
    const baseProfile = normalizeProfileState({
      dailyCalories: 2100,
      targetWeight: 80,
      assistant: { name: "Helper" },
    });
    const nextProfile = normalizeProfileState({
      ...baseProfile,
      targetWeight: 75,
    });
    const freshProfile = normalizeProfileState({
      dailyCalories: 2300,
      targetWeight: 80,
      assistant: { name: "Cloud Helper" },
    });

    const rebasedProfile = rebaseProfileStateChange(
      baseProfile,
      nextProfile,
      freshProfile
    );

    expect(rebasedProfile.dailyCalories).toBe(2300);
    expect(rebasedProfile.targetWeight).toBe(75);
    expect(rebasedProfile.assistant.name).toBe("Cloud Helper");
  });

  it("updates local profile only after the cloud save succeeds", async () => {
    const dispatch = vi.fn();
    authApiMock.syncRemoteProfileState.mockResolvedValueOnce({
      ok: true,
      meta: {
        updatedAt: PROFILE_UPDATED_AT,
        deviceId: CLOUD_DEVICE_ID,
      },
    });

    await applyProfileActionInCloud(
      dispatch,
      normalizeProfileState({}),
      setAssistantCustomization({ name: ASSISTANT_NAME }),
      PROFILE_PREVIOUS_UPDATED_AT
    );

    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_HYDRATE_SYNC_OUTBOX,
      ACTION_SET_CLOUD_META,
      ACTION_SYNC_SUCCESS,
      ACTION_REPLACE_PROFILE,
    ]);
  });

  it("saves companion render mode preference through the profile cloud contract", async () => {
    const dispatch = vi.fn();
    authApiMock.syncRemoteProfileState.mockResolvedValueOnce({
      ok: true,
      meta: {
        updatedAt: "2026-07-01T08:25:00.000Z",
        deviceId: CLOUD_DEVICE_ID,
      },
    });

    const nextProfile = await applyProfileActionInCloud(
      dispatch,
      normalizeProfileState({}),
      setAssistantCustomization({ preferredCompanionRenderMode: PROFILE_RENDER_MODE_3D }),
      "2026-07-01T08:24:00.000Z"
    );

    expect(nextProfile.assistant.preferredCompanionRenderMode).toBe(PROFILE_RENDER_MODE_3D);
    expect(authApiMock.syncRemoteProfileState).toHaveBeenCalledWith(
      expect.objectContaining({
        assistant: expect.objectContaining({
          preferredCompanionRenderMode: PROFILE_RENDER_MODE_3D,
        }),
      })
    );
    expect(dispatch.mock.calls.at(-1)?.[0]).toMatchObject({
      type: ACTION_REPLACE_PROFILE,
      payload: expect.objectContaining({
        assistant: expect.objectContaining({
          preferredCompanionRenderMode: PROFILE_RENDER_MODE_3D,
        }),
      }),
    });
  });

  it("does not apply companion render mode locally when cloud save fails", async () => {
    const dispatch = vi.fn();
    authApiMock.syncRemoteProfileState.mockResolvedValueOnce({
      ok: false,
      code: "SYNC_FAILED",
      message: RAW_PROFILE_SYNC_ERROR,
    });

    await expect(
      applyProfileActionInCloud(
        dispatch,
        normalizeProfileState({}),
        setAssistantCustomization({ preferredCompanionRenderMode: PROFILE_RENDER_MODE_3D })
      )
    ).rejects.toThrow(PROFILE_SYNC_FAILED_MESSAGE);

    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_SYNC_ERROR,
    ]);
    expect(dispatch).toHaveBeenCalledWith({
      type: ACTION_SYNC_ERROR,
      payload: PROFILE_SYNC_FAILED_MESSAGE,
    });
  });

  it("marks profile sync success only after the remote profile state is saved", async () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({ dailyCalories: PROFILE_CALORIES });
    authApiMock.syncRemoteProfileState.mockResolvedValueOnce({
      ok: true,
      meta: {
        updatedAt: "2026-06-30T10:00:00.000Z",
        deviceId: CLOUD_DEVICE_ID,
      },
    });

    await saveProfileStateToCloud(
      dispatch,
      profile,
      "2026-06-30T09:59:00.000Z"
    );

    expect(authApiMock.syncRemoteProfileState).toHaveBeenCalledWith(profile);
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_HYDRATE_SYNC_OUTBOX,
      ACTION_SET_CLOUD_META,
      ACTION_SYNC_SUCCESS,
    ]);
  });

  it("saves user profile and profile state through one cloud contract", async () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({ dailyCalories: PROFILE_CALORIES });
    const user = USER_PROFILE_FIXTURE;
    authApiMock.syncRemoteProfileWithUser.mockResolvedValueOnce({
      ok: true,
      user,
      meta: {
        updatedAt: PROFILE_UPDATED_AT,
        deviceId: CLOUD_DEVICE_ID,
      },
    });

    const result = await saveProfileAndUserToCloud(
      dispatch,
      user,
      profile,
      PROFILE_PREVIOUS_UPDATED_AT
    );

    expect(result).toEqual(user);
    expect(authApiMock.syncRemoteProfileWithUser).toHaveBeenCalledWith(
      user,
      profile
    );
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_HYDRATE_SYNC_OUTBOX,
      ACTION_SET_CLOUD_META,
      ACTION_SYNC_SUCCESS,
    ]);
  });

  it("does not confirm user profile save when the combined cloud contract fails", async () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({ dailyCalories: PROFILE_CALORIES });
    const user = USER_PROFILE_FIXTURE;
    authApiMock.syncRemoteProfileWithUser.mockResolvedValueOnce({
      ok: false,
      code: "SYNC_FAILED",
      message: RAW_PROFILE_SYNC_ERROR,
    });

    await expect(
      saveProfileAndUserToCloud(
        dispatch,
        user,
        profile,
        PROFILE_PREVIOUS_UPDATED_AT
      )
    ).rejects.toThrow(PROFILE_SYNC_FAILED_MESSAGE);

    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_SYNC_ERROR,
    ]);
    expect(dispatch).toHaveBeenCalledWith({
      type: ACTION_SYNC_ERROR,
      payload: PROFILE_SYNC_FAILED_MESSAGE,
    });
  });

  it("keeps profile sync diagnostics typed without exposing backend details", async () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({ dailyCalories: PROFILE_CALORIES });
    const user = USER_PROFILE_FIXTURE;
    authApiMock.syncRemoteProfileWithUser.mockResolvedValueOnce({
      ok: false,
      code: "STATE_SYNC_UNAVAILABLE",
      status: 503,
      message: RAW_PROFILE_SYNC_ERROR,
    });

    await expect(
      saveProfileAndUserToCloud(
        dispatch,
        user,
        profile,
        PROFILE_PREVIOUS_UPDATED_AT
      )
    ).rejects.toThrow(PROFILE_SYNC_FAILED_DIAGNOSTIC_MESSAGE);

    expect(dispatch).toHaveBeenCalledWith({
      type: ACTION_SYNC_ERROR,
      payload: PROFILE_SYNC_FAILED_DIAGNOSTIC_MESSAGE,
    });
    expect(JSON.stringify(dispatch.mock.calls)).not.toContain(
      RAW_PROFILE_SYNC_ERROR
    );
  });

  it("keeps profile sync failure stage diagnostics for production triage", async () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({ dailyCalories: PROFILE_CALORIES });
    const user = USER_PROFILE_FIXTURE;
    authApiMock.syncRemoteProfileWithUser.mockResolvedValueOnce({
      ok: false,
      code: "STATE_SYNC_UNAVAILABLE",
      status: 503,
      message: RAW_PROFILE_SYNC_ERROR,
      diagnostics: {
        syncStage: "profile-state-finalize",
        reasonCode: "MongoServerError",
      },
    });

    await expect(
      saveProfileAndUserToCloud(
        dispatch,
        user,
        profile,
        PROFILE_PREVIOUS_UPDATED_AT
      )
    ).rejects.toThrow(PROFILE_SYNC_FAILED_STAGE_MESSAGE);

    expect(dispatch).toHaveBeenCalledWith({
      type: ACTION_SYNC_ERROR,
      payload: PROFILE_SYNC_FAILED_STAGE_MESSAGE,
    });
    expect(JSON.stringify(dispatch.mock.calls)).not.toContain(
      RAW_PROFILE_SYNC_ERROR
    );
  });

  it("includes public request ids in profile sync diagnostics for production log lookup", async () => {
    const dispatch = vi.fn();
    const profile = normalizeProfileState({ dailyCalories: PROFILE_CALORIES });
    const user = USER_PROFILE_FIXTURE;
    authApiMock.syncRemoteProfileWithUser.mockResolvedValueOnce({
      ok: false,
      code: "STATE_SYNC_UNAVAILABLE",
      status: 503,
      message: RAW_PROFILE_SYNC_ERROR,
      diagnostics: {
        syncStage: "profile-state-finalize",
        reasonCode: "MongoServerError",
        requestId: "sn-request-123",
      },
    });

    await expect(
      saveProfileAndUserToCloud(
        dispatch,
        user,
        profile,
        PROFILE_PREVIOUS_UPDATED_AT
      )
    ).rejects.toThrow(PROFILE_SYNC_FAILED_REQUEST_MESSAGE);

    expect(dispatch).toHaveBeenCalledWith({
      type: ACTION_SYNC_ERROR,
      payload: PROFILE_SYNC_FAILED_REQUEST_MESSAGE,
    });
    expect(JSON.stringify(dispatch.mock.calls)).not.toContain(
      RAW_PROFILE_SYNC_ERROR
    );
  });

  it("rebases a combined profile and user save after a cloud conflict", async () => {
    const { dispatch, store } = conflictDispatch();
    const staleProfile = normalizeProfileState({
      dailyCalories: PROFILE_CALORIES,
      weightHistory: [{ date: "2026-07-01", weight: 76 }],
    });
    const cloudProfile = normalizeProfileState({
      dailyCalories: PROFILE_REBASED_CALORIES,
      weightHistory: [{ date: "2026-07-02", weight: 75 }],
    });
    const rebasedProfile = normalizeProfileState({
      ...cloudProfile,
      weightHistory: [
        ...cloudProfile.weightHistory,
        { date: "2026-07-03", weight: 74 },
      ],
    });
    const user = {
      ...USER_PROFILE_FIXTURE,
      weight: 74,
    };

    authApiMock.syncRemoteProfileWithUser
      .mockResolvedValueOnce({
        ok: false,
        code: "STATE_CONFLICT",
        message: "conflict",
        meta: null,
      })
      .mockResolvedValueOnce({
        ok: true,
        user,
        meta: {
          updatedAt: PROFILE_UPDATED_AT,
          deviceId: CLOUD_DEVICE_ID,
        },
      });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: cloudProfile,
      meal: null,
      water: null,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: CLOUD_SNAPSHOT_UPDATED_AT,
      profileUpdatedAt: CLOUD_SNAPSHOT_UPDATED_AT,
      mealUpdatedAt: null,
      waterUpdatedAt: null,
    });

    const result = await saveProfileAndUserToCloudWithConflictRebase(
      dispatch,
      user,
      staleProfile,
      () => rebasedProfile,
      PROFILE_PREVIOUS_UPDATED_AT
    );

    expect(result).toEqual({ user, profile: rebasedProfile });
    expect(authApiMock.syncRemoteProfileWithUser).toHaveBeenNthCalledWith(
      1,
      user,
      staleProfile
    );
    expect(authApiMock.syncRemoteProfileWithUser).toHaveBeenNthCalledWith(
      2,
      user,
      rebasedProfile
    );
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_SYNC_ERROR,
      undefined,
      ACTION_HYDRATE_SYNC_OUTBOX,
      ACTION_SET_CLOUD_META,
      ACTION_SYNC_SUCCESS,
    ]);
    expect(store.getState().profile).toEqual(cloudProfile);
  });

  it("uses backend-confirmed profile after a combined conflict rebase", async () => {
    const { dispatch } = conflictDispatch();
    const staleProfile = normalizeProfileState({
      dailyCalories: PROFILE_CALORIES,
      weightHistory: [{ date: "2026-07-01", weight: 76 }],
    });
    const cloudProfile = normalizeProfileState({
      dailyCalories: PROFILE_REBASED_CALORIES,
      weightHistory: [{ date: "2026-07-02", weight: 75 }],
    });
    const rebasedProfile = normalizeProfileState({
      ...cloudProfile,
      weightHistory: [
        ...cloudProfile.weightHistory,
        { date: "2026-07-03", weight: 74 },
      ],
    });
    const backendConfirmedProfile = normalizeProfileState({
      ...rebasedProfile,
      dailyCalories: 2500,
    });
    const user = {
      ...USER_PROFILE_FIXTURE,
      weight: 74,
    };

    authApiMock.syncRemoteProfileWithUser
      .mockResolvedValueOnce({
        ok: false,
        code: "STATE_CONFLICT",
        message: "conflict",
        meta: null,
      })
      .mockResolvedValueOnce({
        ok: true,
        user,
        profile: backendConfirmedProfile,
        meta: {
          updatedAt: PROFILE_UPDATED_AT,
          deviceId: CLOUD_DEVICE_ID,
        },
      });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: cloudProfile,
      meal: null,
      water: null,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: CLOUD_SNAPSHOT_UPDATED_AT,
      profileUpdatedAt: CLOUD_SNAPSHOT_UPDATED_AT,
      mealUpdatedAt: null,
      waterUpdatedAt: null,
    });

    const result = await saveProfileAndUserToCloudWithConflictRebase(
      dispatch,
      user,
      staleProfile,
      () => rebasedProfile,
      PROFILE_PREVIOUS_UPDATED_AT
    );

    expect(result).toEqual({ user, profile: backendConfirmedProfile });
  });

  it("throws and marks sync error when the cloud rejects the profile state", async () => {
    const dispatch = vi.fn();
    authApiMock.syncRemoteProfileState.mockResolvedValueOnce({
      ok: false,
      code: "SYNC_FAILED",
      message: RAW_PROFILE_SYNC_ERROR,
    });

    await expect(
      saveProfileStateToCloud(dispatch, normalizeProfileState({}))
    ).rejects.toThrow(PROFILE_SYNC_FAILED_MESSAGE);

    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_SYNC_ERROR,
    ]);
  });

  it("pulls and applies the latest cloud snapshot when profile save conflicts", async () => {
    const { dispatch, store } = conflictDispatch();
    const cloudProfile = normalizeProfileState({ dailyCalories: 2300 });
    authApiMock.syncRemoteProfileState.mockResolvedValueOnce({
      ok: false,
      code: "STATE_CONFLICT",
      message: "conflict",
      meta: null,
    });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: cloudProfile,
      meal: null,
      water: null,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: RECOVERY_UPDATED_AT,
      profileUpdatedAt: RECOVERY_UPDATED_AT,
      mealUpdatedAt: null,
      waterUpdatedAt: null,
    });

    await expect(
      saveProfileStateToCloud(dispatch, normalizeProfileState({ dailyCalories: 1800 }))
    ).rejects.toThrow("latest cloud version has been loaded");

    expect(authApiMock.pullRemoteAppSnapshot).toHaveBeenCalledWith({ force: true, cacheResult: false,
      scope: expect.objectContaining({ expectedUserId: USER_PROFILE_FIXTURE.id }) });
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_SYNC_ERROR,
      undefined,
    ]);
    expect(store.getState().profile).toEqual(cloudProfile);
    expect(store.getState().auth.cloudMeta?.updatedAt).toBe(RECOVERY_UPDATED_AT);
  });

  it("rebases a profile-only save after a cloud conflict", async () => {
    const { dispatch, store } = conflictDispatch();
    const staleProfile = normalizeProfileState({
      dailyCalories: PROFILE_CALORIES,
      targetWeight: 80,
    });
    const nextProfile = normalizeProfileState({
      ...staleProfile,
      targetWeight: 75,
    });
    const cloudProfile = normalizeProfileState({
      dailyCalories: PROFILE_REBASED_CALORIES,
      targetWeight: 80,
    });

    authApiMock.syncRemoteProfileState
      .mockResolvedValueOnce({
        ok: false,
        code: "STATE_CONFLICT",
        message: "conflict",
        meta: null,
      })
      .mockResolvedValueOnce({
        ok: true,
        meta: {
          updatedAt: PROFILE_UPDATED_AT,
          deviceId: CLOUD_DEVICE_ID,
        },
      });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: cloudProfile,
      meal: null,
      water: null,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: CLOUD_SNAPSHOT_UPDATED_AT,
      profileUpdatedAt: CLOUD_SNAPSHOT_UPDATED_AT,
      mealUpdatedAt: null,
      waterUpdatedAt: null,
    });

    const result = await saveProfileStateToCloudWithConflictRebase(
      dispatch,
      staleProfile,
      nextProfile,
      undefined,
      PROFILE_PREVIOUS_UPDATED_AT
    );

    expect(result.profile.dailyCalories).toBe(PROFILE_REBASED_CALORIES);
    expect(result.profile.targetWeight).toBe(75);
    expect(authApiMock.syncRemoteProfileState).toHaveBeenNthCalledWith(
      1,
      nextProfile
    );
    expect(authApiMock.syncRemoteProfileState).toHaveBeenNthCalledWith(
      2,
      result.profile
    );
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      ACTION_SYNC_STARTED,
      ACTION_SYNC_ERROR,
      undefined,
      ACTION_HYDRATE_SYNC_OUTBOX,
      ACTION_SET_CLOUD_META,
      ACTION_SYNC_SUCCESS,
    ]);
    expect(store.getState().profile).toEqual(cloudProfile);
  });
});
