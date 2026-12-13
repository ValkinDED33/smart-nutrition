// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider, useSelector } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mealReducer, { replaceMealState } from "../mealSlice";
import profileReducer from "@features/profile/profileSlice";
import type { MealEntry } from "@domain/meal/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { clearCachedRemoteState, setCachedRemoteStateOwner, writeCachedRemoteMeta } from "@shared/lib/remoteStateCache";
import { useMealEntryEditor } from "./useMealEntryEditor";
import { MealEntryEditorPanel } from "../MealEntryEditorPanel";
import { MealEntryDraftList } from "../MealEntryDraftList";

const fixture = vi.hoisted(() => ({ write: vi.fn(), remove: vi.fn(), search: vi.fn(), draft: vi.fn() }));
vi.mock("@shared/api/authRemote", async (original) => ({ ...await original<typeof import("@shared/api/authRemote")>(), mutateRemoteMealEntry: fixture.draft }));
vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(),
  syncRemoteMealState: fixture.write, deleteRemoteMealEntry: fixture.remove }));
vi.mock("@shared/api/products", () => ({ searchProducts: fixture.search }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));

const OWNER = "editor-owner";
const FAILURE = "Save failed";
const CHANGED = "Entry changed; draft retained";
const entry: MealEntry = { id: "editor-entry", quantity: 100, mealType: "breakfast", origin: "manual",
  eatenAt: "2026-12-12T10:00:00Z", product: { id: "editor-product", name: "QA oats", source: "Manual", unit: "g", nutrients: createEmptyNutrients() } };
const createStore = () => configureStore({ reducer: { meal: mealReducer, profile: profileReducer } });
type Store = ReturnType<typeof createStore>;
type Controller = ReturnType<typeof useMealEntryEditor>;
let store: Store, root: Root, container: HTMLDivElement, current: Controller | null;
const api = () => { if (!current) throw new Error("Missing editor"); return current; };
const Harness = () => {
  const selected = useSelector((state: ReturnType<Store["getState"]>) => state.meal.items.find((item) => item.id === entry.id)) ?? entry;
  const editor = useMealEntryEditor(selected, { saveFailed: FAILURE, entryChanged: CHANGED });
  useEffect(() => { current = editor; }, [editor]);
  return <output>{editor.saveError}</output>;
};
const deferred = () => {
  let resolve!: (value: unknown) => void, reject!: (error: Error) => void;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const button = (label: string) => {
  const result = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label);
  if (!result) throw new Error(`Missing editor button: ${label}`);
  return result;
};
beforeEach(async () => {
  vi.resetAllMocks(); clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store = createStore(); store.dispatch(replaceMealState({ items: [entry] })); current = null;
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(<Provider store={store}><Harness /></Provider>));
  await act(async () => api().openEditor());
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals();
  setCachedRemoteStateOwner(null); clearCachedRemoteState();
});

describe("meal editor draft and command lifecycle", () => {
  const VERSION = "2026-12-13T10:00:00.000Z";
  const confirmedDraft = () => ({ product: entry.product, quantityInput: "", mealType: "dinner" as const, searchQuery: "QA",
    entryId: entry.id, ownerUserId: OWNER, requestId: "confirmed-save", revision: VERSION, updatedAt: VERSION, originalFingerprint: "a".repeat(64) });
  const draftResult = (drafts = [confirmedDraft()], quantity = entry.quantity) => ({ ok: true,
    meal: { ...store.getState().meal, items: [{ ...entry, quantity }], entryDrafts: drafts }, meta: { updatedAt: VERSION, mealUpdatedAt: VERSION } });
  it("saves empty grams explicitly, keeps food unchanged and restores confirmed fields after remount", async () => {
    fixture.search.mockResolvedValue([]);
    writeCachedRemoteMeta({ updatedAt: VERSION });
    await act(async () => { api().setQuantity(""); api().setMealType("dinner"); api().setSearchQuery("QA"); });
    fixture.draft.mockResolvedValueOnce(draftResult());
    await act(async () => api().saveDraft());
    expect(api()).toMatchObject({ open: true, draftConfirmed: true, quantity: "" });
    expect(store.getState().meal.items[0]?.quantity).toBe(100);
    const [operation, entryId, body, baseVersion] = fixture.draft.mock.calls[0]!;
    expect(operation).toBe("save"); expect(entryId).toBe(entry.id); expect(baseVersion).toBe(VERSION);
    expect(body).toMatchObject({ expectedRevision: null, input: { quantityInput: "", mealType: "dinner", searchQuery: "QA" } });
    await act(async () => { root.unmount(); }); root = createRoot(container);
    await act(async () => root.render(<Provider store={store}><Harness /></Provider>));
    await act(async () => api().openEditor());
    expect(api()).toMatchObject({ quantity: "", mealType: "dinner", searchQuery: "QA", open: true });
    await act(async () => api().setQuantity(42));
    expect(api().draftConfirmed).toBe(false);
  });
  it("retains failed draft input and request identity/version for deliberate retry, locking duplicate clicks", async () => {
    writeCachedRemoteMeta({ updatedAt: VERSION });
    const pending = deferred(); fixture.draft.mockReturnValueOnce(pending.promise);
    let first!: Promise<void>, duplicate!: Promise<void>;
    await act(async () => { api().setQuantity(""); });
    await act(async () => { first = api().saveDraft(); duplicate = api().saveDraft(); });
    expect(fixture.draft).toHaveBeenCalledOnce();
    await act(async () => { pending.resolve({ ok: false, code: "REMOTE_UNAVAILABLE" }); await first; await duplicate; });
    expect(api()).toMatchObject({ quantity: "", open: true, saveError: FAILURE, draftConfirmed: false });
    const initialBody = fixture.draft.mock.calls[0]![2];
    writeCachedRemoteMeta({ updatedAt: "2026-12-13T11:00:00.000Z" });
    fixture.draft.mockResolvedValueOnce({ ...draftResult(), meta: { updatedAt: "2026-12-13T12:00:00.000Z", mealUpdatedAt: VERSION } });
    await act(async () => api().saveDraft());
    expect(fixture.draft.mock.calls[1]![2]).toEqual(initialBody);
    expect(fixture.draft.mock.calls[1]![3]).toBe(VERSION);
  });
  it("keeps a saved draft through failed discard and finishes it only through the atomic command", async () => {
    fixture.search.mockResolvedValue([]);
    await act(async () => store.dispatch(replaceMealState({ items: [entry], entryDrafts: [confirmedDraft()] })));
    await act(async () => api().openEditor());
    fixture.draft.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await act(async () => api().discardDraft());
    expect(store.getState().meal.entryDrafts).toHaveLength(1);
    expect(api()).toMatchObject({ quantity: "", open: true, saveError: FAILURE });
    await act(async () => api().setQuantity(175));
    fixture.draft.mockResolvedValueOnce(draftResult([], 175));
    await act(async () => api().saveEditor());
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.draft.mock.calls[1]![0]).toBe("apply");
    expect(fixture.draft.mock.calls[1]![1]).toBe(entry.id);
    expect(fixture.draft.mock.calls[1]![2]).toMatchObject({ expectedRevision: VERSION, originalFingerprint: "a".repeat(64) });
    expect(store.getState().meal.items).toHaveLength(1);
    expect(store.getState().meal.items[0]?.quantity).toBe(175);
    expect(store.getState().meal.entryDrafts).toEqual([]);
    expect(api().open).toBe(false);
  });
  it("can save, discard and save again using the canonical entry returned by discard", async () => {
    fixture.search.mockResolvedValue([]);
    const original = { ...entry, draftFingerprint: "b".repeat(64) };
    await act(async () => store.dispatch(replaceMealState({ items: [original] })));
    await act(async () => api().openEditor());
    fixture.draft.mockResolvedValueOnce({ ...draftResult([{ ...confirmedDraft(), originalFingerprint: original.draftFingerprint }]),
      meal: { ...store.getState().meal, entryDrafts: [{ ...confirmedDraft(), originalFingerprint: original.draftFingerprint }] } });
    await act(async () => api().saveDraft());
    const canonical = { ...original, quantity: 125, draftFingerprint: "c".repeat(64) };
    fixture.draft.mockResolvedValueOnce({ ...draftResult([]), meal: { ...store.getState().meal, items: [canonical], entryDrafts: [] } });
    await act(async () => api().discardDraft());
    expect(api()).toMatchObject({ open: true, quantity: 125, mealType: canonical.mealType, saveError: null });
    expect(store.getState().meal.entryDrafts).toEqual([]);
    await act(async () => api().setQuantity(175));
    fixture.draft.mockResolvedValueOnce({ ...draftResult([{ ...confirmedDraft(), quantityInput: "175", originalFingerprint: canonical.draftFingerprint }]),
      meal: { ...store.getState().meal, entryDrafts: [{ ...confirmedDraft(), quantityInput: "175", originalFingerprint: canonical.draftFingerprint }] } });
    await act(async () => api().saveDraft());
    expect(fixture.draft.mock.calls[2]![2]).toMatchObject({ expectedRevision: null, originalFingerprint: canonical.draftFingerprint, input: { quantityInput: "175" } });
    expect(fixture.draft.mock.calls[2]![2]).not.toHaveProperty("originalEntry");
    expect(api().draftConfirmed).toBe(true);
    expect(store.getState().meal.items[0]?.quantity).toBe(125);
  });
  it.each([true, false])("can discard without validating unfinished product inputs (editor open: %s)", async (open) => {
    fixture.search.mockResolvedValue([]);
    await act(async () => store.dispatch(replaceMealState({ items: [entry], entryDrafts: [confirmedDraft()] })));
    await act(async () => api().openEditor());
    await act(async () => api().setSelectedProduct({ ...entry.product, nutrients: { ...entry.product.nutrients, calories: Number.NaN } }));
    if (!open) await act(async () => api().closeEditor());
    fixture.draft.mockResolvedValueOnce(draftResult([]));
    await act(async () => api().discardDraft());
    expect(fixture.draft).toHaveBeenCalledOnce();
    expect(fixture.draft.mock.calls[0]![0]).toBe("discard");
    expect(fixture.draft.mock.calls[0]![2]).toEqual({ expectedRevision: VERSION, requestId: expect.any(String) });
    expect(store.getState().meal.entryDrafts).toEqual([]);
    expect(api().saveError).toBeNull();
  });
  it("does not rebase newer working inputs onto a different entry when discard finishes late", async () => {
    fixture.search.mockResolvedValue([]);
    const original = { ...entry, draftFingerprint: "b".repeat(64) };
    await act(async () => store.dispatch(replaceMealState({ items: [original], entryDrafts: [{ ...confirmedDraft(), originalFingerprint: original.draftFingerprint }] })));
    await act(async () => api().openEditor());
    const pending = deferred(); fixture.draft.mockReturnValueOnce(pending.promise);
    let discarding!: Promise<void>;
    await act(async () => { discarding = api().discardDraft(); });
    await act(async () => api().setQuantity(175));
    const canonical = { ...original, quantity: 125, draftFingerprint: "c".repeat(64) };
    await act(async () => { pending.resolve({ ...draftResult([]), meal: { ...store.getState().meal, items: [canonical], entryDrafts: [] } }); await discarding; });
    expect(api()).toMatchObject({ open: true, quantity: 175, draftConfirmed: false });
    fixture.draft.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await act(async () => api().saveDraft());
    expect(fixture.draft.mock.calls[1]![2]).toMatchObject({ expectedRevision: null, originalFingerprint: original.draftFingerprint, input: { quantityInput: "175" } });
    expect(store.getState().meal.items[0]?.quantity).toBe(125);
  });
  it("exposes orphan drafts without recreating food, and keeps them visible on discard failure", async () => {
    await act(async () => store.dispatch(replaceMealState({ items: [], entryDrafts: [confirmedDraft()] })));
    await act(async () => root.render(<Provider store={store}><MealEntryDraftList /></Provider>));
    const summary = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes("Entry drafts"));
    if (!summary) throw new Error("Missing draft entrypoint");
    await act(async () => summary.click());
    expect(container.textContent).toContain("The original entry was deleted");
    expect(container.textContent).not.toContain("Continue draft");
    fixture.draft.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await act(async () => button("Discard draft").click());
    expect(store.getState().meal.items).toEqual([]);
    expect(store.getState().meal.entryDrafts).toHaveLength(1);
    expect(container.textContent).toContain("could not be confirmed");
  });
  it("keeps newer working inputs when an earlier draft save finishes, but uses its confirmed revision next", async () => {
    writeCachedRemoteMeta({ updatedAt: VERSION });
    const pending = deferred(); fixture.draft.mockReturnValueOnce(pending.promise);
    let saving!: Promise<void>;
    await act(async () => { api().setQuantity(""); });
    await act(async () => { saving = api().saveDraft(); });
    await act(async () => { api().setQuantity(175); });
    await act(async () => { pending.resolve(draftResult()); await saving; });
    expect(api()).toMatchObject({ open: true, quantity: 175, draftConfirmed: false });
    fixture.draft.mockResolvedValueOnce(draftResult([{ ...confirmedDraft(), quantityInput: "175" }]));
    await act(async () => api().saveDraft());
    expect(fixture.draft.mock.calls[1]![2]).toMatchObject({ expectedRevision: VERSION, input: { quantityInput: "175" } });
  });
  it("explains the ten-draft limit without evicting work or blocking the ordinary food edit", async () => {
    const drafts = Array.from({ length: 10 }, (_, index) => ({ ...confirmedDraft(), entryId: `other-${index}` }));
    await act(async () => store.dispatch(replaceMealState({ items: [entry], entryDrafts: drafts })));
    await act(async () => root.render(<Provider store={store}><MealEntryEditorPanel entry={entry} /></Provider>));
    await act(async () => button("Edit").click());
    expect(container.textContent).toContain("You already have 10 saved drafts");
    expect(button("Save draft").disabled).toBe(true);
    expect(button("Save").disabled).toBe(false);
    expect(store.getState().meal.entryDrafts).toHaveLength(10);
  });
  it.each(["g", "ml", "piece"] as const)("shows replacement nutrition per 100 %s without changing portion calories", async (unit) => {
    const displayed = { ...entry, quantity: 125, product: { ...entry.product, unit, nutrients: { ...entry.product.nutrients, calories: 100 } } };
    await act(async () => root.render(<Provider store={store}><MealEntryEditorPanel entry={displayed} /></Provider>));
    await act(async () => button("Edit").click());
    expect(container.textContent).toContain(`100 common.kcal / 100 ${unit}`);
    expect(container.textContent).not.toContain(`100 common.kcal / ${unit}`);
    expect(container.textContent).toContain(`125 ${unit} - 125 common.kcal`);
  });
  it("retains grams, meal type and product while another diary entry changes", async () => {
    const replacement = { ...entry.product, id: "replacement-product", name: "QA rice" };
    await act(async () => { api().setQuantity(175); api().setMealType("dinner"); api().setSelectedProduct(replacement); });
    await act(async () => store.dispatch(replaceMealState({ items: [entry, { ...entry, id: "unrelated-entry" }] })));
    expect(api()).toMatchObject({ open: true, quantity: 175, mealType: "dinner", selectedProduct: replacement });
    fixture.write.mockImplementationOnce(async (meal) => ({ ok: true, meal }));
    await act(async () => api().saveEditor());
    expect(store.getState().meal.items).toMatchObject([
      { id: entry.id, quantity: 175, mealType: "dinner", product: replacement }, { id: "unrelated-entry" },
    ]);
    expect(api().open).toBe(false);
  });

  it.each(["updated", "deleted"])("keeps the draft and refuses to overwrite an entry %s elsewhere", async (change) => {
    await act(async () => { api().setQuantity(175); api().setMealType("dinner"); });
    await act(async () => store.dispatch(replaceMealState({ items: change === "deleted" ? [] : [{ ...entry, quantity: 250 }] })));
    await act(async () => api().saveEditor());
    expect(fixture.write).not.toHaveBeenCalled();
    expect(api()).toMatchObject({ open: true, quantity: 175, mealType: "dinner", saveError: CHANGED, saving: false });
  });

  it("preserves editable input on failure and retries only after a deliberate save", async () => {
    await act(async () => api().setQuantity(175));
    fixture.write.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await act(async () => api().saveEditor());
    expect(api()).toMatchObject({ open: true, quantity: 175, saveError: FAILURE, saving: false });
    expect(store.getState().meal.items[0]?.quantity).toBe(100);
    fixture.write.mockImplementationOnce(async (meal) => ({ ok: true, meal }));
    await act(async () => api().saveEditor());
    expect(fixture.write).toHaveBeenCalledTimes(2);
    expect(api()).toMatchObject({ open: false, saveError: null });
    expect(store.getState().meal.items[0]?.quantity).toBe(175);
  });

  it("locks immediate duplicate saves and delete while one write is pending", async () => {
    const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    let first!: Promise<void>, second!: Promise<void>;
    await act(async () => { first = api().saveEditor(); second = api().saveEditor(); void api().removeEntry(); });
    expect(fixture.write).toHaveBeenCalledOnce(); expect(fixture.remove).not.toHaveBeenCalled();
    expect(api().saving).toBe(true);
    await act(async () => pending.resolve({ ok: true, meal: store.getState().meal }));
    await first; await second;
    expect(api().saving).toBe(false);
  });

  it.each(["other-account", "same-account-relogin"])("refuses an old draft before transport after %s", async (kind) => {
    setCachedRemoteStateOwner(kind === "other-account" ? "editor-other" : null);
    if (kind === "same-account-relogin") setCachedRemoteStateOwner(OWNER);
    await act(async () => { await api().saveEditor(); await api().removeEntry(); await api().saveDraft(); await api().discardDraft(); });
    expect(fixture.write).not.toHaveBeenCalled(); expect(fixture.remove).not.toHaveBeenCalled();
    expect(fixture.draft).not.toHaveBeenCalled();
    expect(api().saveError).toBeNull();
  });

  it.each(["success", "failure"])("ignores a dismissed editor's late %s notification", async (outcome) => {
    const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    let saving!: Promise<void>;
    await act(async () => { saving = api().saveEditor(); api().closeEditor(); });
    await act(async () => {
      if (outcome === "success") pending.resolve({ ok: true, meal: store.getState().meal });
      else pending.reject(new Error("Private network failure"));
      await saving;
    });
    expect(api()).toMatchObject({ open: false, saveError: null, saving: false });
  });

  it("does not apply a late product search after the draft is closed", async () => {
    vi.useFakeTimers(); const pending = deferred(); fixture.search.mockReturnValueOnce(pending.promise);
    await act(async () => api().setSearchQuery("query"));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(fixture.search).toHaveBeenCalledOnce();
    await act(async () => api().closeEditor());
    await act(async () => pending.resolve([{ ...entry.product, id: "late-search" }]));
    expect(api().candidateProducts.some((product) => product.id === "late-search")).toBe(false);
  });

  it("disables visible save/delete controls until confirmation", async () => {
    await act(async () => root.render(<Provider store={store}><MealEntryEditorPanel entry={store.getState().meal.items[0]!} /></Provider>));
    await act(async () => button("Edit").click());
    const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    await act(async () => { button("Save").click(); button("Save").click(); });
    expect(button("Save").disabled).toBe(true);
    expect(button("mealBuilder.remove").disabled).toBe(true);
    expect(fixture.write).toHaveBeenCalledOnce();
    await act(async () => pending.resolve({ ok: true, meal: store.getState().meal }));
    expect(button("Edit").disabled).toBe(false);
  });

  it("makes a delete failure visible even when the editor was closed", async () => {
    await act(async () => root.render(<Provider store={store}><MealEntryEditorPanel entry={store.getState().meal.items[0]!} /></Provider>));
    fixture.remove.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await act(async () => button("mealBuilder.remove").click());
    expect(container.querySelector("[role=alert]")?.textContent).toBe("Could not save changes. Please try again.");
    expect(store.getState().meal.items).toHaveLength(1);
  });
});
