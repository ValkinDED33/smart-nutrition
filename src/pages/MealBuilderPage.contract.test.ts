import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const MEAL_BUILDER_SOURCE_PATH = "src/pages/MealBuilderPage.tsx";

describe("MealBuilderPage capture routing contract", () => {
  it("uses the shared skeleton without changing lazy error recovery", async () => {
    const source = await readFile(MEAL_BUILDER_SOURCE_PATH, "utf8");
    expect(source).not.toContain("components/Loader/PacmanLoader");
    expect(source).toContain("<LoadingSkeleton compact");
    expect(source).toContain("{copy.loadingModule}: {title}");
    expect(source).toContain("<LazyModuleBoundary");
    expect(source).toContain("reloadLabel={copy.reloadModule}");
    expect(source).toContain("resetKey={title}");
  });
  it("opens scanner and photo capture directly instead of hiding them behind secondary tabs", async () => {
    const source = await readFile(MEAL_BUILDER_SOURCE_PATH, "utf8");

    expect(source).toContain("isDirectCaptureMode");
    expect(source).toContain('data-meal-builder-direct-capture="barcode"');
    expect(source).toContain('data-meal-builder-direct-capture="photo"');
    expect(source).toContain("{isDirectCaptureMode ? directCaptureModule : null}");
    expect(source).toContain("isDirectMealCapture(activeSection, inputMode)");
    expect(source).toContain("!isDirectCaptureMode");
  });

  it("keeps the day view compact by opening FoodCommandCenter only inside add mode", async () => {
    const source = await readFile(MEAL_BUILDER_SOURCE_PATH, "utf8");
    const foodCommandIndex = source.indexOf("<FoodCommandCenter");
    const addSectionIndex = source.indexOf('displayedActiveSection === "add"');
    const daySectionIndex = source.indexOf('displayedActiveSection === "day"');

    expect(addSectionIndex).toBeGreaterThan(-1);
    expect(foodCommandIndex).toBeGreaterThan(addSectionIndex);
    expect(daySectionIndex).toBeGreaterThan(foodCommandIndex);
    expect(source).not.toContain("<AIMasterBlueprintPanel");
    expect(source).not.toContain("<FridgeRecipePlanner");
    expect(source).not.toContain("<RecipeSection");
  });
});
