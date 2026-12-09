// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recipes } from "@domain/meal/recipes";
import { getRecipeDisplayText } from "@domain/meal/recipeDisplay";
import { getNutrientLabel } from "@domain/meal/nutrients";
import { getProductDisplayName } from "@domain/products/productDisplay";
import type { AppLanguage } from "@shared/types/i18n";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { normalizeProfileState } from "@features/profile/model/store";
import { FridgeRecipePlanner } from "@features/fridge/FridgeRecipePlanner";
import { normalizeMealState } from "./mealSlice";
import { RecipeSection } from "./RecipeSection";
import NutritionLibraryPanel from "./NutritionLibraryPanel";

const fixture = vi.hoisted(() => ({ language: "en" as AppLanguage, add: vi.fn(), save: vi.fn(), consume: vi.fn() }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("@shared/api/products", () => ({ searchProducts: vi.fn(async () => []) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [], isError: false, isFetching: false, isLoading: false }) }));
vi.mock("./mealCloudSync", () => ({ addMealEntriesToCloud: fixture.add, saveMealTemplateToCloud: fixture.save,
  applyMealTemplateInCloud: vi.fn(), deleteMealTemplateFromCloud: vi.fn() }));
vi.mock("@features/fridge/fridgeCloudSync", () => ({ consumeFridgeItemsInCloud: fixture.consume, removeFridgeItemFromCloud: vi.fn(),
  updateFridgeItemQuantityInCloud: vi.fn(), upsertFridgeItemInCloud: vi.fn() }));

const dinner = recipes.find((recipe) => recipe.mealType === "dinner")!;
const customName = "My special bowl / Моя страва";
const createState = () => ({
  profile: normalizeProfileState({}),
  meal: normalizeMealState({ templates: [{ id: "qa-own-recipe", name: `Recipe: ${customName}`, mealType: "dinner",
    items: dinner.ingredients.slice(0, 1), createdAt: "2026-11-17T10:00:00.000Z" }], savedProducts: dinner.ingredients.map(({ product }) => product) }),
  fridge: { items: [{ id: "qa-salmon", ...dinner.ingredients[0]!, createdAt: "2026-11-17T10:00:00.000Z" }] },
  community: { posts: [], favoritePostIds: [] },
});
let root: Root, container: HTMLDivElement, state: ReturnType<typeof createState>, store: ReturnType<typeof createStore>;
const createStore = () => configureStore({ reducer: () => state });
const render = async (node: ReactNode) => act(async () => root.render(<Provider store={store}><AppThemeProvider>{node}</AppThemeProvider></Provider>));
const click = async (element: HTMLElement) => act(async () => element.click());
const button = (text: string, scope: ParentNode = container) => {
  const node = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === text);
  if (!node) throw new Error(`Missing button: ${text}`);
  return node;
};
const input = async (node: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, value);
  node.dispatchEvent(new Event("input", { bubbles: true }));
});
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.language = "en"; fixture.add.mockResolvedValue(undefined); fixture.save.mockResolvedValue(undefined); fixture.consume.mockResolvedValue(undefined);
  state = createState(); store = createStore();
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("recipe text reaches the existing food screens", () => {
  it.each((["uk", "pl", "en"] as const).flatMap((language) => recipes.map((recipe) => ({ language, recipe }))))
  ("renders $recipe.id in $language with canonical food actions untouched", async ({ language, recipe }) => {
    fixture.language = language;
    const before = JSON.stringify(state);
    await render(<RecipeSection mealType={recipe.mealType} />);
    const rail = container.querySelector('[data-recipe-section-mobile-rail]')!;
    const card = [...rail.querySelectorAll(".MuiCard-root")].find((node) => node.querySelector("h3")?.textContent === getRecipeDisplayText(recipe, language).title)!;
    expect([...card.querySelectorAll(".MuiChip-label")].map((node) => node.textContent)).toEqual([
      `${recipe.calories.toFixed(0)} common.kcal`,
      ...(["protein", "fat", "carbs"] as const).map((key) => `${getNutrientLabel(key, language)} ${recipe[key].toFixed(1)} common.g`),
    ]);
    expect(rail.textContent).toContain(getRecipeDisplayText(recipe, language).title);
    expect(rail.textContent).toContain(getRecipeDisplayText(recipe, language).description);
    for (const { product } of recipe.ingredients) expect(rail.textContent).toContain(getProductDisplayName(product, language));
    if (language !== "uk") expect(rail.textContent).not.toContain(recipe.title);
    expect(fixture.add).not.toHaveBeenCalled(); expect(fixture.save).not.toHaveBeenCalled();
    expect(JSON.stringify(state)).toBe(before);
  });
  it("updates built-in text after a language switch without renaming, saving or translating the user's recipe", async () => {
    await render(<RecipeSection mealType="dinner" />);
    const before = JSON.stringify(state);
    for (const language of ["pl", "uk", "en"] as const) {
      fixture.language = language; await render(<RecipeSection mealType="dinner" />);
      const rail = container.querySelector('[data-recipe-section-mobile-rail]')!;
      expect(rail.textContent).toContain(customName);
      expect(rail.textContent).toContain(getRecipeDisplayText(dinner, language).title);
    }
    expect(fixture.save).not.toHaveBeenCalled(); expect(fixture.add).not.toHaveBeenCalled(); expect(JSON.stringify(state)).toBe(before);
  });
  it.each(["uk", "pl", "en"] as const)("finds the visible built-in recipe in library search (%s)", async (language) => {
    fixture.language = language;
    await render(<NutritionLibraryPanel mealType="dinner" />);
    await click(container.querySelector<HTMLButtonElement>('[data-ai-morphing-tab="dishes"]')!);
    const search = container.querySelector<HTMLInputElement>("input")!;
    await input(search, language === "pl" ? "awokado" : language === "uk" ? "Лосось" : "Salmon");
    const rail = () => container.querySelector('[data-nutrition-library-mobile-recipe-rail]');
    expect(rail()?.textContent).toContain(getRecipeDisplayText(dinner, language).title);
    expect(rail()?.querySelector(".MuiChip-label")?.textContent).toBe(`${dinner.calories.toFixed(0)} ${language === "uk" ? "ккал" : "kcal"}`);
    await input(search, "unmatched-qa-recipe"); expect(rail()).toBeNull();
    expect(fixture.add).not.toHaveBeenCalled(); expect(fixture.save).not.toHaveBeenCalled();
  });
  it.each(["uk", "pl", "en"] as const)("localizes fridge matches, missing ingredients and saved-food chips in %s", async (language) => {
    fixture.language = language;
    await render(<FridgeRecipePlanner mealType="dinner" />);
    expect(container.textContent).toContain(getRecipeDisplayText(dinner, language).title);
    expect(container.textContent).toContain(getRecipeDisplayText(dinner, language).description);
    for (const { product } of dinner.ingredients) expect(container.textContent).toContain(getProductDisplayName(product, language));
    if (language !== "uk") expect(container.textContent).not.toContain(dinner.title);
    expect(fixture.add).not.toHaveBeenCalled(); expect(fixture.consume).not.toHaveBeenCalled();
  });
  it("submits the original recipe products/quantities and waits for the existing cloud acknowledgement", async () => {
    fixture.language = "pl";
    let resolve!: () => void;
    fixture.add.mockReturnValueOnce(new Promise<void>((done) => { resolve = done; }));
    await render(<RecipeSection mealType="dinner" />);
    const card = [...container.querySelectorAll(".MuiCard-root")].find((node) => node.textContent?.includes(getRecipeDisplayText(dinner, "pl").title))!;
    const add = button("recipes.add", card);
    await click(add);
    expect(add.disabled).toBe(true); expect(container.textContent).not.toContain("Przepis został dodany do dziennika.");
    const entries = fixture.add.mock.calls[0]![2];
    expect(entries.map(({ product, quantity, mealType, origin }: { product: unknown; quantity: number; mealType: string; origin: string }) => ({ product, quantity, mealType, origin })))
      .toEqual(dinner.ingredients.map(({ product, quantity }) => ({ product, quantity, mealType: "dinner", origin: "recipe" })));
    await act(async () => resolve());
    expect(container.textContent).toContain("Przepis został dodany do dziennika.");
    expect(fixture.add).toHaveBeenCalledOnce(); expect(fixture.save).not.toHaveBeenCalled();
  });
});
