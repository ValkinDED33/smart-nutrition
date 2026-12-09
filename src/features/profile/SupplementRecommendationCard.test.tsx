// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppLanguage } from "@shared/types/i18n";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import { ReminderCenterEntryCard } from "./ReminderCenterEntryCard";
import SupplementRecommendationCard from "./SupplementRecommendationCard";

const fixture = vi.hoisted(() => ({ language: "uk" as AppLanguage }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("react-redux", () => ({
  useSelector: () => { throw new Error("Supplement safety must not infer prescriptions from profile or diary data."); },
  useDispatch: () => { throw new Error("Supplement safety must not change saved data."); },
}));

const expected = {
  uk: { heading: "Добавки та ліки", link: "Відкрити органайзер", note: "Збережене нагадування не означає, що призначення або взаємодії перевірено." },
  pl: { heading: "Suplementy i leki", link: "Otwórz organizer", note: "Zapisane przypomnienie nie oznacza, że zalecenie lub interakcje zostały zweryfikowane." },
  en: { heading: "Supplements and medication", link: "Open organizer", note: "A saved reminder does not mean the prescription or interactions have been checked." },
};
const Location = () => <output data-location>{useLocation().pathname}</output>;
const modeKey = "smart-nutrition.color-mode";
let root: Root;
let container: HTMLDivElement;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetchMock = vi.fn(() => { throw new Error("Unexpected network request from supplement explanation."); });
  vi.stubGlobal("fetch", fetchMock);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  removeClientStorageItem(modeKey);
  delete document.body.dataset.snColorMode;
  vi.unstubAllGlobals();
});
const render = async (language: AppLanguage, mode: string) => {
  fixture.language = language;
  setClientStorageItem(modeKey, mode);
  await act(async () => root.render(
    <AppThemeProvider><MemoryRouter initialEntries={["/profile"]}>
      <ReminderCenterEntryCard><SupplementRecommendationCard /></ReminderCenterEntryCard>
      <Location />
    </MemoryRouter></AppThemeProvider>
  ));
};

describe("supplement safety and existing organizer integration", () => {
  it.each((["uk", "pl", "en"] as const).flatMap((language) =>
    ["light", "dark"].map((mode) => ({ language, mode }))
  ))("shows honest localized guidance and one organizer link in $language / $mode", async ({ language, mode }) => {
    await render(language, mode);
    const safety = container.querySelector('[data-supplement-safety="true"]')!;
    expect(safety.querySelector("h3")?.textContent).toBe(expected[language].heading);
    expect(safety.textContent).toContain(expected[language].note);
    expect(container.querySelectorAll("a")).toHaveLength(1);
    const link = container.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/reminders");
    expect(link.textContent).toBe(expected[language].link);
    expect(parseFloat(getComputedStyle(link).minHeight)).toBeGreaterThanOrEqual(44);
    expect(container.querySelectorAll("button,input,select,textarea")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/магній|magnesium|magnez|вітамін|vitamin|witamin|omega|омега|zinc|цинк|iron|залізо|22:00|13:00|high confidence|висока впевненість|критичних взаємодій/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["uk", "pl", "en"] as const)("opens the existing organizer without creating or changing a reminder (%s)", async (language) => {
    await render(language, "light");
    const link = container.querySelector<HTMLAnchorElement>("a")!;
    link.focus();
    expect(document.activeElement).toBe(link);
    await act(async () => link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
    expect(container.querySelector("[data-location]")?.textContent).toBe("/reminders");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
