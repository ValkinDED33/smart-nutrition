import { describe, expect, it } from "vitest";
import { calculateMealTotalNutrients, createEmptyNutrients, getNutrientLabel, nutrientKeys } from "./nutrients";
import type { Nutrients, Product } from "@domain/products/types";

describe("nutrient labels", () => {
  it("uses readable nutrient names instead of macro abbreviations", () => {
    expect(getNutrientLabel("protein", "uk")).toBe("Білки");
    expect(getNutrientLabel("fat", "uk")).toBe("Жири");
    expect(getNutrientLabel("carbs", "uk")).toBe("Вуглеводи");
    expect(getNutrientLabel("sugars", "uk")).toBe("Цукор");
    expect(getNutrientLabel("sugars", "en")).toBe("Sugar");
  });
});

describe("shared meal and recipe nutrient calculation", () => {
  it("returns independent zero totals for an empty meal", () => {
    const first = calculateMealTotalNutrients([]), second = calculateMealTotalNutrients([]);
    expect(first).toEqual(createEmptyNutrients()); expect(second).toEqual(first); expect(second).not.toBe(first);
  });
  it.each(["g", "ml", "piece"] as const)("preserves the existing per-100 %s contract, fractional portions and every nutrient", (unit) => {
    const nutrients = Object.fromEntries(nutrientKeys.map((key, index) => [key, index + 0.125])) as Nutrients;
    const other = Object.fromEntries(nutrientKeys.map((key, index) => [key, index * 2 + 0.875])) as Nutrients;
    const product: Product = { id: "qa-nutrients-a", name: "Synthetic nutrient fixture", source: "Manual", unit, nutrients };
    const items = Object.freeze([{ product, quantity: 33.3 }, { product: { ...product, id: "qa-nutrients-b", nutrients: other }, quantity: 17.5 }]);
    const before = JSON.stringify(items), result = calculateMealTotalNutrients(items);
    for (const [index, key] of nutrientKeys.entries()) {
      expect(result[key]).toBeCloseTo((index + 0.125) * 0.333 + (index * 2 + 0.875) * 0.175, 10);
    }
    expect(JSON.stringify(items)).toBe(before);
    expect(result.calories).not.toBe(Math.round(result.calories));
  });
});
