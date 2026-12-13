import { describe, expect, it } from "vitest";
import { normalizeMealDraftProduct, normalizeMealDraftState, normalizeMealEntryDraftInput } from "../../contracts/mealEntryDraft.mjs";
import { applyMealEntryCommand, mealEntryFingerprint, preserveMealDraftState, requireMealEntryCommand } from "./mealEntryDrafts.mjs";
import { calculateMealTotalNutrients } from "./domain.mjs";
import { collectCompanionClaims } from "../services/companionProgressPolicy.mjs";

const VERSION = "2026-12-13T10:00:00.000Z";
const NEXT = "2026-12-13T10:00:01.000Z";
const product = { id: "oats", name: "Oats", source: "Manual", unit: "g", nutrients: { calories: 100, protein: 4, vitaminD: 2 },
  facts: { ingredientsText: "oats, milk", ingredientsTextByLanguage: { en: "oats, milk", uk: "test", pl: "test" },
    allergens: ["milk"], traces: ["nuts"], fatTypes: ["unsaturated"], servingQuantity: 50, servingUnit: "g" } };
const entry = { id: "entry", product, quantity: 150, mealType: "lunch", eatenAt: VERSION, origin: "manual" };
const input = { product, quantityInput: "", mealType: "snack", searchQuery: "oats" };
const body = { requestId: "request", expectedRevision: null, input, originalEntry: entry };
const command = (operation = "save", changes = {}) => requireMealEntryCommand(operation, entry.id, { ...body, ...changes }, { baseVersion: VERSION });
const meal = { items: [entry] };

describe("bounded meal draft contract", () => {
  it("keeps empty grams and all known nutrition/allergen facts without private media or unknown fields", () => {
    const unsafe = { ...input, product: { ...product, imageUrl: "data:image/png;base64,private", rawFile: "private", unknown: { private: true } }, searchResults: [product] };
    const normalized = normalizeMealEntryDraftInput(unsafe);
    expect(normalized.quantityInput).toBe("");
    expect(normalized.product.facts).toEqual(product.facts);
    expect(normalized.product.nutrients).toMatchObject(product.nutrients);
    expect(Object.keys(normalized.product.nutrients)).toHaveLength(44);
    expect(JSON.stringify(normalized)).not.toContain("private");
    expect(normalized).not.toHaveProperty("searchResults");
  });
  it.each([{ quantityInput: "1".repeat(17) }, { quantityInput: "-10" }, { mealType: "invalid" }, { searchQuery: "x".repeat(241) },
    { product: { ...product, nutrients: { calories: Infinity } } }, { product: { ...product, facts: { allergens: Array(65).fill("milk") } } },
    { product: { ...product, facts: { ingredientsText: "x".repeat(4001) } } }])("rejects malformed/unbounded input rather than losing important facts: %j", (change) => {
    expect(normalizeMealEntryDraftInput({ ...input, ...change })).toBeNull();
  });
  it("has a stable fingerprint regardless of key order, omitted zero nutrients or image changes", () => {
    expect(mealEntryFingerprint(entry)).toBe(mealEntryFingerprint({ ...entry, product: { ...normalizeMealDraftProduct(product), imageUrl: "private-image" } }));
    expect(mealEntryFingerprint(entry)).not.toBe(mealEntryFingerprint({ ...entry, quantity: 151 }));
    expect(mealEntryFingerprint(entry)).not.toBe(mealEntryFingerprint({ ...entry, product: { ...product, nutrients: { calories: 101 } } }));
  });
  it("rejects missing state versions/revisions, invalid IDs and unfinished application", () => {
    expect(() => requireMealEntryCommand("save", entry.id, body, undefined)).toThrow();
    expect(() => command("save", { expectedRevision: undefined })).toThrow();
    expect(() => requireMealEntryCommand("save", "other", body, { baseVersion: VERSION })).toThrow();
    expect(() => command("apply")).toThrow();
    expect(() => command("discard")).toThrow();
  });
});

describe("meal draft commands within the canonical writer", () => {
  it("does not add food, totals or rewards while saving a draft", () => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    expect(saved.items).toBe(meal.items);
    expect(calculateMealTotalNutrients(saved.items)).toEqual(calculateMealTotalNutrients(meal.items));
    expect(collectCompanionClaims({ snapshot: { meal: saved } }, NEXT)).toEqual(collectCompanionClaims({ snapshot: { meal } }, NEXT));
    expect(saved.entryDrafts[0]).toMatchObject({ ownerUserId: "A", revision: NEXT, quantityInput: "" });
  });
  it("replays a matching request without a second change and refuses the same identity with another body", () => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    expect(applyMealEntryCommand(saved, command(), "A", VERSION)).toBe(saved);
    expect(() => applyMealEntryCommand(saved, command("save", { input: { ...input, quantityInput: "42" } }), "A", NEXT)).toThrow();
  });
  it("keeps other drafts while atomically applying only the expected revision to the same entry", () => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    const other = { ...saved.entryDrafts[0], entryId: "other", requestId: "other-request" };
    const updated = applyMealEntryCommand({ ...saved, entryDrafts: [...saved.entryDrafts, other] },
      command("apply", { requestId: "apply", expectedRevision: NEXT, input: { ...input, quantityInput: "42,5" } }), "A", VERSION);
    expect(updated.items).toHaveLength(1);
    expect(updated.items[0]).toMatchObject({ id: entry.id, quantity: 42.5, mealType: "snack", eatenAt: VERSION });
    expect(updated.entryDrafts).toEqual([other]);
  });
  it.each(["entry", "revision", "missing"])("keeps the saved draft after an %s conflict", (change) => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    const candidate = { ...saved, items: change === "missing" ? [] : change === "entry" ? [{ ...entry, quantity: 180 }] : saved.items };
    const before = structuredClone(candidate);
    expect(() => applyMealEntryCommand(candidate, command("apply", { requestId: "apply", expectedRevision: change === "revision" ? VERSION : NEXT,
      input: { ...input, quantityInput: "42" } }), "A", NEXT)).toThrow();
    expect(candidate).toEqual(before);
  });
  it("lets the owner discard an orphan, but not another owner's draft", () => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    const discard = command("discard", { requestId: "discard", expectedRevision: NEXT });
    expect(() => applyMealEntryCommand(saved, discard, "B", NEXT)).toThrow();
    expect(applyMealEntryCommand({ ...saved, items: [] }, discard, "A", NEXT).entryDrafts).toEqual([]);
  });
  it("refuses the eleventh draft without evicting any user work", () => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    const full = { ...meal, entryDrafts: Array.from({ length: 10 }, (_, index) => ({ ...saved.entryDrafts[0], entryId: `other-${index}` })) };
    expect(() => applyMealEntryCommand(full, command(), "A", NEXT)).toThrow("at most ten");
    expect(full.entryDrafts).toHaveLength(10);
  });
  it("never trusts draft fields supplied by legacy whole-meal/snapshot writers", () => {
    const saved = applyMealEntryCommand(meal, command(), "A", NEXT);
    expect(preserveMealDraftState({ items: [], entryDrafts: [], entryDraftReceipts: [] }, saved, "A").entryDrafts).toEqual(saved.entryDrafts);
    expect(normalizeMealDraftState(saved, "B")).toEqual({ entryDrafts: [], entryDraftReceipts: [] });
  });
});
