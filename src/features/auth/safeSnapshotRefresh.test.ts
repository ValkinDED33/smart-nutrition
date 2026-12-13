import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { hydrateSyncOutbox, markSyncStarted, pullLatestCloudSnapshot, setCredentials } from "./authSlice";
import profileReducer from "@features/profile/profileSlice";
import mealReducer, { replaceMealState } from "@features/meal/mealSlice";
import waterReducer from "@features/water/waterSlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import communityReducer from "@features/community/communitySlice";
import companionReducer from "@features/companion/model/store";
import type { AppSnapshot } from "@shared/types/appSnapshot";
import { clearSyncOutbox, enqueueSyncOutbox } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, readCachedRemoteSnapshot, setCachedRemoteStateOwner, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";

const api = vi.hoisted(() => ({ pull: vi.fn() }));
vi.mock("@shared/api/auth", async (original) => ({
  ...await original<typeof import("@shared/api/auth")>(), pullRemoteAppSnapshot: api.pull,
}));
const OWNER = "snapshot-owner";
const CLOUD_TIME = "2026-12-12T12:00:00Z";
const user = { id: OWNER, name: "Snapshot QA", email: "snapshot@example.test", role: "USER" as const,
  age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer,
  water: waterReducer, fridge: fridgeReducer, community: communityReducer, companion: companionReducer } });
let store: ReturnType<typeof createStore>;
const snapshot = (consumedMl = 750): AppSnapshot => ({
  profile: null, water: { ...store.getState().water, consumedMl }, meal: { ...store.getState().meal, items: [] },
  fridge: null, community: null, updatedAt: CLOUD_TIME, waterUpdatedAt: CLOUD_TIME, mealUpdatedAt: CLOUD_TIME,
});
const refresh = () => store.dispatch(pullLatestCloudSnapshot({
  expectedUserId: OWNER, preserveLocalChanges: true, requiredSlices: ["water", "meal"],
}));
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
beforeEach(() => {
  clearSyncOutbox(); clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER);
  store = createStore(); store.dispatch(setCredentials({ user, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
});
afterEach(() => { api.pull.mockReset(); clearSyncOutbox(); clearCachedRemoteState(); setCachedRemoteStateOwner(null); });

describe("protected refresh through the canonical snapshot thunk", () => {
  it("loads confirmed state without letting the transport write cache before reconciliation", async () => {
    api.pull.mockResolvedValueOnce(snapshot());
    const result = await refresh();
    expect(pullLatestCloudSnapshot.fulfilled.match(result)).toBe(true);
    expect(store.getState().water.consumedMl).toBe(750);
    expect(api.pull).toHaveBeenCalledWith(expect.objectContaining({ force: true, cacheResult: false,
      scope: expect.objectContaining({ expectedUserId: OWNER }) }));
    expect(readCachedRemoteSnapshot()?.water).toMatchObject({ consumedMl: 750 });
  });

  it("does not discard an unsynced outbox to apply assistant state", async () => {
    const queued = enqueueSyncOutbox("Pending local change"); store.dispatch(hydrateSyncOutbox(queued));
    const result = await refresh();
    expect(pullLatestCloudSnapshot.rejected.match(result)).toBe(true);
    expect(api.pull).not.toHaveBeenCalled();
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(queued.pendingChanges);
  });

  it("does not read over an already-running write", async () => {
    store.dispatch(markSyncStarted()); await refresh();
    expect(api.pull).not.toHaveBeenCalled();
    expect(store.getState().auth.syncStatus).toBe("syncing");
  });

  it("rejects an older snapshot after another canonical slice changes", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const cached = snapshot(250); writeCachedRemoteSnapshot(cached);
    const refreshing = refresh();
    store.dispatch(replaceMealState({ ...store.getState().meal, templates: [{ id: "confirmed-template", name: "Saved meanwhile",
      mealType: "lunch", items: [], createdAt: CLOUD_TIME }] }));
    pending.resolve(snapshot()); const result = await refreshing;
    expect(pullLatestCloudSnapshot.rejected.match(result)).toBe(true);
    expect(store.getState().meal.templates[0]?.id).toBe("confirmed-template");
    expect(store.getState().water.consumedMl).toBe(0);
    expect(readCachedRemoteSnapshot()).toEqual(cached);
  });

  it("keeps changes queued while the read was in flight", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const refreshing = refresh();
    const queued = enqueueSyncOutbox("Queued during read"); store.dispatch(hydrateSyncOutbox(queued));
    pending.resolve(snapshot()); const result = await refreshing;
    expect(pullLatestCloudSnapshot.rejected.match(result)).toBe(true);
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(queued.pendingChanges);
    expect(store.getState().water.consumedMl).toBe(0);
  });

  it("does not mutate the next owner's state, cache or sync status", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const refreshing = refresh();
    setCachedRemoteStateOwner("second-owner");
    store.dispatch(setCredentials({ user: { ...user, id: "second-owner" }, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
    const cached = snapshot(1250); writeCachedRemoteSnapshot(cached); const auth = store.getState().auth;
    pending.resolve(snapshot()); await refreshing;
    expect(store.getState().water.consumedMl).toBe(0);
    expect(store.getState().auth).toEqual(auth);
    expect(readCachedRemoteSnapshot()).toEqual(cached);
  });

  it("discards a previous login's response even when the same account signs back in", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const refreshing = refresh();
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OWNER);
    const resultSnapshot = snapshot(); pending.resolve(resultSnapshot); const result = await refreshing;
    expect(pullLatestCloudSnapshot.rejected.match(result)).toBe(true);
    expect(store.getState().water.consumedMl).toBe(0);
  });

  it("does not report missing required state as a successful refresh", async () => {
    api.pull.mockResolvedValueOnce({ ...snapshot(), water: null });
    const result = await refresh();
    expect(pullLatestCloudSnapshot.rejected.match(result)).toBe(true);
    expect(readCachedRemoteSnapshot()).toBeNull();
  });

  it("ignores a slower read after a newer snapshot was applied", async () => {
    const old = deferred<AppSnapshot>(), fresh = deferred<AppSnapshot>();
    api.pull.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const oldRead = refresh(), newRead = refresh();
    fresh.resolve(snapshot(1250)); await newRead;
    old.resolve(snapshot(250)); await oldRead;
    expect(store.getState().water.consumedMl).toBe(1250);
    expect(readCachedRemoteSnapshot()?.water).toMatchObject({ consumedMl: 1250 });
  });

  it("does not apply an older request even when it finishes before its successor", async () => {
    const old = deferred<AppSnapshot>(), fresh = deferred<AppSnapshot>();
    api.pull.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const oldRead = refresh(), newRead = refresh();
    old.resolve(snapshot(250)); await oldRead;
    expect(store.getState().water.consumedMl).toBe(0);
    fresh.resolve(snapshot(1250)); await newRead;
    expect(store.getState().water.consumedMl).toBe(1250);
  });
});
