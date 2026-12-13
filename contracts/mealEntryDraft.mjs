const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, limit, empty = false) => typeof value === "string" && value.length <= limit && (empty || value.trim().length > 0);
const identifier = (value) => text(value, 160) && !/[\u0000-\u001f]/u.test(value);
const timestamp = (value) => text(value, 40) && Number.isFinite(Date.parse(value));
const fingerprint = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const mealTypes = ["breakfast", "lunch", "dinner", "snack"];
const units = ["g", "ml", "piece"];
const nutrientKeys = ["calories", "protein", "fat", "saturatedFat", "monounsaturatedFat", "polyunsaturatedFat", "transFat", "omega3", "omega6", "omega9", "cholesterol", "carbs", "sugars", "fiber", "starch", "glucose", "fructose", "sucrose", "lactose", "water", "sodium", "potassium", "vitaminA", "vitaminB", "vitaminB1", "vitaminB2", "vitaminB3", "vitaminB5", "vitaminB6", "vitaminB7", "vitaminB9", "vitaminB12", "vitaminC", "vitaminD", "vitaminE", "vitaminK", "calcium", "iron", "magnesium", "zinc", "phosphorus", "iodine", "selenium", "copper"];
export const MAX_MEAL_ENTRY_DRAFTS = 10;
export const MAX_MEAL_INTAKE_DRAFTS = 10;
export const MAX_MEAL_ENTRY_COMMAND_RECEIPTS = 64;

const normalizeFacts = (value) => {
  if (!record(value)) return undefined;
  const result = {};
  for (const key of ["foodGroup", "ingredientsText", "additivesText", "servingSize"]) {
    if (value[key] === undefined) continue;
    if (!text(value[key], 4000, true)) return null;
    result[key] = value[key];
  }
  for (const key of ["carbohydrateTypes", "proteinTypes", "fatTypes", "extraCompounds", "allergens", "traces"]) {
    if (value[key] === undefined) continue;
    if (!Array.isArray(value[key]) || value[key].length > 64 || !value[key].every((item) => text(item, 160))) return null;
    result[key] = [...value[key]];
  }
  if (value.ingredientsTextByLanguage !== undefined) {
    if (!record(value.ingredientsTextByLanguage) || ["uk", "pl", "en"].some((language) =>
      value.ingredientsTextByLanguage[language] !== undefined && !text(value.ingredientsTextByLanguage[language], 4000, true))) return null;
    result.ingredientsTextByLanguage = Object.fromEntries(["uk", "pl", "en"]
      .filter((language) => text(value.ingredientsTextByLanguage[language], 4000, true))
      .map((language) => [language, value.ingredientsTextByLanguage[language]]));
  }
  if (value.servingQuantity !== undefined) {
    if (typeof value.servingQuantity !== "number" || !Number.isFinite(value.servingQuantity) || value.servingQuantity < 0 || value.servingQuantity > 100000) return null;
    result.servingQuantity = value.servingQuantity;
  }
  if (value.servingUnit !== undefined) {
    if (!units.includes(value.servingUnit)) return null;
    result.servingUnit = value.servingUnit;
  }
  return result;
};

// Drafts contain food facts, never camera files, images or arbitrary product fields.
export const normalizeMealDraftProduct = (value) => {
  if (!record(value) || !identifier(value.id) || !text(value.name, 160) || !units.includes(value.unit) ||
    !["USDA", "OpenFoodFacts", "Manual", "Recipe"].includes(value.source) || !record(value.nutrients)) return null;
  const nutrients = {};
  for (const key of nutrientKeys) {
    const number = value.nutrients[key] ?? 0;
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0 || number > 100000) return null;
    nutrients[key] = number;
  }
  const product = { id: value.id, name: value.name, unit: value.unit, source: value.source, nutrients };
  for (const [key, limit] of [["brand", 120], ["barcode", 64], ["category", 120]]) {
    if (text(value[key], limit, true)) product[key] = value[key];
  }
  if (["pending", "approved", "rejected", "personal"].includes(value.status)) product.status = value.status;
  const facts = normalizeFacts(value.facts);
  if (facts === null || (value.facts !== undefined && !record(value.facts))) return null;
  if (facts) product.facts = facts;
  return product;
};

export const normalizeMealEntryDraftInput = (value) => {
  if (!record(value) || !text(value.quantityInput, 16, true) || !/^\d{0,6}([.,]\d{0,4})?$/.test(value.quantityInput) ||
    !mealTypes.includes(value.mealType) || !text(value.searchQuery, 240, true)) return null;
  const product = normalizeMealDraftProduct(value.product);
  return product ? { quantityInput: value.quantityInput, mealType: value.mealType, searchQuery: value.searchQuery, product } : null;
};

export const normalizeMealEntryDraft = (value, ownerUserId) => {
  if (!record(value) || !identifier(value.entryId) || !identifier(value.ownerUserId) ||
    (ownerUserId !== undefined && value.ownerUserId !== ownerUserId) || !identifier(value.requestId) ||
    !timestamp(value.revision) || !timestamp(value.updatedAt) || !fingerprint(value.originalFingerprint)) return null;
  const input = normalizeMealEntryDraftInput(value);
  return input ? { ...input, entryId: value.entryId, ownerUserId: value.ownerUserId, requestId: value.requestId,
    revision: value.revision, updatedAt: value.updatedAt, originalFingerprint: value.originalFingerprint } : null;
};

export const normalizeMealIntakeDraftInput = (value) => {
  if (!record(value) || !["manual", "barcode", "recipe"].includes(value.origin)) return null;
  const input = normalizeMealEntryDraftInput({ ...value, searchQuery: "" });
  return input ? { product: input.product, quantityInput: input.quantityInput, mealType: input.mealType, origin: value.origin } : null;
};

export const normalizeMealIntakeDraft = (value, ownerUserId) => {
  if (!record(value) || !identifier(value.draftId) || !identifier(value.ownerUserId) ||
    (ownerUserId !== undefined && value.ownerUserId !== ownerUserId) || !identifier(value.requestId) ||
    !timestamp(value.revision) || !timestamp(value.updatedAt)) return null;
  const input = normalizeMealIntakeDraftInput(value);
  return input ? { ...input, draftId: value.draftId, ownerUserId: value.ownerUserId, requestId: value.requestId,
    revision: value.revision, updatedAt: value.updatedAt } : null;
};

const normalizeReceipts = (receipts, ownerUserId) => (Array.isArray(receipts) ? receipts : []).filter((receipt) =>
  record(receipt) && identifier(receipt.requestId) && identifier(receipt.ownerUserId) &&
  (ownerUserId === undefined || receipt.ownerUserId === ownerUserId) && fingerprint(receipt.commandHash) && timestamp(receipt.updatedAt))
  .slice(-MAX_MEAL_ENTRY_COMMAND_RECEIPTS).map(({ requestId, ownerUserId: owner, commandHash, updatedAt }) =>
    ({ requestId, ownerUserId: owner, commandHash, updatedAt }));

export const normalizeMealDraftState = (meal, ownerUserId) => {
  const drafts = Array.isArray(meal?.entryDrafts) ? meal.entryDrafts : [];
  const seen = new Set();
  const entryDrafts = drafts.map((draft) => normalizeMealEntryDraft(draft, ownerUserId)).filter((draft) => {
    if (!draft || seen.has(draft.entryId)) return false;
    seen.add(draft.entryId); return true;
  }).slice(0, MAX_MEAL_ENTRY_DRAFTS);
  const seenIntakes = new Set();
  const intakeDrafts = (Array.isArray(meal?.intakeDrafts) ? meal.intakeDrafts : [])
    .map((draft) => normalizeMealIntakeDraft(draft, ownerUserId)).filter((draft) => {
      if (!draft || seenIntakes.has(draft.draftId)) return false;
      seenIntakes.add(draft.draftId); return true;
    }).slice(0, MAX_MEAL_INTAKE_DRAFTS);
  return { entryDrafts, entryDraftReceipts: normalizeReceipts(meal?.entryDraftReceipts, ownerUserId),
    intakeDrafts, intakeDraftReceipts: normalizeReceipts(meal?.intakeDraftReceipts, ownerUserId) };
};
