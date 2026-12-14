import { createHash } from "node:crypto";
import { PlatformApiError, StateApiError } from "./domain.mjs";

const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, stable(value[key])])) : value;
const hash = (value) => createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
const unavailable = () => { throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Product submission could not be confirmed."); };
export const requireCatalogRequestId = (requestId) => {
  if (typeof requestId !== "string" || !requestId.trim() || requestId.length > 200 ||
    [...requestId].some((character) => character.codePointAt(0) < 32)) {
    throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "A product submission request id is required.");
  }
  return requestId;
};
const commandContent = ({ ownerUserId, name, brand, barcode, category, imageUrl, unit, source, nutrients, facts }) =>
  ({ ownerUserId, name, brand, barcode, category, imageUrl, unit, source, nutrients, facts });
export const prepareCatalogSubmission = (requestId, product) => {
  requireCatalogRequestId(requestId);
  const id = `food-submission-${hash([product.ownerUserId, requestId])}`;
  return { requestId, product: { ...product, id }, commandHash: hash(commandContent(product)) };
};

// Called only within an adapter transaction, with a freshly read/locked account.
export const transitionCatalogSubmission = ({ actor, command, current, initialSnapshot, count, dailyLimit }) => {
  if (!actor || actor.bannedAt || actor.emailVerified === false || actor.id !== command.product.ownerUserId) {
    throw new PlatformApiError("FORBIDDEN", "Product submission is unavailable.");
  }
  if (current) {
    const receipt = initialSnapshot?.catalogSubmissionReceipt;
    if (current.id !== command.product.id || current.ownerUserId !== actor.id || receipt?.schema !== 1 ||
      receipt.requestId !== command.requestId || receipt.commandHash !== command.commandHash) {
      throw new StateApiError("STATE_CONFLICT", "This product request has different contents.");
    }
    const item = { ...initialSnapshot };
    delete item.catalogSubmissionReceipt;
    const result = { item, acknowledgedRequestId: command.requestId, replay: true };
    confirmCatalogSubmission(result, command);
    return result;
  }
  if (initialSnapshot || !Number.isFinite(count) || !Number.isFinite(dailyLimit) || dailyLimit < 0) unavailable();
  if (count >= dailyLimit) throw new PlatformApiError("SUBMISSION_LIMIT_REACHED", "You reached the daily product submission limit.");
  const item = command.product;
  return {
    item, acknowledgedRequestId: command.requestId, replay: false,
    versionEntry: { id: `${item.id}:1`, productId: item.id, version: 1, editorUserId: actor.id, note: "submitted",
      snapshot: { ...item, catalogSubmissionReceipt: { schema: 1, requestId: command.requestId, commandHash: command.commandHash } }, createdAt: item.createdAt },
    audit: { id: `catalog-submit:${item.id}`, actorUserId: actor.id, actorRole: actor.role, action: "catalog.product_submitted",
      targetType: "catalog_product", targetId: item.id, details: { duplicateCount: command.duplicateCount, status: item.status }, createdAt: item.createdAt },
  };
};

export const confirmCatalogSubmission = (result, command) => {
  if (result?.acknowledgedRequestId !== command.requestId || result.item?.id !== command.product.id ||
    result.item?.ownerUserId !== command.product.ownerUserId || hash(commandContent(result.item)) !== command.commandHash) unavailable();
  return { item: result.item, acknowledgedRequestId: command.requestId };
};
