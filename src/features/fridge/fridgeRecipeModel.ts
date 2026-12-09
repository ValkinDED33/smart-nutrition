import { recipes } from "@domain/meal/recipes";
import { getRecipeDisplayText } from "@domain/meal/recipeDisplay";
import { getProductDisplayName } from "@domain/products/productDisplay";
import type { AppLanguage } from "@shared/types/i18n";
import type { MealType } from "@domain/meal/types";
import type { NutritionPreferences } from "@domain/profile/types";
import { recipeMatchesPreferences } from "@domain/user/preferences";
import type { FridgeItem } from "@shared/types/fridge";

const normalizeName = (value: string) =>
  value.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

export const getFridgeRecipeSuggestions = (
  items: FridgeItem[],
  mealType: MealType,
  preferences: NutritionPreferences,
  language?: AppLanguage,
) => {
  const available = items.filter((item) =>
    Number.isFinite(item.quantity) && item.quantity > 0 &&
    typeof item.product?.id === "string" && item.product.id.trim() &&
    typeof item.product.name === "string" && item.product.name.trim(),
  );
  const ids = new Set(available.map((item) => item.product.id));
  const names = new Set(available.map((item) => normalizeName(item.product.name)));

  return recipes
    .filter((recipe) => recipe.mealType === mealType && recipeMatchesPreferences(recipe, preferences))
    .flatMap((recipe) => {
      const missingIngredients = recipe.ingredients
        .filter(({ product }) => !ids.has(product.id) && !names.has(normalizeName(product.name)))
        .map(({ product }) => language ? getProductDisplayName(product, language) : product.name);
      const matchedCount = recipe.ingredients.length - missingIngredients.length;
      const text = language ? getRecipeDisplayText(recipe, language) : recipe;
      return matchedCount > 0 ? [{
        id: recipe.id,
        recipeId: recipe.id,
        title: text.title,
        description: text.description,
        missingIngredients,
        coverage: matchedCount / recipe.ingredients.length,
      }] : [];
    })
    .sort((left, right) => right.coverage - left.coverage)
    .slice(0, 5);
};
