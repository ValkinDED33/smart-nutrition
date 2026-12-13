import { describe, expect, it } from "vitest";
import { assistantCompanionKinds } from "../../../../contracts/assistantCompanionKinds.mjs";
import {
  clearPreAuthOnboardingDraft,
  hasPreAuthOnboardingDraft,
  readPreAuthOnboardingDraft,
  writePreAuthOnboardingDraft,
} from "./onboardingDraft";

describe("onboardingDraft", () => {
  it.each(assistantCompanionKinds)("preserves supported identity %s in the compatibility reader", (kind) => {
    clearPreAuthOnboardingDraft();
    writePreAuthOnboardingDraft({ ...readPreAuthOnboardingDraft("en"), assistantAvatar: kind });
    expect(readPreAuthOnboardingDraft("en").assistantAvatar).toBe(kind);
    clearPreAuthOnboardingDraft();
  });

  it("does not assign a default assistant name before the user chooses one", () => {
    clearPreAuthOnboardingDraft();

    expect(readPreAuthOnboardingDraft("uk").assistantName).toBe("");
    expect(readPreAuthOnboardingDraft("pl").assistantName).toBe("");
    expect(readPreAuthOnboardingDraft("en").assistantName).toBe("");
  });

  it("persists the selected assistant identity without falling back to defaults", () => {
    clearPreAuthOnboardingDraft();

    writePreAuthOnboardingDraft({
      language: "uk",
      assistantName: "Мія",
      assistantAvatar: "panda",
      assistantPersonality: "gentle",
      userName: "Олена",
      age: 31,
      gender: "female",
      womenHealthMode: "pregnant",
      pregnancyWeek: 12,
      pregnancyDay: 3,
      dueDate: "2026-12-20",
      lastPeriodStartDate: "2026-03-20",
      doctorConfirmed: true,
      womenHealthNotes: "Нагадувати тільки за планом лікаря",
      motherEyeColor: "green",
      partnerEyeColor: "blue",
      motherZodiac: "cancer",
      fatherZodiac: "capricorn",
      motherChineseZodiac: "tiger",
      fatherChineseZodiac: "goat",
      height: 168,
      weight: 64,
      goal: "cut",
      selectedGoals: ["cut", "healthy"],
      primaryGoalNote: "Менше вечірніх перекусів",
      mainFriction: "evening_snacking",
      mainFrictions: ["evening_snacking", "low_energy"],
      motivationStyle: "direct",
      motivationStyles: ["direct", "gentle"],
      supportNote: "Не тиснути, коли день пішов не за планом",
      personalizationCompleted: true,
    });

    const draft = readPreAuthOnboardingDraft("uk");

    expect(hasPreAuthOnboardingDraft()).toBe(true);
    expect(draft.assistantName).toBe("Мія");
    expect(draft.assistantAvatar).toBe("panda");
    expect(draft.userName).toBe("Олена");
    expect(draft.womenHealthMode).toBe("pregnant");
    expect(draft.pregnancyWeek).toBe(12);
    expect(draft.pregnancyDay).toBe(3);
    expect(draft.doctorConfirmed).toBe(true);
    expect(draft.motherEyeColor).toBe("green");
    expect(draft.partnerEyeColor).toBe("blue");
    expect(draft.motherZodiac).toBe("cancer");
    expect(draft.fatherZodiac).toBe("capricorn");
    expect(draft.motherChineseZodiac).toBe("tiger");
    expect(draft.fatherChineseZodiac).toBe("goat");
    expect(draft.selectedGoals).toEqual(["cut", "healthy"]);
    expect(draft.mainFriction).toBe("evening_snacking");
    expect(draft.mainFrictions).toEqual(["evening_snacking", "low_energy"]);
    expect(draft.motivationStyle).toBe("direct");
    expect(draft.motivationStyles).toEqual(["direct", "gentle"]);
    expect(draft.supportNote).toBe("Не тиснути, коли день пішов не за планом");
    expect(draft.personalizationCompleted).toBe(true);
  });

  it("normalizes newer companion variants from stored data", () => {
    clearPreAuthOnboardingDraft();

    writePreAuthOnboardingDraft({
      ...readPreAuthOnboardingDraft("en"),
      assistantName: "Nova",
      assistantAvatar: "owl",
    });

    expect(readPreAuthOnboardingDraft("en").assistantAvatar).toBe("owl");
  });
});
