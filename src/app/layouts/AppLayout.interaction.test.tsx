// @vitest-environment jsdom
import { act, lazy, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "@app/store";
import { createDefaultWomenHealthState } from "@domain/profile/womenHealth";
import { LanguageProvider } from "@shared/language";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import Layout from "./AppLayout";
import { appEntryDestinations, createAppEntryHref, getPendingAppDestinationPath, rememberAppDestination } from "@features/auth/authDestination";
import { PENDING_APP_DESTINATION_KEY, removeClientStorageItem } from "@shared/lib/clientPersistence";

const DASHBOARD_PATH = "/dashboard";
const ONBOARDING_CHOICE_PATH = "/onboarding/choice";
const DIALOG_SELECTOR = '[role="dialog"]';
const MOBILE_NAVIGATION_SELECTOR = "[data-mobile-navigation]";
const MOBILE_MENU_TRIGGER_SELECTOR = '[data-mobile-navigation-actions] button[aria-haspopup="dialog"]';
const ARIA_EXPANDED_ATTRIBUTE = "aria-expanded";
const CURRENT_ROUTE_SELECTOR = "[data-current-route]";

const fixture = vi.hoisted(() => ({ completedAt: "", tablet: false, desktop: false, mediaListeners: new Set<() => void>(), user: { id: "shell-user", name: "QA", role: "USER", gender: "male" } }));
vi.mock("react-redux", () => ({
  useDispatch: () => vi.fn(),
  useSelector: (selector: (state: RootState) => unknown) => selector({
    auth: { user: fixture.user }, profile: { assistant: { onboarding: { completedAt: fixture.completedAt } }, womenHealth: createDefaultWomenHealthState(), partnerSharing: { links: [] } },
  } as unknown as RootState),
}));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
vi.mock("@features/profile/useProfileCloudAction", () => ({ useProfileCloudAction: () => ({ saving: false }) }));
vi.mock("@integration/runtime/analyticsEvent", () => ({ trackRuntimeEvent: vi.fn() }));
vi.mock("@features/assistant/model/store", () => ({ useAssistantChatStore: { getState: () => ({ setCurrentScreen: vi.fn() }) } }));
vi.mock("@shared/components/BackendOfflineBanner", () => ({ default: () => null }));
vi.mock("@shared/components/PwaUpdateBanner", () => ({ default: () => null }));
vi.mock("@widgets/SyncStatusChip", () => ({ default: () => null }));
vi.mock("@widgets/SyncFeedbackAlert", () => ({ default: () => null }));
vi.mock("@widgets/ProfileLanguageAgent", () => ({ default: () => null }));
vi.mock("@widgets/HabitReminderAgent", () => ({ default: () => null }));
vi.mock("@widgets/GlobalAssistantLayer", () => ({ default: () => null }));

let container: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query.includes("1199.95px") ? fixture.tablet : query === "(min-width: 1200px)" && fixture.desktop; },
    media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: (_type: string, listener: () => void) => fixture.mediaListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => fixture.mediaListeners.delete(listener), dispatchEvent: () => true,
  }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  fixture.completedAt = "";
  removeClientStorageItem(PENDING_APP_DESTINATION_KEY);
  fixture.tablet = false; fixture.desktop = false; fixture.mediaListeners.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
const Screen = () => {
  const location = useLocation(), navigate = useNavigate();
  return <><output data-current-route>{location.pathname}{location.search}</output><button onClick={() => navigate(-1)}>Back</button></>;
};
const render = async (path = DASHBOARD_PATH, screen: ReactNode = <Screen />) => {
  await act(async () => root.render(<AppThemeProvider><LanguageProvider><MemoryRouter initialEntries={[path]}>
    <Routes><Route element={<Layout />}><Route path="*" element={screen} /></Route></Routes>
  </MemoryRouter></LanguageProvider></AppThemeProvider>));
};
const element = <T extends HTMLElement = HTMLElement>(selector: string, parent: ParentNode = document) => {
  const result = parent.querySelector<T>(selector);
  if (!result) throw new Error(`Missing element: ${selector}`);
  return result;
};
const click = async (target: HTMLElement) => act(async () => target.click());
const closeWithEscape = async () => {
  await act(async () => element(DIALOG_SELECTOR).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await vi.waitFor(() => expect(document.querySelector(DIALOG_SELECTOR)).toBeNull());
};

describe("application navigation interactions", () => {
  it("opens and scrolls a section after the lazy landing has mounted", async () => {
    const scroll = vi.fn();
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
    try {
      let finishLoading!: (value: { default: () => ReactNode }) => void;
      const DeferredLanding = lazy(() => new Promise<{ default: () => ReactNode }>(resolve => { finishLoading = resolve; }));
      await render("/#nutrition", <DeferredLanding />);
      expect(document.querySelector("#nutrition")).toBeNull();
      await act(async () => finishLoading({ default: () => <section id="nutrition"><details><summary>Food</summary><p>Food entry</p></details></section> }));
      expect(element<HTMLDetailsElement>("#nutrition details").open).toBe(true);
      expect(scroll).toHaveBeenCalledWith({ block: "start" });
    } finally {
      if (previous) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", previous);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });
  it("captures a copied entry link without requiring its original click handler", async () => {
    await render(createAppEntryHref(appEntryDestinations.barcode));
    expect(getPendingAppDestinationPath()).toBe(appEntryDestinations.barcode);
  });
  it("resumes the selected capture mode after confirmed onboarding", async () => {
    fixture.completedAt = "2026-12-10T12:00:00Z";
    rememberAppDestination(appEntryDestinations.photo);
    await render();
    expect(element(CURRENT_ROUTE_SELECTOR).textContent).toBe(appEntryDestinations.photo);
    expect(getPendingAppDestinationPath()).toBeNull();
  });
  it("does not consume an entry selection during unfinished onboarding", async () => {
    rememberAppDestination(appEntryDestinations.learning);
    await render(ONBOARDING_CHOICE_PATH);
    expect(element(CURRENT_ROUTE_SELECTOR).textContent).toBe(ONBOARDING_CHOICE_PATH);
    expect(getPendingAppDestinationPath()).toBe(appEntryDestinations.learning);
  });
  it("keeps the questionnaire owner mounted between steps but releases it on exit", async () => {
    const mounted = vi.fn(), released = vi.fn();
    const Questionnaire = () => {
      const navigate = useNavigate();
      useEffect(() => { mounted(); return released; }, []);
      return <><button data-next-step onClick={() => navigate("/onboarding/age")}>Next step</button><button data-leave-flow onClick={() => navigate(DASHBOARD_PATH)}>Leave</button></>;
    };
    await render("/onboarding/name", <Questionnaire />);
    await click(element("[data-next-step]"));
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(released).not.toHaveBeenCalled();
    await click(element("[data-leave-flow]"));
    expect(released).toHaveBeenCalledTimes(1);
  });
  it("keeps navigation mounted while a route module is loading", async () => {
    let finishLoading!: (value: { default: () => ReactNode }) => void;
    const DeferredScreen = lazy(() => new Promise<{ default: () => ReactNode }>((resolve) => { finishLoading = resolve; }));
    await render(DASHBOARD_PATH, <DeferredScreen />);
    const header = element("header"), navigation = element(MOBILE_NAVIGATION_SELECTOR);
    expect(element("main [data-page-loading]").getAttribute("aria-busy")).toBe("true");
    expect(element("main [role=status]").getAttribute("aria-label")).toBe("Завантаження сторінки");
    expect(document.querySelector("[data-page-loading] .MuiPaper-root")).toBeNull();
    expect(document.querySelector("[role=progressbar]")).toBeNull();
    await act(async () => finishLoading({ default: () => <h1>Loaded screen</h1> }));
    expect(element("header")).toBe(header);
    expect(element(MOBILE_NAVIGATION_SELECTOR)).toBe(navigation);
    expect(document.querySelector("[data-page-loading]")).toBeNull();
    expect(element("main h1").textContent).toBe("Loaded screen");
  });
  it("opens More, follows reminders and preserves browser back", async () => {
    await render();
    const trigger = element<HTMLButtonElement>(MOBILE_MENU_TRIGGER_SELECTOR);
    trigger.focus(); await click(trigger);
    expect(trigger.getAttribute(ARIA_EXPANDED_ATTRIBUTE)).toBe("true");
    expect(document.querySelectorAll('[role="dialog"] a')).toHaveLength(4);
    expect(document.querySelector('[role="dialog"] a[href="/admin"]')).toBeNull();
    await click(element('[role="dialog"] a[href="/reminders"]'));
    expect(element(CURRENT_ROUTE_SELECTOR).textContent).toBe("/reminders");
    await vi.waitFor(() => expect(document.querySelector(DIALOG_SELECTOR)).toBeNull());
    await click(element("main button"));
    expect(element(CURRENT_ROUTE_SELECTOR).textContent).toBe(DASHBOARD_PATH);
  });
  it("closes the mobile dialog with Escape and restores trigger focus", async () => {
    await render();
    const trigger = element<HTMLButtonElement>(MOBILE_MENU_TRIGGER_SELECTOR);
    trigger.focus(); await click(trigger); await closeWithEscape();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute(ARIA_EXPANDED_ATTRIBUTE)).toBe("false");
  });
  it("opens full tablet navigation and uses the canonical chat destination", async () => {
    fixture.tablet = true;
    await render();
    const trigger = element<HTMLButtonElement>("[data-tablet-navigation-toggle]");
    trigger.focus(); await click(trigger);
    expect(document.querySelectorAll('[role="dialog"] a')).toHaveLength(8);
    await click(element('[role="dialog"] a[href="/coach?section=chat"]'));
    expect(element(CURRENT_ROUTE_SELECTOR).textContent).toBe("/coach?section=chat");
    expect(element('[data-desktop-navigation] a[href="/coach?section=chat"]').getAttribute("aria-current")).toBe("page");
  });
  it("keeps unfinished onboarding free of workspace links", async () => {
    await render(ONBOARDING_CHOICE_PATH);
    expect(document.querySelector("[data-desktop-navigation]")).toBeNull();
    expect(document.querySelector(MOBILE_NAVIGATION_SELECTOR)).toBeNull();
    expect(document.querySelector('a[href="/profile#security"]')).toBeNull();
    expect(document.querySelectorAll("header button").length).toBeGreaterThanOrEqual(3);
  });
  it("closes an open mobile menu on a direct desktop resize without reopening it on return", async () => {
    await render();
    await click(element(MOBILE_MENU_TRIGGER_SELECTOR));
    expect(document.querySelector(DIALOG_SELECTOR)).not.toBeNull();
    await act(async () => { fixture.desktop = true; fixture.mediaListeners.forEach((listener) => listener()); });
    await vi.waitFor(() => expect(document.querySelector(DIALOG_SELECTOR)).toBeNull());
    await act(async () => { fixture.desktop = false; fixture.mediaListeners.forEach((listener) => listener()); });
    expect(element(MOBILE_MENU_TRIGGER_SELECTOR).getAttribute(ARIA_EXPANDED_ATTRIBUTE)).toBe("false");
  });
});
