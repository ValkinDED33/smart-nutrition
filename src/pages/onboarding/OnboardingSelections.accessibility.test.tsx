// @vitest-environment jsdom
import { act, useEffect, useState, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@shared/language";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import { OnboardingGoalPage } from "./OnboardingGoalPage";
import { OnboardingFrictionPage } from "./OnboardingFrictionPage";
import { OnboardingMotivationPage } from "./OnboardingMotivationPage";
import { OnboardingAssistantPage } from "./OnboardingAssistantPage";
import { companionShopCatalog } from "../../companion";
import type { OnboardingState, OnboardingStepProps } from "./types";

const LANGUAGE_KEY = "smart-nutrition.language";
const MODE_KEY = "smart-nutrition.color-mode";
const PRESSED_ATTRIBUTE = "aria-pressed";
const PRESSED_SELECTOR = "button[aria-pressed]";

const initialState: OnboardingState = {
  assistantName: "", assistantAvatar: "robot", personality: "supportive",
  name: "Selection QA", age: 30, gender: "female", womenHealthMode: "none",
  pregnancyWeek: null, pregnancyDay: null, dueDate: "", lastPeriodStartDate: "",
  doctorConfirmed: false, womenHealthNotes: "", motherEyeColor: "unknown",
  partnerEyeColor: "unknown", motherZodiac: "unknown", fatherZodiac: "unknown",
  motherChineseZodiac: "unknown", fatherChineseZodiac: "unknown",
  height: 168, weight: 70, goal: "maintain", selectedGoals: ["maintain"],
  primaryGoalNote: "", mainFriction: "chaotic_schedule", mainFrictions: ["chaotic_schedule"],
  motivationStyle: "gentle", motivationStyles: ["gentle"], supportNote: "",
  personalizationCompleted: false,
};

const pages = [
  { name: "goals", Page: OnboardingGoalPage, count: 4 },
  { name: "frictions", Page: OnboardingFrictionPage, count: 5 },
  { name: "support styles", Page: OnboardingMotivationPage, count: 3 },
];

let root: Root;
let container: HTMLDivElement;
let labels: { next: string; selectAll: string; clear: string };

const Harness = ({ Page }: { Page: ComponentType<OnboardingStepProps> }) => {
  const [state, setState] = useState(initialState);
  const { t } = useLanguage();
  useEffect(() => {
    labels = {
      next: t("onboarding.next"),
      selectAll: t("onboarding.selectAll"),
      clear: t("onboarding.clearSelection"),
    };
  }, [t]);
  return <Page state={state} updateState={(patch) => setState((current) => ({ ...current, ...patch }))} />;
};

const button = (label: string) => {
  const element = [...container.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!element) throw new Error(`Missing button: ${label}`);
  return element;
};
const choices = () => [...container.querySelectorAll<HTMLButtonElement>(PRESSED_SELECTOR)]
  .filter((element) => element.textContent !== labels.selectAll);
const selected = () => choices().filter((element) => element.getAttribute(PRESSED_ATTRIBUTE) === "true");
const click = async (element: HTMLButtonElement) => { await act(async () => element.click()); };

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  removeClientStorageItem(LANGUAGE_KEY);
  removeClientStorageItem(MODE_KEY);
  delete document.body.dataset.snColorMode;
  vi.unstubAllGlobals();
});

describe.each(pages)("onboarding $name selected-state accessibility", ({ Page, count }) => {
  it.each((["uk", "pl", "en"] as const).flatMap((language) =>
    (["light", "dark"] as const).map((mode) => ({ language, mode }))
  ))("announces selection, deselection and bulk actions in $language / $mode", async ({ language, mode }) => {
    setClientStorageItem(LANGUAGE_KEY, language);
    setClientStorageItem(MODE_KEY, mode);
    await act(async () => root.render(
      <LanguageProvider><AppThemeProvider><MemoryRouter><Harness Page={Page} /></MemoryRouter></AppThemeProvider></LanguageProvider>
    ));

    expect(choices()).toHaveLength(count);
    expect(selected()).toHaveLength(1);
    expect(button(labels.next).disabled).toBe(false);
    expect(button(labels.selectAll).getAttribute(PRESSED_ATTRIBUTE)).toBe("false");
    const option = selected()[0]!;
    expect(option.tabIndex).toBe(0);
    option.focus();
    await click(option);
    expect(document.activeElement).toBe(option);
    expect(option.getAttribute(PRESSED_ATTRIBUTE)).toBe("false");
    expect(selected()).toHaveLength(0);
    expect(button(labels.next).disabled).toBe(true);

    await click(option);
    expect(option.getAttribute(PRESSED_ATTRIBUTE)).toBe("true");
    expect(button(labels.next).disabled).toBe(false);
    await click(button(labels.selectAll));
    expect(selected()).toHaveLength(count);
    expect(button(labels.selectAll).getAttribute(PRESSED_ATTRIBUTE)).toBe("true");
    await click(button(labels.clear));
    expect(selected()).toHaveLength(0);
    expect(button(labels.selectAll).getAttribute(PRESSED_ATTRIBUTE)).toBe("false");
    expect(button(labels.next).disabled).toBe(true);
  });
});

describe("onboarding assistant catalog labels", () => {
  it.each(["uk", "pl", "en"] as const)("shows each free look's own localized title and tag in %s", async (language) => {
    setClientStorageItem(LANGUAGE_KEY, language);
    await act(async () => root.render(
      <LanguageProvider><AppThemeProvider><MemoryRouter><Harness Page={OnboardingAssistantPage} /></MemoryRouter></AppThemeProvider></LanguageProvider>
    ));
    const freeLooks = companionShopCatalog.filter((item) => item.available && item.slot === "companion" && item.price === 0);
    for (const item of freeLooks) {
      const [title, tag] = language === "uk" ? [item.title.uk, item.tagLabel.uk]
        : language === "pl" ? [item.title.pl, item.tagLabel.pl] : [item.title.en, item.tagLabel.en];
      const tile = [...container.querySelectorAll("button")].find((node) =>
        [...node.querySelectorAll("span")].some((span) => span.textContent === title));
      expect(tile).toBeDefined();
      expect(tile?.textContent).toContain(tag);
      expect(tile?.textContent).not.toContain(language === "uk" ? "Кіт" : language === "pl" ? "Kot" : "Cat");
    }
  });
});
