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
import { createDefaultWomenHealthState } from "@domain/profile/womenHealth";

const APP_CONTENT_MARKER = "app-content";

const fixture = vi.hoisted(() => ({
  state: { auth: { user: { id: "layout-qa", name: "Layout QA", role: "OWNER", gender: "female" } },
    profile: { assistant: { onboarding: { completedAt: "" } }, womenHealth: null as unknown as RootState["profile"]["womenHealth"], partnerSharing: { links: [] as RootState["profile"]["partnerSharing"]["links"] } } },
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
const renderShell = (path: string = "/dashboard") => {
  fixture.state.profile.womenHealth = createDefaultWomenHealthState();
  return renderToString(
  <AppThemeProvider><LanguageProvider><MemoryRouter initialEntries={[path]}>
    <Routes><Route element={<Layout />}><Route path="*" element={<button>Confirmed action</button>} /></Route></Routes>
  </MemoryRouter></LanguageProvider></AppThemeProvider>
  );
};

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
  fixture.state.auth.user.role = "OWNER";
  fixture.state.auth.user.gender = "female";
  fixture.state.profile.partnerSharing.links = [];
});

describe("responsive application shell CSS", () => {
  it.each(PHONE_ROUTES)("switches bottom navigation to a side rail at 768px on %s", (path) => {
    const html = renderShell(path);
    const main = elementCss(html, APP_CONTENT_MARKER);
    const mobile = elementCss(html, "mobile-navigation");
    const desktop = elementCss(html, "desktop-navigation");
    const shell = elementCss(html, "app-shell");
    const frame = elementCss(html, "app-frame");
    expect(main).toContain("padding-bottom:calc(100px + env(safe-area-inset-bottom, 0px))");
    expect(main).toMatch(/@media \(min-width:\s*768px\)\{[^}]*padding-bottom:40px/);
    expect(mobile).toContain("display:block");
    expect(mobile).toMatch(/@media \(min-width:\s*768px\)\{[^}]*display:none/);
    expect(desktop).toContain("display:none");
    expect(desktop).toMatch(/@media \(min-width:\s*768px\)\{[^}]*display:flex/);
    expect(shell).toMatch(/@media \(min-width:\s*768px\)\{[^}]*--sn-shell-navigation-width:72px/);
    expect(shell).toMatch(/@media \(min-width:\s*1200px\)\{[^}]*--sn-shell-navigation-width:224px/);
    expect(frame).toContain("margin-left:var(--sn-shell-navigation-width)");
    expect(desktop).toContain("top:var(--sn-shell-header-height)");
    expect(desktop).toContain(".sn-app-navigation-label{display:none");
    expect(desktop).toMatch(/@media \(min-width:\s*1200px\)\{[^}]*\.sn-app-navigation-label\{display:block/);
  });

  it.each(PHONE_ROUTES)("keeps assistant and organizer destinations available on %s", (path) => {
    const html = renderShell(path);
    const sidebar = html.match(/data-desktop-navigation="true"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(sidebar).toContain('href="/coach?section=chat"');
    expect(sidebar).toContain('href="/reminders"');
  });

  it.each(["/onboarding/choice", "/onboarding/name", "/onboarding/finish"])("keeps onboarding navigation minimal on %s", (path) => {
    const html = renderShell(path);
    expect(html).not.toContain('data-desktop-navigation="true"');
    expect(html).not.toContain('data-mobile-navigation="true"');
    expect(html).not.toContain('href="/profile#security"');
    expect(elementCss(html, APP_CONTENT_MARKER)).not.toContain("calc(100px");
    expect(html).toContain(`aria-label="${navigation.uk.switchToDark}"`);
  });

  it("exposes family access for a partner without exposing admin tools", () => {
    fixture.state.auth.user.gender = "male";
    fixture.state.auth.user.role = "USER";
    fixture.state.profile.partnerSharing.links = [{
      id: "layout-link", partnerUserId: "layout-partner", status: "active", role: "partner", permissions: ["pregnancy_timeline"],
    } as RootState["profile"]["partnerSharing"]["links"][number]];
    const html = renderShell();
    const sidebar = html.match(/data-desktop-navigation="true"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(sidebar).toContain('href="/women-health"');
    expect(sidebar).not.toContain('href="/admin"');
    fixture.state.profile.partnerSharing.links[0]!.status = "revoked";
    expect(renderShell().match(/data-desktop-navigation="true"[\s\S]*?<\/nav>/)?.[0]).not.toContain('href="/women-health"');
  });

  it("keeps floating assistant offsets aligned with the sidebar", () => {
    const shell = elementCss(renderShell(), "app-shell");
    expect(shell).toContain("--sn-shell-floating-bottom:calc(env(safe-area-inset-bottom, 0px) + 94px)");
    expect(shell).toMatch(/@media \(min-width:\s*768px\)\{[^}]*--sn-shell-floating-dense-bottom:24px/);
    const source = readFileSync(resolve("src/widgets/GlobalAssistantLayer.tsx"), "utf8");
    expect(source).toContain("calc(var(--sn-shell-navigation-width, 0px) + 14px)");
    expect(source).toContain("calc(100vw - var(--sn-shell-navigation-width, 0px) - 32px)");
  });

  it("allows a 320px layout to use the client width beside a desktop scrollbar", () => {
    const css = readFileSync(resolve("src/index.css"), "utf8");
    expect(css).not.toContain("min-width: 320px");
    expect(elementCss(renderShell(), "app-shell")).toContain("max-width:100%");
  });

  it("reserves enough space for navigation plus its border and inset", () => {
    const html = renderShell();
    const main = elementCss(html, APP_CONTENT_MARKER);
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
