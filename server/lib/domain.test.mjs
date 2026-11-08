import { describe, expect, it } from "vitest";
import {
  assertPasswordPolicy,
  createInitialCommunityState,
  createInitialProfileState,
  normalizeBloodPressureHistory,
  normalizeWomenHealthState,
} from "./domain.mjs";

describe("domain profile defaults", () => {
  it("does not assign an assistant name before the user chooses one", () => {
    const profile = createInitialProfileState({
      age: 30,
      weight: 75,
      height: 178,
      gender: "male",
      activity: "moderate",
      goal: "maintain",
    });

    expect(profile.assistant.name).toBe("");
    expect(profile.familyLifecycleMode).toBe("personal");
    expect(profile.assistant).toMatchObject({
      assistantName: "",
      companionKind: "robot",
      assistantAvatar: "robot",
      preferredCompanionRenderMode: "2d",
      role: "assistant",
      tone: "gentle",
      assistantPersonality: "gentle",
      assistantMood: "idle",
      assistantMemory: {
        goals: [],
        preferences: [],
        conversationHighlights: [],
        lastSyncedAt: null,
      },
      onboarding: {
        goalSelections: [],
        mainFrictions: [],
        motivationStyles: ["gentle"],
      },
    });
  });
});

describe("domain community defaults", () => {
  it.each([undefined, "uk", "pl", "en"])("does not invent contacts, messages or activity for a new account (%s)", (language) => {
    expect(createInitialCommunityState(language)).toEqual({ friends: [], messages: [], roomMessages: [],
      posts: [], comments: [], reports: [], progressCards: [], favoritePostIds: [], score: 0 });
  });

  it("does not share mutable startup arrays between accounts", () => {
    const first = createInitialCommunityState();
    first.messages.push({ text: "Private account A" });
    expect(createInitialCommunityState().messages).toEqual([]);
  });
});

describe("server domain profile contracts", () => {
  it("uses the same 8-10 character password contract as registration UI", () => {
    expect(() => assertPasswordPolicy("Gogia2009")).not.toThrow();
    expect(() => assertPasswordPolicy("Gogia2009$")).not.toThrow();
    expect(() => assertPasswordPolicy("gogia2009")).toThrow(/Password must be 8 to 10/);
    expect(() => assertPasswordPolicy("Gogiaaaaa")).toThrow(/Password must be 8 to 10/);
    expect(() => assertPasswordPolicy("Gogia2009$X")).toThrow(/Password must be 8 to 10/);
  });

  it("creates the full canonical women health shape for every storage engine", () => {
    const profile = createInitialProfileState({
      age: 25,
      gender: "female",
      weight: 70,
      height: 175,
      activity: "moderate",
      goal: "maintain",
      languagePreference: "uk",
    });

    expect(profile.womenHealth).toMatchObject({
      mode: "none",
      pregnancyWeek: null,
      pregnancyDay: null,
      dueDate: null,
      lastPeriodStartDate: null,
      doctorConfirmed: false,
      notes: "",
      symptomHistory: [],
      partnerEyeColor: "unknown",
      motherZodiac: "unknown",
      fatherZodiac: "unknown",
      motherChineseZodiac: "unknown",
      fatherChineseZodiac: "unknown",
      updatedAt: null,
    });
  });

  it("normalizes blood pressure history without accepting broken readings", () => {
    const profile = createInitialProfileState({
      age: 25,
      gender: "female",
      weight: 70,
      height: 175,
      activity: "moderate",
      goal: "maintain",
      languagePreference: "uk",
    });

    expect(profile.bloodPressureHistory).toEqual([]);

    expect(
      normalizeBloodPressureHistory([
        {
          id: "bp-1",
          recordedAt: "2026-08-12T10:00:00.000Z",
          systolic: "121",
          diastolic: 79,
          pulse: "73",
          unit: "anything",
          note: "  after lunch  ",
          source: "telegram_photo",
        },
        {
          recordedAt: "not a date",
          systolic: 999,
          diastolic: 10,
        },
      ])
    ).toEqual([
      {
        id: "bp-1",
        recordedAt: "2026-08-12T10:00:00.000Z",
        systolic: 121,
        diastolic: 79,
        pulse: 73,
        unit: "mmHg",
        note: "after lunch",
        source: "telegram_photo",
      },
    ]);
  });

  it("normalizes pregnancy day and family preview fields without storing invalid values", () => {
    const state = normalizeWomenHealthState({
      mode: "pregnant",
      pregnancyWeek: 14,
      pregnancyDay: 9,
      dueDate: "not a date",
      lastPeriodStartDate: "2026-05-01",
      doctorConfirmed: true,
      notes: "  важливо   без хаосу  ",
      partnerEyeColor: "blue",
      motherZodiac: "cancer",
      fatherZodiac: "capricorn",
      motherChineseZodiac: "tiger",
      fatherChineseZodiac: "goat",
      symptomHistory: [
        {
          id: "one",
          recordedAt: "2026-08-08T08:00:00.000Z",
          label: "Нудота",
          severity: 12,
          note: "  після сніданку ",
          source: "assistant",
        },
      ],
    });

    expect(state).toMatchObject({
      mode: "pregnant",
      pregnancyWeek: 14,
      pregnancyDay: 0,
      dueDate: null,
      doctorConfirmed: true,
      notes: "важливо без хаосу",
      partnerEyeColor: "blue",
      motherZodiac: "cancer",
      fatherZodiac: "capricorn",
      motherChineseZodiac: "tiger",
      fatherChineseZodiac: "goat",
      symptomHistory: [
        {
          id: "one",
          label: "Нудота",
          severity: 10,
          note: "після сніданку",
          source: "assistant",
        },
      ],
    });
    expect(state.lastPeriodStartDate).toBe("2026-05-01T00:00:00.000Z");
  });
});
