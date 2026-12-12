// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import profileReducer, { replaceProfileState } from "@features/profile/profileSlice";
import mealReducer, { replaceMealState } from "@features/meal/mealSlice";
import waterReducer, { replaceWaterState } from "@features/water/waterSlice";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { getLocalDateKey } from "@shared/lib/date";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { AppLanguage } from "@shared/types/i18n";
import HomePage from "./HomePage";

const MORNING = "Morning plan";
const EVENING = "Evening review";
const YESTERDAY_WATER = "1500 / 2000 ml";
const EMPTY_WATER = "0 / 2000 ml";
const LOG_MEAL = "Log a meal";
const fixture = vi.hoisted(() => ({ language: "en" as AppLanguage }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("@shared/components/AssistantAvatar", () => ({ AssistantAvatar: () => null }));
vi.mock("@widgets/SyncStatusChip", () => ({ default: () => null }));
vi.mock("@features/water/useWaterCloudAction", () => ({ useWaterCloudAction: () => ({
  clearError: vi.fn(), error: null, hasRetry: false, retryLastWaterSave: vi.fn(),
  runWaterStateSave: vi.fn(), saving: false, requiresReload: false,
}) }));

const createStore = () => configureStore({ reducer: {
  auth: authReducer, profile: profileReducer, meal: mealReducer, water: waterReducer,
} });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>;
const render = () => act(async () => root.render(
  <Provider store={store}><AppThemeProvider><MemoryRouter><HomePage /></MemoryRouter></AppThemeProvider></Provider>
));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2026, 11, 11, 9));
  fixture.language = "en";
  store = createStore();
  store.dispatch(replaceWaterState({ ...store.getState().water, lastLoggedOn: getLocalDateKey(new Date()) }));
  store.dispatch(setCredentials({ user: { id: "day-qa", email: "day@example.test", name: "Day QA", role: "USER",
    age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate" },
    syncMode: "remote-cloud", syncOutbox: store.getState().auth.syncOutbox }));
  const profile = store.getState().profile;
  store.dispatch(replaceProfileState({ ...profile, dailyCalories: 2000, assistant: { ...profile.assistant,
    onboarding: { ...profile.assistant.onboarding, completedAt: "2026-12-10", mainFriction: "unknown" } } }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals();
});

describe("home day continuity without a store mutation", () => {
  it.each([
    { language: "en" as const, evening: EVENING },
    { language: "uk" as const, evening: "Вечірній аналіз" },
    { language: "pl" as const, evening: "Wieczorna analiza" },
  ])("changes the phase without requiring an action in $language", async ({ language, evening }) => {
    fixture.language = language;
    vi.setSystemTime(new Date(2026, 11, 11, 17, 59, 30));
    await render(); const snapshot = store.getState();
    expect(container.textContent).not.toContain(evening);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(container.textContent).toContain(evening);
    expect(store.getState()).toBe(snapshot);
  });

  it("moves yesterday's food and water out of today's counters at midnight", async () => {
    vi.setSystemTime(new Date(2026, 11, 11, 23, 59, 30));
    store.dispatch(replaceMealState({ items: [{ id: "saved-entry", quantity: 100, mealType: "dinner", origin: "manual",
      eatenAt: new Date().toISOString(), product: { id: "saved-product", name: "QA meal", unit: "g", source: "Manual",
        nutrients: { ...createEmptyNutrients(), calories: 600, protein: 30 } } }] }));
    store.dispatch(replaceWaterState({ ...store.getState().water, consumedMl: 1500, lastLoggedOn: getLocalDateKey(new Date()) }));
    await render(); const snapshot = store.getState();
    expect(container.textContent).toContain(YESTERDAY_WATER);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(container.textContent).toContain(MORNING);
    expect(container.textContent).toContain(EMPTY_WATER);
    expect(container.textContent).not.toContain(YESTERDAY_WATER);
    expect(container.textContent).not.toContain("600 / 2000");
    expect(container.textContent).toContain("0 / 2000");
    expect(store.getState()).toBe(snapshot);
    expect(store.getState().meal.items).toHaveLength(1);
    expect(store.getState().water.consumedMl).toBe(1500);
  });

  it("refreshes the phase when a sleeping tab receives focus", async () => {
    await render(); expect(container.textContent).toContain(MORNING);
    vi.setSystemTime(new Date(2026, 11, 11, 20));
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(container.textContent).toContain(EVENING);
  });

  it("moves from confirmed diary entries to evening review and back to a fresh day", async () => {
    vi.setSystemTime(new Date(2026, 11, 11, 20));
    const savedEntries = Array.from({ length: 2 }, (_, index) => ({
      id: `confirmed-day-${index}`, quantity: 100, mealType: "lunch" as const, origin: "manual" as const,
      eatenAt: new Date().toISOString(), product: { id: "confirmed-product", name: "Day meal", unit: "g" as const,
        source: "Manual" as const, nutrients: { ...createEmptyNutrients(), calories: 1000, protein: 60, fiber: 15 } },
    }));
    store.dispatch(replaceWaterState({ ...store.getState().water, consumedMl: 2000 }));
    await render(); expect(container.textContent).toContain(LOG_MEAL);
    await act(async () => store.dispatch(replaceMealState({ items: savedEntries })));
    expect(container.textContent).toContain("Review today");
    expect(container.textContent).not.toContain(LOG_MEAL);
    vi.setSystemTime(new Date(2026, 11, 12, 9));
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(container.textContent).toContain(MORNING);
    expect(container.textContent).toContain(LOG_MEAL);
    expect(container.textContent).not.toContain("Review today");
    expect(store.getState().meal.items).toHaveLength(2);
  });
});
