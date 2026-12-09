import { describe, expect, it } from "vitest";
import { recipes } from "@domain/meal/recipes";
import { getRecipeDisplayText } from "@domain/meal/recipeDisplay";
import { getProductDisplayName } from "@domain/products/productDisplay";
import { createDefaultNutritionPreferences } from "@domain/user/preferences";
import type { FridgeItem } from "@shared/types/fridge";
import { getFridgeRecipeSuggestions } from "./fridgeRecipeModel";

const recipe = recipes[0]!;
const preferences = createDefaultNutritionPreferences();
const ingredient = recipe.ingredients[0]!;
const pantry: FridgeItem[] = [{
  id: "qa-fridge-oats",
  product: ingredient.product,
  quantity: 100,
  createdAt: "2026-11-07T08:00:00.000Z",
}];

describe("fridge recipe relevance", () => {
  it.each(["uk", "pl", "en"] as const)("localizes recipe and missing-food labels without changing matching in %s", (language) => {
    const before = JSON.stringify({ pantry, recipes });
    const canonical = getFridgeRecipeSuggestions(pantry, recipe.mealType, preferences);
    const localized = getFridgeRecipeSuggestions(pantry, recipe.mealType, preferences, language);
    expect(localized.map(({ id, recipeId, coverage }) => ({ id, recipeId, coverage })))
      .toEqual(canonical.map(({ id, recipeId, coverage }) => ({ id, recipeId, coverage })));
    expect(localized[0]).toMatchObject({
      title: getRecipeDisplayText(recipe, language).title,
      description: getRecipeDisplayText(recipe, language).description,
      missingIngredients: recipe.ingredients.slice(1).map(({ product }) => getProductDisplayName(product, language)),
    });
    expect(JSON.stringify({ pantry, recipes })).toBe(before);
    const blocked = { ...preferences, allergies: [ingredient.product.name.toLowerCase()] };
    expect(getFridgeRecipeSuggestions(pantry, recipe.mealType, blocked, language)).toEqual([]);
  });
  it("does not invent a match for an empty or exhausted fridge", () => {
    expect(getFridgeRecipeSuggestions([], recipe.mealType, preferences)).toEqual([]);
    for (const quantity of [0, -1, NaN, Infinity]) {
      expect(getFridgeRecipeSuggestions([{ ...pantry[0]!, quantity }], recipe.mealType, preferences)).toEqual([]);
    }
  });

  it("matches canonical product IDs and keeps missing ingredients explicit", () => {
    const items = [{ ...pantry[0]!, product: { ...ingredient.product, name: "Localized display name" } }];
    const match = getFridgeRecipeSuggestions(items, recipe.mealType, preferences).find((item) => item.id === recipe.id);
    expect(match?.missingIngredients).toEqual(recipe.ingredients.slice(1).map(({ product }) => product.name));
    expect(match?.coverage).toBe(1 / recipe.ingredients.length);
    expect(match?.recipeId).toBe(recipe.id);
  });

  it("ignores incomplete legacy product records instead of crashing recommendations", () => {
    expect(getFridgeRecipeSuggestions([{ ...pantry[0]!, product: {} as FridgeItem["product"] }], recipe.mealType, preferences)).toEqual([]);
  });

  it("supports a legacy product name without changing inventory or catalog", () => {
    const items = [{ ...pantry[0]!, product: { ...ingredient.product, id: "qa-legacy-product", name: ` ${ingredient.product.name.toUpperCase()} ` } }];
    const before = JSON.stringify({ items, recipes });
    expect(getFridgeRecipeSuggestions(items, recipe.mealType, preferences).some((item) => item.id === recipe.id)).toBe(true);
    expect(JSON.stringify({ items, recipes })).toBe(before);
  });

  it("excludes allergies and ingredient exclusions even when the pantry matches", () => {
    const excluded = ingredient.product.name.toLowerCase();
    for (const restriction of [{ allergies: [excluded] }, { excludedIngredients: [excluded] }]) {
      expect(getFridgeRecipeSuggestions(pantry, recipe.mealType, { ...preferences, ...restriction }).some((item) => item.id === recipe.id)).toBe(false);
    }
  });

  it("keeps the requested meal slot, ranks matches and bounds the list", () => {
    const items = recipes.flatMap((entry) => entry.ingredients.map(({ product, quantity }) => ({
      id: `qa-${product.id}`, product, quantity, createdAt: pantry[0]!.createdAt,
    })));
    const suggestions = getFridgeRecipeSuggestions(items, "dinner", preferences);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.length).toBeLessThanOrEqual(5);
    for (const suggestion of suggestions) {
      expect(recipes.find((entry) => entry.id === suggestion.id)?.mealType).toBe("dinner");
      expect(suggestion.coverage).toBe(1);
    }
  });
});
