import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { RootState } from "@app/store";
import { LanguageProvider } from "@shared/language";
import { navigation } from "@shared/config/navigation";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import Layout from "./AppLayout";

const fixture = vi.hoisted(() => ({
  state: { auth: { user: { id: "layout-qa", name: "Layout QA", role: "OWNER", gender: "female" } },
    profile: { womenHealth: { mode: "none" } } },
}));
vi.mock("react-redux", () => ({
  useDispatch: () => vi.fn(),
  useSelector: (selector: (state: RootState) => unknown) => selector(fixture.state as RootState),
}));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
vi.mock("@features/profile/useProfileCloudAction", () => ({ useProfileCloudAction: () => ({ saving: false }) }));
vi.mock("@shared/components/BackendOfflineBanner", () => ({ default: () => null }));
vi.mock("@shared/components/PwaUpdateBanner", () => ({ default: () => null }));
vi.mock("@widgets/SyncStatusChip", () => ({ default: () => null }));
vi.mock("@widgets/SyncFeedbackAlert", () => ({ default: () => null }));
vi.mock("@widgets/ProfileLanguageAgent", () => ({ default: () => null }));
vi.mock("@widgets/HabitReminderAgent", () => ({ default: () => null }));

const LANGUAGE_KEY = "smart-nutrition.language";
const THEME_KEY = "smart-nutrition.color-mode";
const PHONE_ROUTES = ["/dashboard", "/meals", "/coach?section=chat"];
const renderShell = (path: string = "/dashboard") => renderToString(
  <AppThemeProvider><LanguageProvider><MemoryRouter initialEntries={[path]}>
    <Routes><Route element={<Layout />}><Route path="*" element={<button>Confirmed action</button>} /></Route></Routes>
  </MemoryRouter></LanguageProvider></AppThemeProvider>
);

// Inspect the actual Emotion CSS emitted for a marked shell element, not a copy of its sx.
const elementCss = (html: string, marker: string) => {
  const tag = html.match(new RegExp(`<[^>]+data-${marker}="true"[^>]*>`))?.[0];
  const className = tag?.match(/class="([^"]+)"/)?.[1]?.split(" ").find((value) => value.startsWith("css-"));
  if (!className) throw new Error(`Missing shell element: ${marker}`);
  return Array.from(html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g), (match) => match[1] ?? "")
    .filter((css) => css.includes(`.${className}`)).join("\n");
};

afterEach(() => {
  removeClientStorageItem(LANGUAGE_KEY);
  removeClientStorageItem(THEME_KEY);
});

describe("responsive application shell CSS", () => {
  it.each(PHONE_ROUTES)("keeps safe-area clearance until xl on %s", (path) => {
    const html = renderShell(path);
    const main = elementCss(html, "app-content");
    const mobile = elementCss(html, "mobile-navigation");
    const desktop = elementCss(html, "desktop-navigation");
    expect(main).toContain("padding-bottom:calc(100px + env(safe-area-inset-bottom, 0px))");
    expect(main).toMatch(/@media \(min-width:1536px\)\{[^}]*padding-bottom:40px/);
    expect(main).not.toMatch(/@media \(min-width:(?:600|900|1200)px\)\{[^}]*padding-bottom:/);
    expect(mobile).toMatch(/@media \(min-width:0px\)\{[^}]*display:block/);
    expect(mobile).toMatch(/@media \(min-width:1536px\)\{[^}]*display:none/);
    expect(desktop).toMatch(/@media \(min-width:0px\)\{[^}]*display:none/);
    expect(desktop).toMatch(/@media \(min-width:1536px\)\{[^}]*display:flex/);
  });

  it("reserves enough space for navigation plus its border and inset", () => {
    const html = renderShell();
    const main = elementCss(html, "app-content");
    const bar = elementCss(html, "mobile-navigation-actions");
    const contentBase = Number(main.match(/padding-bottom:calc\((\d+)px \+/)?.[1]);
    const barHeight = Number(Array.from(bar.matchAll(/(?:^|[;{])height:(\d+)px/g), (match) => match[1]).at(-1));
    expect(contentBase).toBe(100);
    expect(barHeight).toBe(64);
    for (const safeArea of [0, 12, 20, 34, 60]) {
      expect(contentBase + safeArea - (barHeight + 2 + Math.max(12, safeArea))).toBeGreaterThanOrEqual(22);
    }
  });

  it.each(Object.entries(navigation))("keeps five short destinations in both themes for %s", (language, labels) => {
    setClientStorageItem(LANGUAGE_KEY, language);
    for (const mode of ["light", "dark"]) {
      setClientStorageItem(THEME_KEY, mode);
      const html = renderShell();
      const actions = html.match(/data-mobile-navigation-actions="true"[\s\S]*?<\/nav>/)?.[0] ?? "";
      expect(actions.match(/<button\b[^>]*class="[^"]*MuiBottomNavigationAction-root/g)).toHaveLength(5);
      for (const label of [labels.today, labels.food, labels.coach, labels.progress, labels.more]) {
        expect(actions).toContain(`>${label}</span>`);
      }
      expect(actions).not.toContain(`>${labels.admin}</span>`);
      expect(actions).not.toContain(`>${labels.womenHealth}</span>`);
    }
  });

  it("does not stack page-specific bottom spacers on the shell clearance", () => {
    const home = readFileSync(resolve("src/pages/HomePage.tsx"), "utf8");
    const food = readFileSync(resolve("src/pages/MealBuilderPage.tsx"), "utf8");
    expect(home).not.toContain('pb: "calc(96px + env(safe-area-inset-bottom, 0px))"');
    expect(food).not.toContain('height: "calc(88px + env(safe-area-inset-bottom))"');
  });
});
