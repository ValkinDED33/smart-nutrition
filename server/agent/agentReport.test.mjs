import { describe, expect, it } from "vitest";
import { createAgentTools } from "./agent.tools.mjs";
import { buildAgentReply } from "./agent.actions.mjs";

const date = new Date("2026-06-21T12:00:00.000Z");
const user = { id: "fixture-user", name: "Fixture", weight: 70 };
const snapshot = (friction, count = 4) => ({
  profile: { dailyCalories: 2000, weightHistory: [{ date: "2026-06-21", weight: 70 }],
    assistant: { onboarding: { mainFriction: friction, mainFrictions: [friction], motivationStyle: "gentle", completedAt: "2026-06-18" } } },
  meal: { items: Array.from({ length: count }, (_, index) => ({ id: `meal-${index}`, eatenAt: `2026-06-${21 - index}T11:00:00.000Z`, quantity: 100,
    mealType: "lunch", product: { name: "Fixture", nutrients: { calories: 1800, protein: 100, fat: 60, carbs: 200, fiber: 25 } } })) },
  water: { dailyWaterGoal: 2000, consumedMl: count ? 2000 : 0, lastLoggedOn: "2026-06-21",
    history: Array.from({ length: count }, (_, index) => ({ date: `2026-06-${21 - index}`, consumedMl: 2000, targetMl: 2000 })) },
});
const report = (friction, count) => createAgentTools({ stateService: { getSnapshot: async () => snapshot(friction, count) }, now: () => date }).generateReport(user);

describe("canonical personalized assistant reports", () => {
  it("does not count unfinished meal edits or expose them as assistant/report intake", async () => {
    const base = snapshot("unknown", 2);
    const privateDraft = { entryId: "draft", quantityInput: "9999", product: { name: "Private unfinished food", nutrients: { calories: 99999 } } };
    const tools = (state) => createAgentTools({ stateService: { getSnapshot: async () => state }, now: () => date });
    const expected = await tools(base).generateReport(user);
    const actual = await tools({ ...base, meal: { ...base.meal, entryDrafts: [privateDraft], entryDraftReceipts: [{ requestId: "private-retry" }] } }).generateReport(user);
    expect(actual).toEqual(expected);
    expect(JSON.stringify(actual)).not.toContain("Private unfinished food");
    expect(JSON.stringify(actual)).not.toContain("private-retry");
  });
  it("averages recorded days, exposes coverage, and does not invent a one-point weight trend", async () => {
    const result = await report("unknown", 2);
    expect(result).toMatchObject({ days: 7, loggedMealDays: 2, averageCalories: 1800, water: { daysLogged: 2, averageConsumedMl: 2000 }, weight: { entries: 1, deltaKg: null } });
    expect(result.coachingFocus[0]).toBe("logging");
    expect(result.targetRoute).toBe("/meals?section=add");
  });
  it("turns saved friction into a real different next destination after sufficient data", async () => {
    expect(await report("emotional_eating", 4)).toMatchObject({ coachingFocus: ["support"], targetRoute: "/coach?section=chat" });
    expect(await report("chaotic_schedule", 4)).toMatchObject({ coachingFocus: ["schedule"], targetRoute: "/recipes?section=recipes" });
    expect(await report("low_energy", 4)).toMatchObject({ coachingFocus: ["energy"], targetRoute: "/recipes?section=recipes" });
  });
  it.each(["uk", "pl", "en"])("distinguishes missing intake and localizes the next step in %s", async (language) => {
    const result = await report("unknown", 0);
    const reply = buildAgentReply({ intent: { intent: "generate_report" }, toolResult: result, language });
    expect(reply).not.toContain("0 / 2000");
    expect(reply).not.toContain("undefined");
    expect(reply).toContain("0 / 7");
    expect(reply).toContain(language === "uk" ? "невідоме" : language === "pl" ? "nieznane" : "unknown");
    expect(reply).not.toContain("add real meal entries");
  });
});
