import { describe, expect, it } from "vitest";
import { assistantCompanionKinds } from "../../../../contracts/assistantCompanionKinds.mjs";
import type { RootState } from "@app/store";
import { calculateMacroTargets } from "@domain/profile/macroTargets";
import type { User } from "@domain/user/types";
import {
  selectCurrentWeight,
  selectDailyMacroTargets,
} from "../selectors";
import reducer, {
  addProgressPhoto,
  activatePremiumPlan,
  cancelPremiumSubscription,
  normalizeProfileState,
  setFamilyLifecycleMode,
  setAssistantCustomization,
  startPremiumTrial,
  updatePersonalDetails,
  updateWomenHealth,
} from "./store";

const TEST_USER_ID = "test-user";
const TEST_USER_EMAIL = "test@example.com";
const PREGNANCY_MODE = "pregnant";
const THREE_D_RENDER_MODE = "3d";
const TRIAL_STARTED_AT = "2026-05-02T10:00:00.000Z";
const TRIAL_ENDS_AT = "2026-05-09T10:00:00.000Z";
const LATEST_WEIGHT_CHECK_IN_AT = TRIAL_STARTED_AT;

const createSelectorState = ({
  weightHistory = [],
  userWeight = 80,
}: {
  weightHistory?: Array<{ date: string; weight: number }>;
  userWeight?: number;
}) =>
  ({
    auth: {
      user: {
        id: TEST_USER_ID,
        name: "Test User",
        email: TEST_USER_EMAIL,
        age: 30,
        weight: userWeight,
        height: 175,
        gender: "male",
        activity: "moderate",
        goal: "cut",
        role: "USER",
      } satisfies User,
    },
    profile: {
      dailyCalories: 2100,
      goal: "cut",
      dietStyle: "balanced",
      weightHistory,
    },
  }) as unknown as RootState;

describe("profileSlice premium", () => {
  it("normalizes invalid free active subscriptions back to inactive free", () => {
    const state = normalizeProfileState({
      premium: {
        plan: "free",
        status: "active",
      },
    });

    expect(state.premium).toMatchObject({
      plan: "free",
      status: "inactive",
    });
  });

  it("starts trial, activates paid plan, and cancels subscription", () => {
    let state = reducer(
      undefined,
      startPremiumTrial({ startedAt: TRIAL_STARTED_AT })
    );

    expect(state.premium).toMatchObject({
      plan: "pro",
      status: "trial",
      trialEndsAt: TRIAL_ENDS_AT,
    });

    state = reducer(
      state,
      activatePremiumPlan({
        plan: "coach",
        activatedAt: TRIAL_STARTED_AT,
      })
    );

    expect(state.premium).toMatchObject({
      plan: "coach",
      status: "active",
      renewsAt: "2026-06-01T10:00:00.000Z",
    });

    state = reducer(
      state,
      cancelPremiumSubscription({ cancelledAt: "2026-05-03T10:00:00.000Z" })
    );

    expect(state.premium).toMatchObject({
      plan: "free",
      status: "cancelled",
      cancelledAt: "2026-05-03T10:00:00.000Z",
    });
  });
});

describe("profileSlice progress photos", () => {
  it("accepts only bounded raster image data URLs", () => {
    let state = reducer(
      undefined,
      addProgressPhoto({ imageDataUrl: "data:image/svg+xml;base64,PHN2Zy8+" })
    );

    expect(state.progressPhotos).toHaveLength(0);

    state = reducer(
      state,
      addProgressPhoto({
        imageDataUrl: `data:image/png;base64,${"a".repeat(1_700_000)}`,
      })
    );

    expect(state.progressPhotos).toHaveLength(0);

    state = reducer(
      state,
      addProgressPhoto({ imageDataUrl: "data:image/webp;base64,aaaa" })
    );

    expect(state.progressPhotos).toHaveLength(1);
  });
});

describe("profileSlice personal details", () => {
  it("normalizes assistant personalization details", () => {
    let state = reducer(
      undefined,
      updatePersonalDetails({
        bloodGroup: "a_positive",
        eyeColor: "green",
        relationshipStatus: "married",
        supportSystem: "partner_supports",
        petCompanion: "cat",
      })
    );

    expect(state.personalDetails).toMatchObject({
      bloodGroup: "a_positive",
      eyeColor: "green",
      relationshipStatus: "married",
      supportSystem: "partner_supports",
      petCompanion: "cat",
    });

    state = normalizeProfileState({
      personalDetails: {
        bloodGroup: "bad",
        eyeColor: "blue",
        relationshipStatus: "bad",
        supportSystem: "low_support",
        petCompanion: "dog",
      },
    });

    expect(state.personalDetails).toMatchObject({
      bloodGroup: "unknown",
      eyeColor: "blue",
      relationshipStatus: "prefer_not",
      supportSystem: "low_support",
      petCompanion: "dog",
    });
  });
});

describe("profileSlice women health", () => {
  it("normalizes missing and invalid women health profile safely", () => {
    const emptyState = normalizeProfileState({});
    expect(emptyState.womenHealth).toMatchObject({
      mode: "none",
      pregnancyWeek: null,
      doctorConfirmed: false,
    });

    const invalidState = normalizeProfileState({
      womenHealth: {
        mode: "pregnant",
        pregnancyWeek: 80,
        dueDate: "not-a-date",
        doctorConfirmed: true,
        notes: "x".repeat(260),
      },
    });

    expect(invalidState.womenHealth).toMatchObject({
      mode: PREGNANCY_MODE,
      pregnancyWeek: null,
      dueDate: null,
      doctorConfirmed: true,
    });
    expect(invalidState.womenHealth.notes).toHaveLength(220);
  });

  it("updates women health mode for pregnancy context", () => {
    const state = reducer(
      undefined,
      updateWomenHealth({
        mode: "pregnant",
        pregnancyWeek: 12,
        doctorConfirmed: true,
        notes: "doctor plan exists",
      })
    );

    expect(state.womenHealth).toMatchObject({
      mode: "pregnant",
      pregnancyWeek: 12,
      doctorConfirmed: true,
      notes: "doctor plan exists",
    });
    expect(state.womenHealth.updatedAt).toEqual(expect.any(String));
    expect(state.familyLifecycleMode).toBe("pregnant");
  });

  it("normalizes women health symptom history for safe profile restore", () => {
    const state = normalizeProfileState({
      womenHealth: {
        mode: "pregnant",
        symptomHistory: [
          {
            id: "symptom-1",
            recordedAt: "2026-07-21T08:00:00.000Z",
            label: "  headache   and nausea  ",
            severity: 12,
            note: "  morning   after breakfast  ",
            source: "assistant",
          },
          {
            id: "bad",
            recordedAt: "not-a-date",
            label: "ignored",
            severity: 5,
          },
        ],
      },
    });

    expect(state.womenHealth.symptomHistory).toEqual([
      {
        id: "symptom-1",
        recordedAt: "2026-07-21T08:00:00.000Z",
        label: "headache and nausea",
        severity: 10,
        note: "morning after breakfast",
        source: "assistant",
      },
    ]);
  });
});

describe("profileSlice family lifecycle", () => {
  it("normalizes family lifecycle through canonical profile state", () => {
    const pregnantState = normalizeProfileState({
      familyLifecycleMode: "personal",
      womenHealth: {
        mode: "pregnant",
        pregnancyWeek: 18,
      },
    });

    expect(pregnantState.familyLifecycleMode).toBe("pregnant");

    const partnerState = normalizeProfileState({
      partnerSharing: {
        links: [
          {
            id: "link-1",
            partnerUserId: "owner-1",
            role: "partner",
            permissions: ["pregnancy_timeline"],
            status: "active",
            connectedAt: "2026-07-25T12:00:00.000Z",
            revokedAt: null,
          },
        ],
      },
    });

    expect(partnerState.familyLifecycleMode).toBe("partner");
  });

  it("does not let manual lifecycle selection override pregnancy truth", () => {
    let state = reducer(
      undefined,
      updateWomenHealth({
        mode: "pregnant",
        pregnancyWeek: 12,
      })
    );

    state = reducer(state, setFamilyLifecycleMode("personal"));

    expect(state.familyLifecycleMode).toBe("pregnant");
  });
});

describe("profileSlice assistant onboarding", () => {
  it.each(assistantCompanionKinds)("normalizes supported appearance %s from either profile field", (kind) => {
    expect(normalizeProfileState({ assistant: { companionKind: kind } }).assistant)
      .toMatchObject({ companionKind: kind, assistantAvatar: kind });
    expect(normalizeProfileState({ assistant: { assistantAvatar: kind } }).assistant)
      .toMatchObject({ companionKind: kind, assistantAvatar: kind });
  });

  it("keeps the free default assistant skin as the product robot", () => {
    const defaultState = normalizeProfileState({});

    expect(defaultState.assistant.companionKind).toBe("robot");
    expect(defaultState.assistant.assistantAvatar).toBe("robot");
  });

  it("defaults and normalizes the companion render mode preference", () => {
    const defaultState = normalizeProfileState({});

    expect(defaultState.assistant.preferredCompanionRenderMode).toBe("2d");

    const restoredState = normalizeProfileState({
      assistant: {
        preferredCompanionRenderMode: THREE_D_RENDER_MODE,
      },
    });

    expect(restoredState.assistant.preferredCompanionRenderMode).toBe(THREE_D_RENDER_MODE);

    const invalidState = normalizeProfileState({
      assistant: {
        preferredCompanionRenderMode: "auto",
      },
    });

    expect(invalidState.assistant.preferredCompanionRenderMode).toBe("2d");
  });

  it("persists companion render mode through assistant customization", () => {
    const state = reducer(
      undefined,
      setAssistantCustomization({ preferredCompanionRenderMode: THREE_D_RENDER_MODE })
    );

    expect(state.assistant.preferredCompanionRenderMode).toBe(THREE_D_RENDER_MODE);
  });

  it("persists and normalizes companion memory inputs", () => {
    const state = reducer(
      undefined,
      setAssistantCustomization({
        onboarding: {
          preferredName: "Ira",
          primaryGoalNote: "steady evenings",
          goalSelections: ["cut", "healthy"],
          mainFriction: "evening_snacking",
          mainFrictions: ["evening_snacking", "chaotic_schedule"],
          motivationStyle: "direct",
          motivationStyles: ["direct", "gentle"],
          supportNote: "keep it practical",
          completedAt: "2026-05-23T12:00:00.000Z",
        },
      })
    );

    expect(state.assistant.onboarding).toMatchObject({
      preferredName: "Ira",
      primaryGoalNote: "steady evenings",
      goalSelections: ["cut", "healthy"],
      mainFriction: "evening_snacking",
      mainFrictions: ["evening_snacking", "chaotic_schedule"],
      motivationStyle: "direct",
      motivationStyles: ["direct", "gentle"],
      supportNote: "keep it practical",
    });

    const normalized = normalizeProfileState({
      assistant: {
        onboarding: {
          mainFriction: "invalid",
          motivationStyle: "invalid",
        },
      },
    });

    expect(normalized.assistant.onboarding).toMatchObject({
      mainFriction: "unknown",
      mainFrictions: [],
      motivationStyle: "gentle",
      motivationStyles: ["gentle"],
    });
  });
});

describe("profileSlice health measurements", () => {
  it("normalizes blood pressure history from backend profile state", () => {
    const normalized = normalizeProfileState({
      bloodPressureHistory: [
        {
          id: "bp-telegram",
          recordedAt: "2026-08-12T10:00:00.000Z",
          systolic: "121",
          diastolic: 79,
          pulse: "73",
          unit: "mmHg",
          note: "  Telegram photo confirmation  ",
          source: "telegram_photo",
        },
        {
          recordedAt: "broken",
          systolic: 300,
          diastolic: 20,
        },
      ],
    });

    expect(normalized.bloodPressureHistory).toEqual([
      {
        id: "bp-telegram",
        recordedAt: "2026-08-12T10:00:00.000Z",
        systolic: 121,
        diastolic: 79,
        pulse: 73,
        unit: "mmHg",
        note: "Telegram photo confirmation",
        source: "telegram_photo",
      },
    ]);
  });
});

describe("profile selectors", () => {
  it("uses the latest weight check-in before the account weight", () => {
    const state = createSelectorState({
      userWeight: 80,
      weightHistory: [
        { date: "2026-05-01T10:00:00.000Z", weight: 77.8 },
        { date: LATEST_WEIGHT_CHECK_IN_AT, weight: 75.4 },
      ],
    });

    expect(selectCurrentWeight(state)).toBe(75.4);
  });

  it("calculates macro targets from the latest check-in weight", () => {
    const state = createSelectorState({
      userWeight: 80,
      weightHistory: [{ date: LATEST_WEIGHT_CHECK_IN_AT, weight: 75 }],
    });

    expect(selectDailyMacroTargets(state)).toEqual(
      calculateMacroTargets({
        calories: 2100,
        weight: 75,
        goal: "cut",
        dietStyle: "balanced",
      })
    );
  });
});
