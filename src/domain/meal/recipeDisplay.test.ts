import { describe, expect, it } from "vitest";
import { recipes } from "./recipes";
import { getRecipeDisplayText } from "./recipeDisplay";

const titles = [
  ["Protein oatmeal with banana", "Białkowa owsianka z bananem"],
  ["Chicken, rice and tomato bowl", "Bowl z kurczakiem, ryżem i pomidorami"],
  ["Salmon with avocado and salad", "Łosoś z awokado i sałatką"],
  ["Cottage cheese and apple snack", "Przekąska z twarogiem i jabłkiem"],
];

describe("built-in recipe display text", () => {
  it.each(recipes.map((recipe, index) => ({ recipe, index })))("localizes every text field of $recipe.id without changing its food data", ({ recipe, index }) => {
    const before = JSON.stringify(recipe);
    expect(getRecipeDisplayText(recipe, "uk")).toEqual({ title: recipe.title, description: recipe.description, steps: recipe.steps });
    for (const [language, titleIndex] of [["en", 0], ["pl", 1]] as const) {
      const text = getRecipeDisplayText(recipe, language);
      expect(text.title).toBe(titles[index]?.[titleIndex]);
      expect(text.description.trim().length).toBeGreaterThan(20);
      expect(text.steps).toHaveLength(recipe.steps.length);
      expect(text.steps.every((step) => step.trim().length > 0)).toBe(true);
      expect([text.title, text.description, ...text.steps].join(" ")).not.toMatch(/\p{Script=Cyrillic}/u);
    }
    expect(JSON.stringify(recipe)).toBe(before);
  });
  it("retains the existing recipe IDs, slots and ingredient quantities", () => {
    expect(recipes.map(({ id, mealType, ingredients }) => ({
      id, mealType, ingredients: ingredients.map(({ product, quantity }) => [product.id, quantity]),
    }))).toEqual([
      { id: "recipe-breakfast-bowl", mealType: "breakfast", ingredients: [["manual-oats", 60], ["manual-greek-yogurt", 180], ["manual-banana", 80]] },
      { id: "recipe-lunch-bowl", mealType: "lunch", ingredients: [["manual-chicken-breast", 160], ["manual-rice", 180], ["manual-tomato", 120], ["manual-cucumber", 120]] },
      { id: "recipe-dinner-salmon", mealType: "dinner", ingredients: [["manual-salmon", 150], ["manual-avocado", 70], ["manual-tomato", 120], ["manual-cucumber", 120]] },
      { id: "recipe-snack-curd", mealType: "snack", ingredients: [["manual-cottage-cheese", 180], ["manual-apple", 120], ["manual-almonds", 15]] },
    ]);
  });
  it("never guesses a translation for a custom or legacy recipe, even if the ID matches a built-in one", () => {
    const custom = { ...recipes[0]!, title: "My own bowl / Мій рецепт", description: "My own description", steps: ["My own step"] };
    delete custom.textByLanguage;
    const before = JSON.stringify(custom);
    for (const language of ["uk", "pl", "en"] as const) {
      expect(getRecipeDisplayText(custom, language)).toEqual({ title: custom.title, description: custom.description, steps: custom.steps });
    }
    expect(JSON.stringify(custom)).toBe(before);
  });
});
