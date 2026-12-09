import { describe, expect, it } from "vitest";
import { recipes } from "@domain/meal/recipes";
import { calculateMealTotalNutrients, normalizeMealState } from "./mealSlice";
import { calculateMealTotalNutrients as calculateDomainNutrients } from "@domain/meal/nutrients";

const asEntries = (recipe: (typeof recipes)[number]) => recipe.ingredients.map((ingredient, index) => ({
  ...ingredient, id: `${recipe.id}-${index}`, mealType: recipe.mealType, origin: "recipe" as const, eatenAt: "2026-11-17T10:00:00.000Z",
}));

describe("built-in recipe nutrition is the nutrition actually added to the diary", () => {
  it("preserves the public mealSlice import as the very same domain calculator", () => {
    expect(calculateMealTotalNutrients).toBe(calculateDomainNutrients);
  });
  it.each(recipes)("derives all four macro totals for $id from the unchanged ingredients", (recipe) => {
    const entries = asEntries(recipe);
    const totals = calculateMealTotalNutrients(entries);
    for (const key of ["calories", "protein", "fat", "carbs"] as const) expect(recipe[key]).toBeCloseTo(totals[key], 10);
  });
  it.each(recipes)("retains the same totals after canonical normalization/restoration of $id", (recipe) => {
    const entries = asEntries(recipe), before = JSON.stringify(entries);
    const restored = normalizeMealState({ items: entries });
    expect(restored.items).toHaveLength(recipe.ingredients.length);
    expect(restored.totalNutrients).toEqual(calculateMealTotalNutrients(entries));
    expect(restored.items).toMatchObject(entries);
    expect(JSON.stringify(entries)).toBe(before);
  });
});
