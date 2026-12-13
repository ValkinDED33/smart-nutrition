import { createHash } from "node:crypto";
import { MAX_MEAL_ENTRY_COMMAND_RECEIPTS, MAX_MEAL_ENTRY_DRAFTS, normalizeMealDraftProduct, normalizeMealDraftState, normalizeMealEntryDraftInput } from "../../contracts/mealEntryDraft.mjs";
import { StateApiError } from "./domain.mjs";

const conflict = () => { throw new StateApiError("STATE_CONFLICT", "The entry or draft changed. Refresh before retrying; your saved draft has been kept."); };
const invalid = () => { throw new StateApiError("INVALID_MEAL_DRAFT", "Invalid meal entry draft command."); };
const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, stable(value[key])])) : value;
const hash = (value) => createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
const id = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 160 && ![...value].some((character) => character.codePointAt(0) < 32);

export const mealEntryFingerprint = (entry) => {
  const product = normalizeMealDraftProduct(entry?.product);
  if (!product || !id(entry?.id) || typeof entry.quantity !== "number" || !Number.isFinite(entry.quantity) ||
    !["breakfast", "lunch", "dinner", "snack"].includes(entry.mealType) || !Number.isFinite(Date.parse(entry.eatenAt ?? ""))) invalid();
  return hash({ id: entry.id, product, quantity: entry.quantity, mealType: entry.mealType,
    eatenAt: new Date(entry.eatenAt).toISOString(), origin: entry.origin ?? "manual" });
};

export const requireMealEntryCommand = (operation, entryId, body, syncContext) => {
  if (!["save", "discard", "apply"].includes(operation) || !id(entryId) || !id(body?.requestId) ||
    !Number.isFinite(Date.parse(syncContext?.baseVersion ?? "")) ||
    (body?.expectedRevision !== null && !Number.isFinite(Date.parse(body?.expectedRevision ?? "")))) invalid();
  const command = { operation, entryId, requestId: body.requestId, expectedRevision: body.expectedRevision };
  if (operation === "discard") {
    if (command.expectedRevision === null) invalid();
    return command;
  }
  const input = normalizeMealEntryDraftInput(body?.input);
  if (!input) invalid();
  if (typeof body.originalFingerprint === "string" && /^[a-f0-9]{64}$/.test(body.originalFingerprint)) command.originalFingerprint = body.originalFingerprint;
  else if (body.originalEntry?.id === entryId) command.originalFingerprint = mealEntryFingerprint(body.originalEntry);
  else invalid();
  if (operation === "apply") {
    const quantity = Number(input.quantityInput.replace(",", "."));
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) invalid();
  }
  return { ...command, input };
};

export const preserveMealDraftState = (meal, current, ownerUserId) => ({
  ...meal, ...normalizeMealDraftState(current, ownerUserId),
});

// Called only inside the existing meal transaction / snapshot CAS boundary.
// A replay returns the same object so adapters can acknowledge without a second write.
export const applyMealEntryCommand = (meal, command, ownerUserId, updatedAt) => {
  const state = normalizeMealDraftState(meal, ownerUserId);
  const commandHash = hash({ ...command, ownerUserId });
  const receipt = state.entryDraftReceipts.find((item) => item.requestId === command.requestId);
  if (receipt) {
    if (receipt.commandHash !== commandHash) conflict();
    return meal;
  }
  const draft = state.entryDrafts.find((item) => item.entryId === command.entryId);
  if ((draft?.revision ?? null) !== command.expectedRevision) conflict();
  let items = meal.items;
  let entryDrafts = state.entryDrafts.filter((item) => item.entryId !== command.entryId);
  if (command.operation !== "discard") {
    const original = items.find((item) => item.id === command.entryId);
    if (!original || mealEntryFingerprint(original) !== command.originalFingerprint ||
      (draft && draft.originalFingerprint !== command.originalFingerprint)) conflict();
    if (command.operation === "save") {
      if (!draft && entryDrafts.length >= MAX_MEAL_ENTRY_DRAFTS) throw new StateApiError("MEAL_DRAFT_LIMIT", "Keep at most ten meal entry drafts. Discard or apply one before saving another.");
      entryDrafts = [...entryDrafts, { ...command.input, entryId: command.entryId, ownerUserId,
        requestId: command.requestId, revision: updatedAt, updatedAt, originalFingerprint: command.originalFingerprint }];
    } else {
      items = items.map((item) => item.id !== command.entryId ? item : { ...item,
        product: { ...command.input.product, ...(item.product.id === command.input.product.id && item.product.imageUrl ? { imageUrl: item.product.imageUrl } : {}) },
        quantity: Number(command.input.quantityInput.replace(",", ".")), mealType: command.input.mealType });
    }
  }
  return { ...meal, items, entryDrafts, entryDraftReceipts: [...state.entryDraftReceipts,
    { requestId: command.requestId, ownerUserId, commandHash, updatedAt }].slice(-MAX_MEAL_ENTRY_COMMAND_RECEIPTS) };
};
