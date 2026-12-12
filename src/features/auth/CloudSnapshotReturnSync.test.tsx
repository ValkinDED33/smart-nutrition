// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { hydrateSyncOutbox, markSyncStarted, markSyncSuccess, setCredentials } from "./authSlice";
import profileReducer from "@features/profile/profileSlice";
import mealReducer from "@features/meal/mealSlice";
import waterReducer, { replaceWaterState } from "@features/water/waterSlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import communityReducer from "@features/community/communitySlice";
import companionReducer from "@features/companion/model/store";
import type { AppSnapshot } from "@shared/types/appSnapshot";
import { clearSyncOutbox, enqueueSyncOutbox } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, readCachedRemoteSnapshot, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { CloudSnapshotReturnSync } from "./CloudSnapshotReturnSync";

const api = vi.hoisted(() => ({ pull: vi.fn(), language: "en" as "uk" | "pl" | "en" }));
vi.mock("@shared/api/auth", async (original) => ({
  ...await original<typeof import("@shared/api/auth")>(), pullRemoteAppSnapshot: api.pull,
}));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: api.language }) }));
const OWNER = "return-owner";
const SECOND_OWNER = "return-owner-b";
const CLOUD_TIME = "2026-12-12T12:00:00Z";
const ERROR_TEXT = "Could not refresh your data";
const user = { id: OWNER, name: "Return QA", email: "return@example.test", role: "USER" as const,
  age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer,
  water: waterReducer, fridge: fridgeReducer, community: communityReducer, companion: companionReducer } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>, mounted: boolean;
const snapshot = (consumedMl = 750): AppSnapshot => ({ profile: store.getState().profile, meal: store.getState().meal,
  water: { ...store.getState().water, consumedMl }, fridge: null, community: null, updatedAt: CLOUD_TIME });
const render = async (paused = false) => {
  await act(async () => root.render(<Provider store={store}><AppThemeProvider>
    <CloudSnapshotReturnSync paused={paused} />
  </AppThemeProvider></Provider>));
  mounted = true;
};
const leave = () => act(async () => window.dispatchEvent(new Event("blur")));
const resume = () => act(async () => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
const retry = () => container.querySelector<HTMLButtonElement>("button")!;
const pendingSnapshot = () => {
  let resolve!: (value: AppSnapshot | null) => void;
  const promise = new Promise<AppSnapshot | null>((done) => { resolve = done; });
  return { promise, resolve };
};
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); api.language = "en";
  clearSyncOutbox(); clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER);
  store = createStore(); store.dispatch(setCredentials({ user, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
  api.pull.mockImplementation(async () => snapshot());
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); mounted = false;
});
afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove(); vi.resetAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  clearSyncOutbox(); clearCachedRemoteState(); setCachedRemoteStateOwner(null);
});

describe("canonical snapshot refresh on return", () => {
  it("does not repeat bootstrap or poll an already visible screen", async () => {
    await render(); await resume(); await resume();
    expect(api.pull).not.toHaveBeenCalled(); expect(container.textContent).toBe("");
  });

  it("refreshes the saved day once after a paired focus and visibility return", async () => {
    await render(); await leave(); await resume(); await resume();
    expect(api.pull).toHaveBeenCalledOnce(); expect(store.getState().water.consumedMl).toBe(750);
    expect(api.pull).toHaveBeenCalledWith(expect.objectContaining({ cacheResult: false,
      scope: expect.objectContaining({ expectedUserId: OWNER }) }));
  });

  it("defers the read while a local draft is open", async () => {
    await render(true); await leave(); await resume(); expect(api.pull).not.toHaveBeenCalled();
    await render(false); expect(api.pull).toHaveBeenCalledOnce(); expect(store.getState().water.consumedMl).toBe(750);
  });

  it("waits for a pending cloud write before reading", async () => {
    await render(); await act(async () => store.dispatch(markSyncStarted()));
    await leave(); await resume(); expect(api.pull).not.toHaveBeenCalled();
    await act(async () => store.dispatch(markSyncSuccess(CLOUD_TIME)));
    expect(api.pull).toHaveBeenCalledOnce();
  });

  it("never discards the unsynced outbox to refresh the screen", async () => {
    await render(); const queued = enqueueSyncOutbox("Pending local change");
    await act(async () => store.dispatch(hydrateSyncOutbox(queued))); await leave(); await resume();
    expect(api.pull).not.toHaveBeenCalled(); expect(store.getState().auth.syncOutbox.pendingChanges).toBe(1);
    await act(async () => store.dispatch(hydrateSyncOutbox(clearSyncOutbox())));
    expect(api.pull).toHaveBeenCalledOnce();
  });

  it("aborts an in-flight read when a draft opens and resumes it after the draft closes", async () => {
    const pending = pendingSnapshot(); api.pull.mockReturnValueOnce(pending.promise);
    await render(); await leave(); await resume();
    const signal = api.pull.mock.calls[0]![0].scope.signal as AbortSignal;
    await render(true); expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(snapshot())); expect(store.getState().water.consumedMl).toBe(0);
    expect(container.textContent).not.toContain(ERROR_TEXT);
    await render(false); expect(api.pull).toHaveBeenCalledTimes(2); expect(store.getState().water.consumedMl).toBe(750);
  });

  it("coalesces repeated real returns during a read into one queued read", async () => {
    const pending = pendingSnapshot(); api.pull.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(snapshot(1250));
    await render(); await leave(); await resume(); await leave(); await resume(); await leave(); await resume();
    expect(api.pull).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(snapshot()));
    expect(api.pull).toHaveBeenCalledTimes(2); expect(store.getState().water.consumedMl).toBe(1250);
  });

  it("keeps newer water when a local write completes during the read", async () => {
    const pending = pendingSnapshot(); api.pull.mockReturnValueOnce(pending.promise);
    await render(); await leave(); await resume();
    await act(async () => store.dispatch(replaceWaterState({ ...store.getState().water, consumedMl: 1500 })));
    await act(async () => pending.resolve(snapshot(250)));
    expect(store.getState().water.consumedMl).toBe(1500); expect(container.textContent).toContain(ERROR_TEXT);
  });

  it("keeps read failure explicit and retries only a read once", async () => {
    api.pull.mockResolvedValueOnce(null); await render(); await leave(); await resume();
    expect(container.textContent).toContain(ERROR_TEXT); expect(readCachedRemoteSnapshot()).toBeNull();
    const pending = pendingSnapshot(); api.pull.mockReturnValueOnce(pending.promise);
    await act(async () => { const button = retry(); button.click(); button.click(); });
    expect(api.pull).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve(snapshot()));
    expect(container.textContent).not.toContain(ERROR_TEXT); expect(store.getState().water.consumedMl).toBe(750);
  });

  it("does not hydrate another owner from a late read", async () => {
    const pending = pendingSnapshot(); api.pull.mockReturnValueOnce(pending.promise);
    await render(); await leave(); await resume(); setCachedRemoteStateOwner(SECOND_OWNER);
    await act(async () => store.dispatch(setCredentials({ user: { ...user, id: SECOND_OWNER }, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() })));
    await act(async () => pending.resolve(snapshot()));
    expect(store.getState().water.consumedMl).toBe(0); expect(container.textContent).not.toContain(ERROR_TEXT);
    await leave(); await resume(); expect(store.getState().water.consumedMl).toBe(750);
  });

  it("aborts and removes subscriptions after leaving the view", async () => {
    const pending = pendingSnapshot(); api.pull.mockReturnValueOnce(pending.promise);
    await render(); await leave(); await resume(); const signal = api.pull.mock.calls[0]![0].scope.signal as AbortSignal;
    await act(async () => root.unmount()); mounted = false; expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(snapshot())); await leave(); await resume();
    expect(store.getState().water.consumedMl).toBe(0); expect(api.pull).toHaveBeenCalledOnce();
  });

  it("does not start a read while the document remains hidden", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible"); await render();
    visibility.mockReturnValue("hidden"); await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    await resume(); expect(api.pull).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible"); await resume(); expect(api.pull).toHaveBeenCalledOnce();
  });

  it.each([
    { language: "uk" as const, label: "Оновити дані", notice: "Не вдалося оновити дані" },
    { language: "pl" as const, label: "Odśwież dane", notice: "Nie udało się odświeżyć danych" },
  ])("localizes retry feedback in $language", async ({ language, label, notice }) => {
    api.language = language; api.pull.mockResolvedValueOnce(null); await render(); await leave(); await resume();
    expect(container.textContent).toContain(notice); expect(retry().textContent).toContain(label);
    await act(async () => retry().click()); expect(container.textContent).not.toContain(notice);
  });
});
