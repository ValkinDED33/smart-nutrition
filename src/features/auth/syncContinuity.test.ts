import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { hydrateSyncOutbox, markSyncError, pullLatestCloudSnapshot, retryCloudSync, setCredentials } from "./authSlice";
import profileReducer from "@features/profile/profileSlice";
import mealReducer, { replaceMealState } from "@features/meal/mealSlice";
import waterReducer from "@features/water/waterSlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import communityReducer from "@features/community/communitySlice";
import companionReducer from "@features/companion/model/store";
import { clearSyncOutbox, enqueueSyncOutbox, getSyncOutboxMeta } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, readCachedRemoteSnapshot, setCachedRemoteStateOwner, writeCachedRemoteMeta, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import type { AppSnapshot } from "@shared/types/appSnapshot";
import type { RemoteSyncResult } from "@shared/api/authRemote";

const api = vi.hoisted(() => ({ profile: vi.fn(), meal: vi.fn(), water: vi.fn(), fridge: vi.fn(), pull: vi.fn() }));
vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(),
  syncRemoteProfileState: api.profile, syncRemoteMealState: api.meal, syncRemoteWaterState: api.water,
  syncRemoteFridgeState: api.fridge, pullRemoteAppSnapshot: api.pull }));
const OWNER = "continuity-owner";
const BASE = "2026-12-13T12:00:00Z";
const CLOUD = "2026-12-13T13:00:00Z";
const NEWER = "2026-12-13T14:00:00Z";
const REMOTE_MODE = "remote-cloud";
const OTHER_OWNER = "another-owner";
const versions = ["2026-12-13T12:01:00Z", "2026-12-13T12:02:00Z", "2026-12-13T12:03:00Z", "2026-12-13T12:04:00Z"];
const user = { id: OWNER, name: "QA", email: "continuity@example.test", role: "USER" as const,
  age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer,
  water: waterReducer, fridge: fridgeReducer, community: communityReducer, companion: companionReducer } });
let store: ReturnType<typeof createStore>;
const snapshot = (updatedAt = CLOUD): AppSnapshot => ({ profile: { ...store.getState().profile, dailyCalories: 2701 },
  meal: store.getState().meal, water: { ...store.getState().water, consumedMl: 750 }, fridge: store.getState().fridge,
  community: store.getState().community, companion: store.getState().companion, updatedAt,
  profileUpdatedAt: updatedAt, mealUpdatedAt: updatedAt, waterUpdatedAt: updatedAt });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
beforeEach(() => {
  vi.resetAllMocks(); clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER); clearSyncOutbox();
  store = createStore(); store.dispatch(setCredentials({ user, syncMode: REMOTE_MODE, syncOutbox: enqueueSyncOutbox("Pending QA change") }));
  writeCachedRemoteSnapshot(snapshot(BASE));
  [api.profile, api.meal, api.water, api.fridge].forEach((write, index) => write.mockImplementation(async () => {
    const updatedAt = versions.at(index)!; writeCachedRemoteMeta({ updatedAt }); return { ok: true, meta: { updatedAt } };
  }));
  api.pull.mockImplementation(async () => snapshot());
});
afterEach(() => { setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); });

describe("manual cloud sync continuity", () => {
  it("confirms only the re-read canonical snapshot, not the submitted local candidate", async () => {
    const result = await store.dispatch(retryCloudSync());
    expect(retryCloudSync.fulfilled.match(result)).toBe(true);
    expect(api.pull).toHaveBeenCalledWith(expect.objectContaining({ force: true, cacheResult: false,
      scope: expect.objectContaining({ expectedUserId: OWNER }) }));
    for (const write of [api.profile, api.meal, api.water, api.fridge]) expect(write.mock.calls[0]?.[1]).toMatchObject({ expectedUserId: OWNER });
    expect(store.getState().profile.dailyCalories).toBe(2701);
    expect(store.getState().water.consumedMl).toBe(750);
    expect(readCachedRemoteSnapshot()?.updatedAt).toBe(CLOUD);
    expect(getSyncOutboxMeta().pendingChanges).toBe(0);
    expect(store.getState().auth.syncToast?.kind).toBe("retry-success");
  });

  it.each([
    { name: "missing snapshot", make: () => null },
    { name: "missing profile", make: () => ({ ...snapshot(), profile: null }) },
    { name: "missing meal", make: () => ({ ...snapshot(), meal: null }) },
    { name: "missing water", make: () => ({ ...snapshot(), water: null }) },
    { name: "missing fridge", make: () => ({ ...snapshot(), fridge: null }) },
  ])("retains the outbox without a success toast after $name", async ({ make }) => {
    const cached = readCachedRemoteSnapshot(); api.pull.mockImplementationOnce(async () => make());
    const result = await store.dispatch(retryCloudSync());
    expect(retryCloudSync.rejected.match(result)).toBe(true);
    expect(getSyncOutboxMeta().pendingChanges).toBe(1);
    expect(store.getState().auth.syncToast).toBeNull();
    expect(readCachedRemoteSnapshot()).toEqual(cached);
  });

  it("does not send the next old slice when the user edits during a write", async () => {
    const pending = deferred<RemoteSyncResult>(); api.profile.mockReturnValueOnce(pending.promise);
    const saving = store.dispatch(retryCloudSync());
    store.dispatch(replaceMealState({ ...store.getState().meal, templates: [{ id: "local-new", name: "Unsent", mealType: "lunch", items: [], createdAt: BASE }] }));
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("New QA change")));
    pending.resolve({ ok: true, meta: { updatedAt: versions[0] } }); await saving;
    expect(api.meal).not.toHaveBeenCalled(); expect(api.pull).not.toHaveBeenCalled();
    expect(store.getState().meal.templates[0]?.id).toBe("local-new");
    expect(getSyncOutboxMeta().pendingChanges).toBe(2);
  });

  it("stops when another receipt updates metadata while a step is in flight", async () => {
    api.profile.mockImplementationOnce(async () => {
      writeCachedRemoteMeta({ updatedAt: NEWER }); return { ok: true, meta: { updatedAt: versions[0] } };
    });
    await store.dispatch(retryCloudSync());
    expect(api.meal).not.toHaveBeenCalled(); expect(getSyncOutboxMeta().pendingChanges).toBe(1);
  });

  it.each([OTHER_OWNER, "same-owner-relogin"])("ignores a previous login's write and reducer result after %s", async (change) => {
    const pending = deferred<RemoteSyncResult>(); api.profile.mockReturnValueOnce(pending.promise);
    const saving = store.dispatch(retryCloudSync());
    setCachedRemoteStateOwner(null);
    const nextId = change === OTHER_OWNER ? "continuity-other" : OWNER;
    setCachedRemoteStateOwner(nextId);
    store.dispatch(setCredentials({ user: { ...user, id: nextId }, syncMode: REMOTE_MODE, syncOutbox: clearSyncOutbox() }));
    const auth = store.getState().auth, cached = snapshot(NEWER); writeCachedRemoteSnapshot(cached);
    pending.resolve({ ok: true, meta: { updatedAt: versions[0] } }); await saving;
    expect(api.meal).not.toHaveBeenCalled(); expect(api.pull).not.toHaveBeenCalled();
    expect(store.getState().auth).toEqual(auth); expect(readCachedRemoteSnapshot()).toEqual(cached);
  });

  it("does not start two manual retry chains", async () => {
    const pending = deferred<RemoteSyncResult>(); api.profile.mockReturnValueOnce(pending.promise);
    const first = store.dispatch(retryCloudSync());
    store.dispatch(markSyncError("Another action is pending")); await store.dispatch(retryCloudSync());
    expect(api.profile).toHaveBeenCalledOnce();
    pending.resolve({ ok: false }); await first;
    expect(getSyncOutboxMeta().pendingChanges).toBe(1);
  });

  it("keeps new local changes when the final canonical read returns late", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const saving = store.dispatch(retryCloudSync());
    await vi.waitFor(() => expect(api.pull).toHaveBeenCalledOnce());
    const localMeal = { ...store.getState().meal, templates: [{ id: "read-race", name: "Unsent", mealType: "lunch" as const, items: [], createdAt: BASE }] };
    store.dispatch(replaceMealState(localMeal)); pending.resolve(snapshot()); await saving;
    expect(store.getState().meal.templates[0]?.id).toBe("read-race");
    expect(store.getState().water.consumedMl).toBe(0); expect(getSyncOutboxMeta().pendingChanges).toBe(1);
  });
});

describe("explicit snapshot discard continuity", () => {
  it("discards only the unchanged baseline after a canonical response", async () => {
    const result = await store.dispatch(pullLatestCloudSnapshot({ discardQueuedChanges: true }));
    expect(pullLatestCloudSnapshot.fulfilled.match(result)).toBe(true);
    expect(getSyncOutboxMeta().pendingChanges).toBe(0); expect(store.getState().water.consumedMl).toBe(750);
  });
  it("does not discard a new edit made during the explicit read", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const pulling = store.dispatch(pullLatestCloudSnapshot({ discardQueuedChanges: true }));
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("New during discard")));
    pending.resolve(snapshot()); await pulling;
    expect(getSyncOutboxMeta().pendingChanges).toBe(2); expect(store.getState().water.consumedMl).toBe(0);
  });
  it.each([OTHER_OWNER, "same-owner-relogin"])("does not apply an explicit read across %s", async (change) => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const pulling = store.dispatch(pullLatestCloudSnapshot({ discardQueuedChanges: true }));
    setCachedRemoteStateOwner(null); const id = change === OTHER_OWNER ? "read-other" : OWNER;
    setCachedRemoteStateOwner(id); store.dispatch(setCredentials({ user: { ...user, id }, syncMode: REMOTE_MODE, syncOutbox: clearSyncOutbox() }));
    const auth = store.getState().auth;
    pending.resolve(snapshot()); await pulling;
    expect(store.getState().auth).toEqual(auth); expect(store.getState().water.consumedMl).toBe(0);
  });
  it("rejects a snapshot older than metadata already received", async () => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const pulling = store.dispatch(pullLatestCloudSnapshot({ discardQueuedChanges: true }));
    writeCachedRemoteMeta({ updatedAt: NEWER }); pending.resolve(snapshot()); await pulling;
    expect(getSyncOutboxMeta().pendingChanges).toBe(1); expect(store.getState().water.consumedMl).toBe(0);
  });
});
