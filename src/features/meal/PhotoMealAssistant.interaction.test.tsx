// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MealEntry } from "@domain/meal/types";
import type { PhotoMealAnalysis } from "@shared/types/photo";
import mealReducer, { createInitialMealState } from "./mealSlice";
import { PhotoMealAssistant } from "./PhotoMealAssistant";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";

const SAVE_LABEL = "Confirm and add";
const REMOVE_LABEL = "Remove photo";
const SAVED_NOTICE = "Draft was added to the diary.";
const RECOGNIZING_NOTICE = "Analyzing photo...";
const FIRST_DISH = "Rice dish";
const SECOND_DISH = "Salad dish";
const REVIEW_SELECTOR = "[data-photo-review-status]";
const FILE_INPUT_SELECTOR = 'input[type="file"]';
const SECOND_FILE = "second.png";
const PHOTO_OWNER = "photo-meal-owner";
const OTHER_PHOTO_OWNER = "photo-other";
const ACCOUNT_SWITCH = "other-account";
const OWNER_TRANSITIONS = [ACCOUNT_SWITCH, "same-account-relogin"];
const PARTIAL_NOTICE = "Some ingredients were not found in the online catalog, so your reviewed values were saved.";
const fixture = vi.hoisted(() => ({ analyze: vi.fn(), compress: vi.fn(), lookup: vi.fn(), save: vi.fn() }));
vi.mock("browser-image-compression", () => ({ default: fixture.compress }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
vi.mock("@shared/api/products", () => ({ searchProducts: fixture.lookup }));
vi.mock("@shared/api/auth", () => ({
  analyzeMealPhoto: fixture.analyze, createRemoteMealEntries: fixture.save,
  createRemoteProductIntake: vi.fn(), createRemoteMealTemplate: vi.fn(),
  deleteRemoteMealEntry: vi.fn(), deleteRemoteMealProduct: vi.fn(), deleteRemoteMealTemplate: vi.fn(),
  saveRemoteMealProduct: vi.fn(), syncRemoteMealState: vi.fn(),
}));
vi.mock("../companion/companionCloudSync", () => ({ hydrateCanonicalCompanion: vi.fn() }));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const analysis = (dishName = FIRST_DISH): PhotoMealAnalysis => ({
  dishName, summary: "Review the ingredients", confidence: 0.9, estimatedPortions: 1,
  cautions: [], manualReviewRequired: false,
  items: [{ name: "Rice", quantityGrams: 100, confidence: 0.9, reason: "Visible food",
    estimatedNutritionPer100g: { calories: 130, protein: 3, fat: 1, carbs: 28 } }],
});
const createStore = () => configureStore({ reducer: { meal: mealReducer } });
let store: ReturnType<typeof createStore>, container: HTMLDivElement, root: Root;
beforeEach(() => {
  setCachedRemoteStateOwner(PHOTO_OWNER);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.compress.mockImplementation(async (file: File) => file);
  fixture.lookup.mockResolvedValue([]);
  store = createStore(); container = document.createElement("div"); document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals();
  setCachedRemoteStateOwner(null);
});
const render = async () => act(async () => root.render(<Provider store={store}><PhotoMealAssistant mealType="dinner" /></Provider>));
const button = (label: string) => {
  const element = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent === label);
  if (!element) throw new Error(`Missing action: ${label}`);
  return element;
};
const chooseFile = async (name: string) => act(async () => {
  const input = container.querySelector<HTMLInputElement>(FILE_INPUT_SELECTOR)!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File([name], name, { type: "image/png" })] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
const upload = async (name = "first.png", expectedCalls = 1) => {
  await chooseFile(name);
  await act(async () => vi.waitFor(() => expect(fixture.analyze).toHaveBeenCalledTimes(expectedCalls)));
};
const click = async (label: string) => act(async () => button(label).click());

describe("photo entry uses only the current photo and backend-confirmed diary", () => {
  it.each(OWNER_TRANSITIONS)("does not start an old photo analysis after compression during %s", async (transition) => {
    const pending = deferred<File>(); fixture.compress.mockReturnValueOnce(pending.promise);
    await render(); await chooseFile("first.png");
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === ACCOUNT_SWITCH ? OTHER_PHOTO_OWNER : PHOTO_OWNER);
    await act(async () => pending.resolve(new File(["first"], "first.png", { type: "image/png" })));
    expect(fixture.analyze).not.toHaveBeenCalled(); expect(fixture.save).not.toHaveBeenCalled();
  });
  it.each(OWNER_TRANSITIONS)("does not save a prepared draft or pending catalog lookup after %s", async (transition) => {
    fixture.analyze.mockResolvedValue(analysis()); const pending = deferred<[]>(); fixture.lookup.mockReturnValueOnce(pending.promise);
    await render(); await upload(); await click(SAVE_LABEL);
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === ACCOUNT_SWITCH ? OTHER_PHOTO_OWNER : PHOTO_OWNER);
    await act(async () => pending.resolve([]));
    expect(fixture.save).not.toHaveBeenCalled(); expect(store.getState().meal.items).toEqual([]);
  });
  it("refuses an already displayed old-account draft before starting catalog lookup", async () => {
    fixture.analyze.mockResolvedValue(analysis()); await render(); await upload();
    setCachedRemoteStateOwner(OTHER_PHOTO_OWNER); await click(SAVE_LABEL);
    expect(fixture.lookup).not.toHaveBeenCalled(); expect(fixture.save).not.toHaveBeenCalled();
  });
  it("aborts the prior analysis on replace, remove and unmount", async () => {
    fixture.analyze.mockReturnValue(new Promise(() => {}));
    await render(); await upload();
    const firstScope = fixture.analyze.mock.calls[0]![3] as { signal: AbortSignal };
    await upload(SECOND_FILE, 2); expect(firstScope.signal.aborted).toBe(true);
    const secondScope = fixture.analyze.mock.calls[1]![3] as { signal: AbortSignal };
    await click(REMOVE_LABEL); expect(secondScope.signal.aborted).toBe(true);
    await upload("third.png", 3);
    const thirdScope = fixture.analyze.mock.calls[2]![3] as { signal: AbortSignal };
    await act(async () => root.render(null)); expect(thirdScope.signal.aborted).toBe(true);
  });
  it.each(["success", "failure"])("does not restore a removed photo after a late analysis %s", async (outcome) => {
    const pending = deferred<PhotoMealAnalysis>(); fixture.analyze.mockReturnValue(pending.promise);
    await render(); await upload(); await click(REMOVE_LABEL);
    await act(async () => {
      if (outcome === "success") pending.resolve(analysis());
      else pending.reject(new Error("Old photo unavailable"));
    });
    expect(container.querySelector(REVIEW_SELECTOR)).toBeNull();
    expect(container.textContent).not.toContain(FIRST_DISH);
    expect(container.textContent).not.toContain(RECOGNIZING_NOTICE);
    expect(fixture.save).not.toHaveBeenCalled();
  });
  it.each(["success", "failure"])("ignores a replaced photo's late %s without overwriting the new analysis", async (outcome) => {
    const first = deferred<PhotoMealAnalysis>(), second = deferred<PhotoMealAnalysis>();
    fixture.analyze.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await render(); await upload(); await upload(SECOND_FILE, 2);
    await act(async () => second.resolve(analysis(SECOND_DISH)));
    await act(async () => {
      if (outcome === "success") first.resolve(analysis());
      else first.reject(new Error("Replaced photo unavailable"));
    });
    expect(container.textContent).toContain(SECOND_DISH);
    expect(container.textContent).not.toContain(FIRST_DISH);
    expect(container.textContent).not.toContain("Could not prepare suggestions");
  });
  it("keeps the current loading status when an older analysis settles first", async () => {
    const first = deferred<PhotoMealAnalysis>(), second = deferred<PhotoMealAnalysis>();
    fixture.analyze.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await render(); await upload(); await upload(SECOND_FILE, 2);
    await act(async () => first.resolve(analysis()));
    expect(container.textContent).toContain(RECOGNIZING_NOTICE);
    expect(container.querySelector(REVIEW_SELECTOR)).toBeNull();
    await act(async () => second.resolve(analysis(SECOND_DISH)));
    expect(container.textContent).toContain(SECOND_DISH);
    expect(container.textContent).not.toContain(RECOGNIZING_NOTICE);
  });
  it("does not start an old analysis when compression finishes after a newer photo", async () => {
    const first = deferred<File>(); fixture.compress.mockReturnValueOnce(first.promise);
    fixture.analyze.mockResolvedValue(analysis(SECOND_DISH));
    await render(); await chooseFile("first.png"); await upload(SECOND_FILE);
    await act(async () => first.resolve(new File(["first"], "first.png", { type: "image/png" })));
    await act(async () => vi.waitFor(() => expect(container.textContent).toContain(SECOND_DISH)));
    expect(fixture.analyze).toHaveBeenCalledOnce();
  });
  it("does not save a removed draft when its product lookup finishes", async () => {
    fixture.analyze.mockResolvedValue(analysis());
    const lookup = deferred<[]>(); fixture.lookup.mockReturnValue(lookup.promise);
    await render(); await upload(); await click(SAVE_LABEL);
    expect(fixture.lookup).toHaveBeenCalledOnce();
    await click(REMOVE_LABEL);
    await act(async () => lookup.resolve([]));
    expect(fixture.save).not.toHaveBeenCalled();
    expect(store.getState().meal.items).toEqual([]);
    expect(container.querySelector(REVIEW_SELECTOR)).toBeNull();
  });
  it("ignores a pending product lookup after leaving the photo tool", async () => {
    fixture.analyze.mockResolvedValue(analysis());
    const lookup = deferred<[]>(); fixture.lookup.mockReturnValue(lookup.promise);
    await render(); await upload(); await click(SAVE_LABEL);
    await act(async () => root.render(null));
    await act(async () => lookup.resolve([]));
    expect(fixture.save).not.toHaveBeenCalled();
  });
  it("does not send duplicate lookups or writes from two immediate confirmations", async () => {
    fixture.analyze.mockResolvedValue(analysis());
    const lookup = deferred<[]>(); fixture.lookup.mockReturnValue(lookup.promise);
    fixture.save.mockImplementation(async (entries: MealEntry[]) => ({ ok: true, meal: { ...createInitialMealState(), items: entries } }));
    await render(); await upload();
    await act(async () => { button(SAVE_LABEL).click(); button(SAVE_LABEL).click(); });
    expect(fixture.lookup).toHaveBeenCalledOnce();
    await act(async () => lookup.resolve([]));
    expect(fixture.save).toHaveBeenCalledOnce();
    expect(store.getState().meal.items).toHaveLength(1);
  });
  it("keeps replacement locked during a write and shows saved product details only after confirmation", async () => {
    fixture.analyze.mockResolvedValue(analysis());
    const confirmation = deferred<{ ok: boolean; meal: ReturnType<typeof createInitialMealState> }>();
    fixture.save.mockReturnValue(confirmation.promise);
    await render(); await upload(); await click(SAVE_LABEL);
    expect(button(REMOVE_LABEL).disabled).toBe(true);
    expect(container.querySelector<HTMLInputElement>(FILE_INPUT_SELECTOR)?.disabled).toBe(true);
    expect(container.textContent).not.toContain(PARTIAL_NOTICE);
    expect(container.textContent).not.toContain(SAVED_NOTICE);
    const entries = fixture.save.mock.calls[0]![0] as MealEntry[];
    await act(async () => confirmation.resolve({ ok: true, meal: { ...createInitialMealState(), items: entries } }));
    expect(button(REMOVE_LABEL).disabled).toBe(false);
    expect(container.querySelector<HTMLInputElement>(FILE_INPUT_SELECTOR)?.disabled).toBe(false);
    expect(container.textContent).toContain(PARTIAL_NOTICE);
    expect(container.textContent).toContain(SAVED_NOTICE);
  });
  it("keeps a failed save recoverable and retries the same reviewed entries without claiming early success", async () => {
    fixture.analyze.mockResolvedValue(analysis());
    fixture.save.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE", meta: null });
    await render(); await upload(); await click(SAVE_LABEL);
    expect(container.textContent).toContain("Could not add this draft to your diary.");
    expect(container.textContent).not.toContain(SAVED_NOTICE);
    expect(container.textContent).not.toContain(PARTIAL_NOTICE);
    expect(store.getState().meal.items).toEqual([]);
    const entries = fixture.save.mock.calls[0]![0] as MealEntry[];
    expect(entries).toMatchObject([{ mealType: "dinner", quantity: 100, product: { name: "Rice" } }]);
    const confirmation = deferred<{ ok: boolean; meal: ReturnType<typeof createInitialMealState>; meta: null }>();
    fixture.save.mockReturnValueOnce(confirmation.promise);
    await click("Try again");
    expect(container.textContent).not.toContain(SAVED_NOTICE);
    const canonical = { ...createInitialMealState(), items: entries };
    await act(async () => confirmation.resolve({ ok: true, meal: canonical, meta: null }));
    expect(fixture.save).toHaveBeenLastCalledWith(entries, expect.objectContaining({ expectedUserId: PHOTO_OWNER }));
    expect(store.getState().meal.items).toHaveLength(1);
    expect(container.textContent).toContain(SAVED_NOTICE);
  });
});
