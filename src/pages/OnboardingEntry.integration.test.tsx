// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { setUser } from "@features/auth/authSlice";
import profileReducer, { normalizeProfileState, replaceProfileState } from "@features/profile/profileSlice";
import { appEntryDestinations, getPendingAppDestinationPath, rememberAppDestination } from "@features/auth/authDestination";
import { LanguageProvider } from "@shared/language";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { PENDING_APP_DESTINATION_KEY, getClientStorageItem, removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import Layout from "@app/layouts/AppLayout";
import OnboardingPage from "./OnboardingPage";

const FINISH_PATH = "/onboarding/finish";
const ROUTE_SELECTOR = "[data-current-entry-route]";
const fixture = vi.hoisted(() => ({ save: vi.fn(), reward: vi.fn(), draft: {} }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
vi.mock("@features/profile/useProfileCloudAction", () => ({
  useProfileCloudAction: () => ({ saving: false, error: null, runProfileAndUserSave: fixture.save }),
  resolveProfileCloudActionErrorMessage: () => "Could not save your profile.",
}));
vi.mock("@features/onboarding/model/useOnboardingDraft", () => ({ useOnboardingDraft: () => fixture.draft }));
vi.mock("@features/companion/companionCloudSync", () => ({
  applyCompanionShopSelectionInCloud: vi.fn(async () => undefined),
  applyCompanionRewardInCloud: fixture.reward,
}));
vi.mock("@integration/runtime/analyticsEvent", () => ({ trackRuntimeEvent: vi.fn() }));
vi.mock("@features/assistant/model/store", () => ({ useAssistantChatStore: { getState: () => ({ setCurrentScreen: vi.fn() }) } }));
vi.mock("@shared/components/BackendOfflineBanner", () => ({ default: () => null }));
vi.mock("@shared/components/PwaUpdateBanner", () => ({ default: () => null }));
vi.mock("@widgets/SyncStatusChip", () => ({ default: () => null }));
vi.mock("@widgets/SyncFeedbackAlert", () => ({ default: () => null }));
vi.mock("@widgets/ProfileLanguageAgent", () => ({ default: () => null }));
vi.mock("@widgets/HabitReminderAgent", () => ({ default: () => null }));
vi.mock("@widgets/GlobalAssistantLayer", () => ({ default: () => null }));
vi.mock("./onboarding/OnboardingGuide", () => ({ OnboardingGuide: () => null }));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const user = { id: "entry-owner", name: "Entry QA", email: "entry@example.test", role: "USER" as const,
  age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer }, preloadedState: {
  auth: { ...authReducer(undefined, { type: "init" }), user, isAuthenticated: true, isInitialized: true },
  profile: normalizeProfileState({ languagePreference: "en" }),
} });
let store: ReturnType<typeof createStore>, root: Root, container: HTMLDivElement;
let confirmation: ReturnType<typeof deferred<void>>;
let reward: ReturnType<typeof deferred<{ awardedEvents: string[] }>>;

const RouteProbe = () => {
  const location = useLocation(), navigate = useNavigate();
  return <><output data-current-entry-route>{location.pathname}{location.search}{location.hash}</output>
    <button data-change-screen onClick={() => navigate(appEntryDestinations.community)}>Open community</button></>;
};
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  setClientStorageItem("smart-nutrition.language", "en");
  store = createStore(); confirmation = deferred<void>(); reward = deferred<{ awardedEvents: string[] }>();
  fixture.save.mockImplementation(async (nextUser, nextProfile) => {
    await confirmation.promise;
    store.dispatch(setUser(nextUser));
    store.dispatch(replaceProfileState(nextProfile));
    return { user: nextUser, profile: nextProfile };
  });
  fixture.reward.mockImplementation(() => reward.promise);
  fixture.draft = { status: "idle", invalidInput: false, completing: false,
    scope: { expectedUserId: user.id, assertCurrent: vi.fn() }, prepareCompletion: vi.fn(async () => store.getState().profile),
    completionFailed: vi.fn(), edit: vi.fn(), retry: vi.fn(), reportValidity: vi.fn() };
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  removeClientStorageItem(PENDING_APP_DESTINATION_KEY);
  removeClientStorageItem("smart-nutrition.language");
  vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
const begin = async (destination: typeof appEntryDestinations.photo | null = appEntryDestinations.photo) => {
  if (destination) rememberAppDestination(destination);
  await act(async () => root.render(<Provider store={store}><AppThemeProvider><LanguageProvider>
    <MemoryRouter initialEntries={[FINISH_PATH]}><RouteProbe /><Routes><Route element={<Layout />}>
      <Route path="/onboarding/*" element={<OnboardingPage />} />
      <Route path="*" element={<h1>Workspace</h1>} />
    </Route></Routes></MemoryRouter>
  </LanguageProvider></AppThemeProvider></Provider>));
  const submit = container.querySelector<HTMLButtonElement>("main button.MuiButton-contained");
  if (!submit) throw new Error("Missing finish action");
  await act(async () => submit.click());
};
const currentRoute = () => container.querySelector(ROUTE_SELECTOR)?.textContent;

describe("canonical onboarding to the selected entry destination", () => {
  it.each(["success", "failure"])("does not let a late reward %s reset the selected tool", async outcome => {
    await begin();
    expect(currentRoute()).toBe(FINISH_PATH);
    expect(getPendingAppDestinationPath()).toBe(appEntryDestinations.photo);
    expect(fixture.reward).not.toHaveBeenCalled();
    await act(async () => confirmation.resolve());
    expect(store.getState().profile.assistant.onboarding.completedAt).toBeTruthy();
    expect(currentRoute()).toBe(appEntryDestinations.photo);
    expect(fixture.reward).toHaveBeenCalledOnce();
    await act(async () => {
      if (outcome === "success") reward.resolve({ awardedEvents: [] });
      else reward.reject(new Error("Optional reward unavailable"));
    });
    expect(currentRoute()).toBe(appEntryDestinations.photo);
  });
  it("does not undo a later user navigation when the reward settles", async () => {
    await begin();
    await act(async () => confirmation.resolve());
    await act(async () => container.querySelector<HTMLButtonElement>("[data-change-screen]")!.click());
    await act(async () => reward.resolve({ awardedEvents: [] }));
    expect(currentRoute()).toBe(appEntryDestinations.community);
  });
  it("retains the selection when the canonical profile save fails", async () => {
    await begin();
    await act(async () => confirmation.reject(new Error("Profile unavailable")));
    expect(currentRoute()).toBe(FINISH_PATH);
    expect(getPendingAppDestinationPath()).toBe(appEntryDestinations.photo);
    expect(store.getState().profile.assistant.onboarding.completedAt).toBeNull();
    expect(container.querySelector("[data-onboarding-save-recovery]")).not.toBeNull();
    const draft = fixture.draft as { completionFailed: ReturnType<typeof vi.fn>; retry: ReturnType<typeof vi.fn> };
    expect(draft.completionFailed).toHaveBeenCalledOnce();
    expect(draft.retry).toHaveBeenCalledOnce();
    expect(getClientStorageItem("smart-nutrition.pre-auth-onboarding")).toBeNull();
    expect(fixture.reward).not.toHaveBeenCalled();
  });
  it("enters the dashboard after confirmation without waiting for optional rewards", async () => {
    await begin(null);
    await act(async () => confirmation.resolve());
    expect(currentRoute()).toBe(appEntryDestinations.today);
    await act(async () => reward.resolve({ awardedEvents: [] }));
    expect(currentRoute()).toBe(appEntryDestinations.today);
  });
});
