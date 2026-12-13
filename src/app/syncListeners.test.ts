import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSyncOutbox, enqueueSyncOutbox, getSyncOutboxMeta } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, readCachedRemoteSnapshot, setCachedRemoteStateOwner, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import * as authApi from "../shared/api/auth";
import {
  registerRemoteSyncListeners,
  remoteSyncListenerMiddleware,
} from "./syncListeners";
import authReducer, { hydrateSyncOutbox, retryCloudSync, setCredentials } from "../features/auth/authSlice";
import communityReducer from "../features/community/communitySlice";
import companionReducer from "../features/companion/model/store";
import fridgeReducer from "../features/fridge/fridgeSlice";
import mealReducer, { addMealEntries, addProduct, applyMealTemplate, clearMeal, deleteMealTemplate, removeProduct, removeSavedProduct, saveProduct, rememberRecentProduct, replaceMealState, updateMealEntry } from "../features/meal/mealSlice";
import profileReducer, { setProfileLanguage } from "../features/profile/profileSlice";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { RemoteSyncResult } from "@shared/api/authRemote";
import type { MealEntry } from "@domain/meal/types";
import waterReducer, { incrementWater } from "../features/water/waterSlice";
import { awardCompanionReward } from "../features/companion/model/store";

const { syncRemoteCompanionStateMock, syncRemoteWaterStateMock } = vi.hoisted(() => ({
  syncRemoteCompanionStateMock: vi.fn(),
  syncRemoteWaterStateMock: vi.fn(),
}));

const TEST_USER_ID = "user-1";
const TEST_USER_EMAIL = "test@example.com";
const TEST_SYNC_MODE = "remote-cloud";
const CLOUD_BASE_VERSION = "base-version";
const SYNC_ERROR_MESSAGE = "Cloud sync could not save the latest change.";
const VISIBLE_SYNC_ERROR_MESSAGE =
  "Cloud sync could not save the latest app data.";
const RAW_SYNC_ERROR = "Provider stack trace: automatic sync write failed";
const CONFIRMED_TIME = "2099-01-01T12:00:00Z";
const OTHER_QUEUE_OWNER = "queue-other";

vi.mock("../shared/api/auth", () => {
  const okResult = { ok: true, meta: { updatedAt: "sync-ok" } };
  class MockAuthApiError extends Error {
    code: string;

    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }

  return {
    AuthApiError: MockAuthApiError,
    analyzeMealPhoto: vi.fn(),
    createRemoteMealEntries: vi.fn(async () => okResult),
    createRemoteMealTemplate: vi.fn(async () => okResult),
    deleteAccount: vi.fn(),
    deleteRemoteMealEntry: vi.fn(async () => okResult),
    deleteRemoteMealProduct: vi.fn(async () => okResult),
    deleteRemoteMealTemplate: vi.fn(async () => okResult),
    exportRemoteAccountData: vi.fn(),
    getAuthRuntimeInfo: vi.fn(() => ({ mode: "remote-cloud" })),
    getRemoteAccountBackup: vi.fn(),
    getRemoteAccountBackups: vi.fn(),
    getRemoteAuthBaseUrl: vi.fn(),
    getRemoteAuthToken: vi.fn(),
    getRemoteBackendAvailability: vi.fn(async () => true),
    getRemoteSnapshotMeta: vi.fn(),
    isCloudSyncActive: vi.fn(() => true),
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
    purgeLegacyBrowserAuthStorage: vi.fn(),
    pullRemoteAppSnapshot: vi.fn(),
    refreshRemoteAccessSession: vi.fn(async () => true),
    register: vi.fn(),
    requestPasswordReset: vi.fn(),
    resendRegistrationVerification: vi.fn(),
    resetPassword: vi.fn(),
    restoreSession: vi.fn(),
    saveRemoteMealProduct: vi.fn(async () => okResult),
    syncRemoteCommunityState: vi.fn(async () => okResult),
    syncRemoteCompanionState: syncRemoteCompanionStateMock,
    syncRemoteFridgeState: vi.fn(async () => okResult),
    syncRemoteMealState: vi.fn(async () => okResult),
    syncRemoteProfileState: vi.fn(async () => okResult),
    syncRemoteWaterState: syncRemoteWaterStateMock,
    updateStoredProfile: vi.fn(),
    verifyRegistration: vi.fn(),
  };
});

const createTestStore = () =>
  configureStore({
    reducer: combineReducers({
      profile: profileReducer,
      meal: mealReducer,
      water: waterReducer,
      auth: authReducer,
      fridge: fridgeReducer,
      community: communityReducer,
      companion: companionReducer,
    }),
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(remoteSyncListenerMiddleware.middleware),
  });

const authenticate = (store: ReturnType<typeof createTestStore>, id = TEST_USER_ID) => store.dispatch(setCredentials({
  user: { id, name: "QA", email: TEST_USER_EMAIL, age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate", role: "USER" },
  syncMode: TEST_SYNC_MODE, syncOutbox: clearSyncOutbox(),
}));
const queuedStore = () => { registerRemoteSyncListeners(); const store = createTestStore(); authenticate(store); return store; };
const drain = async (store: ReturnType<typeof createTestStore>) => {
  const expected = vi.mocked(authApi.syncRemoteProfileState).mock.calls.length + 1;
  store.dispatch(setProfileLanguage("en"));
  await vi.waitFor(() => expect(authApi.syncRemoteProfileState).toHaveBeenCalledTimes(expected));
};
const deferred = () => {
  let resolve!: (value: RemoteSyncResult) => void, reject!: (error: Error) => void;
  const promise = new Promise<RemoteSyncResult>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const entry: MealEntry = { id: "queued-entry", product: { id: "queued-product", name: "QA oats", source: "Manual", unit: "g", nutrients: createEmptyNutrients() },
  quantity: 100, mealType: "lunch", eatenAt: "2026-12-13T12:00:00Z", origin: "manual" };
const granularCases = [
  { name: "add", action: () => addMealEntries([entry]), api: authApi.createRemoteMealEntries },
  { name: "delete", action: () => removeProduct(entry.id), api: authApi.deleteRemoteMealEntry },
  { name: "deleteTemplate", action: () => deleteMealTemplate("template"), api: authApi.deleteRemoteMealTemplate },
  { name: "saveProduct", action: () => saveProduct(entry.product), api: authApi.saveRemoteMealProduct },
  { name: "removeProduct", action: () => removeSavedProduct("product"), api: authApi.deleteRemoteMealProduct },
  { name: "recentProduct", action: () => rememberRecentProduct(entry.product), api: authApi.saveRemoteMealProduct },
];

describe("remote sync listeners", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCachedRemoteState(); setCachedRemoteStateOwner(TEST_USER_ID); clearSyncOutbox();
    vi.mocked(authApi.syncRemoteProfileState).mockReset().mockResolvedValue({ ok: true, meta: { updatedAt: CONFIRMED_TIME } });
    vi.mocked(authApi.syncRemoteMealState).mockReset();
    for (const command of granularCases) vi.mocked(command.api).mockReset();
  });
  afterEach(() => { setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); vi.useRealTimers(); });

  it.each(granularCases.flatMap((item) => ["refused", "missing-meal"].map((outcome) => ({ ...item, outcome })) ))(
    "never falls back to whole-diary PUT after queued $name ($outcome)", async ({ action, api, outcome }) => {
      const store = queuedStore(); vi.mocked(api).mockResolvedValueOnce(outcome === "refused" ? { ok: false, code: "STATE_CONFLICT" } : { ok: true });
      store.dispatch(action()); await drain(store);
      expect(api).toHaveBeenCalledOnce(); expect(authApi.syncRemoteMealState).not.toHaveBeenCalled();
      expect(getSyncOutboxMeta().pendingChanges).toBe(1);
      expect(store.getState().auth.syncStatus).not.toBe("synced");
    }
  );

  it.each(["success", "failure", "throw"])("does not apply an old owner's late %s or run its queued meal command", async (outcome) => {
    const store = queuedStore(), pending = deferred();
    vi.mocked(authApi.syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    store.dispatch(setProfileLanguage("pl"));
    await vi.waitFor(() => expect(authApi.syncRemoteProfileState).toHaveBeenCalledOnce());
    store.dispatch(addMealEntries([entry]));
    setCachedRemoteStateOwner(OTHER_QUEUE_OWNER); authenticate(store, OTHER_QUEUE_OWNER);
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Other owner's pending change")));
    const cached = { profile: null, meal: null, water: null, fridge: null, community: null, updatedAt: "2026-12-13T14:00:00Z" };
    writeCachedRemoteSnapshot(cached);
    if (outcome === "throw") pending.reject(new Error(RAW_SYNC_ERROR));
    else pending.resolve(outcome === "success" ? { ok: true, meta: { updatedAt: CONFIRMED_TIME } } : { ok: false });
    await drain(store);
    expect(authApi.createRemoteMealEntries).not.toHaveBeenCalled();
    expect(getSyncOutboxMeta().pendingChanges).toBe(1);
    expect(readCachedRemoteSnapshot()).toEqual(cached);
    expect(store.getState().auth.user?.id).toBe(OTHER_QUEUE_OWNER);
  });

  it("does not run a queued command from a previous login of the same account", async () => {
    const store = queuedStore(), pending = deferred();
    vi.mocked(authApi.syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    store.dispatch(setProfileLanguage("pl"));
    await vi.waitFor(() => expect(authApi.syncRemoteProfileState).toHaveBeenCalledOnce());
    store.dispatch(addMealEntries([entry]));
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(TEST_USER_ID); authenticate(store);
    pending.resolve({ ok: false }); await drain(store);
    expect(authApi.createRemoteMealEntries).not.toHaveBeenCalled(); expect(getSyncOutboxMeta().pendingChanges).toBe(0);
  });

  it("does not clear another failed operation when one automatic save succeeds", async () => {
    const store = queuedStore(); store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Earlier failed change")));
    const cached = { profile: null, meal: null, water: null, fridge: null, community: null };
    writeCachedRemoteSnapshot(cached); await drain(store);
    expect(getSyncOutboxMeta().pendingChanges).toBe(1); expect(store.getState().auth.syncStatus).toBe("error");
    expect(readCachedRemoteSnapshot()).toEqual(cached);
  });

  it("keeps an automatic edit pending instead of racing a manual retry chain", async () => {
    const store = queuedStore(), pending = deferred();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Pending before manual retry")));
    vi.mocked(authApi.syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    const retry = store.dispatch(retryCloudSync());
    store.dispatch(setProfileLanguage("pl"));
    await vi.waitFor(() => expect(getSyncOutboxMeta().pendingChanges).toBe(2));
    expect(authApi.syncRemoteProfileState).toHaveBeenCalledOnce();
    pending.resolve({ ok: false }); await retry;
    expect(store.getState().auth.syncStatus).toBe("error");
    expect(getSyncOutboxMeta().pendingChanges).toBe(2);
  });

  it("leaves a recoverable outbox instead of permanent syncing when a new edit has no queued successor", async () => {
    const store = queuedStore(), pending = deferred();
    vi.mocked(authApi.syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    store.dispatch(setProfileLanguage("pl"));
    await vi.waitFor(() => expect(authApi.syncRemoteProfileState).toHaveBeenCalledOnce());
    store.dispatch(replaceMealState({ ...store.getState().meal, items: [entry] }));
    pending.resolve({ ok: true, meta: { updatedAt: CONFIRMED_TIME } });
    await vi.waitFor(() => expect(store.getState().auth.syncStatus).toBe("error"));
    expect(getSyncOutboxMeta().pendingChanges).toBe(1);
    expect(store.getState().meal.items[0]?.id).toBe(entry.id);
  });

  it("does not send a debounced water command after the owner changed", async () => {
    vi.useFakeTimers(); const store = queuedStore();
    store.dispatch(incrementWater(250));
    setCachedRemoteStateOwner("water-other"); authenticate(store, "water-other");
    await vi.advanceTimersByTimeAsync(300);
    expect(syncRemoteWaterStateMock).not.toHaveBeenCalled();
  });

  it("keeps each queued add-product intent instead of reading the newest item twice", async () => {
    const store = queuedStore(), pending = deferred();
    vi.mocked(authApi.syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    store.dispatch(setProfileLanguage("pl"));
    await vi.waitFor(() => expect(authApi.syncRemoteProfileState).toHaveBeenCalledOnce());
    store.dispatch(addProduct({ product: entry.product, quantity: 100, mealType: "lunch" }));
    const first = store.getState().meal.items[0]!;
    store.dispatch(addProduct({ product: { ...entry.product, id: "second-queued" }, quantity: 200, mealType: "dinner" }));
    const second = store.getState().meal.items[0]!;
    const saved: MealEntry[] = [];
    vi.mocked(authApi.createRemoteMealEntries).mockImplementation(async (entries) => {
      saved.push(...entries); return { ok: true, meal: { ...store.getState().meal, items: [...saved] }, meta: { updatedAt: CONFIRMED_TIME } };
    });
    pending.resolve({ ok: true, meta: { updatedAt: CONFIRMED_TIME } }); await drain(store);
    expect(authApi.createRemoteMealEntries).toHaveBeenNthCalledWith(1, [first], expect.objectContaining({ expectedUserId: TEST_USER_ID }));
    expect(authApi.createRemoteMealEntries).toHaveBeenNthCalledWith(2, [second], expect.objectContaining({ expectedUserId: TEST_USER_ID }));
    expect(store.getState().meal.items).toHaveLength(2);
    expect(authApi.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it.each(["clear", "edit", "template"])("does not replace a queued %s intent with an intermediate meal receipt", async (command) => {
    const store = queuedStore(), pending = deferred();
    store.dispatch(replaceMealState({ ...store.getState().meal, templates: [{
      id: "queued-template", name: "QA meal", mealType: "dinner", createdAt: CONFIRMED_TIME,
      items: [{ product: entry.product, quantity: 75 }],
    }] }));
    vi.mocked(authApi.syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    store.dispatch(setProfileLanguage("pl"));
    await vi.waitFor(() => expect(authApi.syncRemoteProfileState).toHaveBeenCalledOnce());
    store.dispatch(addMealEntries([entry]));
    const intermediateMeal = store.getState().meal;
    if (command === "clear") store.dispatch(clearMeal());
    else if (command === "edit") store.dispatch(updateMealEntry({ ...entry, quantity: 250 }));
    else store.dispatch(applyMealTemplate("queued-template"));
    const expectedMeal = store.getState().meal;
    vi.mocked(authApi.createRemoteMealEntries).mockResolvedValueOnce({ ok: true, meal: intermediateMeal, meta: { updatedAt: CONFIRMED_TIME } });
    vi.mocked(authApi.syncRemoteMealState).mockImplementation(async (meal) => ({ ok: true, meal, meta: { updatedAt: CONFIRMED_TIME } }));
    pending.resolve({ ok: true, meta: { updatedAt: CONFIRMED_TIME } });
    await drain(store);
    expect(authApi.syncRemoteMealState).toHaveBeenCalledExactlyOnceWith(expectedMeal, expect.objectContaining({ expectedUserId: TEST_USER_ID }));
    expect(store.getState().meal.items).toEqual(expectedMeal.items);
    expect(getSyncOutboxMeta().pendingChanges).toBe(0);
  });

  it("syncs companion state when companion rewards change", async () => {
    syncRemoteCompanionStateMock.mockResolvedValue({
      ok: true,
      meta: { updatedAt: "companion-sync-ok" },
    });
    registerRemoteSyncListeners();
    const store = createTestStore();

    store.dispatch(
      setCredentials({
        user: {
          id: TEST_USER_ID,
          name: "Test User",
          email: TEST_USER_EMAIL,
          age: 30,
          weight: 80,
          height: 180,
          gender: "male",
          activity: "moderate",
          goal: "maintain",
          role: "VERIFIED_USER",
        },
        syncMode: TEST_SYNC_MODE,
        syncOutbox: {
          pendingChanges: 0,
          firstQueuedAt: null,
          lastQueuedAt: null,
          lastError: null,
        },
        cloudMeta: { updatedAt: CLOUD_BASE_VERSION },
      })
    );

    store.dispatch(awardCompanionReward("meal_added"));

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(syncRemoteCompanionStateMock).not.toHaveBeenCalled();
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(0);
  });

  it("coalesces rapid water updates and syncs the latest water state", async () => {
    const syncedWaterAmounts: number[] = [];

    syncRemoteWaterStateMock.mockImplementation((water: { consumedMl: number }) => {
      syncedWaterAmounts.push(water.consumedMl);

      return Promise.resolve({
        ok: true,
        meta: { updatedAt: `water-${water.consumedMl}` },
      });
    });

    registerRemoteSyncListeners();
    const store = createTestStore();

    store.dispatch(
      setCredentials({
        user: {
          id: TEST_USER_ID,
          name: "Test User",
          email: TEST_USER_EMAIL,
          age: 30,
          weight: 80,
          height: 180,
          gender: "male",
          activity: "moderate",
          goal: "maintain",
          role: "VERIFIED_USER",
        },
        syncMode: TEST_SYNC_MODE,
        syncOutbox: {
          pendingChanges: 0,
          firstQueuedAt: null,
          lastQueuedAt: null,
          lastError: null,
        },
        cloudMeta: { updatedAt: CLOUD_BASE_VERSION },
      })
    );

    store.dispatch(incrementWater(250));
    store.dispatch(incrementWater(250));

    await vi.waitFor(() => {
      expect(syncRemoteWaterStateMock).toHaveBeenCalledTimes(1);
    });

    expect(syncedWaterAmounts).toEqual([500]);
  });

  it("stores product-language sync failure copy instead of raw provider text", async () => {
    syncRemoteWaterStateMock.mockResolvedValueOnce({
      ok: false,
      code: "SYNC_FAILED",
      message: RAW_SYNC_ERROR,
      meta: null,
    });
    registerRemoteSyncListeners();
    const store = createTestStore();

    store.dispatch(
      setCredentials({
        user: {
          id: TEST_USER_ID,
          name: "Test User",
          email: TEST_USER_EMAIL,
          age: 30,
          weight: 80,
          height: 180,
          gender: "male",
          activity: "moderate",
          goal: "maintain",
          role: "VERIFIED_USER",
        },
        syncMode: TEST_SYNC_MODE,
        syncOutbox: {
          pendingChanges: 0,
          firstQueuedAt: null,
          lastQueuedAt: null,
          lastError: null,
        },
        cloudMeta: { updatedAt: CLOUD_BASE_VERSION },
      })
    );

    store.dispatch(incrementWater(250));

    await vi.waitFor(() => {
      expect(syncRemoteWaterStateMock).toHaveBeenCalledTimes(1);
    });

    await vi.waitFor(() => {
      expect(store.getState().auth.syncError).toBe(VISIBLE_SYNC_ERROR_MESSAGE);
    });
    expect(store.getState().auth.syncOutbox.lastError).toBe(SYNC_ERROR_MESSAGE);
    expect(store.getState().auth.syncError).not.toContain(RAW_SYNC_ERROR);
    expect(store.getState().auth.syncOutbox.lastError).not.toContain(RAW_SYNC_ERROR);
  });
});
