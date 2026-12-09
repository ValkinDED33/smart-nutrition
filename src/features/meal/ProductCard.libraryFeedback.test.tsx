// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppLanguage } from "@shared/types/i18n";
import { recipes } from "@domain/meal/recipes";
import mealReducer, { replaceMealState } from "./mealSlice";
import { ProductCard } from "./ProductCard";

const fixture = vi.hoisted(() => ({ language: "en" as AppLanguage, save: vi.fn(), remove: vi.fn(), intake: vi.fn() }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("./mealCloudSync", () => ({ saveMealProductToCloud: fixture.save, removeSavedMealProductFromCloud: fixture.remove, addProductIntakeToCloud: fixture.intake }));
const product = recipes[0]!.ingredients[0]!.product;
const createStore = () => configureStore({ reducer: { meal: mealReducer } });
let store: ReturnType<typeof createStore>, root: Root, container: HTMLDivElement;
const render = async () => act(async () => root.render(<Provider store={store}><ProductCard product={product} mealType="breakfast" /></Provider>));
const toggle = () => {
  const element = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => /productCard\.(save|remove)/.test(node.textContent ?? ""));
  if (!element) throw new Error("Missing library action");
  return element;
};
const copy = {
  uk: { saved: "Збережено у вашій бібліотеці", removed: "Прибрано з вашої бібліотеки", failed: "Не вдалося оновити вашу бібліотеку." },
  pl: { saved: "Zapisano w Twojej bibliotece", removed: "Usunięto z Twojej biblioteki", failed: "Nie udało się zaktualizować biblioteki." },
  en: { saved: "Saved to your library", removed: "Removed from your library", failed: "Could not update your library." },
};
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); fixture.language = "en";
  store = createStore(); container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("library feedback describes the confirmed operation, not a later saved flag", () => {
  it.each(["uk", "pl", "en"] as const)("reports saving, not removal, after the canonical response changes the store (%s)", async (language) => {
    fixture.language = language;
    let resolve!: () => void;
    fixture.save.mockReturnValueOnce(new Promise<void>((done) => { resolve = done; }));
    await render(); await act(async () => toggle().click());
    expect(toggle().disabled).toBe(true);
    expect(container.textContent).not.toContain(copy[language].saved); expect(container.textContent).not.toContain(copy[language].removed);
    await act(async () => { store.dispatch(replaceMealState({ savedProducts: [product] })); resolve(); });
    expect(toggle().textContent).toContain("productCard.remove");
    expect(container.textContent).toContain(copy[language].saved); expect(container.textContent).not.toContain(copy[language].removed);
    await act(async () => store.dispatch(replaceMealState({ savedProducts: [] })));
    expect(container.textContent).toContain(copy[language].saved);
    expect(fixture.save).toHaveBeenCalledOnce(); expect(fixture.remove).not.toHaveBeenCalled(); expect(fixture.intake).not.toHaveBeenCalled();
  });
  it.each(["uk", "pl", "en"] as const)("still reports a confirmed removal correctly (%s)", async (language) => {
    fixture.language = language; store.dispatch(replaceMealState({ savedProducts: [product] }));
    let resolve!: () => void;
    fixture.remove.mockReturnValueOnce(new Promise<void>((done) => { resolve = done; }));
    await render(); await act(async () => toggle().click());
    expect(container.textContent).not.toContain(copy[language].removed);
    await act(async () => { store.dispatch(replaceMealState({ savedProducts: [] })); resolve(); });
    expect(toggle().textContent).toContain("productCard.save");
    expect(container.textContent).toContain(copy[language].removed); expect(container.textContent).not.toContain(copy[language].saved);
    expect(fixture.remove).toHaveBeenCalledOnce(); expect(fixture.save).not.toHaveBeenCalled(); expect(fixture.intake).not.toHaveBeenCalled();
  });
  it("does not claim success when the save request rejects", async () => {
    fixture.save.mockRejectedValueOnce(new Error("Synthetic cloud outage"));
    await render(); await act(async () => toggle().click());
    expect(container.textContent).toContain(copy.en.failed); expect(toggle().disabled).toBe(false);
    expect(container.textContent).not.toContain(copy.en.saved); expect(container.textContent).not.toContain(copy.en.removed);
    expect(store.getState().meal.savedProducts).toEqual([]);
  });
});
