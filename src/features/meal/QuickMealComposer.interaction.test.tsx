// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@domain/products/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import mealReducer, { normalizeMealState } from "./mealSlice";
import profileReducer from "@features/profile/profileSlice";
import { QuickMealComposer } from "./QuickMealComposer";

const fixture = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("./mealCloudSync", () => ({ addMealEntriesToCloud: fixture.save }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [], isError: false, isFetching: false }) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
const OWNER = "composer-owner";
const OTHER_OWNER = "composer-owner-b";
const FOOD = "QA Composer oats";
const SAVE = "composer.saveMeal";
const ADD_ROW = "composer.addRow";
const RETRY = "Retry save";
const SAVED = "Added to the current meal";
const QUANTITY = 'input[inputmode="decimal"]';
const COMBOBOX = 'input[role="combobox"]';
const product: Product = { id: "composer-oats", name: FOOD, source: "Manual", unit: "g", nutrients: createEmptyNutrients() };
const createStore = () => configureStore({ reducer: { meal: mealReducer, profile: profileReducer }, preloadedState: { meal: normalizeMealState({ savedProducts: [product] }) } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>;
const button = (label: string) => {
  const found = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent?.trim() === label);
  if (!found) throw new Error(`Missing composer action: ${label}`);
  return found;
};
const input = async (node: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, value);
  node.dispatchEvent(new Event("input", { bubbles: true }));
});
const click = (label: string) => act(async () => button(label).click());
const render = (mealType: "lunch" | "dinner" = "lunch") => act(async () => root.render(<Provider store={store}><QuickMealComposer mealType={mealType} /></Provider>));
const prepare = async () => {
  await render(); await input(container.querySelector<HTMLInputElement>(COMBOBOX)!, FOOD);
  const candidate = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent?.startsWith(FOOD));
  if (!candidate) throw new Error("Missing saved-product suggestion");
  await act(async () => candidate.click()); await input(container.querySelector<HTMLInputElement>(QUANTITY)!, "150");
};
const deferred = () => {
  let resolve!: () => void, reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); setCachedRemoteStateOwner(OWNER);
  store = createStore(); container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.save.mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); setCachedRemoteStateOwner(null); vi.unstubAllGlobals(); });

describe("composer saves only the submitted intent without discarding working rows", () => {
  it("does not lose newer quantities or rows on a late success", async () => {
    await prepare(); const pending = deferred(); fixture.save.mockReturnValueOnce(pending.promise); await click(SAVE);
    expect(container.textContent).not.toContain(SAVED);
    await input(container.querySelector<HTMLInputElement>(QUANTITY)!, "175"); await click(ADD_ROW);
    await act(async () => pending.resolve());
    expect([...container.querySelectorAll<HTMLInputElement>(QUANTITY)].map((node) => node.value)).toEqual(["175", ""]);
    expect(container.textContent).toContain(SAVED);
  });
  it("retains unfinished rows that were not submitted", async () => {
    await prepare(); await click(ADD_ROW);
    const second = [...container.querySelectorAll<HTMLInputElement>(COMBOBOX)].at(1)!;
    await input(second, "Still choosing"); await input([...container.querySelectorAll<HTMLInputElement>(QUANTITY)].at(1)!, "80");
    await click(SAVE);
    expect(fixture.save.mock.calls[0]![2]).toHaveLength(1);
    expect(container.querySelectorAll(QUANTITY)).toHaveLength(1);
    expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("80");
    expect(container.querySelector<HTMLInputElement>(COMBOBOX)!.value).toBe("Still choosing");
  });
  it("locks duplicate clicks synchronously", async () => {
    await prepare(); const pending = deferred(); fixture.save.mockReturnValue(pending.promise);
    const save = button(SAVE); await act(async () => { save.click(); save.click(); });
    expect(fixture.save).toHaveBeenCalledOnce(); await act(async () => pending.resolve());
  });
  it("retries the same entry identities and retains newer work", async () => {
    await prepare(); fixture.save.mockRejectedValueOnce(new Error("Private backend details")); await click(SAVE);
    const entries = fixture.save.mock.calls[0]![2];
    expect(container.textContent).not.toContain("Private backend details");
    await input(container.querySelector<HTMLInputElement>(QUANTITY)!, "175");
    const pending = deferred(); fixture.save.mockReturnValueOnce(pending.promise);
    const retry = button(RETRY); await act(async () => { retry.click(); retry.click(); });
    expect(fixture.save).toHaveBeenCalledTimes(2); expect(fixture.save.mock.calls[1]![2]).toBe(entries);
    await act(async () => pending.resolve()); expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("175");
  });
  it.each(["other-account", "same-account-relogin"])("blocks a prepared submission after %s", async (transition) => {
    await prepare(); setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === "other-account" ? OTHER_OWNER : OWNER);
    await click(SAVE); expect(fixture.save).not.toHaveBeenCalled();
  });
  it("cannot replay an old-account failure through retry", async () => {
    await prepare(); fixture.save.mockRejectedValueOnce(new Error("Unavailable")); await click(SAVE);
    setCachedRemoteStateOwner(OTHER_OWNER); await click(RETRY); expect(fixture.save).toHaveBeenCalledOnce();
  });
  it("clears submitted rows only after confirmed success", async () => {
    await prepare(); const pending = deferred(); fixture.save.mockReturnValueOnce(pending.promise); await click(SAVE);
    expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("150");
    await act(async () => pending.resolve()); expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("");
  });
  it("does not clear the new meal context when the previous meal finishes saving", async () => {
    await prepare(); const pending = deferred(); fixture.save.mockReturnValueOnce(pending.promise); await click(SAVE);
    await render("dinner"); await act(async () => pending.resolve());
    expect(fixture.save.mock.calls[0]![2][0].mealType).toBe("lunch");
    expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("150");
  });
  it("allows correcting a rejected portion without allocating a second identity for the same row", async () => {
    await prepare(); fixture.save.mockRejectedValueOnce(new Error("Rejected portion")); await click(SAVE);
    const original = fixture.save.mock.calls[0]![2][0];
    await input(container.querySelector<HTMLInputElement>(QUANTITY)!, "175");
    expect(button(SAVE).disabled).toBe(false); await click(SAVE);
    expect(fixture.save).toHaveBeenCalledTimes(2);
    expect(fixture.save.mock.calls[1]![2][0]).toMatchObject({ id: original.id, eatenAt: original.eatenAt, quantity: 175 });
    expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("");
  });
  it("reuses the frozen entries when the primary save retries unchanged work", async () => {
    await prepare(); fixture.save.mockRejectedValueOnce(new Error("Unknown result")); await click(SAVE);
    const original = fixture.save.mock.calls[0]![2]; await click(SAVE);
    expect(fixture.save.mock.calls[1]![2]).toBe(original);
  });
  it.each(["success", "failure"])("ignores a late %s after the originating session changed", async (outcome) => {
    await prepare(); const pending = deferred(); fixture.save.mockReturnValueOnce(pending.promise); await click(SAVE);
    setCachedRemoteStateOwner(OTHER_OWNER); await render();
    await act(async () => outcome === "success" ? pending.resolve() : pending.reject(new Error("Old-session failure")));
    expect(container.textContent).toBe(""); expect(fixture.save).toHaveBeenCalledOnce();
  });
  it("does not clear a replacement view when an unmounted submission resolves", async () => {
    await prepare(); const pending = deferred(); fixture.save.mockReturnValueOnce(pending.promise); await click(SAVE);
    await act(async () => root.render(<div />)); await prepare();
    await input(container.querySelector<HTMLInputElement>(QUANTITY)!, "175");
    await act(async () => pending.resolve());
    expect(container.querySelector<HTMLInputElement>(QUANTITY)!.value).toBe("175"); expect(container.textContent).not.toContain(SAVED);
  });
});
