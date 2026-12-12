// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "@app/store";
import type { AppLanguage } from "@shared/types/i18n";
import { appEntryDestinations } from "@features/auth/authDestination";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import ProgressPage from "./ProgressPage";
import CommunityPage from "./CommunityPage";
import RemindersPage from "./RemindersPage";

const MODULE_SELECTOR = "[data-entry-module]";
const fixture = vi.hoisted(() => ({ language: "en" as AppLanguage }));
vi.mock("react-redux", () => ({ useSelector: (selector: (state: RootState) => unknown) => selector({
  profile: { assistant: { name: "QA", companionKind: "robot" } },
} as unknown as RootState) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("@features/assistant/EcosystemPulse", () => ({ EcosystemPulse: () => null }));
vi.mock("@features/profile/ProgressActionBar", () => ({ ProgressActionBar: () => null }));
vi.mock("@features/profile/ProgressOverviewCard", () => ({ ProgressOverviewCard: () => null }));
vi.mock("@features/profile/QuickWeightCheckInCard", () => ({ QuickWeightCheckInCard: () => <div data-entry-module="weight-check-in" /> }));
vi.mock("@features/profile/WeightTrendCard", () => ({ WeightTrendCard: () => <div data-entry-module="weight-trend" /> }));
vi.mock("@features/water/WaterTracker", () => ({ default: () => <div data-entry-module="water" /> }));
vi.mock("@features/community/CommunityHubCard", () => ({ CommunityHubCard: () => <div data-entry-module="community" /> }));
vi.mock("@features/education/LearningHubCard", () => ({ LearningHubCard: () => <div data-entry-module="learning" /> }));
vi.mock("@features/profile/ReminderManagementCard", () => ({ default: () => <div data-entry-module="reminders" /> }));

let root: Root, container: HTMLDivElement;
const Navigation = () => {
  const location = useLocation(), navigate = useNavigate();
  return <><output>{location.pathname}{location.search}</output><button data-history-back onClick={() => navigate(-1)}>Back</button></>;
};
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); fixture.language = "en";
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const settled = () => act(async () => vi.dynamicImportSettled());
const render = async (path: string) => {
  await act(async () => root.render(<AppThemeProvider><MemoryRouter initialEntries={[path]}><Navigation /><Routes>
    <Route path="/progress" element={<ProgressPage />} />
    <Route path="/community" element={<CommunityPage />} />
    <Route path="/reminders" element={<RemindersPage />} />
  </Routes></MemoryRouter></AppThemeProvider>));
  await settled();
};
const modules = () => [...container.querySelectorAll<HTMLElement>(MODULE_SELECTOR)].map((node) => node.dataset.entryModule);
const click = async (selector: string) => {
  const target = container.querySelector<HTMLElement>(selector);
  if (!target) throw new Error(`Missing navigation: ${selector}`);
  await act(async () => target.click()); await settled();
};

describe("public entry opens the existing requested workspace", () => {
  for (const language of ["en", "uk", "pl"] as const) {
    it.each([
      { path: appEntryDestinations.water, expected: ["water"] },
      { path: appEntryDestinations.progress, expected: ["weight-check-in", "weight-trend"] },
      { path: appEntryDestinations.community, expected: ["community"] },
      { path: appEntryDestinations.learning, expected: ["learning"] },
      { path: appEntryDestinations.reminders, expected: ["reminders"] },
    ])(`mounts only the requested modules ($path, ${language})`, async ({ path, expected }) => {
      fixture.language = language; await render(path);
      expect(modules()).toEqual(expected);
      expect(container.querySelector("output")?.textContent).toBe(path);
      expect(container.querySelectorAll("h1")).toHaveLength(1);
    });
    it(`preserves the learning entry when returning from community with Back (${language})`, async () => {
      fixture.language = language; await render(appEntryDestinations.learning);
      await click('[data-ai-morphing-tab="community"]'); expect(modules()).toEqual(["community"]);
      await click("[data-history-back]"); expect(modules()).toEqual(["learning"]);
      expect(container.querySelector("output")?.textContent).toBe(appEntryDestinations.learning);
    });
  }
});
