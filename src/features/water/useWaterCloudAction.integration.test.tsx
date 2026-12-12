// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSnapshot } from "@shared/types/appSnapshot";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import profileReducer from "@features/profile/profileSlice";
import mealReducer from "@features/meal/mealSlice";
import companionReducer from "@features/companion/model/store";
import communityReducer from "@features/community/communitySlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import type { AppLanguage } from "@shared/types/i18n";
import HomePage from "@pages/HomePage";
import WaterTracker from "./WaterTracker";
import waterReducer, { createInitialWaterState, replaceWaterState, type WaterState } from "./waterSlice";
import { buildWaterStateAfterIncrement } from "./waterSaveModel";
import { useWaterCloudAction } from "./useWaterCloudAction";

const fixture = vi.hoisted(() => ({ sync: vi.fn(), pull: vi.fn(), language: "en" as AppLanguage }));
const SNAPSHOT_OUTAGE = "Synthetic snapshot outage";
const ALERT_SELECTOR = '[role="alert"]';
const user = { id: "water-qa", email: "water@example.test", name: "Water QA", role: "USER" as const,
  age: 30, weight: 0, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
vi.mock("@shared/api/auth", async (original) => ({
  ...await original<typeof import("@shared/api/auth")>(), syncRemoteWaterState: fixture.sync, pullRemoteAppSnapshot: fixture.pull,
}));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("@shared/components/AssistantAvatar", () => ({ AssistantAvatar: () => null }));
vi.mock("@widgets/SyncStatusChip", () => ({ default: () => null }));
vi.mock("@integration/runtime/analyticsEvent", () => ({ trackRuntimeEvent: vi.fn() }));
vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
vi.mock("@react-spring/web", () => ({ animated: { span: "span" },
  useSpring: ({ progress }: { progress: number }) => ({ progress: { to: (format: (value: number) => string) => format(progress) } }) }));
vi.mock("@shared/lib/sound", () => ({ playAchievementSound: vi.fn(), playGentleClickSound: vi.fn(), playUiTickSound: vi.fn(), playWaterLogSound: vi.fn() }));
const copy = { saveFailed: "Water save failed", saveInProgress: "Water save in progress",
  saveRetryExpired: "Water changed; check the current amount before adding again",
  saveConflict: "Latest water loaded; check before adding again", saveConflictRecoveryFailed: "Reload water before adding again" };
const createStore = () => configureStore({ reducer: { auth: authReducer, water: waterReducer, profile: profileReducer,
  meal: mealReducer, companion: companionReducer, community: communityReducer, fridge: fridgeReducer } });
const snapshot = (water: WaterState | null): AppSnapshot => ({
  profile: null, meal: null, water, fridge: null, community: null, companion: null,
  updatedAt: "2026-12-11T12:01:00Z", waterUpdatedAt: "2026-12-11T12:01:00Z",
});
let store: ReturnType<typeof createStore>, root: Root, container: HTMLDivElement;
let current: ReturnType<typeof useWaterCloudAction> | null;
const Harness = () => {
  const controller = useWaterCloudAction(copy);
  useEffect(() => { current = controller; }, [controller]);
  return <output>{controller.error}</output>;
};
const api = () => {
  if (!current) throw new Error("Missing water controller");
  return current;
};
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  current = null; fixture.language = "en"; store = createStore(); store.dispatch(replaceWaterState(createInitialWaterState()));
  clearCachedRemoteState(); setCachedRemoteStateOwner(user.id);
  store.dispatch(setCredentials({ user, syncMode: "remote-cloud", syncOutbox: store.getState().auth.syncOutbox }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(<Provider store={store}><Harness /></Provider>));
});

const surfaceCopy = [
  { language: "en" as const, add: "Add water", retry: "Retry", loaded: "The latest data is loaded", reload: "Reload page", expired: "Water data changed" },
  { language: "uk" as const, add: "Додати воду", retry: "Повторити", loaded: "Завантажено актуальні дані", reload: "Оновити сторінку", expired: "Дані води змінилися" },
  { language: "pl" as const, add: "Dodaj wodę", retry: "Ponów", loaded: "Wczytano aktualne dane", reload: "Odśwież stronę", expired: "Dane wody zmieniły się" },
];
const button = (label: string) => {
  const element = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent === label);
  if (!element) throw new Error(`Missing water control: ${label}`);
  return element;
};
const renderSurface = async (surface: string, language: AppLanguage) => {
  fixture.language = language;
  await act(async () => root.render(<Provider store={store}><AppThemeProvider><MemoryRouter>
    {surface === "today" ? <HomePage /> : <WaterTracker />}
  </MemoryRouter></AppThemeProvider></Provider>));
};

describe("water recovery on the actual entry screens", () => {
  for (const surface of ["today", "tracker"]) {
    it(`refreshes canonical food and water on return to ${surface}`, async () => {
      await renderSurface(surface, "en");
      fixture.pull.mockImplementation(async () => ({ ...snapshot(buildWaterStateAfterIncrement(store.getState().water, 1500)),
        profile: store.getState().profile, meal: store.getState().meal }));
      await act(async () => window.dispatchEvent(new Event("blur")));
      await act(async () => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
      expect(fixture.pull).toHaveBeenCalledOnce(); expect(store.getState().water.consumedMl).toBe(1500);
      expect(fixture.sync).not.toHaveBeenCalled();
    });
    it.each(surfaceCopy)(`removes a stale retry after canonical water changes on ${surface} ($language)`, async (labels) => {
      fixture.sync.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" }); await renderSurface(surface, labels.language);
      await act(async () => button(surface === "today" ? labels.add : `+250 ${labels.language === "uk" ? "мл" : "ml"}`).click());
      expect(button(labels.retry)).not.toBeNull();
      await act(async () => store.dispatch(replaceWaterState(buildWaterStateAfterIncrement(createInitialWaterState(), 1500))));
      const alert = container.querySelector(ALERT_SELECTOR)!;
      expect(alert.textContent).toContain(labels.expired);
      expect([...alert.querySelectorAll("button")].some((item) => item.textContent === labels.retry)).toBe(false);
      expect(store.getState().water.consumedMl).toBe(1500); expect(fixture.sync).toHaveBeenCalledOnce();
    });
    it.each(surfaceCopy)(`shows recovered water without stale retry on ${surface} ($language)`, async (labels) => {
      fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
      fixture.pull.mockResolvedValueOnce(snapshot(buildWaterStateAfterIncrement(createInitialWaterState(), 1500)));
      await renderSurface(surface, labels.language);
      await act(async () => button(surface === "today" ? labels.add : `+250 ${labels.language === "uk" ? "мл" : "ml"}`).click());
      expect(store.getState().water.consumedMl).toBe(1500);
      const alert = container.querySelector(ALERT_SELECTOR);
      expect(alert?.textContent).toContain(labels.loaded);
      expect([...alert!.querySelectorAll("button")].some((node) => node.textContent === labels.retry)).toBe(false);
    });
    it(`offers reload and blocks water edits when recovery fails on ${surface}`, async () => {
      fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
      fixture.pull.mockRejectedValueOnce(new Error(SNAPSHOT_OUTAGE));
      await renderSurface(surface, "en");
      const addLabel = surface === "today" ? surfaceCopy[0]!.add : "+250 ml";
      await act(async () => button(addLabel).click());
      expect(button(addLabel).disabled).toBe(true);
      expect(button(surfaceCopy[0]!.reload).disabled).toBe(false);
      expect(container.querySelector(ALERT_SELECTOR)?.textContent).toContain("Reload the page");
      expect(container.querySelector('[role="alert"] button[aria-label="Close"]')).toBeNull();
      expect(fixture.sync).toHaveBeenCalledOnce();
    });
  }
  it("keeps a second failed dashboard retry handled and visible", async () => {
    fixture.sync.mockResolvedValue({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await renderSurface("today", "en");
    await act(async () => button(surfaceCopy[0]!.add).click());
    await act(async () => button(surfaceCopy[0]!.retry).click());
    expect(fixture.sync).toHaveBeenCalledTimes(2);
    expect(store.getState().water.consumedMl).toBe(0);
    expect(container.querySelector(ALERT_SELECTOR)?.textContent).toContain("Could not save water");
  });

  it("defers return refresh until the actual water-target draft is confirmed", async () => {
    await renderSurface("tracker", "en");
    const target = [...container.querySelectorAll<HTMLInputElement>("input")].find((item) => item.value === "2000")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(target, "2400");
      target.dispatchEvent(new Event("input", { bubbles: true }));
      window.dispatchEvent(new Event("blur"));
    });
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(fixture.pull).not.toHaveBeenCalled(); expect(target.value).toBe("2400");
    fixture.sync.mockResolvedValueOnce({ ok: true });
    fixture.pull.mockImplementation(async () => ({ ...snapshot(store.getState().water),
      profile: store.getState().profile, meal: store.getState().meal }));
    await act(async () => target.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(fixture.sync).toHaveBeenCalledOnce(); expect(fixture.pull).toHaveBeenCalledOnce();
    expect(store.getState().water.dailyWaterGoal).toBe(2400); expect(target.value).toBe("2400");
  });
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); clearCachedRemoteState();
  setCachedRemoteStateOwner(null);
  vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals();
});
const attempt = async (water: WaterState) => {
  let error: unknown;
  await act(async () => { try { await api().runWaterStateSave(water); } catch (caught) { error = caught; } });
  return error;
};
const pendingResult = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
const changeOwner = async () => {
  setCachedRemoteStateOwner("water-owner-b");
  await act(async () => store.dispatch(setCredentials({ user: { ...user, id: "water-owner-b" },
    syncMode: "remote-cloud", syncOutbox: store.getState().auth.syncOutbox })));
};

describe("water retry ownership and freshness", () => {
  it("does not replay a failed snapshot over newer canonical water", async () => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await attempt(buildWaterStateAfterIncrement(store.getState().water, 250));
    await act(async () => store.dispatch(replaceWaterState(buildWaterStateAfterIncrement(store.getState().water, 1500))));
    expect(api().hasRetry).toBe(false); expect(api().error).toBe(copy.saveRetryExpired);
    fixture.sync.mockResolvedValueOnce({ ok: true });
    await act(async () => { await expect(api().retryLastWaterSave()).rejects.toBeInstanceOf(Error); });
    expect(fixture.sync).toHaveBeenCalledOnce(); expect(store.getState().water.consumedMl).toBe(1500);
    expect(api().hasRetry).toBe(false); expect(api().error).toBe(copy.saveRetryExpired);
  });

  it("does not replay yesterday's failed snapshot after midnight", async () => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await attempt(buildWaterStateAfterIncrement(store.getState().water, 250));
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z")); fixture.sync.mockResolvedValueOnce({ ok: true });
    await act(async () => { await expect(api().retryLastWaterSave()).rejects.toBeInstanceOf(Error); });
    expect(fixture.sync).toHaveBeenCalledOnce(); expect(api().hasRetry).toBe(false);
  });

  it("does not apply an old owner's late water or sync metadata to the next owner", async () => {
    const pending = pendingResult<{ ok: boolean; meta: { updatedAt: string } }>(); fixture.sync.mockReturnValueOnce(pending.promise);
    let saving!: Promise<unknown>;
    await act(async () => { saving = api().runWaterStateSave(buildWaterStateAfterIncrement(store.getState().water, 750)).catch(() => null); });
    await changeOwner(); const auth = store.getState().auth;
    await act(async () => pending.resolve({ ok: true, meta: { updatedAt: "2026-12-11T12:30:00Z" } })); await saving;
    expect(store.getState().water.consumedMl).toBe(0); expect(store.getState().auth).toEqual(auth);
    expect(api().saving).toBe(false); expect(api().hasRetry).toBe(false); expect(api().error).toBeNull();
  });

  it("keeps an old failure and its retry out of the next account", async () => {
    const pending = pendingResult<{ ok: boolean; code: string }>(); fixture.sync.mockReturnValueOnce(pending.promise);
    let saving!: Promise<unknown>;
    await act(async () => { saving = api().runWaterStateSave(buildWaterStateAfterIncrement(store.getState().water, 250)).catch(() => null); });
    await changeOwner(); const auth = store.getState().auth;
    await act(async () => pending.resolve({ ok: false, code: "REMOTE_UNAVAILABLE" })); await saving;
    expect(store.getState().auth).toEqual(auth); expect(api().hasRetry).toBe(false); expect(api().error).toBeNull();
    await act(async () => { expect(await api().retryLastWaterSave()).toBeNull(); });
    expect(fixture.sync).toHaveBeenCalledOnce();
  });

  it("allows a new owner's save without waiting for the old owner's request", async () => {
    const old = pendingResult<{ ok: boolean }>(); fixture.sync.mockReturnValueOnce(old.promise);
    let saving!: Promise<unknown>;
    await act(async () => { saving = api().runWaterStateSave(buildWaterStateAfterIncrement(store.getState().water, 750)).catch(() => null); });
    await changeOwner(); fixture.sync.mockResolvedValueOnce({ ok: true });
    expect(await attempt(buildWaterStateAfterIncrement(store.getState().water, 250))).toBeUndefined();
    await act(async () => old.resolve({ ok: true })); await saving;
    expect(store.getState().water.consumedMl).toBe(250); expect(fixture.sync).toHaveBeenCalledTimes(2);
  });

  it("does not apply an old conflict recovery after the owner changed", async () => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    const pending = pendingResult<AppSnapshot>(); fixture.pull.mockReturnValueOnce(pending.promise);
    let saving!: Promise<unknown>;
    await act(async () => { saving = api().runWaterStateSave(buildWaterStateAfterIncrement(store.getState().water, 250)).catch(() => null); });
    await changeOwner(); const auth = store.getState().auth;
    await act(async () => pending.resolve(snapshot(buildWaterStateAfterIncrement(store.getState().water, 1500)))); await saving;
    expect(store.getState().water.consumedMl).toBe(0); expect(store.getState().auth).toEqual(auth);
    expect(api().error).toBeNull();
  });

  it("does not replace newer water with an older save receipt in the same account", async () => {
    const pending = pendingResult<{ ok: boolean }>(); fixture.sync.mockReturnValueOnce(pending.promise);
    let saving!: Promise<unknown>;
    await act(async () => { saving = api().runWaterStateSave(buildWaterStateAfterIncrement(store.getState().water, 250)).catch(() => null); });
    await act(async () => store.dispatch(replaceWaterState(buildWaterStateAfterIncrement(createInitialWaterState(), 1500))));
    await act(async () => pending.resolve({ ok: true })); await saving;
    expect(store.getState().water.consumedMl).toBe(1500); expect(api().hasRetry).toBe(false);
    expect(api().error).toBe(copy.saveRetryExpired);
  });

  it("lets a confirmed save update canonical state after leaving the view without reviving its controls", async () => {
    const pending = pendingResult<{ ok: boolean }>(); fixture.sync.mockReturnValueOnce(pending.promise);
    let saving!: Promise<unknown>;
    await act(async () => { saving = api().runWaterStateSave(buildWaterStateAfterIncrement(store.getState().water, 250)).catch(() => null); });
    await act(async () => root.render(<Provider store={store}><div>Another screen</div></Provider>));
    await act(async () => pending.resolve({ ok: true })); await saving;
    expect(store.getState().water.consumedMl).toBe(250); expect(store.getState().auth.syncStatus).toBe("synced");
  });

  it("rejects an old callback before it can start a request in the new account", async () => {
    const previous = api().runWaterStateSave; await changeOwner();
    await act(async () => { await expect(previous(buildWaterStateAfterIncrement(store.getState().water, 250))).rejects.toBeInstanceOf(Error); });
    expect(fixture.sync).not.toHaveBeenCalled(); expect(api().error).toBeNull();
  });

  it("does not replay a failed request from a previous login of the same account", async () => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await attempt(buildWaterStateAfterIncrement(store.getState().water, 250));
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(user.id);
    await act(async () => { await expect(api().retryLastWaterSave()).rejects.toBeInstanceOf(Error); });
    expect(fixture.sync).toHaveBeenCalledOnce(); expect(api().hasRetry).toBe(false);
  });
});

describe("water retry preserves the recovered cloud state", () => {
  it("does not offer or submit an old full snapshot after conflict recovery", async () => {
    const cloud = buildWaterStateAfterIncrement(createInitialWaterState(), 1500);
    const stale = buildWaterStateAfterIncrement(store.getState().water, 250);
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    fixture.pull.mockResolvedValueOnce(snapshot(cloud));
    expect(await attempt(stale)).toBeInstanceOf(Error);
    expect(store.getState().water.consumedMl).toBe(1500);
    expect(api().hasRetry).toBe(false);
    expect(api().error).toBe(copy.saveConflict);
    expect(api().requiresReload).toBe(false);
    await act(async () => { expect(await api().retryLastWaterSave()).toBeNull(); });
    expect(fixture.sync).toHaveBeenCalledOnce();
  });
  it.each(["unavailable", "missing-water"])("does not replay old water when conflict recovery is %s", async (mode) => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    if (mode === "unavailable") fixture.pull.mockRejectedValueOnce(new Error(SNAPSHOT_OUTAGE));
    else fixture.pull.mockResolvedValueOnce(snapshot(null));
    await attempt(buildWaterStateAfterIncrement(store.getState().water, 250));
    expect(api().hasRetry).toBe(false);
    expect(api().error).toBe(copy.saveConflictRecoveryFailed);
    expect(api().requiresReload).toBe(true);
    expect(store.getState().auth.syncStatus).toBe("error");
    await act(async () => { expect(await api().retryLastWaterSave()).toBeNull(); });
    expect(fixture.sync).toHaveBeenCalledOnce();
    expect(store.getState().water.consumedMl).toBe(0);
    fixture.sync.mockResolvedValueOnce({ ok: true });
    expect(await attempt(buildWaterStateAfterIncrement(store.getState().water, 500))).toBeInstanceOf(Error);
    expect(fixture.sync).toHaveBeenCalledOnce();
  });
  it("still retries the same payload after a transient error and waits for confirmation", async () => {
    const next = buildWaterStateAfterIncrement(store.getState().water, 250);
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await attempt(next);
    expect(api().hasRetry).toBe(true); expect(store.getState().water.consumedMl).toBe(0);
    let confirm!: (value: { ok: boolean }) => void;
    fixture.sync.mockReturnValueOnce(new Promise((resolve) => { confirm = resolve; }));
    let retry!: Promise<WaterState | null>;
    await act(async () => { retry = api().retryLastWaterSave(); });
    expect(api().saving).toBe(true); expect(store.getState().water.consumedMl).toBe(0);
    await act(async () => confirm({ ok: true }));
    expect(await retry).toEqual(next);
    expect(fixture.sync).toHaveBeenLastCalledWith(next, expect.objectContaining({ expectedUserId: user.id }));
    expect(store.getState().water.consumedMl).toBe(250);
    expect(api().hasRetry).toBe(false); expect(api().error).toBeNull();
  });
  it("keeps a failed automatic recovery visible instead of silently locking controls", async () => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    fixture.pull.mockRejectedValueOnce(new Error(SNAPSHOT_OUTAGE));
    await act(async () => {
      await expect(api().runWaterStateSave(createInitialWaterState(), { surfaceFailure: false })).rejects.toBeInstanceOf(Error);
    });
    expect(api().requiresReload).toBe(true);
    expect(api().error).toBe(copy.saveConflictRecoveryFailed);
    expect(api().hasRetry).toBe(false);
    expect(store.getState().auth.syncStatus).toBe("error");
  });
  it("applies a new deliberate increment on the recovered amount, not the stale draft", async () => {
    fixture.sync.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    fixture.pull.mockResolvedValueOnce(snapshot(buildWaterStateAfterIncrement(createInitialWaterState(), 1500)));
    await attempt(buildWaterStateAfterIncrement(store.getState().water, 250));
    fixture.sync.mockResolvedValueOnce({ ok: true });
    expect(await attempt(buildWaterStateAfterIncrement(store.getState().water, 250))).toBeUndefined();
    expect(store.getState().water.consumedMl).toBe(1750);
  });
  it("keeps duplicate calls from writing and clears the busy message after confirmation", async () => {
    let confirm!: (value: { ok: boolean }) => void;
    fixture.sync.mockReturnValue(new Promise((resolve) => { confirm = resolve; }));
    const next = buildWaterStateAfterIncrement(store.getState().water, 250);
    let first!: Promise<WaterState>;
    await act(async () => {
      first = api().runWaterStateSave(next);
      await expect(api().runWaterStateSave(next)).rejects.toThrow("already in progress");
    });
    expect(fixture.sync).toHaveBeenCalledOnce();
    await act(async () => confirm({ ok: true }));
    await first;
    expect(store.getState().water.consumedMl).toBe(250);
    expect(api().saving).toBe(false); expect(api().error).toBeNull();
  });
});
