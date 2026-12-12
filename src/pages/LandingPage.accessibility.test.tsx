// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { getContrastRatio } from "@mui/material/styles";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import LandingPage from "./LandingPage";
import { getLandingCopy } from "./landing/landingCopy";
import { appEntryDestinations } from "@features/auth/authDestination";

const ARIA_CURRENT_ATTRIBUTE = "aria-current";
const ARIA_LABEL_ATTRIBUTE = "aria-label";
const TOUCH_TARGET_SIZE = "44px";

const language = vi.hoisted(() => ({ appLanguage: "uk" as "uk" | "pl" | "en" }));
vi.mock("../shared/components/AssistantAvatar", () => ({ AssistantAvatar: () => null }));
vi.mock("../shared/language", () => ({ useLanguage: () => language }));
vi.mock("../shared/lib/sound", () => ({ playGentleClickSound: vi.fn(), playAIDiscoverySound: vi.fn() }));

const MODE_KEY = "smart-nutrition.color-mode";
const SLIDER_SELECTOR = "[data-landing-capability-slider]";
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  removeClientStorageItem(MODE_KEY); delete document.body.dataset.snColorMode; vi.unstubAllGlobals();
});
const render = async (mode: "light" | "dark", appLanguage: typeof language.appLanguage = "uk") => {
  language.appLanguage = appLanguage;
  setClientStorageItem(MODE_KEY, mode);
  await act(async () => root.render(<AppThemeProvider><MemoryRouter><LandingPage /></MemoryRouter></AppThemeProvider>));
};
const slider = () => {
  const element = container.querySelector<HTMLElement>(SLIDER_SELECTOR);
  if (!element) throw new Error("Missing landing carousel");
  return element;
};
const indicators = () => Array.from(slider().querySelectorAll<HTMLButtonElement>("[data-landing-slide-indicators] button"));
const styles = () => Array.from(document.styleSheets).flatMap((sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText)).join("\n");

describe("Landing accessibility regression", () => {
  it.each(["light", "dark"] as const)("keeps every slide label above normal-text AA in %s mode", async (mode) => {
    await render(mode);
    const buttons = indicators(); expect(buttons).toHaveLength(6);
    for (const button of buttons) {
      await act(async () => button.click());
      const product = slider().querySelector<HTMLElement>("[data-landing-slide-product]");
      expect(product).not.toBeNull();
      const color = getComputedStyle(product!).color;
      expect(getContrastRatio(color, mode === "light" ? "#ffffff" : "#0f172a")).toBeGreaterThanOrEqual(4.5);
      expect(button.getAttribute(ARIA_CURRENT_ATTRIBUTE)).toBe("true");
      expect(indicators().filter((item) => item.getAttribute(ARIA_CURRENT_ATTRIBUTE) === "true")).toHaveLength(1);
    }
  });
  it.each(["light", "dark"] as const)("keeps secondary text opaque and readable on tinted surfaces in %s mode", async (mode) => {
    await render(mode);
    const token = getComputedStyle(document.documentElement).getPropertyValue("--sn-text-secondary-strong").trim();
    expect(token).toBe(mode === "light" ? "#475569" : "#cbd5e1");
    const backgrounds = mode === "light" ? ["#ffffff", "#effdfa", "#e0f2fe", "#dcfce7"] : ["#020617", "#0f172a", "#102a43"];
    for (const background of backgrounds) expect(getContrastRatio(token, background)).toBeGreaterThanOrEqual(4.5);
    expect(styles()).toContain("color: var(--sn-text-secondary-strong)");
  });
  it("keeps six native keyboard targets stable while the visual dots change", async () => {
    await render("light");
    const buttons = indicators();
    for (const button of buttons) {
      expect(button.type).toBe("button"); expect(button.tabIndex).toBe(0);
      expect(button.getAttribute(ARIA_LABEL_ATTRIBUTE)).toMatch(/^Показати .+/);
      expect(getComputedStyle(button).width).toBe(TOUCH_TARGET_SIZE);
      expect(getComputedStyle(button).height).toBe(TOUCH_TARGET_SIZE);
      button.focus(); await act(async () => button.click());
      expect(document.activeElement).toBe(button);
      expect(getComputedStyle(button).width).toBe(TOUCH_TARGET_SIZE);
    }
    const css = styles();
    expect(css).toContain("grid-template-columns: repeat(6, 44px)");
    expect(css).toContain("grid-template-columns: repeat(3, 44px)");
    expect(css).toContain("gap: 4px");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("width: 30px"); expect(css).toContain("width: 10px");
  });
});

const publicCopy = {
  uk: {
    hero: "Ваш AI-помічник допомагає з їжею, водою, нагадуваннями й прогресом.",
    food: "Фото, штрихкод, пошук, ручний запис. Ви перевіряєте результат.",
    telegram: "нагадування в одному місці та в підключеному Telegram",
    chat: "повідомляє лише про підтверджене збереження",
    missingData: "Відповіді, план дня й уточнення, якщо даних бракує.",
    show: "Показати ",
  },
  pl: {
    hero: "Twój asystent AI pomaga z jedzeniem, wodą, przypomnieniami i postępami.",
    food: "Zdjęcie, kod, wyszukiwanie, wpis. Sprawdzasz wynik.",
    telegram: "przypomnienia także w połączonym Telegramie",
    chat: "informuje tylko o potwierdzonym zapisie",
    missingData: "Odpowiedzi, plan dnia i pytania, gdy brakuje danych.",
    show: "Pokaż ",
  },
  en: {
    hero: "Your AI assistant helps with food, water, reminders, and progress.",
    food: "Photo, barcode, search, or manual entry. You review the result.",
    telegram: "reminders in one place and in Telegram after you connect it",
    chat: "only reports a save after confirmation",
    missingData: "Answers, day plans, and questions about missing information.",
    show: "Show ",
  },
} as const;

describe("Landing user-facing language", () => {
  for (const appLanguage of ["uk", "pl", "en"] as const) {
    it.each(["light", "dark"] as const)(`explains real outcomes without implementation jargon in ${appLanguage} %s`, async (mode) => {
      await render(mode, appLanguage);
      const expected = publicCopy[appLanguage];
      expect(container.textContent).toContain(expected.hero);
      expect(container.textContent).not.toMatch(/10[ ,]000\+/);
      expect(container.querySelector(".lucide-star")).toBeNull();
      const observed = new Set<string>();
      for (const button of indicators()) {
        expect(button.getAttribute(ARIA_LABEL_ATTRIBUTE)?.startsWith(expected.show)).toBe(true);
        button.focus();
        await act(async () => button.click());
        expect(document.activeElement).toBe(button);
        expect(button.getAttribute(ARIA_CURRENT_ATTRIBUTE)).toBe("true");
        expect(indicators().filter((item) => item.getAttribute(ARIA_CURRENT_ATTRIBUTE) === "true")).toHaveLength(1);
        expect(getComputedStyle(button).width).toBe(TOUCH_TARGET_SIZE);
        expect(getComputedStyle(button).height).toBe(TOUCH_TARGET_SIZE);
        expect(container.textContent).not.toMatch(/backend|fallback|cloud-sync/i);
        observed.add(slider().textContent ?? "");
      }
      const content = Array.from(observed).join("\n");
      expect(content).toContain(expected.food);
      expect(content).toContain(expected.telegram);
      expect(content).toContain(expected.chat);
      expect(content).toContain(expected.missingData);
    });
  }
});

describe("connected landing sections", () => {
  for (const appLanguage of ["uk", "pl", "en"] as const) {
    it.each(["light", "dark"] as const)(`exposes real destinations and honest examples in ${appLanguage} %s`, async mode => {
      await render(mode, appLanguage);
      const copy = getLandingCopy(appLanguage);
      const navigation = container.querySelector("[data-landing-section-navigation]");
      expect(navigation?.getAttribute(ARIA_LABEL_ATTRIBUTE)).toBe(copy.journey.navigationAria);
      const anchors = Array.from(navigation!.querySelectorAll<HTMLAnchorElement>("a"));
      expect(anchors).toHaveLength(6);
      for (const anchor of anchors) {
        const id = anchor.hash.slice(1);
        expect(container.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
        expect(getComputedStyle(anchor).minHeight).toBe(TOUCH_TARGET_SIZE);
      }
      const destinations = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[data-landing-destination]"));
      const paths = destinations.map(link => new URL(link.href).searchParams.get("continue"));
      for (const target of Object.values(appEntryDestinations)) expect(paths).toContain(target);
      for (const link of destinations) expect(new URL(link.href).pathname).toBe("/login");
      expect(container.querySelector("#nutrition")?.textContent).toContain(copy.journey.exampleLabel);
      expect(container.querySelector("#progress")?.textContent).toContain(copy.journey.exampleLabel);
      expect(container.querySelector("#progress")?.textContent).toContain(copy.heroStats[0].value);
      expect(container.querySelector("#progress")?.textContent).toContain(copy.journey.exampleNote);
      expect(container.querySelector("#community")?.textContent).toContain(copy.journey.learningBody);
      expect(container.querySelectorAll("#reminders")).toHaveLength(1);
      expect(container.querySelectorAll(".MuiLinearProgress-root")).toHaveLength(4);
      expect(styles()).toContain("min-height: 44px");
      expect(container.textContent).not.toMatch(/плато за вагою|plateau in your weight|plateau wagi/i);
    });
  }
  it("keeps compact details operable and opens their target from section navigation", async () => {
    await render("light");
    const details = container.querySelector<HTMLDetailsElement>("#nutrition details")!;
    const summary = details.querySelector<HTMLElement>("summary")!;
    expect(details.open).toBe(false);
    summary.focus();
    await act(async () => summary.click());
    expect(details.open).toBe(true);
    expect(document.activeElement).toBe(summary);
    await act(async () => indicators()[1]!.click());
    expect(details.open).toBe(true);
    await act(async () => summary.click());
    expect(details.open).toBe(false);
    await act(async () => container.querySelector<HTMLAnchorElement>('nav a[href="#nutrition"]')!.click());
    expect(details.open).toBe(true);
  });
});
