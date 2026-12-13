import { createHash } from "node:crypto";
import { MAX_MEAL_ENTRY_COMMAND_RECEIPTS, MAX_MEAL_ENTRY_DRAFTS, MAX_MEAL_INTAKE_DRAFTS, normalizeMealDraftProduct, normalizeMealDraftState, normalizeMealEntryDraftInput, normalizeMealIntakeDraftInput } from "../../contracts/mealEntryDraft.mjs";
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

// Recompute the DTO token from canonical food, never from a client-supplied token.
export const stampMealEntryFingerprints = (meal) => ({ ...meal, items: meal.items.map((entry) => {
  try { return { ...entry, draftFingerprint: mealEntryFingerprint(entry) }; }
  catch { const original = { ...entry }; delete original.draftFingerprint; return original; }
}) });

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

export const requireMealIntakeCommand = (operation, draftId, body, syncContext) => {
  if (!["save", "discard", "apply"].includes(operation) || !id(draftId) || !id(body?.requestId) ||
    !Number.isFinite(Date.parse(syncContext?.baseVersion ?? "")) ||
    (body?.expectedRevision !== null && !Number.isFinite(Date.parse(body?.expectedRevision ?? ""))) ||
    (operation !== "save" && body.expectedRevision === null)) invalid();
  const command = { kind: "intake", operation, draftId, requestId: body.requestId, expectedRevision: body.expectedRevision };
  if (operation === "discard") return command;
  const input = normalizeMealIntakeDraftInput(body?.input);
  if (!input) invalid();
  if (operation === "apply") {
    const quantity = Number(input.quantityInput.replace(",", "."));
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000 || !id(body.entry?.id) ||
      (body.entry.eatenAt !== undefined && !Number.isFinite(Date.parse(body.entry.eatenAt)))) invalid();
    command.entry = { id: body.entry.id, ...(body.entry.eatenAt === undefined ? {} : { eatenAt: new Date(body.entry.eatenAt).toISOString() }) };
  }
  return { ...command, input };
};

const applyMealIntakeCommand = (meal, command, ownerUserId, updatedAt) => {
  const state = normalizeMealDraftState(meal, ownerUserId);
  const commandHash = hash({ ...command, ownerUserId });
  const receipt = state.intakeDraftReceipts.find((item) => item.requestId === command.requestId);
  if (receipt) {
    if (receipt.commandHash !== commandHash) conflict();
    return meal;
  }
  const draft = state.intakeDrafts.find((item) => item.draftId === command.draftId);
  if ((draft?.revision ?? null) !== command.expectedRevision) conflict();
  let intakeDrafts = state.intakeDrafts.filter((item) => item.draftId !== command.draftId);
  let items = meal.items, recentProducts = meal.recentProducts, personalBarcodeProducts = meal.personalBarcodeProducts;
  if (command.operation === "save") {
    if (!draft && intakeDrafts.length >= MAX_MEAL_INTAKE_DRAFTS) throw new StateApiError("MEAL_DRAFT_LIMIT", "Keep at most ten pending products. Discard or add one before saving another.");
    intakeDrafts.push({ ...command.input, draftId: command.draftId, ownerUserId, requestId: command.requestId, revision: updatedAt, updatedAt });
  } else if (command.operation === "apply") {
    if (!draft || items.some((item) => item.id === command.entry.id)) conflict();
    const product = command.input.product;
    items = [...items, { id: command.entry.id, product, quantity: Number(command.input.quantityInput.replace(",", ".")),
      mealType: command.input.mealType, origin: draft.origin, eatenAt: command.entry.eatenAt ?? updatedAt }];
    const barcode = (item) => String(item.barcode ?? "").replace(/\D/g, "");
    const identity = (item) => barcode(item) || `${item.name.trim().toLowerCase()}-${item.brand?.trim().toLowerCase() ?? ""}`;
    recentProducts = [product, ...(recentProducts ?? []).filter((item) => identity(item) !== identity(product))].slice(0, 16);
    if (barcode(product)) personalBarcodeProducts = [product, ...(personalBarcodeProducts ?? []).filter((item) => barcode(item) !== barcode(product))].slice(0, 240);
  }
  return { ...meal, items, recentProducts, personalBarcodeProducts, intakeDrafts,
    intakeDraftReceipts: [...state.intakeDraftReceipts, { requestId: command.requestId, ownerUserId, commandHash, updatedAt }].slice(-MAX_MEAL_ENTRY_COMMAND_RECEIPTS) };
};

// Called only inside the existing meal transaction / snapshot CAS boundary.
// A replay returns the same object so adapters can acknowledge without a second write.
export const applyMealEntryCommand = (meal, command, ownerUserId, updatedAt) => {
  if (command.kind === "intake") return applyMealIntakeCommand(meal, command, ownerUserId, updatedAt);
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
  let recentProducts = meal.recentProducts;
  let personalBarcodeProducts = meal.personalBarcodeProducts;
  let entryDrafts = state.entryDrafts.filter((item) => item.entryId !== command.entryId);
  if (command.operation !== "discard") {
    const original = items.find((item) => item.id === command.entryId);
    if (!original || mealEntryFingerprint(original) !== command.originalFingerprint ||
      (draft && draft.originalFingerprint !== command.originalFingerprint)) conflict();
    if (command.operation === "save") {
      if (!draft && entryDrafts.length >= MAX_MEAL_ENTRY_DRAFTS) throw new StateApiError("MEAL_DRAFT_LIMIT", "Keep at most ten meal entry drafts. Discard or apply one before saving another.");
      const originalProduct = normalizeMealDraftProduct(original.product);
      const product = command.input.product.id === original.product.id && originalProduct.facts
        ? { ...command.input.product, facts: originalProduct.facts } : command.input.product;
      entryDrafts = [...entryDrafts, { ...command.input, product, entryId: command.entryId, ownerUserId,
        requestId: command.requestId, revision: updatedAt, updatedAt, originalFingerprint: command.originalFingerprint }];
    } else {
      items = items.map((item) => item.id !== command.entryId ? item : { ...item,
        product: { ...command.input.product, ...(item.product.id === command.input.product.id && item.product.imageUrl ? { imageUrl: item.product.imageUrl } : {}) },
        quantity: Number(command.input.quantityInput.replace(",", ".")), mealType: command.input.mealType });
      const product = items.find((item) => item.id === command.entryId).product;
      const barcode = (item) => String(item.barcode ?? "").replace(/\D/g, "");
      const identity = (item) => barcode(item) || `${item.name.trim().toLowerCase()}-${item.brand?.trim().toLowerCase() ?? ""}`;
      recentProducts = [product, ...(meal.recentProducts ?? []).filter((item) => identity(item) !== identity(product))].slice(0, 16);
      if (barcode(product)) personalBarcodeProducts = [product, ...(meal.personalBarcodeProducts ?? []).filter((item) => barcode(item) !== barcode(product))].slice(0, 240);
    }
  }
  return { ...meal, items, recentProducts, personalBarcodeProducts, entryDrafts, entryDraftReceipts: [...state.entryDraftReceipts,
    { requestId: command.requestId, ownerUserId, commandHash, updatedAt }].slice(-MAX_MEAL_ENTRY_COMMAND_RECEIPTS) };
};
