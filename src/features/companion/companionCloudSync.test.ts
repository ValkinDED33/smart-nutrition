import { configureStore } from "@reduxjs/toolkit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@domain/user/types";
import type { CompanionProgressReceipt } from "@shared/api/companion";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import authReducer, { hydrateSyncOutbox, setCredentials } from "@features/auth/authSlice";
import profileReducer from "@features/profile/profileSlice";
import mealReducer from "@features/meal/mealSlice";
import waterReducer from "@features/water/waterSlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import communityReducer from "@features/community/communitySlice";
import companionReducer, { awardCompanionReward, hydrateCompanionState, normalizeCompanionState } from "./model/store";
import { applyCompanionRewardInCloud, applyCompanionShopSelectionInCloud, hydrateCanonicalCompanion } from "./companionCloudSync";

const api = vi.hoisted(() => ({ progress: vi.fn(), select: vi.fn() }));
vi.mock("@shared/api/companion", async (importOriginal) => ({
  ...await importOriginal<typeof import("@shared/api/companion")>(), companionApi: api,
}));
const OWNER = "qa-companion-A";
const NEON_ITEM = "robot-neon";
const OTHER_OWNER = "qa-companion-B";
const CREATED_AT = "2026-11-08T08:00:00.000Z";
const CONFIRMED_AT = "2026-11-08T09:00:00.000Z";
const user: User = { id: OWNER, name: "QA", email: "qa-companion@example.test", age: 30, weight: 70,
  height: 170, gender: "male", activity: "moderate", goal: "maintain", role: "USER" };
const createStore = () => {
  const store = configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer,
    water: waterReducer, fridge: fridgeReducer, community: communityReducer, companion: companionReducer } });
  store.dispatch(setCredentials({ user, syncMode: "remote-cloud", cloudMeta: { updatedAt: CREATED_AT }, syncOutbox: store.getState().auth.syncOutbox }));
  return store;
};
const receipt = (revision = 2, overrides: Partial<CompanionProgressReceipt> = {}): CompanionProgressReceipt => ({
  userId: OWNER, companion: normalizeCompanionState({ xp: 10, coins: 2, createdAt: CREATED_AT,
    updatedAt: CONFIRMED_AT, serverUserId: OWNER, serverRevision: revision }),
  companionKind: null, revision, awardedEvents: ["meal_added"], changed: true,
  meta: { updatedAt: CONFIRMED_AT }, ...overrides,
});
const deferred = () => {
  let resolve!: (value: CompanionProgressReceipt) => void;
  const promise = new Promise<CompanionProgressReceipt>((done) => { resolve = done; });
  return { promise, resolve };
};

describe("canonical companion receipts", () => {
  it("does not let legacy reducer actions or an unversioned snapshot change confirmed money", () => {
    const store = createStore();
    store.dispatch(hydrateCompanionState(receipt().companion));
    const before = store.getState().companion;
    store.dispatch(awardCompanionReward("onboarding_completed"));
    store.dispatch({ type: "companion/purchaseCompanionItem", payload: NEON_ITEM });
    store.dispatch({ type: "companion/equipCompanionItem", payload: NEON_ITEM });
    store.dispatch(hydrateCompanionState({ xp: 99999, coins: 99999 }));
    expect(store.getState().companion).toEqual(before);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    setCachedRemoteStateOwner(OWNER);
    clearCachedRemoteState();
  });

  it("does not add local XP before a server receipt or clear unrelated queued changes", async () => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox({ ...store.getState().auth.syncOutbox, pendingChanges: 3 }));
    const pending = deferred();
    api.progress.mockReturnValueOnce(pending.promise);
    const action = applyCompanionRewardInCloud(store.dispatch, { userId: OWNER }, "meal_added");
    expect(store.getState().companion.xp).toBe(0);
    expect(api.progress).toHaveBeenCalledWith(OWNER, undefined);
    pending.resolve(receipt());
    await action;
    expect(store.getState().companion).toMatchObject({ xp: 10, coins: 2, serverRevision: 2, serverUserId: OWNER });
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(3);
  });

  it("applies exactly the repeated canonical balance, without recalculating a reward", async () => {
    const store = createStore();
    api.progress.mockResolvedValue(receipt(2, { awardedEvents: [], changed: false }));
    await applyCompanionRewardInCloud(store.dispatch, { userId: OWNER }, "meal_added");
    await applyCompanionRewardInCloud(store.dispatch, { userId: OWNER }, "meal_added");
    expect(store.getState().companion).toMatchObject({ xp: 10, coins: 2 });
  });

  it("sends only the chosen item ID and updates appearance after confirmation", async () => {
    const store = createStore();
    const pending = deferred();
    api.select.mockReturnValueOnce(pending.promise);
    const item = { id: NEON_ITEM, price: -100000 };
    const action = applyCompanionShopSelectionInCloud(store.dispatch, { userId: OWNER }, item);
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
    expect(api.select).toHaveBeenCalledWith(OWNER, item.id);
    const confirmed = receipt(3, { companionKind: "robot_neon" });
    confirmed.companion.ownedItemIds = [item.id];
    confirmed.companion.equippedItemIds = [item.id];
    pending.resolve(confirmed);
    await action;
    expect(store.getState().profile.assistant.companionKind).toBe("robot_neon");
    expect(store.getState().companion.coins).toBe(2);
  });

  it("keeps state unchanged on refusal or unavailable progress", async () => {
    const store = createStore();
    const previous = store.getState().companion;
    api.select.mockRejectedValueOnce(new Error("private provider failure"));
    await expect(applyCompanionShopSelectionInCloud(store.dispatch, { userId: OWNER }, { id: NEON_ITEM })).rejects.toThrow();
    expect(store.getState().companion).toBe(previous);
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
  });

  it("refuses to start for the wrong account", async () => {
    const store = createStore();
    await expect(applyCompanionRewardInCloud(store.dispatch, { userId: OTHER_OWNER }, "meal_added")).rejects.toThrow("COMPANION_ACCOUNT_CHANGED");
    expect(api.progress).not.toHaveBeenCalled();
  });

  it("refuses a late response after account switching", async () => {
    const store = createStore();
    const pending = deferred();
    api.progress.mockReturnValueOnce(pending.promise);
    const action = applyCompanionRewardInCloud(store.dispatch, { userId: OWNER }, "water_logged");
    store.dispatch(setCredentials({ user: { ...user, id: OTHER_OWNER }, syncMode: "remote-cloud", syncOutbox: store.getState().auth.syncOutbox }));
    store.dispatch(hydrateCompanionState({ ...receipt().companion, serverUserId: OTHER_OWNER, coins: 50 }));
    pending.resolve(receipt());
    await expect(action).rejects.toThrow("COMPANION_ACCOUNT_CHANGED");
    expect(store.getState().companion).toMatchObject({ serverUserId: OTHER_OWNER, coins: 50 });
  });

  it("does not replace a newer companion revision with an older response", async () => {
    const store = createStore();
    store.dispatch(hydrateCompanionState({ ...receipt(4).companion, coins: 20 }));
    api.progress.mockResolvedValueOnce(receipt(3));
    await expect(applyCompanionRewardInCloud(store.dispatch, { userId: OWNER }, "meal_added")).rejects.toThrow("COMPANION_RESPONSE_STALE");
    expect(store.getState().companion).toMatchObject({ coins: 20, serverRevision: 4 });
  });

  it("ignores missing, foreign and stale optional progress on a confirmed primary action", () => {
    const store = createStore();
    const previous = store.getState().companion;
    expect(hydrateCanonicalCompanion(store.dispatch, undefined)).toBe(false);
    expect(hydrateCanonicalCompanion(store.dispatch, { ...receipt().companion, serverUserId: OTHER_OWNER })).toBe(false);
    expect(store.getState().companion).toBe(previous);
    expect(hydrateCanonicalCompanion(store.dispatch, receipt().companion)).toBe(true);
    expect(hydrateCanonicalCompanion(store.dispatch, { ...receipt(1).companion, xp: 0 })).toBe(false);
    expect(store.getState().companion.xp).toBe(10);
  });
});
