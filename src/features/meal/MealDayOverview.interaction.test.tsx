// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MealEntry } from "@domain/meal/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import mealReducer, { replaceMealState } from "./mealSlice";
import { MealDayOverview } from "./MealDayOverview";

const fixture = vi.hoisted(() => ({ edit: vi.fn(), remove: vi.fn(), add: vi.fn() }));
vi.mock("./mealCloudSync", () => ({ updateMealEntryInCloud: fixture.edit, removeMealEntryFromCloud: fixture.remove, addMealEntriesToCloud: fixture.add }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
const OWNER = "overview-owner";
const FIRST_NAME = "First food";
const SECOND_NAME = "Second food";
const SAVE = "Save";
const EDIT = "Edit";
const DELETE = "Delete";
const OTHER_ACCOUNT = "other-account";
const entry = (id = "first", name = FIRST_NAME, quantity = 100): MealEntry => ({ id,
  product: { id, name, unit: "g", source: "Manual", nutrients: createEmptyNutrients() },
  quantity, mealType: "lunch", eatenAt: new Date().toISOString(), origin: "manual" });
const createStore = () => configureStore({ reducer: { meal: mealReducer, auth: (state = { user: { id: OWNER, name: "QA" } }) => state } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>;
beforeEach(() => {
  vi.resetAllMocks(); setCachedRemoteStateOwner(OWNER); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store = createStore(); store.dispatch(replaceMealState({ items: [entry(), entry("second", SECOND_NAME, 300)] }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); setCachedRemoteStateOwner(null); });
const render = () => act(async () => root.render(<Provider store={store}><MealDayOverview /></Provider>));
const buttons = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].filter((item) => item.textContent === text);
const click = (text: string, last = false) => act(async () => {
  const found = last ? buttons(text).at(-1) : buttons(text)[0];
  if (!found) throw new Error(`Missing overview action: ${text}`);
  found.click();
});
const deferred = () => {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

describe("quick diary editor keeps draft ownership and view continuity", () => {
  it.each([OTHER_ACCOUNT, "same-account-relogin"])("does not submit an old open draft after %s", async (transition) => {
    await render(); await click(EDIT);
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === OTHER_ACCOUNT ? "overview-other" : OWNER);
    await click(SAVE); expect(fixture.edit).not.toHaveBeenCalled();
    await click(DELETE); expect(fixture.remove).not.toHaveBeenCalled();
    expect(store.getState().meal.items).toHaveLength(2);
  });

  it.each([SAVE, DELETE])("does not close a newer editor when the previous %s finishes", async (action) => {
    const pending = deferred(); fixture.edit.mockReturnValue(pending.promise); fixture.remove.mockReturnValue(pending.promise);
    await render(); await click(EDIT);
    if (action === SAVE) await click(SAVE); else await click(DELETE, true);
    expect(action === SAVE ? fixture.edit : fixture.remove).toHaveBeenCalledOnce();
    await click(EDIT, true);
    expect(container.textContent).toContain(`Edit entry: ${SECOND_NAME}`);
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("300");
    await act(async () => pending.resolve(undefined));
    expect(container.textContent).toContain(`Edit entry: ${SECOND_NAME}`);
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("300");
  });

  it("keeps edited grams after a failed save and retries the original entry", async () => {
    fixture.edit.mockRejectedValueOnce(new Error("Synthetic refusal")); await render(); await click(EDIT);
    const field = container.querySelector<HTMLInputElement>("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "175");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(SAVE);
    expect(container.textContent).toContain("Could not update the entry.");
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("175");
    expect(fixture.edit.mock.calls[0]![2]).toMatchObject({ id: "first", quantity: 175 });
    expect(fixture.edit.mock.calls[0]![3]).toMatchObject({ id: "first", quantity: 100 });
    fixture.edit.mockResolvedValueOnce(undefined); await click("Try again");
    expect(fixture.edit).toHaveBeenCalledTimes(2);
    expect(fixture.edit.mock.calls[1]![2]).toEqual(fixture.edit.mock.calls[0]![2]);
    expect(container.textContent).toContain("Entry updated and confirmed in the cloud.");
  });
});
