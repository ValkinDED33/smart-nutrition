// @vitest-environment jsdom
import { act, useLayoutEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@domain/products/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { clearCachedRemoteState, setCachedRemoteStateOwner, writeCachedRemoteMeta } from "@shared/lib/remoteStateCache";
import type { MealIntakeDraft, MealIntakeDraftCommandBody } from "../../../../contracts/mealEntryDraft.mjs";
import mealReducer, { replaceMealState } from "../mealSlice";
import { useProductIntakeDraft } from "./useProductIntakeDraft";

const fixture = vi.hoisted(() => ({ write: vi.fn(), resolved: vi.fn() }));
vi.mock("../mealCloudSync", async (original) => ({ ...await original<typeof import("../mealCloudSync")>(), mutateMealIntakeDraftInCloud: fixture.write }));
const OWNER = "intake-draft-owner";
const VERSION = "2026-12-13T10:00:00.000Z";
const NEXT = "2026-12-13T11:00:00.000Z";
const OUTAGE = "Synthetic failure";
const product: Product = { id: "pending-oats", name: "Oats", source: "Manual", unit: "g", nutrients: createEmptyNutrients(), facts: { allergens: ["milk"], ingredientsText: "oats, milk" } };
const draft = (): MealIntakeDraft => ({ product, quantityInput: "", mealType: "lunch", origin: "barcode", draftId: "pending-intake",
  ownerUserId: OWNER, revision: VERSION, updatedAt: VERSION, requestId: "confirmed-save" });
const createStore = () => configureStore({ reducer: { meal: mealReducer } });
type Controller = ReturnType<typeof useProductIntakeDraft> & { quantity: string; setQuantity: (value: string) => void; setProduct: (value: Product) => void };
let store: ReturnType<typeof createStore>, root: Root, container: HTMLDivElement, current: Controller | null, sequence: number;
const api = () => { if (!current) throw new Error("Missing intake controller"); return current; };
const Harness = ({ initialDraft }: { initialDraft?: MealIntakeDraft }) => {
  const [quantity, setQuantity] = useState(initialDraft?.quantityInput ?? "");
  const [selected, setProduct] = useState(initialDraft?.product ?? product);
  const controller = useProductIntakeDraft({ product: selected, quantityInput: quantity, mealType: initialDraft?.mealType ?? "lunch",
    origin: initialDraft?.origin ?? "manual", initialDraft, resetInput: () => setQuantity(""), onResolved: fixture.resolved });
  useLayoutEffect(() => { current = { ...controller, quantity, setQuantity, setProduct }; }, [controller, quantity]);
  return <output>{controller.error}</output>;
};
const render = (initialDraft?: MealIntakeDraft) => act(async () => root.render(<Provider store={store}><Harness key={++sequence} initialDraft={initialDraft} /></Provider>));
const confirmed = (draftId: string, body: MealIntakeDraftCommandBody, operation = "save") => ({ meal: { ...store.getState().meal,
  intakeDrafts: operation === "save" ? [{ ...body.input!, draftId, ownerUserId: OWNER, revision: NEXT, updatedAt: NEXT, requestId: body.requestId }] : [] } });
const deferred = () => {
  let resolve!: (value: unknown) => void, reject!: (error: Error) => void;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
beforeEach(async () => {
  vi.resetAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER); writeCachedRemoteMeta({ updatedAt: VERSION });
  store = createStore(); sequence = 0; current = null;
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.write.mockImplementation(async (_dispatch, operation, draftId, body) => confirmed(draftId, body, operation));
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals();
  setCachedRemoteStateOwner(null); clearCachedRemoteState();
});

describe("explicit product intake draft lifecycle", () => {
  it("saves empty quantity and complete food facts without logging food and restores only a confirmed draft", async () => {
    expect(api().hasSavedDraft).toBe(false);
    await act(async () => api().save());
    expect(fixture.write).toHaveBeenCalledOnce();
    const [, operation, draftId, body, version] = fixture.write.mock.calls[0]!;
    expect(operation).toBe("save"); expect(version).toBe(VERSION);
    expect(body).toMatchObject({ expectedRevision: null, input: { quantityInput: "", product: { facts: product.facts }, origin: "manual" } });
    expect(api()).toMatchObject({ confirmed: true, hasSavedDraft: true, quantity: "" });
    expect(store.getState().meal.items).toEqual([]);
    const saved = confirmed(draftId, body).meal.intakeDrafts[0]!;
    await render(saved);
    expect(api()).toMatchObject({ confirmed: true, hasSavedDraft: true, quantity: "" });
    await act(async () => api().setQuantity("175"));
    expect(api().confirmed).toBe(false);
  });
  it("retains failed values and frozen request identity/version, and blocks simultaneous commands", async () => {
    await act(async () => api().setQuantity("42,5"));
    const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    let saving!: Promise<void>;
    await act(async () => { saving = api().save(); void api().save(); });
    expect(fixture.write).toHaveBeenCalledOnce(); expect(api().pending).toBe(true);
    await act(async () => { pending.reject(new Error(OUTAGE)); await saving; });
    expect(api()).toMatchObject({ error: "failed", quantity: "42,5", hasSavedDraft: false });
    const first = fixture.write.mock.calls[0]!;
    writeCachedRemoteMeta({ updatedAt: NEXT });
    await act(async () => api().save());
    expect(fixture.write.mock.calls[1]![3]).toEqual(first[3]); expect(fixture.write.mock.calls[1]![4]).toBe(VERSION);
  });
  it("does not mark newer working input as saved when an older save finishes", async () => {
    const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    let saving!: Promise<void>;
    await act(async () => { saving = api().save(); });
    await act(async () => api().setQuantity("175"));
    const [, , draftId, body] = fixture.write.mock.calls[0]!;
    await act(async () => { pending.resolve(confirmed(draftId, body)); await saving; });
    expect(api()).toMatchObject({ quantity: "175", confirmed: false, hasSavedDraft: true });
  });
  it("discards even invalid unfinished input, then permits saving a fresh intent", async () => {
    await render(draft());
    await act(async () => api().setProduct({ ...product, nutrients: { ...product.nutrients, calories: Number.NaN } }));
    await act(async () => api().discard());
    const [, operation, , body] = fixture.write.mock.calls[0]!;
    expect(operation).toBe("discard"); expect(body).toEqual({ expectedRevision: VERSION, requestId: expect.any(String) });
    expect(api().hasSavedDraft).toBe(false); expect(fixture.resolved).toHaveBeenCalledOnce();
    await act(async () => { api().setProduct(product); api().setQuantity("200"); });
    await act(async () => api().save());
    expect(fixture.write.mock.calls[1]![2]).not.toBe(draft().draftId);
    expect(fixture.write.mock.calls[1]![3]).toMatchObject({ expectedRevision: null, input: { quantityInput: "200" } });
  });
  it("keeps newer input and the editor open after a late confirmed discard", async () => {
    await render(draft());
    const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    let discarding!: Promise<void>;
    await act(async () => { discarding = api().discard(); });
    await act(async () => api().setQuantity("200"));
    await act(async () => { pending.resolve(confirmed(draft().draftId, { requestId: "discard", expectedRevision: VERSION }, "discard")); await discarding; });
    expect(api()).toMatchObject({ quantity: "200", hasSavedDraft: false });
    expect(fixture.resolved).not.toHaveBeenCalled();
  });
  it("does not discard locally on refusal", async () => {
    await render(draft()); fixture.write.mockRejectedValueOnce(new Error(OUTAGE));
    await act(async () => api().discard());
    expect(api()).toMatchObject({ hasSavedDraft: true, error: "failed" }); expect(fixture.resolved).not.toHaveBeenCalled();
  });
  it("freezes draft completion and invokes only the existing intake action across retries", async () => {
    await render(draft());
    const intake = vi.fn().mockRejectedValueOnce(new Error(OUTAGE)).mockResolvedValueOnce(undefined);
    const action = api().prepareIntake(true, intake);
    await act(async () => { await expect(action()).rejects.toThrow(OUTAGE); });
    expect(api().hasSavedDraft).toBe(true);
    writeCachedRemoteMeta({ updatedAt: NEXT });
    await act(async () => action());
    expect(intake.mock.calls[0]![0]).toEqual(intake.mock.calls[1]![0]);
    expect(intake.mock.calls[0]![0]).toMatchObject({ idempotencyKey: `intake-draft:${draft().draftId}:${VERSION}`,
      draftCompletion: { draftId: draft().draftId, expectedRevision: VERSION, baseVersion: VERSION } });
    expect(api().hasSavedDraft).toBe(false); expect(fixture.resolved).toHaveBeenCalledOnce();
  });
  it("does not let an old Add retry borrow a newly saved draft revision", async () => {
    await render(draft());
    const intake = vi.fn().mockRejectedValue(new Error(OUTAGE));
    const action = api().prepareIntake(true, intake);
    await act(async () => { await expect(action()).rejects.toThrow(OUTAGE); });
    await act(async () => api().setQuantity("200"));
    await act(async () => api().save());
    await act(async () => { await expect(action()).rejects.toThrow("no longer active"); });
    expect(intake).toHaveBeenCalledOnce(); expect(api().quantity).toBe("200");
  });
  it("retains newer working input after an earlier intake is confirmed", async () => {
    await render({ ...draft(), quantityInput: "100" });
    const pending = deferred();
    const action = api().prepareIntake(true, async () => { await pending.promise; });
    let applying!: Promise<void>;
    await act(async () => { applying = action(); });
    await act(async () => api().setQuantity("200"));
    await act(async () => { pending.resolve(undefined); await applying; });
    expect(api()).toMatchObject({ quantity: "200", hasSavedDraft: false }); expect(fixture.resolved).not.toHaveBeenCalled();
  });
  it.each(["new-owner", "relogin"])("blocks old-view commands and Add callbacks after %s", async (change) => {
    await render(draft()); const intake = vi.fn(); const action = api().prepareIntake(true, intake);
    if (change === "relogin") setCachedRemoteStateOwner(null);
    setCachedRemoteStateOwner(change === "relogin" ? OWNER : "another-owner");
    await act(async () => { await api().save(); await api().discard(); await expect(action()).rejects.toThrow(); });
    expect(fixture.write).not.toHaveBeenCalled(); expect(intake).not.toHaveBeenCalled();
  });
  it("ignores late old-owner UI effects", async () => {
    await render(draft()); const pending = deferred(); fixture.write.mockReturnValueOnce(pending.promise);
    let discarding!: Promise<void>;
    await act(async () => { discarding = api().discard(); }); setCachedRemoteStateOwner("another-owner");
    await act(async () => { pending.resolve(confirmed(draft().draftId, { requestId: "discard", expectedRevision: VERSION }, "discard")); await discarding; });
    expect(fixture.resolved).not.toHaveBeenCalled(); expect(api().hasSavedDraft).toBe(true);
  });
  it("advertises the limit without hiding existing intents", async () => {
    await act(async () => store.dispatch(replaceMealState({ intakeDrafts: Array.from({ length: 10 }, (_, index) => ({ ...draft(), draftId: `intent-${index}` })) })));
    expect(api().limitReached).toBe(true);
    await render(draft()); expect(api().limitReached).toBe(false);
  });
});
