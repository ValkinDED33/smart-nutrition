// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { MealTemplate } from "@domain/meal/types";
import type { AppLanguage } from "@shared/types/i18n";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import type { CatalogRecipeItem, CatalogRecipeCommand } from "../../../contracts/catalogRecipe.mjs";
import mealReducer, { replaceMealState } from "./mealSlice";
import { RecipePublicationDialog } from "./RecipePublicationDialog";
import { CatalogRecipesPanel } from "./CatalogRecipesPanel";
import { getCatalogRecipeCopy } from "./catalogRecipeCopy";

const fixture = vi.hoisted(() => ({ own: vi.fn(), list: vi.fn(), mutate: vi.fn(), save: vi.fn(), language: "en" as AppLanguage, close: vi.fn() }));
vi.mock("@shared/api/platform", async (original) => ({ ...await original<typeof import("@shared/api/platform")>(), catalogRecipesApi: { own: fixture.own, list: fixture.list, mutate: fixture.mutate } }));
vi.mock("./mealCloudSync", () => ({ saveMealTemplateToCloud: fixture.save }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
const OWNER = "recipe-ui-owner";
const template: MealTemplate = { id: "ui-dish", name: "My recipe", mealType: "lunch", createdAt: "2026-12-14T10:00:00.000Z",
  items: [{ product: { id: "ui-oats", name: "Oats", source: "Manual", unit: "g", nutrients: { ...createEmptyNutrients(), calories: 100 } }, quantity: 137 }] };
const ownItem = (): CatalogRecipeItem => ({ id: `shared-recipe-${"a".repeat(64)}`, ownerUserId: OWNER, version: 1, updatedAt: template.createdAt,
  status: "pending", sourceTemplateId: template.id, reason: null, hasPublishedVersion: false,
  content: { title: template.name, description: "Cooked oats", steps: ["Cook."], mealType: template.mealType, items: template.items } });
const publicItem = (): CatalogRecipeItem => ({ ...ownItem(), status: "approved", ownerUserId: "another-recipe-author", publishedAt: template.createdAt });
const createStore = () => configureStore({ reducer: { meal: mealReducer } });
let store: ReturnType<typeof createStore>, container: HTMLDivElement, root: Root, client: QueryClient;
const button = (text: string) => {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === text);
  if (!found) throw new Error(`Missing recipe action: ${text}`); return found;
};
const render = (node: ReactNode) => act(async () => root.render(<QueryClientProvider client={client}><Provider store={store}>{node}</Provider></QueryClientProvider>));
const ready = (text: string) => act(async () => vi.waitFor(() => expect(document.body.textContent).toContain(text)));
const field = async (label: string, value: string) => act(async () => {
  const text = [...document.body.querySelectorAll("label")].find((item) => item.textContent === label);
  const input = document.getElementById(text!.htmlFor) as HTMLInputElement | HTMLTextAreaElement;
  Object.getOwnPropertyDescriptor(input.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>((done) => { resolve = done; }); return { promise, resolve }; };
const openEditor = async (requiresSave = false) => {
  await render(<RecipePublicationDialog template={template} requiresSave={requiresSave} onClose={fixture.close} />);
  await ready(getCatalogRecipeCopy(fixture.language).steps);
};
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); fixture.language = "en"; setCachedRemoteStateOwner(OWNER);
  store = createStore(); client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.own.mockResolvedValue(null);
  fixture.list.mockImplementation(async (mode: string) => ({ viewerUserId: OWNER, items: [mode === "public" ? publicItem() : ownItem()], nextCursor: null }));
  fixture.mutate.mockImplementation(async (_owner: unknown, command: CatalogRecipeCommand) => ({ viewerUserId: OWNER, acknowledgedRequestId: command.requestId, item: ownItem() }));
  fixture.save.mockImplementation(async (_dispatch: unknown, _meal: unknown, saved: MealTemplate) => {
    store.dispatch(replaceMealState({ ...store.getState().meal, templates: [saved] }));
  });
});
afterEach(async () => { await act(async () => root.unmount()); client.clear(); container.remove(); vi.unstubAllGlobals(); setCachedRemoteStateOwner(null); });

describe("recipe publication UI is explicit, reviewed and canonical", () => {
  it.each(["uk", "pl", "en"] as const)("shows the publication form in %s without publishing on open", async (language) => {
    fixture.language = language; await openEditor();
    const copy = getCatalogRecipeCopy(language); expect(button(copy.submit).disabled).toBe(true);
    expect(document.body.textContent).toContain(copy.privateFirst); expect(fixture.mutate).not.toHaveBeenCalled(); expect(fixture.save).not.toHaveBeenCalled();
  });
  it("sends once, waits for confirmation and replaces the form only after the receipt", async () => {
    await openEditor(); const copy = getCatalogRecipeCopy(fixture.language); await field(copy.steps, "Cook the oats.");
    const pending = deferred<unknown>(); fixture.mutate.mockReturnValueOnce(pending.promise);
    const submit = button(copy.submit); await act(async () => { submit.click(); submit.click(); });
    expect(fixture.mutate).toHaveBeenCalledOnce(); expect(document.body.textContent).not.toContain(copy.done);
    const command = fixture.mutate.mock.calls[0]![1]; expect(command.content.items).toEqual(template.items);
    await act(async () => pending.resolve({ viewerUserId: OWNER, acknowledgedRequestId: command.requestId, item: ownItem() }));
    expect(document.body.textContent).toContain(copy.done); expect(document.body.textContent).toContain(copy.pending);
    expect(document.body.querySelector("textarea")).toBeNull(); expect(store.getState().meal.items).toEqual([]);
  });
  it("keeps failed input and reuses the explicit command identity on retry", async () => {
    await openEditor(); const copy = getCatalogRecipeCopy(fixture.language); await field(copy.steps, "Cook again.");
    fixture.mutate.mockRejectedValueOnce(new Error("Private database error")); await act(async () => button(copy.submit).click());
    expect(document.body.textContent).toContain(copy.error); expect(document.body.textContent).not.toContain("Private database error");
    const command = fixture.mutate.mock.calls[0]![1]; await act(async () => button(copy.submit).click());
    expect(fixture.mutate.mock.calls[1]![1]).toBe(command);
  });
  it("cannot publish after a session change during a required private save", async () => {
    await openEditor(true); const copy = getCatalogRecipeCopy(fixture.language); await field(copy.steps, "Cook.");
    const pending = deferred<void>(); fixture.save.mockReturnValueOnce(pending.promise);
    await act(async () => button(copy.submit).click()); setCachedRemoteStateOwner("other-recipe-reader");
    await act(async () => pending.resolve()); expect(fixture.mutate).not.toHaveBeenCalled();
  });
  it("saves another user's approved recipe only as a personal template, never as eaten food", async () => {
    await render(<CatalogRecipesPanel />); const copy = getCatalogRecipeCopy(fixture.language); await ready(copy.save);
    const save = button(copy.save); await act(async () => { save.click(); save.click(); });
    expect(fixture.save).toHaveBeenCalledOnce(); expect(store.getState().meal.items).toEqual([]);
    expect(fixture.save.mock.calls[0]![2].id).toContain(OWNER);
    expect(store.getState().meal.templates[0]?.items).toEqual(template.items); expect(document.body.textContent).toContain(copy.saved);
  });
  it("requires a rejection reason and locks review requests until confirmed", async () => {
    await render(<CatalogRecipesPanel moderation />); const copy = getCatalogRecipeCopy(fixture.language); await ready(copy.approve);
    expect(button(copy.reject).disabled).toBe(true); await field(copy.reason, "Please clarify the steps.");
    const pending = deferred<unknown>(); fixture.mutate.mockReturnValueOnce(pending.promise);
    const reject = button(copy.reject); await act(async () => { reject.click(); reject.click(); });
    expect(fixture.mutate).toHaveBeenCalledOnce(); expect(fixture.mutate.mock.calls[0]![1]).toMatchObject({ operation: "reject", expectedVersion: 1, reason: "Please clarify the steps." });
    await act(async () => pending.resolve({ item: { ...ownItem(), status: "rejected" } }));
  });
});
