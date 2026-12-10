import type { AppLanguage } from "@shared/types/i18n";
import type { Recipe, RecipeText } from "./types";

export const getRecipeDisplayText = (recipe: Recipe, language: AppLanguage): RecipeText =>
  // eslint-disable-next-line security/detect-object-injection -- language is the validated uk/pl/en union.
  recipe.textByLanguage?.[language] ?? {
    title: recipe.title,
    description: recipe.description,
    steps: recipe.steps,
  };
