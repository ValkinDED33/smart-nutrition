import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const sourcePath = "src/features/meal/SmartRecommendations.tsx";

describe("SmartRecommendations mobile contract", () => {
  it("keeps assistant recommendations compact and swipeable on mobile", async () => {
    const source = await readFile(sourcePath, "utf8");

    expect(source).toContain('data-smart-recommendations-mobile-rail="true"');
    expect(source).toContain("MOBILE_RECOMMENDATION_RAIL");
    expect(source).toContain(
      'scrollSnapType: { xs: "x proximity", md: "none" }',
    );
    expect(source).toContain("minWidth: { xs: 270, md: 0 }");
    expect(source).toContain('data-recommendation-next-step');
    expect(source).not.toContain('display: { xs: "none", sm: "block" }');
    expect(source).not.toContain('priority: 99');
    expect(source).toContain('nextStep.learningHref');
  });

  it("uses the existing fridge only for a relevant recipe step with preference-filtered matches", async () => {
    const source = await readFile(sourcePath, "utf8");
    const planner = await readFile("src/features/fridge/FridgeRecipePlanner.tsx", "utf8");
    const recipes = await readFile("src/pages/RecipesPage.tsx", "utf8");
    expect(source).toContain('nextStep?.id === "recipe" && fridgeSuggestions.length > 0');
    expect(source).toContain("getFridgeRecipeSuggestions(fridgeItems, dailyContext.suggestedMealType, preferences, appLanguage)");
    expect(source).toContain("/recipes?section=fridge&mealType=${dailyContext.suggestedMealType}");
    expect(planner).toContain("getFridgeRecipeSuggestions(fridgeItems, mealType, preferences, appLanguage)");
    expect(planner).toContain("recipeMatchesPreferences(recipe, preferences)");
    expect(planner).not.toContain("state.community.posts");
    expect(recipes).toContain('mealTypes.find((type) => type === searchParams.get("mealType"))');
    expect(recipes).toContain('next.set("mealType", value)');
  });
});
