// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "@app/store";
import { normalizeProfileState } from "@features/profile/model/store";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import ProfilePage from "./ProfilePage";

const PROFILE_OWNER_ID = vi.hoisted(() => "profile-qa");
const TAB_SELECTOR = '[role="tab"]';

const fixture = vi.hoisted(() => ({ language: "en", profile: {} as RootState["profile"],
  user: { id: PROFILE_OWNER_ID, name: "Profile QA", email: "qa@example.test", gender: "female", role: "USER", emailVerified: true, age: 30, height: 170 } }));
vi.mock("react-redux", () => ({ useSelector: (selector: (state: RootState) => unknown) => selector({ auth: { user: fixture.user }, profile: fixture.profile } as unknown as RootState) }));
vi.mock("../shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key, languageLabels: {} }) }));
vi.mock("../features/meal/selectors", () => ({ selectTodayMealTotalNutrients: () => ({ calories: 450 }) }));
vi.mock("../features/profile/selectors", () => ({ selectCurrentWeight: () => 75, selectDailyMacroTargets: () => ({ protein: 100, fat: 60, carbs: 250 }),
  selectDailyMacroProgress: () => Object.fromEntries(["protein", "fat", "carbs"].map((key) => [key, { current: 0, progress: 0 }])) }));
vi.mock("@features/assistant/EcosystemPulse", () => ({ EcosystemPulse: () => null }));
vi.mock("../features/profile/ProfileForm", () => ({ default: () => <input data-module="profile-form" aria-label="Profile editor" /> }));
vi.mock("@features/profile/AccountNameSetting", () => ({ AccountNameSetting: () => <div data-module="name" /> }));
vi.mock("../features/profile/TelegramConnectionCard", () => ({ default: () => <div id="telegram-connect" data-module="telegram" /> }));
vi.mock("@features/support/SupportCard", () => ({ SupportCard: ({ ownerId }: { ownerId: string }) => <div data-module="support" data-owner={ownerId} /> }));
vi.mock("../features/profile/AccountDataCard", () => ({ AccountDataCard: () => <div data-module="account" /> }));
vi.mock("../features/profile/CloudSyncStatusCard", () => ({ CloudSyncStatusCard: () => <div data-module="sync" /> }));
vi.mock("../features/profile/NotificationSettingsCard", () => ({ NotificationSettingsCard: () => <div data-module="notifications" /> }));
vi.mock("../features/profile/SupplementRecommendationCard", () => ({ default: () => <div data-module="supplements" /> }));
vi.mock("../features/profile/AdaptiveGoalCard", () => ({ AdaptiveGoalCard: () => <div data-module="adaptive-goal" /> }));
vi.mock("../features/meal/MealDayOverview", () => ({ MealDayOverview: () => <div data-module="meal-overview" /> }));
vi.mock("../features/profile/AssistantCustomizationCard", () => ({ default: () => <input data-module="assistant" aria-label="Assistant name" /> }));
vi.mock("@features/profile/CompanionShopEntryCard", () => ({ CompanionShopEntryCard: () => <a href="/companion/shop" data-module="studio">Studio</a> }));
vi.mock("../features/profile/BehaviorPersonalizationCard", () => ({ default: () => <div data-module="personalization" /> }));
vi.mock("../features/profile/MotivationHubCard", () => ({ default: () => <div data-module="motivation" /> }));
vi.mock("../features/profile/PremiumAccessCard", () => ({ PremiumAccessCard: () => <div data-module="premium" /> }));
vi.mock("@features/profile/WomenHealthEntryCard", () => ({ WomenHealthEntryCard: () => <a href="/women-health" data-module="women-entry">Family</a> }));
vi.mock("@features/profile/ReminderCenterEntryCard", () => ({ ReminderCenterEntryCard: ({ children }: { children: ReactNode }) => <div data-module="reminders"><a href="/reminders">Reminders</a>{children}</div> }));

const copy = {
  en: { security: "Security", support: "Support", motivation: "Motivation", assistant: "Assistant", notifications: "Notifications and habits", schedule: "Reminders and tasks", account: "Account and data", personalization: "Habit personalization", tools: "Motivation center and Premium", edit: "Edit" },
  uk: { security: "Безпека", support: "Підтримка", motivation: "Мотивація", assistant: "Асистент", notifications: "Сповіщення та звички", schedule: "Нагадування та задачі", account: "Акаунт і дані", personalization: "Персоналізація звичок", tools: "Центр мотивації та Premium", edit: "Редагувати" },
  pl: { security: "Bezpieczeństwo", support: "Wsparcie", motivation: "Motywacja", assistant: "Asystent", notifications: "Powiadomienia i nawyki", schedule: "Przypomnienia i zadania", account: "Konto i dane", personalization: "Personalizacja nawyków", tools: "Centrum motywacji i Premium", edit: "Edytuj" },
} as const;
const Location = () => <output data-location>{useLocation().hash}</output>;
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  fixture.language = "en"; fixture.user.role = "USER"; fixture.user.gender = "female"; fixture.user.id = PROFILE_OWNER_ID;
  fixture.profile = normalizeProfileState(undefined); fixture.profile.dailyCalories = 2000;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const settled = async () => act(async () => vi.dynamicImportSettled());
const render = async (hash = "") => { await act(async () => root.render(<AppThemeProvider><MemoryRouter initialEntries={[`/profile${hash}`]}><Location /><ProfilePage /></MemoryRouter></AppThemeProvider>)); await settled(); };
const modules = () => [...container.querySelectorAll<HTMLElement>("[data-module]")].map((element) => element.dataset.module);
const click = async (selector: string, label: string) => {
  const element = [...container.querySelectorAll<HTMLElement>(selector)].find((node) => node.textContent === label);
  if (!element) throw new Error(`Missing ${selector}: ${label}`);
  await act(async () => element.click()); await settled();
};
const expand = async (label: string) => {
  const summary = [...container.querySelectorAll("summary")].find((element) => element.textContent === label);
  if (!summary) throw new Error(`Missing disclosure: ${label}`);
  await act(async () => { const details = summary.closest("details")!; details.open = true; details.dispatchEvent(new Event("toggle")); }); await settled();
};

describe("profile workspace composition", () => {
  for (const language of ["en", "uk", "pl"] as const) {
    it.each(["USER", "ADMIN"])(`mounts only the requested profile modules for %s in ${language}`, async (role) => {
      fixture.language = language; fixture.user.role = role; const labels = copy[language];
      await render(); expect(modules()).toEqual([]);
      expect(container.querySelector('a[href="/women-health"]')).not.toBeNull();
      expect(container.querySelector('a[href="/profile#telegram-connect"]')).not.toBeNull();
      expect(container.querySelector('a[href="/progress?section=body"]')).not.toBeNull();
      expect(container.querySelector('a[href="/progress?section=weight"]')).not.toBeNull();
      await click("button", labels.edit); expect(modules()).toEqual(["profile-form"]);
      await click(TAB_SELECTOR, labels.security); expect(modules()).toEqual(["name", "sync"]);
      await expand(labels.schedule); expect(modules()).toEqual(["name", "reminders", "supplements", "sync"]);
      await expand(labels.notifications); expect(modules()).toContain("notifications"); expect(modules()).not.toContain("account");
      await expand(labels.account); expect(modules()).toContain("account");
      await click(TAB_SELECTOR, "Telegram"); expect(modules()).toEqual(["telegram"]);
      expect(container.querySelector('output[data-location]')?.textContent).toBe("#telegram");
      await click(TAB_SELECTOR, labels.support); expect(modules()).toEqual(["support"]);
      expect(container.querySelector('[data-module="support"]')?.getAttribute("data-owner")).toBe(PROFILE_OWNER_ID);
      expect(container.querySelectorAll("h1")).toHaveLength(1);
    });
    it(`keeps personalization, motivation, premium and assistant settings reachable in ${language}`, async () => {
      fixture.language = language; const labels = copy[language]; await render("#motivation"); expect(modules()).toEqual([]);
      await expand(labels.personalization); expect(modules()).toEqual(["personalization"]);
      await expand(labels.tools); expect(modules()).toEqual(["personalization", "motivation", "premium"]);
      await click(TAB_SELECTOR, labels.assistant); expect(modules()).toEqual(["assistant", "studio"]);
      expect(container.querySelector('a[href="/community"]')).not.toBeNull();
    });
  }
  it.each(["#telegram", "#telegram-connect", "#%74elegram-connect"])("restores only Telegram from %s", async (hash) => {
    await render(hash); expect(modules()).toEqual(["telegram"]);
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Telegram");
    expect(container.querySelector('#telegram #telegram-connect')).not.toBeNull();
  });
  it("restores only owner-scoped support from a direct link", async () => { await render("#support"); expect(modules()).toEqual(["support"]); });
  it("keeps goal links on existing progress and diary routes without mounting adaptive settings", async () => {
    await render("#goal"); expect(modules()).toEqual([]);
    for (const href of ["/progress?section=trends", "/meals"]) expect(container.querySelector(`a[href="${href}"]`)).not.toBeNull();
    await expand("Adaptive goal"); expect(modules()).toEqual(["adaptive-goal"]);
    await expand("Meal overview and sharing"); expect(modules()).toEqual(["adaptive-goal", "meal-overview"]);
  });
  it("does not expose the women entry without eligible canonical context", async () => {
    fixture.user.gender = "male"; await render(); expect(container.querySelector('[data-women-health-entrypoint]')).toBeNull();
  });
  it("retains the women entry with saved pregnancy despite a male auth snapshot", async () => {
    fixture.user.gender = "male"; fixture.profile.womenHealth.mode = "pregnant"; await render();
    expect(container.querySelector('[data-women-health-entrypoint] a[href="/women-health"]')).not.toBeNull();
  });
});
