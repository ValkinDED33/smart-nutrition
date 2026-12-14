import { normalizeMealDraftProduct } from "./mealEntryDraft.mjs";

const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, limit, empty = false) => typeof value === "string" && value.length <= limit && (empty || value.trim().length > 0);
const time = (value) => text(value, 40) && Number.isFinite(Date.parse(value));
export const isCatalogRecipeId = (value) => typeof value === "string" && /^shared-recipe-[a-f0-9]{64}$/.test(value);
export const isCatalogRecipeRecord = (value) => typeof value?.id === "string" && value.id.startsWith("shared-recipe-");
export const normalizeCatalogRecipeContent = (value) => {
  if (!record(value) || !text(value.title, 160) || !text(value.description, 2000, true) ||
    !["breakfast", "lunch", "dinner", "snack"].includes(value.mealType) ||
    !Array.isArray(value.steps) || value.steps.length < 1 || value.steps.length > 20 || !value.steps.every((step) => text(step, 1000)) ||
    !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 40) return null;
  const items = [];
  for (const item of value.items) {
    const product = normalizeMealDraftProduct(item?.product);
    if (!product || typeof item.quantity !== "number" || !Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 100000) return null;
    items.push({ product, quantity: item.quantity });
  }
  return { title: value.title.trim(), description: value.description.trim(), mealType: value.mealType,
    steps: value.steps.map((step) => step.trim()), items };
};

export const catalogRecipeTotals = (content) => {
  const totals = { calories: 0, protein: 0, fat: 0, carbs: 0 };
  for (const { product, quantity } of content.items) {
    for (const key of Object.keys(totals)) totals[key] += product.nutrients[key] * quantity / 100;
  }
  return totals;
};

export const normalizeCatalogRecipeItem = (value, mode = "public") => {
  if (!record(value) || !isCatalogRecipeId(value.id) || !text(value.ownerUserId, 160) ||
    !Number.isSafeInteger(value.version) || value.version < 1 || !time(value.updatedAt) ||
    !["pending", "approved", "rejected", "withdrawn"].includes(value.status)) return null;
  const content = normalizeCatalogRecipeContent(value.content);
  if (!content) return null;
  const base = { id: value.id, ownerUserId: value.ownerUserId, version: value.version, updatedAt: value.updatedAt, status: value.status, content };
  if (mode === "public") return value.status === "approved" && time(value.publishedAt)
    ? { ...base, status: "approved", publishedAt: value.publishedAt } : null;
  if (!text(value.sourceTemplateId, 160) || (value.reason !== null && !text(value.reason, 500)) ||
    typeof value.hasPublishedVersion !== "boolean") return null;
  return { ...base, sourceTemplateId: value.sourceTemplateId, reason: value.reason, hasPublishedVersion: value.hasPublishedVersion };
};
