import { describe, expect, it } from "vitest";
import { normalizeAssistantOnboardingContext, personalizedAssistantFollowUps, withCanonicalAssistantProfile } from "./assistantProfileContext.mjs";

describe("canonical assistant profile projection", () => {
  it("keeps multiple saved answers and ignores unsupported selections", () => {
    expect(normalizeAssistantOnboardingContext({ mainFrictions: ["emotional_eating", "chaotic_schedule", "injected"], motivationStyles: ["direct", "energetic", "injected"] })).toMatchObject({ mainFrictions: ["emotional_eating", "chaotic_schedule"], motivationStyles: ["direct", "energetic"] });
  });
  it("lets a saved assistant rename and style override stale context without changing ownership", () => {
    const result = withCanonicalAssistantProfile({ userName: "Old", assistantName: "Old", memory: { goals: ["forged"] } }, { goal: "maintain", assistant: { name: "Renamed", tone: "focused", onboarding: { preferredName: "Current" } } }, { id: "stable", name: "Fallback" });
    expect(result).toMatchObject({ userName: "Current", assistantName: "Renamed", assistantTone: "focused" });
    expect(result.memory).toBeUndefined();
  });
  it("leaves generic follow-ups unchanged without personal evidence", () => {
    expect(personalizedAssistantFollowUps(["day_status", "water_help"], { mainFriction: "unknown", mainFrictions: [] })).toEqual(["day_status", "water_help"]);
  });
});
