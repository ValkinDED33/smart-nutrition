import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { hydrateSyncOutbox, retryCloudSync, setCredentials } from "./authSlice";
import profileReducer, { setAssistantCustomization } from "@features/profile/profileSlice";
import mealReducer, { replaceMealState } from "@features/meal/mealSlice";
import waterReducer from "@features/water/waterSlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import communityReducer from "@features/community/communitySlice";
import companionReducer from "@features/companion/model/store";
import { clearSyncOutbox, enqueueSyncOutbox, getSyncOutboxMeta } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, readCachedRemoteSnapshot, setCachedRemoteStateOwner, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { createRemoteProfileSaveScope, type RemoteSyncResult } from "@shared/api/authRemote";
import { recoverLatestCloudSnapshotAfterConflict } from "./cloudConflictRecovery";
import { applyProfileActionInCloud, saveProfileAndUserToCloud, saveProfileAndUserToCloudWithConflictRebase, saveProfileStateToCloud, saveProfileStateToCloudWithConflictRebase } from "@features/profile/profileCloudSync";
import { saveWaterStateToCloud } from "@features/water/waterCloudSync";
import type { AppSnapshot } from "@shared/types/appSnapshot";

const api = vi.hoisted(() => ({ profile: vi.fn(), combined: vi.fn(), water: vi.fn(), pull: vi.fn() }));
vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(),
  syncRemoteProfileState: api.profile, syncRemoteProfileWithUser: api.combined, syncRemoteWaterState: api.water,
  pullRemoteAppSnapshot: api.pull }));
const OWNER = "recovery-a";
const OTHER = "recovery-b";
const REMOTE_MODE = "remote-cloud";
const BASE = "2026-12-13T10:00:00Z";
const SAVED = "2026-12-13T11:00:00Z";
const NEWER = "2026-12-13T12:00:00Z";
const user = { id: OWNER, name: "QA", email: "qa@example.test", age: 30, weight: 70, height: 175,
  gender: "male", activity: "moderate", goal: "maintain", role: "USER" } as const;
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer,
  water: waterReducer, fridge: fridgeReducer, community: communityReducer, companion: companionReducer } });
let store: ReturnType<typeof createStore>;
const snapshot = (updatedAt = SAVED): AppSnapshot => ({ ...store.getState(), updatedAt });
const operations = [
  { name: "profile", run: () => saveProfileStateToCloud(store.dispatch, store.getState().profile) },
  { name: "profile rebase", run: () => saveProfileStateToCloudWithConflictRebase(store.dispatch, store.getState().profile, store.getState().profile) },
  { name: "combined", run: () => saveProfileAndUserToCloud(store.dispatch, user, store.getState().profile) },
  { name: "combined rebase", run: () => saveProfileAndUserToCloudWithConflictRebase(store.dispatch, user, store.getState().profile, (fresh) => fresh) },
  { name: "profile action", run: () => applyProfileActionInCloud(store.dispatch, store.getState().profile, setAssistantCustomization({ name: "QA helper" })) },
  { name: "water", run: () => saveWaterStateToCloud(store.dispatch, store.getState().water) },
];
beforeEach(() => {
  vi.resetAllMocks(); clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER); clearSyncOutbox(); store = createStore();
  store.dispatch(setCredentials({ user, syncMode: REMOTE_MODE, syncOutbox: clearSyncOutbox() }));
  writeCachedRemoteSnapshot(snapshot(BASE));
  api.profile.mockImplementation(async (profile) => ({ ok: true, profile, meta: { updatedAt: SAVED } }));
  api.combined.mockImplementation(async (savedUser, profile) => ({ ok: true, user: savedUser, profile, meta: { updatedAt: SAVED } }));
  api.water.mockResolvedValue({ ok: true, meta: { updatedAt: SAVED } });
});
afterEach(() => { setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); });
const queue = () => { const outbox = enqueueSyncOutbox("Pending food change"); store.dispatch(hydrateSyncOutbox(outbox)); return outbox; };
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};

describe("one slice cannot confirm or discard other unsaved work", () => {
  it.each(operations)("keeps pending food and error status after successful $name", async ({ run }) => {
    const pending = queue(); const meal = store.getState().meal; await run();
    expect(getSyncOutboxMeta()).toEqual(pending); expect(store.getState().auth.syncOutbox).toEqual(pending);
    expect(store.getState().auth.syncStatus).toBe("error"); expect(store.getState().meal).toBe(meal);
  });

  it.each(["profile", "water"])("does not clear a failure queued while %s was in flight", async (kind) => {
    const pending = deferred<RemoteSyncResult>();
    if (kind === "profile") api.profile.mockReturnValueOnce(pending.promise); else api.water.mockReturnValueOnce(pending.promise);
    const task = kind === "profile" ? operations[0]!.run() : operations[5]!.run();
    const outbox = queue(); pending.resolve({ ok: true, profile: store.getState().profile, meta: { updatedAt: SAVED } }); await task;
    expect(getSyncOutboxMeta()).toEqual(outbox); expect(store.getState().auth.syncStatus).toBe("error");
  });

  it.each(operations.flatMap((operation) => ["success", "failure"].flatMap((outcome) => [false, true].map((relogin) => ({ ...operation, outcome, relogin }))) ))(
    "ignores old-owner $name completion ($outcome, relogin=$relogin)", async ({ name, run, outcome, relogin }) => {
      const pending = deferred<RemoteSyncResult & { user?: typeof user }>();
      if (name.startsWith("combined")) api.combined.mockReturnValueOnce(pending.promise);
      else if (name === "water") api.water.mockReturnValueOnce(pending.promise);
      else api.profile.mockReturnValueOnce(pending.promise);
      const task = run();
      setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(relogin ? OWNER : OTHER);
      store.dispatch(setCredentials({ user: { ...user, id: relogin ? OWNER : OTHER }, syncMode: REMOTE_MODE, syncOutbox: clearSyncOutbox() }));
      queue(); const state = store.getState(), outbox = getSyncOutboxMeta();
      pending.resolve(outcome === "success" ? { ok: true, user, profile: state.profile, meta: { updatedAt: SAVED } } : { ok: false, code: "STATE_CONFLICT" });
      await expect(task).rejects.toThrow();
      expect(store.getState()).toEqual(state); expect(getSyncOutboxMeta()).toEqual(outbox);
      expect(api.pull).not.toHaveBeenCalled();
    }
  );

  it("refuses automatic recovery before transport when food is pending", async () => {
    const outbox = queue(); const before = store.getState().meal;
    await expect(recoverLatestCloudSnapshotAfterConflict(store.dispatch)).rejects.toThrow();
    expect(api.pull).not.toHaveBeenCalled(); expect(store.getState().meal).toBe(before);
    expect(getSyncOutboxMeta()).toEqual(outbox);
  });

  it("does not start a competing recovery read during the existing manual retry chain", async () => {
    store.dispatch(retryCloudSync.pending("manual-retry", undefined));
    const meal = store.getState().meal;
    await expect(recoverLatestCloudSnapshotAfterConflict(store.dispatch)).rejects.toThrow();
    expect(api.pull).not.toHaveBeenCalled(); expect(store.getState().meal).toBe(meal);
    expect(store.getState().auth.activeSyncRequestId).toBe("manual-retry");
  });

  it.each(["profile", "combined"])("does not replay a conflicting %s save across pending food", async (kind) => {
    const outbox = queue();
    if (kind === "profile") api.profile.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    else api.combined.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    await expect(kind === "profile" ? operations[1]!.run() : operations[3]!.run()).rejects.toThrow();
    expect(kind === "profile" ? api.profile : api.combined).toHaveBeenCalledOnce();
    expect(api.pull).not.toHaveBeenCalled(); expect(getSyncOutboxMeta()).toEqual(outbox);
  });

  it.each(["meal edit", "queued failure", "newer cloud version", "other-account", "relogin"])("rejects a recovery read superseded by %s", async (change) => {
    const pending = deferred<AppSnapshot>(); api.pull.mockReturnValueOnce(pending.promise);
    const scope = createRemoteProfileSaveScope(OWNER);
    const task = recoverLatestCloudSnapshotAfterConflict(store.dispatch, scope);
    expect(api.pull).toHaveBeenCalledOnce(); const incoming = snapshot();
    if (change === "meal edit") store.dispatch(replaceMealState({ ...store.getState().meal, templates: [{ id: "local", name: "Local draft", mealType: "lunch", items: [], createdAt: BASE }] }));
    else if (change === "queued failure") queue();
    else if (change === "newer cloud version") writeCachedRemoteSnapshot(snapshot(NEWER));
    else {
      setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(change === "relogin" ? OWNER : OTHER);
      store.dispatch(setCredentials({ user: { ...user, id: change === "relogin" ? OWNER : OTHER }, syncMode: REMOTE_MODE, syncOutbox: clearSyncOutbox() }));
    }
    const meal = store.getState().meal, cached = readCachedRemoteSnapshot(), outbox = getSyncOutboxMeta();
    pending.resolve(incoming); await expect(task).rejects.toThrow();
    expect(store.getState().meal).toBe(meal); expect(readCachedRemoteSnapshot()).toEqual(cached);
    expect(getSyncOutboxMeta()).toEqual(outbox);
  });

  it.each([
    { slice: "profile" as const, missing: { profile: null } },
    { slice: "water" as const, missing: { water: null } },
    { slice: "fridge" as const, missing: { fridge: null } },
  ])("rejects recovery without the required $slice and does not hydrate defaults", async ({ slice, missing }) => {
    const before = store.getState(); api.pull.mockResolvedValueOnce({ ...snapshot(), ...missing });
    await expect(recoverLatestCloudSnapshotAfterConflict(store.dispatch, createRemoteProfileSaveScope(OWNER), [slice])).rejects.toThrow();
    expect(store.getState().profile).toBe(before.profile); expect(store.getState().meal).toBe(before.meal);
    expect(store.getState().water).toBe(before.water); expect(store.getState().fridge).toBe(before.fridge);
    expect(readCachedRemoteSnapshot()?.updatedAt).toBe(BASE);
  });

  it("applies an unchanged owner-bound canonical recovery through the existing reader", async () => {
    const fresh = { ...snapshot(), profile: { ...store.getState().profile, dailyCalories: 2345 } };
    api.pull.mockResolvedValueOnce(fresh);
    expect(await recoverLatestCloudSnapshotAfterConflict(store.dispatch, undefined, ["profile"])).toEqual(fresh);
    expect(store.getState().profile.dailyCalories).toBe(2345); expect(readCachedRemoteSnapshot()).toEqual(fresh);
    expect(store.getState().auth.syncStatus).toBe("synced");
    expect(store.getState().auth.syncToast).toBeNull();
    expect(api.profile).not.toHaveBeenCalled(); expect(api.combined).not.toHaveBeenCalled();
    expect(api.pull).toHaveBeenCalledWith({ force: true, cacheResult: false, scope: expect.objectContaining({ expectedUserId: OWNER }) });
  });
});
