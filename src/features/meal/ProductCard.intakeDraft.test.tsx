// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppLanguage } from "@shared/types/i18n";
import type { Product } from "@domain/products/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { clearCachedRemoteState, setCachedRemoteStateOwner, writeCachedRemoteMeta } from "@shared/lib/remoteStateCache";
import type { MealIntakeDraft, MealIntakeDraftCommandBody } from "../../../contracts/mealEntryDraft.mjs";
import mealReducer, { replaceMealState } from "./mealSlice";
import { ProductCard } from "./ProductCard";
import { MealEntryDraftList } from "./MealEntryDraftList";
import { getMealEntryDraftCopy } from "./mealEntryDraftCopy";

const fixture = vi.hoisted(() => ({ language: "en" as AppLanguage, write: vi.fn(), intake: vi.fn(), library: vi.fn(), resolved: vi.fn() }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language, t: (key: string) => key }) }));
vi.mock("./mealCloudSync", async (original) => ({ ...await original<typeof import("./mealCloudSync")>(),
  mutateMealIntakeDraftInCloud: fixture.write, addProductIntakeToCloud: fixture.intake, saveMealProductToCloud: fixture.library }));
const OWNER = "product-card-draft-owner";
const VERSION = "2026-12-13T10:00:00.000Z";
const NEXT = "2026-12-13T11:00:00.000Z";
const product: Product = { id: "card-oats", name: "Oats", source: "Manual", unit: "g", nutrients: createEmptyNutrients() };
const savedDraft = (): MealIntakeDraft => ({ product, quantityInput: "", mealType: "lunch", origin: "barcode", draftId: "card-intake",
  ownerUserId: OWNER, revision: VERSION, updatedAt: VERSION, requestId: "card-save" });
const createStore = () => configureStore({ reducer: { meal: mealReducer } });
let store: ReturnType<typeof createStore>, root: Root, container: HTMLDivElement;
const button = (label: string) => {
  const found = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === label);
  if (!found) throw new Error(`Missing product action: ${label}`);
  return found;
};
const renderCard = (origin: "manual" | "barcode" = "manual", draft?: MealIntakeDraft) => act(async () => root.render(
  <Provider store={store}><ProductCard product={draft?.product ?? product} mealType={draft?.mealType ?? "lunch"}
    origin={origin} intakeDraft={draft} onDraftResolved={fixture.resolved} /></Provider>));
const confirmSave = (_dispatch: unknown, operation: string, draftId: string, body: MealIntakeDraftCommandBody) => {
  const meal = { ...store.getState().meal, intakeDrafts: operation === "save" ? [{ ...body.input!, draftId, ownerUserId: OWNER,
    revision: NEXT, updatedAt: NEXT, requestId: body.requestId }] : [] };
  store.dispatch(replaceMealState(meal)); return { meal };
};
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); fixture.language = "en";
  clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER); writeCachedRemoteMeta({ updatedAt: VERSION });
  store = createStore(); container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.write.mockImplementation(async (...args) => confirmSave(args[0], args[1], args[2], args[3]));
  fixture.intake.mockResolvedValue({ outcomes: { mealAdded: true } });
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals();
  setCachedRemoteStateOwner(null); clearCachedRemoteState();
});

describe("one ProductCard draft workflow for supported food placements", () => {
  it.each(["manual", "barcode"] as const)("shows draft save only after interaction and permits empty grams (%s)", async (origin) => {
    await renderCard(origin); const copy = getMealEntryDraftCopy(fixture.language);
    expect(container.textContent).not.toContain(copy.save);
    const input = container.querySelector<HTMLInputElement>("input"); if (!input) throw new Error("Missing quantity input");
    await act(async () => input.focus());
    expect(button(copy.save).disabled).toBe(false);
    await act(async () => button(copy.save).click());
    expect(fixture.write).toHaveBeenCalledOnce(); expect(fixture.intake).not.toHaveBeenCalled();
    expect(fixture.write.mock.calls[0]![3]).toMatchObject({ expectedRevision: null, input: { quantityInput: "", mealType: "lunch", origin } });
    expect(store.getState().meal.items).toEqual([]); expect(container.textContent).toContain(copy.saved);
  });
  it.each(["uk", "pl", "en"] as const)("restores pending food through the existing card controls and translated states (%s)", async (language) => {
    fixture.language = language; const draft = { ...savedDraft(), quantityInput: "175" };
    store.dispatch(replaceMealState({ intakeDrafts: [draft] }));
    await act(async () => root.render(<Provider store={store}><MealEntryDraftList /></Provider>));
    const copy = getMealEntryDraftCopy(language);
    const entrypoint = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes(copy.intakeTitle));
    if (!entrypoint) throw new Error("Missing food draft entrypoint");
    await act(async () => entrypoint.click()); await act(async () => button(copy.resume).click());
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("175");
    expect(container.textContent).toContain(copy.intakeRestored); expect(container.textContent).toContain(copy.newAddition);
    expect(container.textContent).not.toContain(copy.saved);
    expect(fixture.intake).not.toHaveBeenCalled();
    await act(async () => button(copy.discard).click());
    expect(store.getState().meal.intakeDrafts).toEqual([]); expect(store.getState().meal.items).toEqual([]);
  });
  it("keeps default portion semantics and uses the existing atomic intake endpoint for a restored empty quantity", async () => {
    await renderCard("barcode", savedDraft());
    await act(async () => button("meal.add").click());
    expect(fixture.intake).toHaveBeenCalledOnce(); expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.intake.mock.calls[0]![1]).toMatchObject({ quantity: 100, source: "barcode", mealType: "lunch",
      draftCompletion: { draftId: savedDraft().draftId, expectedRevision: VERSION, baseVersion: VERSION } });
    expect(fixture.resolved).toHaveBeenCalledOnce();
  });
  it("keeps a failed discard visible without logging food or reporting success", async () => {
    await renderCard("manual", savedDraft()); fixture.write.mockRejectedValueOnce(new Error("Synthetic outage"));
    const copy = getMealEntryDraftCopy(fixture.language);
    await act(async () => button(copy.discard).click());
    expect(container.textContent).toContain(copy.intakeFailed); expect(button(copy.discard).disabled).toBe(false);
    expect(fixture.intake).not.toHaveBeenCalled(); expect(fixture.resolved).not.toHaveBeenCalled();
  });
  it("does not offer another owner's saved intent", async () => {
    const draft = { ...savedDraft(), ownerUserId: "another-owner" };
    store.dispatch(replaceMealState({ intakeDrafts: [draft] }));
    await act(async () => root.render(<Provider store={store}><MealEntryDraftList /></Provider>));
    expect(container.textContent).toBe(""); expect(fixture.write).not.toHaveBeenCalled();
  });
});
