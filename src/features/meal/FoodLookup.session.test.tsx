// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@domain/products/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import mealReducer from "./mealSlice";
import profileReducer from "@features/profile/profileSlice";
import { ProductSearch } from "./ProductSearch";
import { QuickMealComposer } from "./QuickMealComposer";
import { FoodCommandCenter } from "./FoodCommandCenter";
import NutritionLibraryPanel from "./NutritionLibraryPanel";
import { SmartRecommendations } from "./SmartRecommendations";
import { useMealSearchStore } from "./model/searchStore";

const fixture = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("@shared/api/products", () => ({ searchProducts: fixture.lookup }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
vi.mock("@shared/components/AssistantAvatar", () => ({ AssistantAvatar: () => <span /> }));
vi.mock("./ProductCard", () => ({ ProductCard: ({ product }: { product: Product }) => <span data-product-id={product.id}>{product.name}</span> }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));

const OWNER = "lookup-owner-a";
const OTHER_OWNER = "lookup-owner-b";
const LIBRARY_LOOKUP = "nutrition-library-products";
const QUERY = "QA private food";
const privateFood: Product = { id: "private-food-a", name: `${QUERY} from account A`, source: "Manual", unit: "g", nutrients: createEmptyNutrients() };
let root: Root, container: HTMLDivElement, client: QueryClient, mount: number;
const store = () => configureStore({ reducer: { meal: mealReducer, profile: profileReducer,
  auth: () => ({ user: { id: OWNER, weight: 70 } }), community: () => ({ posts: [], favoritePostIds: [] }),
  fridge: () => ({ items: [] }), water: () => ({ consumedMl: 0, dailyWaterGoal: 2000, history: [] }),
} });
const deferred = () => {
  let resolve!: (value: Product[]) => void;
  const promise = new Promise<Product[]>((done) => { resolve = done; });
  return { promise, resolve };
};
const input = async (node: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, value);
  node.dispatchEvent(new Event("input", { bubbles: true }));
});
const renderSearch = (query = QUERY) => act(async () => root.render(
  <QueryClientProvider client={client}><Provider store={store()}><ProductSearch key={++mount} mealType="lunch" initialQuery={query} /></Provider></QueryClientProvider>));
const renderComposer = () => act(async () => root.render(
  <QueryClientProvider client={client}><Provider store={store()}><QuickMealComposer key={++mount} mealType="lunch" /></Provider></QueryClientProvider>));
const waitForFood = () => act(async () => vi.waitFor(() => expect(container.textContent).toContain(privateFood.name)));

beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  setCachedRemoteStateOwner(OWNER); mount = 0;
  useMealSearchStore.setState({ recentQueries: [], categoryFilter: "all" });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.lookup.mockResolvedValue([privateFood]);
});
afterEach(async () => {
  await act(async () => root.unmount()); client.clear(); container.remove();
  setCachedRemoteStateOwner(null); vi.useRealTimers(); vi.unstubAllGlobals();
});

describe("food lookup cache and search history follow the authenticated session", () => {
  it.each(["other-account", "same-account-relogin"])("does not reuse private results after %s", async (transition) => {
    await renderSearch(); await waitForFood();
    const pending = deferred(); fixture.lookup.mockReturnValue(pending.promise);
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === "other-account" ? OTHER_OWNER : OWNER);
    await renderSearch();
    expect(container.textContent).not.toContain(privateFood.name);
    await act(async () => pending.resolve([]));
    expect(container.textContent).not.toContain(privateFood.name);
  });
  it("keeps useful same-session caching across navigation", async () => {
    await renderSearch(); await waitForFood(); await renderSearch();
    expect(container.textContent).toContain(privateFood.name); expect(fixture.lookup).toHaveBeenCalledOnce();
  });
  it("does not show another session's recent search text", async () => {
    await renderSearch(); await waitForFood(); await renderSearch("");
    expect(container.textContent).toContain(QUERY);
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OTHER_OWNER);
    await renderSearch(""); expect(container.textContent).not.toContain(QUERY);
  });
  it("does not reintroduce an old search through a late response", async () => {
    const pending = deferred(); fixture.lookup.mockReturnValueOnce(pending.promise);
    await renderSearch();
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OTHER_OWNER);
    await renderSearch(""); await act(async () => pending.resolve([privateFood]));
    expect(container.textContent).not.toContain(QUERY);
  });
  it("isolates the composer's private product suggestions too", async () => {
    vi.useFakeTimers();
    await renderComposer(); await input(container.querySelector<HTMLInputElement>('input[role="combobox"]')!, QUERY);
    await act(async () => vi.advanceTimersByTimeAsync(250)); await waitForFood();
    const pending = deferred(); fixture.lookup.mockReturnValue(pending.promise);
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OTHER_OWNER);
    await renderComposer(); await input(container.querySelector<HTMLInputElement>('input[role="combobox"]')!, QUERY);
    await act(async () => vi.advanceTimersByTimeAsync(250));
    await act(async () => vi.waitFor(() => expect(client.isFetching()).toBeGreaterThan(0)));
    expect(container.textContent).not.toContain(privateFood.name);
    await act(async () => pending.resolve([]));
  });
  it.each(["food-command-products", LIBRARY_LOOKUP, "smart-recommendation-products"])("isolates the existing %s lookup without a parallel cache", async (prefix) => {
    vi.useFakeTimers();
    const renderSurface = async () => {
      await act(async () => root.render(<MemoryRouter><QueryClientProvider client={client}><Provider store={store()}>
        {prefix === "food-command-products" ? <FoodCommandCenter key={++mount} mealType="lunch" initialQuery={QUERY} onOpenTarget={() => {}} /> :
          prefix === LIBRARY_LOOKUP ? <NutritionLibraryPanel key={++mount} mealType="lunch" /> : <SmartRecommendations key={++mount} />}
      </Provider></QueryClientProvider></MemoryRouter>));
      if (prefix === LIBRARY_LOOKUP) await input(container.querySelector<HTMLInputElement>("input")!, QUERY);
      await act(async () => vi.advanceTimersByTimeAsync(300));
    };
    await renderSurface();
    const activeQueries = () => client.getQueryCache().findAll({ queryKey: [prefix] }).filter((query) => query.getObserversCount() > 0);
    expect(activeQueries().length).toBeGreaterThan(0);
    expect(activeQueries().some((query) => JSON.stringify(query.state.data).includes(privateFood.id))).toBe(true);
    const pending = deferred(); fixture.lookup.mockReturnValue(pending.promise);
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OTHER_OWNER); await renderSurface();
    expect(activeQueries().length).toBeGreaterThan(0);
    for (const query of activeQueries()) {
      expect(query.queryKey).toContain(OTHER_OWNER); expect(query.state.data).toBeUndefined();
    }
    await act(async () => pending.resolve([]));
  });
});
