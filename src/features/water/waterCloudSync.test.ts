import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import waterReducer, { createInitialWaterState, replaceWaterState } from "./waterSlice";
import { saveWaterStateToCloud } from "./waterCloudSync";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { clearSyncOutbox } from "@shared/lib/syncOutbox";

const authApiMock = vi.hoisted(() => ({
  syncRemoteWaterState: vi.fn(),
  pullRemoteAppSnapshot: vi.fn(),
}));

vi.mock("@shared/api/auth", () => authApiMock);

const MARK_SYNC_STARTED = "auth/markSyncStarted";
const MARK_SYNC_ERROR = "auth/markSyncError";
const WATER_SYNC_FAILED_MESSAGE = "Cloud sync could not save the latest water data.";
const RAW_WATER_SYNC_ERROR = "Provider stack trace: water write failed";
const OWNER = "water-recovery-owner";
const conflictDispatch = () => {
  const store = configureStore({ reducer: { auth: authReducer, water: waterReducer } });
  store.dispatch(setCredentials({ user: { id: OWNER, name: "QA", email: "water@example.test", role: "USER", age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate" }, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
  return { store, dispatch: vi.fn(store.dispatch) };
};

describe("waterCloudSync", () => {
  beforeEach(() => {
    vi.resetAllMocks(); clearCachedRemoteState(); clearSyncOutbox(); setCachedRemoteStateOwner(OWNER);
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
  });
  afterEach(() => { setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); vi.useRealTimers(); });
  it("marks water sync success only after remote save", async () => {
    const dispatch = vi.fn();
    const water = createInitialWaterState();
    authApiMock.syncRemoteWaterState.mockResolvedValueOnce({
      ok: true,
      meta: { updatedAt: "2026-06-30T12:00:00.000Z" },
    });

    await saveWaterStateToCloud(dispatch, water);

    expect(authApiMock.syncRemoteWaterState).toHaveBeenCalledWith(water);
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      MARK_SYNC_STARTED,
      "auth/hydrateSyncOutbox",
      "auth/setCloudMeta",
      "auth/markSyncSuccess",
    ]);
  });

  it("throws and marks sync error when remote save fails", async () => {
    const dispatch = vi.fn();
    authApiMock.syncRemoteWaterState.mockResolvedValueOnce({
      ok: false,
      code: "SYNC_FAILED",
      message: RAW_WATER_SYNC_ERROR,
    });

    await expect(
      saveWaterStateToCloud(dispatch, createInitialWaterState())
    ).rejects.toThrow(WATER_SYNC_FAILED_MESSAGE);

    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      MARK_SYNC_STARTED,
      MARK_SYNC_ERROR,
    ]);
    expect(dispatch).toHaveBeenCalledWith({
      type: MARK_SYNC_ERROR,
      payload: WATER_SYNC_FAILED_MESSAGE,
    });
  });

  it("pulls and applies the latest cloud snapshot when water save conflicts", async () => {
    const { dispatch, store } = conflictDispatch();
    const cloudWater = createInitialWaterState();
    authApiMock.syncRemoteWaterState.mockResolvedValueOnce({
      ok: false,
      code: "STATE_CONFLICT",
      message: "conflict",
      meta: null,
    });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: null,
      meal: null,
      water: cloudWater,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: "2026-06-30T12:30:00.000Z",
      profileUpdatedAt: null,
      mealUpdatedAt: null,
      waterUpdatedAt: "2026-06-30T12:30:00.000Z",
    });

    await expect(
      saveWaterStateToCloud(dispatch, {
        ...cloudWater,
        consumedMl: cloudWater.consumedMl + 250,
      })
    ).rejects.toThrow("latest cloud version has been loaded");

    expect(authApiMock.pullRemoteAppSnapshot).toHaveBeenCalledWith({ force: true, cacheResult: false,
      scope: expect.objectContaining({ expectedUserId: OWNER }) });
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      MARK_SYNC_STARTED,
      MARK_SYNC_ERROR,
      undefined,
    ]);
    expect(store.getState().water).toEqual(waterReducer(undefined, replaceWaterState(cloudWater)));
  });

  it("does not let empty local water overwrite valid cloud water on conflict", async () => {
    const { dispatch, store } = conflictDispatch();
    const emptyLocalWater = createInitialWaterState();
    const cloudWater = {
      ...createInitialWaterState(),
      consumedMl: 1750,
      dailyWaterGoal: 2400,
    };

    authApiMock.syncRemoteWaterState.mockResolvedValueOnce({
      ok: false,
      code: "STATE_CONFLICT",
      message: "conflict",
      meta: null,
    });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: null,
      meal: null,
      water: cloudWater,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: "2026-07-03T12:30:00.000Z",
      profileUpdatedAt: null,
      mealUpdatedAt: null,
      waterUpdatedAt: "2026-07-03T12:30:00.000Z",
    });

    await expect(saveWaterStateToCloud(dispatch, emptyLocalWater)).rejects.toThrow(
      "latest cloud version has been loaded"
    );

    expect(store.getState().water).toEqual(waterReducer(undefined, replaceWaterState(cloudWater)));
  });
});
