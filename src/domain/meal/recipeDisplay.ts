import type { AppLanguage } from "@shared/types/i18n";
import type { Recipe, RecipeText } from "./types";

export const getRecipeDisplayText = (recipe: Recipe, language: AppLanguage): RecipeText =>
  recipe.textByLanguage?.[language] ?? {
    title: recipe.title,
    description: recipe.description,
    steps: recipe.steps,
  };
