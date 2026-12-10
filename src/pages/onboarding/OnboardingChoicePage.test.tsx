// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import profileReducer, { normalizeProfileState } from "@features/profile/profileSlice";
import authReducer from "@features/auth/authSlice";
import type { OnboardingState, OnboardingStepProps } from "./types";
import { OnboardingChoicePage } from "./OnboardingChoicePage";

const UNFINISHED_NAME = "Private unfinished name";

const fixture = vi.hoisted(() => ({ save: vi.fn(), complete: vi.fn() }));
vi.mock("@features/profile/useProfileCloudAction", () => ({ useProfileCloudAction: () => ({ saving: false, error: null, runProfileStateSave: fixture.save }) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", completeOnboarding: fixture.complete }) }));
vi.mock("@shared/ui", () => ({ AuthAssistantIntro: () => null }));
let root: Root | undefined, container: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = undefined; container?.remove(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const setup = async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const user = { id: "choice-owner", name: "Existing name", email: "choice@example.test", role: "USER" as const, age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
  const profile = normalizeProfileState({ onboardingDraft: { ownerUserId: user.id, step: "name", updatedAt: "2026-11-17T12:00:00.000Z", answers: { name: UNFINISHED_NAME } } });
  const store = configureStore({ reducer: { auth: authReducer, profile: profileReducer }, preloadedState: {
    auth: { ...authReducer(undefined, { type: "init" }), user, isAuthenticated: true }, profile,
  } });
  const state: OnboardingState = {
    assistantName: "", assistantAvatar: "robot", personality: "supportive", name: UNFINISHED_NAME, age: 30, gender: "male",
    womenHealthMode: "none", pregnancyWeek: null, pregnancyDay: null, dueDate: "", lastPeriodStartDate: "", doctorConfirmed: false, womenHealthNotes: "",
    motherEyeColor: "unknown", partnerEyeColor: "unknown", motherZodiac: "unknown", fatherZodiac: "unknown", motherChineseZodiac: "unknown", fatherChineseZodiac: "unknown",
    height: 175, weight: 70, goal: "maintain", selectedGoals: ["maintain"], primaryGoalNote: "", mainFriction: "unknown", mainFrictions: [],
    motivationStyle: "gentle", motivationStyles: ["gentle"], supportNote: "", personalizationCompleted: false,
  };
  const draftControl: NonNullable<OnboardingStepProps["draftControl"]> = {
    scope: { expectedUserId: user.id, assertCurrent: vi.fn() }, status: "saved", invalidInput: false, completing: false,
    edit: vi.fn(), retry: vi.fn(), reportValidity: vi.fn(), prepareCompletion: vi.fn().mockResolvedValue(profile), completionFailed: vi.fn(), savedStep: "name",
  };
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root!.render(<Provider store={store}><MemoryRouter initialEntries={["/onboarding/choice"]}><Routes>
    <Route path="/onboarding/choice" element={<OnboardingChoicePage state={state} updateState={vi.fn()} draftControl={draftControl} />} />
    <Route path="/dashboard" element={<h1>Saved dashboard</h1>} />
  </Routes></MemoryRouter></Provider>));
  return { store, draftControl };
};
const chooseLater = async () => { const button = [...container.querySelectorAll("button")].find((item) => item.textContent === "Later"); if (!button) throw new Error("Later missing"); await act(async () => button.click()); };

describe("explicit Later confirmation with a private draft", () => {
  it("clears the draft immutably only in the confirmed completion payload", async () => {
    fixture.save.mockResolvedValueOnce(normalizeProfileState({}));
    const { store, draftControl } = await setup();
    await chooseLater();
    expect(draftControl.prepareCompletion).toHaveBeenCalledOnce();
    const payload = fixture.save.mock.calls[0]?.[0];
    expect(payload.onboardingDraft).toBeNull();
    expect(payload.assistant.onboarding.completedAt).toBeTruthy();
    expect(payload.assistant.onboarding.preferredName).toBe("Existing name");
    expect(store.getState().profile.onboardingDraft?.answers.name).toBe(UNFINISHED_NAME);
    expect(container.querySelector("h1")?.textContent).toBe("Saved dashboard");
    expect(fixture.complete).toHaveBeenCalledOnce();
  });
  it("keeps the draft and stays in the questionnaire if confirmation fails", async () => {
    fixture.save.mockRejectedValueOnce(new Error("Unavailable"));
    const { store, draftControl } = await setup();
    await chooseLater();
    expect(draftControl.completionFailed).toHaveBeenCalledOnce();
    expect(store.getState().profile.onboardingDraft).not.toBeNull();
    expect(container.querySelector("h1")).toBeNull();
    expect(fixture.complete).not.toHaveBeenCalled();
  });
  it("does not treat an already-running save without a receipt as completion", async () => {
    fixture.save.mockResolvedValueOnce(null);
    const { draftControl } = await setup();
    await chooseLater();
    expect(draftControl.completionFailed).toHaveBeenCalledOnce();
    expect(fixture.complete).not.toHaveBeenCalled();
    expect(container.querySelector("h1")).toBeNull();
  });
});
