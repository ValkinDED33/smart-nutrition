// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompanionShopPage from "@pages/CompanionShopPage";
import { CompanionShopEntryCard } from "./CompanionShopEntryCard";

const fixture = vi.hoisted(() => ({ appLanguage: "en" }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.appLanguage, language: "uk" }) }));
vi.mock("./CompanionShopCard", () => ({ default: () => <div>Studio</div> }));
vi.mock("@shared/ui", () => ({ PageShell: ({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) => <><h1>{title}</h1><p>{subtitle}</p>{children}</>, LoadingSkeleton: () => null }));
let root: Root, container: HTMLDivElement;
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

describe("studio language uses current app language rather than legacy content fallback", () => {
  it.each([
    ["en", "Assistant studio", "Free robots and collectible looks for coins.", "Open shop"],
    ["pl", "Studio asystenta", "Darmowe roboty i kolekcjonerskie wyglądy za monety.", "Otwórz sklep"],
    ["uk", "Студія помічника", "Безкоштовні роботи та колекційні образи за монети.", "Відкрити магазин"],
  ])("localizes the page and its entry for %s", async (language, title, subtitle, open) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.appLanguage = language;
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
    await act(async () => root.render(<MemoryRouter><CompanionShopPage /><CompanionShopEntryCard /></MemoryRouter>));
    expect(container.querySelector("h1")?.textContent).toBe(title);
    expect(container.textContent?.split(subtitle)).toHaveLength(3);
    expect(container.querySelector('a[href="/assistant/shop"]')?.textContent).toBe(open);
    expect(container.textContent).not.toMatch(/cloud-sync|cloud sync|дублювання системи/);
    await act(async () => root.render(<MemoryRouter><CompanionShopEntryCard compact /></MemoryRouter>));
    const compactLink = container.querySelector('a[href="/assistant/shop"]');
    expect(compactLink?.textContent).toBe(open);
    expect(getComputedStyle(compactLink!).minHeight).toBe("44px");
    expect(container.querySelector('[data-companion-shop-entry]')).toBeNull();
    expect(container.textContent).not.toContain(subtitle);
  });
});
