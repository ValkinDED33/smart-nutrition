// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mealReducer, { normalizeMealState } from "./mealSlice";
import profileReducer from "@features/profile/profileSlice";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { Product } from "@domain/products/types";
import { FoodCommandCenter } from "./FoodCommandCenter";

const MEAL_ADDED_MESSAGE = "Added to the current meal";
const FOOD_SAVE_ERROR_MESSAGE = "Could not save food";

const fixture = vi.hoisted(() => ({ language: "en", remember: vi.fn(), add: vi.fn() }));
vi.mock("./mealCloudSync", () => ({ rememberRecentMealProductInCloud: fixture.remember, addProductIntakeToCloud: fixture.add }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [], isError: false, isFetching: false }) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@shared/components/AssistantAvatar", () => ({ AssistantAvatar: () => <span /> }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
const apple: Product = { id: "qa-apple", name: "QA Apple", source: "Manual", unit: "g", nutrients: createEmptyNutrients() };
const oats: Product = { ...apple, id: "qa-oats", name: "QA Oats" };
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>;
const createStore = () => configureStore({ reducer: { meal: mealReducer, profile: profileReducer }, preloadedState: { meal: normalizeMealState({ savedProducts: [apple, oats] }) } });
const render = async (initialQuery = "") => act(async () => root.render(<Provider store={store}><FoodCommandCenter mealType="breakfast" initialQuery={initialQuery} onOpenTarget={vi.fn()} /></Provider>));
const choose = async (name = "QA Apple") => {
  const chip = [...container.querySelectorAll<HTMLElement>(".MuiChip-clickable")].find((node) => node.textContent?.startsWith(name));
  if (!chip) throw new Error(`Product missing: ${name}`);
  await act(async () => chip.click());
  const portion = [...container.querySelectorAll<HTMLElement>(".MuiChip-clickable")].find((node) => /^100\s*[gг]$/.test(node.textContent ?? ""));
  if (!portion) throw new Error("Explicit portion missing");
  await act(async () => portion.click());
};
const addButton = () => { const button = container.querySelector<HTMLButtonElement>('button[aria-label="Add food"]'); if (!button) throw new Error("Add missing"); return button; };
const click = async (node: HTMLElement) => act(async () => node.click());
const recentWarning = () => container.querySelector("[data-food-recent-warning]");
const deferred = () => { let resolve!: (value?: unknown) => void, reject!: (error: Error) => void; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.language = "en"; fixture.remember.mockResolvedValue(undefined); fixture.add.mockResolvedValue({ outcomes: { mealAdded: true } });
  store = createStore(); container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await render();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("recent-product preference and meal-add outcomes remain separate", () => {
  it.each([
    ["en", "Could not update recent products.", "Could not save food."],
    ["pl", "Nie udało się zaktualizować ostatnich produktów.", "Nie udało się zapisać jedzenia."],
    ["uk", "Не вдалося оновити недавні продукти.", "Не вдалося зберегти їжу."],
  ])("shows a localized recent-only warning before any meal add for %s", async (language, warning, wrongError) => {
    fixture.language = language; await render();
    fixture.remember.mockRejectedValueOnce(new Error("Private server failure"));
    await choose();
    expect(recentWarning()?.textContent).toContain(warning);
    expect(container.textContent).not.toContain(wrongError);
    expect(container.textContent).not.toContain("Private server failure");
    expect(fixture.add).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLButtonElement>('button[aria-label] svg.lucide-plus')?.closest("button")?.disabled).toBe(false);
  });

  it("retries only the recent preference without adding a meal or losing the selection", async () => {
    fixture.remember.mockRejectedValueOnce(new Error("Unavailable")); await choose();
    const pending = deferred(); fixture.remember.mockReturnValueOnce(pending.promise);
    const retry = recentWarning()!.querySelector<HTMLButtonElement>("button")!;
    await click(retry);
    expect(retry.disabled).toBe(true);
    expect(retry.getAttribute("aria-busy")).toBe("true");
    expect(fixture.remember).toHaveBeenCalledTimes(2);
    expect(fixture.add).not.toHaveBeenCalled();
    await act(async () => pending.resolve());
    expect(recentWarning()).toBeNull();
    expect(addButton().disabled).toBe(false);
    await click(addButton());
    expect(fixture.add.mock.calls[0]?.[1]).toMatchObject({ product: apple, quantity: 100, mealType: "breakfast" });
  });

  it("does not let a late preference failure overwrite a confirmed meal success", async () => {
    const pending = deferred(); fixture.remember.mockReturnValueOnce(pending.promise);
    await choose(); await click(addButton());
    await act(async () => pending.reject(new Error("Late failure")));
    expect(recentWarning()).toBeNull();
    expect(container.textContent).toContain(MEAL_ADDED_MESSAGE);
    expect(container.textContent).not.toContain(FOOD_SAVE_ERROR_MESSAGE);
  });

  it("ignores an older product preference failure after choosing a different product", async () => {
    const old = deferred(); fixture.remember.mockReturnValueOnce(old.promise);
    await choose(); await render("QA Oats"); await choose("QA Oats");
    await act(async () => old.reject(new Error("Old apple error")));
    expect(recentWarning()).toBeNull();
    await click(addButton());
    expect(fixture.add.mock.calls[0]?.[1]).toMatchObject({ product: oats });
  });

  it("retains a real meal error even when a separate recent-list request also failed", async () => {
    fixture.remember.mockRejectedValueOnce(new Error("Recent failure")); await choose();
    fixture.add.mockRejectedValueOnce(new Error("Intake failure")); await click(addButton());
    expect(recentWarning()?.textContent).toContain("Could not update recent products");
    expect(container.textContent).toContain(FOOD_SAVE_ERROR_MESSAGE);
    expect(container.textContent).not.toContain(MEAL_ADDED_MESSAGE);
  });

  it("keeps one intake pending and cannot claim success without backend confirmation", async () => {
    await choose();
    const pending = deferred(); fixture.add.mockReturnValueOnce(pending.promise);
    const button = addButton(); await act(async () => { button.click(); button.click(); });
    expect(fixture.add).toHaveBeenCalledOnce();
    expect(button.disabled).toBe(true);
    expect(container.textContent).not.toContain(MEAL_ADDED_MESSAGE);
    await act(async () => pending.resolve({ outcomes: { mealAdded: false } }));
    expect(container.textContent).toContain(FOOD_SAVE_ERROR_MESSAGE);
    expect(container.textContent).not.toContain(MEAL_ADDED_MESSAGE);
  });
});
