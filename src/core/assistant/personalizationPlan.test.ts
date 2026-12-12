import { describe, expect, it } from "vitest";
import { buildAssistantPersonalizationPlan } from "./personalizationPlan";
import { createDefaultAssistantOnboardingProfile } from "./index";
import { buildDailyContext } from "@domain/meal/dailyContext";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { MealEntry } from "@domain/meal/types";
import type { AssistantDietFriction } from "@domain/profile/types";

const now = new Date(2026, 10, 5, 20);
const product = { id: "fixture-food", name: "Fixture", source: "Manual" as const, unit: "g" as const,
  nutrients: { ...createEmptyNutrients(), calories: 1000, protein: 60, fiber: 15 } };
const entries = (count: number, quantity = 100): MealEntry[] => Array.from({ length: count }, (_, index) => ({
  id: `fixture-${index}`, product, quantity, origin: "manual", mealType: index === 0 ? "breakfast" : "lunch", eatenAt: now.toISOString(),
}));
const context = (items: MealEntry[], date = now, waterLastLoggedOn?: string) => buildDailyContext({
  items, dailyCalories: 2000, macroTargets: { protein: 120, fat: 70, carbs: 220 }, waterConsumedMl: 2000,
  waterTargetMl: 2000, now: date, waterLastLoggedOn,
});
const plan = (mainFriction: AssistantDietFriction, items: MealEntry[], date = now) => buildAssistantPersonalizationPlan({
  ...createDefaultAssistantOnboardingProfile(), mainFriction, mainFrictions: [mainFriction], completedAt: "2026-11-05",
}, "en", { context: context(items, date), now: date });

describe("connected personalized daily journey", () => {
  it("turns three saved personas into useful different paths without judging incomplete data", () => {
    const partial = entries(1, 50);
    expect(plan("unknown", partial).nextStep?.id).toBe("log_meal");
    expect(plan("chaotic_schedule", partial).nextStep?.id).toBe("photo_meal");
    expect(plan("low_energy", partial).nextStep?.id).toBe("recipe");
    expect(plan("emotional_eating", []).nextStep?.id).toBe("log_meal");
  });
  it("changes the next action when the confirmed diary is completed, and resets the next day", () => {
    expect(plan("unknown", entries(1)).nextStep?.id).toBe("log_meal");
    expect(plan("unknown", entries(2)).nextStep).toMatchObject({ id: "review", href: "/progress?section=trends" });
    expect(plan("unknown", entries(2), new Date(2026, 10, 6, 9)).nextStep?.id).toBe("log_meal");
  });
  it("offers support or review above the calorie target, never an automatic compensating meal", () => {
    expect(plan("emotional_eating", entries(2, 130)).nextStep).toMatchObject({ id: "support", href: "/coach?section=chat" });
    expect(plan("chaotic_schedule", entries(2, 130)).nextStep).toMatchObject({ id: "review", href: "/meals?section=day" });
  });
  it("reviews even a single above-target entry instead of asking for more food", () => {
    expect(plan("emotional_eating", entries(1, 250)).nextStep?.id).toBe("support");
    expect(plan("chaotic_schedule", entries(1, 250)).nextStep?.id).toBe("review");
    expect(plan("low_energy", entries(1, 250)).nextStep?.id).toBe("review");
  });
  it("prepares tomorrow only after the day has actual sufficient records", () => {
    expect(plan("evening_snacking", entries(2)).nextStep).toMatchObject({ id: "tomorrow", href: "/recipes?section=recipes" });
    expect(plan("evening_snacking", []).nextStep?.id).toBe("log_meal");
  });
  it("uses a meaningful plural friction when the old singular field is unknown", () => {
    const result = buildAssistantPersonalizationPlan({ ...createDefaultAssistantOnboardingProfile(), mainFrictions: ["chaotic_schedule"] }, "en", { context: context(entries(1)), now });
    expect(result.nextStep?.id).toBe("photo_meal");
  });
  it("does not carry yesterday's water into today's decision", () => {
    const result = context(entries(2), now, "2026-11-04");
    expect(result.progress.water).toBe(0);
    expect(result.gaps.waterMl).toBe(2000);
    const step = buildAssistantPersonalizationPlan(createDefaultAssistantOnboardingProfile(), "en", { context: result, now }).nextStep;
    expect(step?.href).toBe("/progress?section=water");
  });
});
