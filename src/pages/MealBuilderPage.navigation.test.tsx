// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "@app/store";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { resolveMealAddTool, resolveMealWorkspaceSection } from "@features/meal/foodCommandCenterModel";
import { appEntryDestinations } from "@features/auth/authDestination";
import MealBuilderPage from "./MealBuilderPage";
import RecipesPage from "./RecipesPage";

const HISTORY_BACK_LABEL = "history back";

const fixture = vi.hoisted(() => ({ language: "en", mobile: false, items: [], totals: { calories: 0 } }));
vi.mock("react-redux", () => ({ useSelector: (selector: (state: RootState) => unknown) => selector({ profile: {
  dailyCalories: 2000, assistant: { name: "QA", companionKind: "robot" },
}, meal: { items: fixture.items, entryDrafts: [], entryDraftReceipts: [] } } as unknown as RootState) }));
vi.mock("../features/meal/selectors", () => ({ selectTodayMealItems: () => fixture.items, selectTodayMealTotalNutrients: () => fixture.totals }));
vi.mock("../shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("@features/assistant/EcosystemPulse", () => ({ EcosystemPulse: () => null }));
vi.mock("../features/meal/MealEntryEditorPanel", () => ({ MealEntryEditorPanel: () => null }));
vi.mock("../features/meal/FoodCommandCenter", () => ({ FoodCommandCenter: ({ onOpenTarget, mealType }: {
  onOpenTarget: (target: string) => void; mealType: string;
}) => <div data-tool="quick" data-meal={mealType}>{["catalog", "search", "photo", "barcode", "composer", "favorites"].map((target) =>
  <button key={target} onClick={() => onOpenTarget(target)}>open {target}</button>)}</div> }));
vi.mock("../features/meal/ProductSearch", () => ({ ProductSearch: ({ mealType }: { mealType: string }) => <div data-tool="search" data-meal={mealType} /> }));
vi.mock("../features/meal/QuickProductShelf", () => ({ QuickProductShelf: ({ mealType }: { mealType: string }) => <div data-tool="favorites" data-meal={mealType} /> }));
vi.mock("../features/meal/QuickMealComposer", () => ({ QuickMealComposer: ({ mealType }: { mealType: string }) => <div data-tool="composer" data-meal={mealType} /> }));
vi.mock("../features/meal/BarcodeScanner", () => ({ BarcodeScanner: ({ mealType, onOpenProductSearch }: {
  mealType: string; onOpenProductSearch: () => void;
}) => <div data-tool="scanner" data-meal={mealType}><button onClick={onOpenProductSearch}>scanner search</button></div> }));
vi.mock("../features/meal/PhotoMealAssistant", () => ({ PhotoMealAssistant: ({ mealType }: { mealType: string }) => <div data-tool="photo" data-meal={mealType} /> }));
vi.mock("../features/platform/CatalogContributionCard", () => ({ CatalogContributionCard: () => <div data-tool="catalog" /> }));
vi.mock("../features/meal/TemplateVault", () => ({ TemplateVault: ({ mealType }: { mealType: string }) => <div data-tool="templates" data-meal={mealType} /> }));
vi.mock("../features/meal/YesterdayRepeater", () => ({ YesterdayRepeater: () => <div data-tool="yesterday" /> }));
vi.mock("../features/meal/DailyMicronutrientsCard", () => ({ DailyMicronutrientsCard: () => <div data-tool="micronutrients" /> }));
vi.mock("../features/fridge/FridgeRecipePlanner", () => ({ FridgeRecipePlanner: ({ mealType }: { mealType: string }) => <div data-tool="fridge" data-meal={mealType} /> }));
vi.mock("../features/meal/RecipeSection", () => ({ RecipeSection: ({ mealType }: { mealType: string }) => <div data-tool="recipes" data-meal={mealType} /> }));

const Navigation = () => {
  const location = useLocation(), navigate = useNavigate();
  return <><output>{location.pathname}{location.search}</output><button onClick={() => navigate(-1)}>history back</button></>;
};
let root: Root, container: HTMLDivElement;
const render = async (url: string) => {
  await act(async () => root.render(<AppThemeProvider><MemoryRouter initialEntries={[url]}>
    <Navigation /><Routes><Route path="/meals" element={<MealBuilderPage />} /><Route path="/recipes" element={<RecipesPage />} /></Routes>
  </MemoryRouter></AppThemeProvider>));
  await act(async () => vi.dynamicImportSettled());
};
const click = async (selector: string) => {
  const element = container.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Missing control: ${selector}`);
  await act(async () => element.click());
  await act(async () => vi.dynamicImportSettled());
};
const clickText = async (text: string) => {
  const element = [...container.querySelectorAll<HTMLElement>("button")].find((node) => node.textContent === text);
  if (!element) throw new Error(`Missing button: ${text}`);
  await act(async () => element.click());
  await act(async () => vi.dynamicImportSettled());
};
const clickLink = async (href: string) => {
  const link = [...container.querySelectorAll("a")].find((node) => node.getAttribute("href") === href);
  if (!link) throw new Error(`Missing link: ${href}`);
  await act(async () => link.click());
  await act(async () => vi.dynamicImportSettled());
};
const params = () => new URLSearchParams(container.querySelector("output")!.textContent!.split("?")[1]);
const tools = () => [...container.querySelectorAll<HTMLElement>("[data-tool]")].map((node) => node.dataset.tool);
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); fixture.language = "en"; fixture.mobile = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: fixture.mobile && query.includes("899.95px"), media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true,
  }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

describe("meal workspace navigation", () => {
  for (const language of ["en", "uk", "pl"]) {
    for (const mobile of [false, true]) {
      it.each(["photo", "barcode"])(`returns from direct %s to the diary without earlier browser history (${language}, mobile=${mobile})`, async (mode) => {
        fixture.language = language; fixture.mobile = mobile;
        await render(`/meals?mode=${mode}&mealType=dinner&source=qa`);
        await clickText("mealBuilder.diary");
        expect(Object.fromEntries(params())).toMatchObject({ section: "day", mealType: "dinner", source: "qa" });
        expect(params().has("mode")).toBe(false);
        expect(tools()).toEqual(["micronutrients"]);
        await clickText(HISTORY_BACK_LABEL);
        expect(tools()).toEqual([mode === "photo" ? "photo" : "scanner"]);
      });
      it.each([
        { path: appEntryDestinations.food, expected: ["quick"] },
        { path: appEntryDestinations.photo, expected: ["photo"] },
        { path: appEntryDestinations.barcode, expected: ["scanner"] },
        { path: appEntryDestinations.manual, expected: ["composer"] },
        { path: appEntryDestinations.repeat, expected: ["yesterday", "templates"] },
      ])(`opens only the selected landing tool ($path, ${language}, mobile=${mobile})`, async ({ path, expected }) => {
        fixture.language = language; fixture.mobile = mobile;
        await render(path);
        expect(tools()).toEqual(expected);
      });
    }
  }
  it.each(["en", "uk", "pl"])("keeps templates focused and hands the selected dinner to existing recipe/fridge routes in %s", async (language) => {
    fixture.language = language;
    await render("/meals?section=templates&mealType=dinner");
    expect(tools()).toEqual(["yesterday", "templates"]);
    expect(container.querySelector('[data-tool="templates"]')?.getAttribute("data-meal")).toBe("dinner");
    expect([...container.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toContain("/recipes?section=recipes&mealType=dinner");
    await clickLink("/recipes?section=recipes&mealType=dinner");
    expect(tools()).toEqual(["recipes"]);
    expect(container.querySelector('[data-tool="recipes"]')?.getAttribute("data-meal")).toBe("dinner");
    await clickText(HISTORY_BACK_LABEL); expect(tools()).toEqual(["yesterday", "templates"]);
    await clickLink("/recipes?section=fridge&mealType=dinner");
    expect(tools()).toEqual(["fridge"]);
    expect(container.querySelector('[data-tool="fridge"]')?.getAttribute("data-meal")).toBe("dinner");
  });
  it("routes catalog recovery to the real add workspace in one update and restores quick add with Back", async () => {
    await render("/meals?section=add&mealType=snack&source=qa");
    await clickText("open catalog");
    expect(tools()).toEqual(["catalog"]);
    expect(Object.fromEntries(params())).toMatchObject({ section: "add", tool: "catalog", mode: "search", mealType: "snack", source: "qa" });
    await clickText(HISTORY_BACK_LABEL); expect(tools()).toEqual(["quick"]);
  });
  it.each(["catalog", "favorites", "composer", "search"])("restores %s from a direct/reloaded URL without mounting other tools", async (tool) => {
    await render(`/meals?section=add&tool=${tool}&mealType=lunch`);
    expect(tools()).toEqual([tool]);
    expect(container.querySelector('[aria-selected="true"][data-ai-morphing-tab]')?.getAttribute("data-ai-morphing-tab")).toBe("add");
    expect(container.querySelector(`[data-ai-morphing-tab="${tool}"]`)?.getAttribute("aria-selected")).toBe("true");
  });
  it("exits scanner to search atomically without losing meal context or unrelated parameters", async () => {
    await render("/meals?section=scan&mode=barcode&mealType=dinner&source=qa");
    expect(tools()).toEqual(["scanner"]);
    await clickText("scanner search");
    expect(tools()).toEqual(["search"]);
    expect(Object.fromEntries(params())).toMatchObject({ section: "add", tool: "search", mode: "search", mealType: "dinner", source: "qa" });
    expect(container.querySelector('[data-tool="search"]')?.getAttribute("data-meal")).toBe("dinner");
  });
  it("keeps the implicit protein-handoff lunch when choosing another tool", async () => {
    await render("/meals?focus=protein&source=qa");
    expect(container.querySelector('[data-tool="search"]')?.getAttribute("data-meal")).toBe("lunch");
    await click('[data-ai-morphing-tab="catalog"]');
    expect(params().get("focus")).toBeNull(); expect(params().get("mealType")).toBe("lunch");
    expect(tools()).toEqual(["catalog"]);
  });
  it("retains direct photo and barcode handoffs", async () => {
    await render("/meals?section=add&mealType=dinner");
    await clickText("open photo");
    expect(tools()).toEqual(["photo"]); expect(params().get("mealType")).toBe("dinner");
    await clickText(HISTORY_BACK_LABEL); await clickText("open barcode");
    expect(tools()).toEqual(["scanner"]); expect(params().get("mode")).toBe("barcode");
  });
  it("normalizes untrusted tool IDs and recognizes tool-only mobile deep links", () => {
    const invalid = new URLSearchParams("tool=unknown");
    expect(resolveMealAddTool(invalid)).toBe("quick");
    expect(resolveMealWorkspaceSection(new URLSearchParams("tool=catalog"), true)).toBe("add");
    expect(resolveMealWorkspaceSection(new URLSearchParams(), true)).toBe("day");
  });
});
