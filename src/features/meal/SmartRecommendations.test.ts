import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeProfileState } from "../profile/model/store";
import { createInitialWaterState } from "../water/waterModel";
import { recipes } from "@domain/meal/recipes";
import { getRecipeDisplayText } from "@domain/meal/recipeDisplay";
import type { AppLanguage } from "@shared/types/i18n";
import type { FridgeItem } from "@shared/types/fridge";
import { SmartRecommendations } from "./SmartRecommendations";

const fixture = vi.hoisted(() => ({ language: "en" as AppLanguage }));
vi.mock("../../shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("@tanstack/react-query", () => ({ useQueries: ({ queries }: { queries: unknown[] }) => queries.map(() => ({ data: [] })) }));

const FRIDGE_ACTION_MARKER = 'data-recommendation-fridge="true"';
const inventory = recipes.flatMap((recipe) => recipe.ingredients.map(({ product, quantity }) => ({
  id: `qa-fridge-${product.id}`, product, quantity, createdAt: "2026-11-07T08:00:00.000Z",
})));
const renderRecommendations = (items: FridgeItem[], excludedIngredients: string[] = [], mainFriction = "low_energy", { entryCount = 1, dailyCalories = 0 } = {}) => {
  const state = {
    auth: { user: { id: "qa-recommendations", weight: 70 } },
    profile: normalizeProfileState({ dailyCalories, excludedIngredients, assistant: { onboarding: { mainFriction } } }),
    meal: { items: Array.from({ length: entryCount }, (_, index) => ({ id: `qa-breakfast-${index}`, product: recipes[0]!.ingredients[0]!.product, quantity: 60,
      eatenAt: "2026-11-07T07:00:00.000Z", mealType: "breakfast" })) },
    water: createInitialWaterState(),
    fridge: { items },
  };
  const store = configureStore({ reducer: () => state });
  return renderToStaticMarkup(createElement(Provider, { store,
    children: createElement(MemoryRouter, { children: createElement(SmartRecommendations) }),
  }));
};

describe("recommendation to fridge journey", () => {
  beforeEach(() => { fixture.language = "en"; vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-07T10:00:00.000Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("turns a relevant recipe step into one primary fridge link with the meal slot", () => {
    const html = renderRecommendations(inventory);
    expect(html).toContain(FRIDGE_ACTION_MARKER);
    expect(html).toMatch(/href="\/recipes\?section=fridge&amp;mealType=(breakfast|lunch|dinner|snack)"/);
    expect(html).toContain("Recipes from my fridge");
    expect(html).toContain("match your food preferences");
  });

  it("retains the ordinary recipe step for empty or excluded inventory", () => {
    for (const html of [renderRecommendations([]), renderRecommendations(inventory, inventory.map((item) => item.product.name.toLowerCase()))]) {
      expect(html).not.toContain(FRIDGE_ACTION_MARKER);
      expect(html).toContain('href="/recipes?section=recipes"');
    }
  });

  it("does not replace the user's photo/logging step with cooking", () => {
    const html = renderRecommendations(inventory, [], "chaotic_schedule");
    expect(html).not.toContain(FRIDGE_ACTION_MARKER);
    expect(html).toContain("Log food from a photo");
  });
  it.each(["uk", "pl", "en"] as const)("uses the active recipe title in recommendation copy and action labels for %s", (language) => {
    fixture.language = language;
    const html = renderRecommendations(inventory, [], "low_energy", { entryCount: 2, dailyCalories: 2000 });
    const suggested = recipes.find((recipe) => html.includes(getRecipeDisplayText(recipe, language).title));
    expect(suggested).toBeDefined();
    expect(html).toContain(`~${suggested!.calories.toFixed(0)}`);
    expect(html.split(getRecipeDisplayText(suggested!, language).title).length).toBeGreaterThanOrEqual(3);
    if (language !== "uk") {
      for (const recipe of recipes) expect(html).not.toContain(recipe.title);
    }
  });
});
