import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeProfileState } from "../profile/model/store";
import { createInitialWaterState } from "../water/waterModel";
import { recipes } from "@domain/meal/recipes";
import type { FridgeItem } from "@shared/types/fridge";
import { SmartRecommendations } from "./SmartRecommendations";

vi.mock("../../shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
vi.mock("@tanstack/react-query", () => ({ useQueries: ({ queries }: { queries: unknown[] }) => queries.map(() => ({ data: [] })) }));

const FRIDGE_ACTION_MARKER = 'data-recommendation-fridge="true"';
const inventory = recipes.flatMap((recipe) => recipe.ingredients.map(({ product, quantity }) => ({
  id: `qa-fridge-${product.id}`, product, quantity, createdAt: "2026-11-07T08:00:00.000Z",
})));
const renderRecommendations = (items: FridgeItem[], excludedIngredients: string[] = [], mainFriction = "low_energy") => {
  const state = {
    auth: { user: { id: "qa-recommendations", weight: 70 } },
    profile: normalizeProfileState({ excludedIngredients, assistant: { onboarding: { mainFriction } } }),
    meal: { items: [{ id: "qa-breakfast", product: recipes[0]!.ingredients[0]!.product, quantity: 60,
      eatenAt: "2026-11-07T07:00:00.000Z", mealType: "breakfast" }] },
    water: createInitialWaterState(),
    fridge: { items },
  };
  const store = configureStore({ reducer: () => state });
  return renderToStaticMarkup(createElement(Provider, { store,
    children: createElement(MemoryRouter, { children: createElement(SmartRecommendations) }),
  }));
};

describe("recommendation to fridge journey", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-07T10:00:00.000Z")); });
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
});
