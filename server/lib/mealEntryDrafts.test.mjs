import { describe, expect, it } from "vitest";
import { normalizeMealDraftProduct, normalizeMealDraftState, normalizeMealEntryDraftInput, normalizeMealIntakeDraftInput } from "../../contracts/mealEntryDraft.mjs";
import { applyMealEntryCommand, mealEntryFingerprint, preserveMealDraftState, requireMealEntryCommand, requireMealIntakeCommand } from "./mealEntryDrafts.mjs";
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
    expect(normalizeMealDraftState(saved, "B")).toEqual({ entryDrafts: [], entryDraftReceipts: [], intakeDrafts: [], intakeDraftReceipts: [] });
  });
});

const intakeInput = { product, quantityInput: "", mealType: "lunch", origin: "barcode" };
const intakeCommand = (operation = "save", changes = {}) => requireMealIntakeCommand(operation, "new-intake", {
  requestId: "intake-request", expectedRevision: null, input: intakeInput, ...changes,
}, { baseVersion: VERSION });

describe("selected-product intake drafts use the canonical meal writer", () => {
  it("keeps complete food facts and empty quantity, but not media, result lists or arbitrary metadata", () => {
    const normalized = normalizeMealIntakeDraftInput({ ...intakeInput, privateNote: "private", searchResults: [product],
      product: { ...product, imageUrl: "private", rawFile: "private" } });
    expect(normalized.quantityInput).toBe("");
    expect(normalized.product.facts).toEqual(product.facts);
    expect(normalized.product.nutrients).toMatchObject(product.nutrients);
    expect(Object.keys(normalized.product.nutrients)).toHaveLength(44);
    expect(JSON.stringify(normalized)).not.toContain("private");
    expect(normalized).not.toHaveProperty("searchResults");
  });
  it.each([undefined, "photo", "unknown"])("rejects unsupported origin %s", (origin) => {
    expect(normalizeMealIntakeDraftInput({ ...intakeInput, origin })).toBeNull();
  });
  it("does not log food, alter totals or issue rewards when saved or discarded", () => {
    const saved = applyMealEntryCommand(meal, intakeCommand(), "A", NEXT);
    expect(saved.items).toBe(meal.items);
    expect(calculateMealTotalNutrients(saved.items)).toEqual(calculateMealTotalNutrients(meal.items));
    expect(collectCompanionClaims({ snapshot: { meal: saved } }, NEXT)).toEqual(collectCompanionClaims({ snapshot: { meal } }, NEXT));
    expect(saved.intakeDrafts[0]).toMatchObject({ draftId: "new-intake", ownerUserId: "A", quantityInput: "", revision: NEXT });
    const discarded = applyMealEntryCommand(saved, intakeCommand("discard", { requestId: "intake-discard", expectedRevision: NEXT, input: null }), "A", NEXT);
    expect(discarded.intakeDrafts).toEqual([]);
    expect(discarded.items).toBe(meal.items);
  });
  it("adds exactly one canonical entry while consuming only the expected intake draft", () => {
    const entryDraftMeal = applyMealEntryCommand(meal, command(), "A", NEXT);
    const saved = applyMealEntryCommand(entryDraftMeal, intakeCommand(), "A", NEXT);
    const other = { ...saved.intakeDrafts[0], draftId: "other-intake" };
    const apply = intakeCommand("apply", { requestId: "intake-apply", expectedRevision: NEXT,
      input: { ...intakeInput, quantityInput: "42,5" }, entry: { id: "logged-intake" } });
    const applied = applyMealEntryCommand({ ...saved, intakeDrafts: [...saved.intakeDrafts, other] }, apply, "A", NEXT);
    expect(applied.items).toHaveLength(2);
    expect(applied.items[1]).toMatchObject({ id: "logged-intake", quantity: 42.5, mealType: "lunch", eatenAt: NEXT, origin: "barcode" });
    expect(applied.items[1].product.facts).toEqual(product.facts);
    expect(applied.intakeDrafts).toEqual([other]);
    expect(applied.entryDrafts).toEqual(saved.entryDrafts);
    expect(applyMealEntryCommand(applied, apply, "A", VERSION)).toBe(applied);
    expect(() => applyMealEntryCommand(applied, { ...apply, input: { ...apply.input, quantityInput: "43" } }, "A", NEXT)).toThrow();
  });
  it("replays save without a new revision and refuses reused identity with different input", () => {
    const saved = applyMealEntryCommand(meal, intakeCommand(), "A", NEXT);
    expect(applyMealEntryCommand(saved, intakeCommand(), "A", VERSION)).toBe(saved);
    expect(() => applyMealEntryCommand(saved, intakeCommand("save", { input: { ...intakeInput, quantityInput: "42" } }), "A", NEXT)).toThrow();
  });
  it("refuses stale, deleted and other-owner drafts without modifying any food", () => {
    const saved = applyMealEntryCommand(meal, intakeCommand(), "A", NEXT);
    const apply = intakeCommand("apply", { requestId: "intake-apply", expectedRevision: NEXT,
      input: { ...intakeInput, quantityInput: "42" }, entry: { id: "logged-intake" } });
    const before = structuredClone(saved);
    expect(() => applyMealEntryCommand(saved, apply, "B", NEXT)).toThrow();
    expect(() => applyMealEntryCommand(saved, { ...apply, expectedRevision: VERSION }, "A", NEXT)).toThrow();
    expect(() => applyMealEntryCommand({ ...saved, intakeDrafts: [] }, apply, "A", NEXT)).toThrow();
    expect(saved).toEqual(before);
  });
  it("rejects invalid apply commands and missing frozen versions", () => {
    expect(() => requireMealIntakeCommand("save", "new-intake", { requestId: "x", expectedRevision: null, input: intakeInput })).toThrow();
    expect(() => intakeCommand("save", { expectedRevision: undefined })).toThrow();
    expect(() => intakeCommand("discard")).toThrow();
    expect(() => intakeCommand("apply", { expectedRevision: NEXT, entry: { id: "logged-intake" } })).toThrow();
    expect(() => intakeCommand("apply", { expectedRevision: NEXT, input: { ...intakeInput, quantityInput: "42" }, entry: { id: "logged-intake", eatenAt: "bad" } })).toThrow();
  });
  it("keeps at most ten pending intents without evicting user work and bounds acknowledgements", () => {
    const saved = applyMealEntryCommand(meal, intakeCommand(), "A", NEXT);
    const full = { ...saved, intakeDrafts: Array.from({ length: 10 }, (_, index) => ({ ...saved.intakeDrafts[0], draftId: `pending-${index}` })) };
    expect(() => applyMealEntryCommand(full, intakeCommand("save", { requestId: "eleventh-intake" }), "A", NEXT)).toThrow("at most ten");
    expect(full.intakeDrafts).toHaveLength(10);
    const state = normalizeMealDraftState({ ...saved, intakeDraftReceipts: Array.from({ length: 70 }, (_, index) => ({ ...saved.intakeDraftReceipts[0], requestId: `ack-${index}` })) }, "A");
    expect(state.intakeDraftReceipts).toHaveLength(64);
    expect(normalizeMealDraftState(saved, "B").intakeDrafts).toEqual([]);
  });
  it("preserves both draft kinds against omitted, cleared and forged legacy payloads", () => {
    const saved = applyMealEntryCommand(applyMealEntryCommand(meal, command(), "A", NEXT), intakeCommand(), "A", NEXT);
    for (const payload of [{ items: [] }, { items: [], intakeDrafts: [] }, { items: [], intakeDrafts: [{ forged: true }] }]) {
      const preserved = preserveMealDraftState(payload, saved, "A");
      expect(preserved.intakeDrafts).toEqual(saved.intakeDrafts);
      expect(preserved.intakeDraftReceipts).toEqual(saved.intakeDraftReceipts);
      expect(preserved.entryDrafts).toEqual(saved.entryDrafts);
    }
  });
});
