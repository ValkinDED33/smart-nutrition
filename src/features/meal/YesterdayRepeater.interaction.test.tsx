// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MealEntry } from "@domain/meal/types";
import { recipes } from "@domain/meal/recipes";
import mealReducer, { createInitialMealState, replaceMealState } from "./mealSlice";
import { YesterdayRepeater } from "./YesterdayRepeater";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";

const REPEAT_LABEL = "meal.repeatYesterday";
const CONFIRMED_NOTICE = "Yesterday's entries were added to today and confirmed in the cloud.";
const fixture = vi.hoisted(() => ({ write: vi.fn() }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
vi.mock("@shared/api/auth", () => ({
  createRemoteMealEntries: fixture.write, createRemoteProductIntake: vi.fn(), createRemoteMealTemplate: vi.fn(),
  deleteRemoteMealEntry: vi.fn(), deleteRemoteMealProduct: vi.fn(), deleteRemoteMealTemplate: vi.fn(),
  saveRemoteMealProduct: vi.fn(), syncRemoteMealState: vi.fn(),
}));
vi.mock("../companion/companionCloudSync", () => ({ hydrateCanonicalCompanion: vi.fn() }));

const createStore = () => configureStore({ reducer: { meal: mealReducer } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>;
let yesterday: MealEntry;
beforeEach(async () => {
  setCachedRemoteStateOwner("repeat-meal-owner");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  yesterday = { id: "yesterday-entry", product: recipes[0]!.ingredients[0]!.product, quantity: 100,
    mealType: "breakfast", eatenAt: "2026-12-10T12:00:00Z", origin: "manual" };
  store = createStore(); store.dispatch(replaceMealState({ items: [yesterday] }));
  yesterday = store.getState().meal.items[0]!;
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(<Provider store={store}><YesterdayRepeater /></Provider>));
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals();
  setCachedRemoteStateOwner(null);
});
const button = (label: string) => {
  const element = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent === label);
  if (!element) throw new Error(`Missing repeat action: ${label}`);
  return element;
};

describe("repeat yesterday uses the canonical meal operation", () => {
  it("keeps the operation locked after dismissing its saving notice", async () => {
    let confirm!: (value: unknown) => void;
    fixture.write.mockReturnValue(new Promise((resolve) => { confirm = resolve; }));
    await act(async () => { button(REPEAT_LABEL).click(); button(REPEAT_LABEL).click(); });
    expect(fixture.write).toHaveBeenCalledOnce();
    expect(button(REPEAT_LABEL).disabled).toBe(true);
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
    expect(button(REPEAT_LABEL).disabled).toBe(true);
    expect(container.querySelector("[role=alert]")).toBeNull();
    const entries = fixture.write.mock.calls[0]![0] as MealEntry[];
    await act(async () => confirm({ ok: true, meal: { ...createInitialMealState(), items: [...entries, yesterday] } }));
    expect(store.getState().meal.items).toHaveLength(2);
    expect(button(REPEAT_LABEL).disabled).toBe(false);
    expect(container.querySelector("[role=alert]")).toBeNull();
  });
  it("reuses the exact entry IDs on retry rather than generating another meal", async () => {
    fixture.write.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE", meta: null });
    await act(async () => button(REPEAT_LABEL).click());
    expect(container.textContent).not.toContain(CONFIRMED_NOTICE);
    expect(store.getState().meal.items).toEqual([yesterday]);
    const firstEntries = fixture.write.mock.calls[0]![0] as MealEntry[];
    fixture.write.mockResolvedValueOnce({ ok: true, meal: { ...createInitialMealState(), items: [...firstEntries, yesterday] } });
    await act(async () => button("Try again").click());
    expect(fixture.write).toHaveBeenCalledTimes(2);
    expect(fixture.write).toHaveBeenLastCalledWith(firstEntries, expect.objectContaining({ expectedUserId: "repeat-meal-owner" }));
    expect(container.textContent).toContain(CONFIRMED_NOTICE);
    expect(store.getState().meal.items).toHaveLength(2);
  });
});
