import { createHash } from "node:crypto";
import { StateApiError, PlatformApiError } from "./domain.mjs";
import { normalizeCatalogRecipeContent, isCatalogRecipeId, isCatalogRecipeRecord, catalogRecipeTotals } from "../../contracts/catalogRecipe.mjs";

const fail = (code = "STATE_CONFLICT") => { throw new StateApiError(code, "Recipe publication could not be confirmed. Refresh before retrying."); };
const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, stable(value[key])])) : value;
const hash = (value) => createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
const identifier = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 160 && ![...value].some((character) => character.codePointAt(0) < 32);
export const catalogRecipeId = (ownerId, templateId) => `shared-recipe-${hash([ownerId, templateId])}`;
export const assertCatalogRecipeActor = (actor, review = false) => {
  if (!actor || actor.bannedAt || actor.emailVerified === false || (review && !["OWNER", "ADMIN", "MODERATOR"].includes(actor.role))) {
    throw new PlatformApiError("FORBIDDEN", "Recipe access is unavailable.");
  }
};

export const requireCatalogRecipeCommand = (operation, body) => {
  if (!["submit", "withdraw", "approve", "reject"].includes(operation) || !identifier(body?.requestId) ||
    (body.expectedVersion !== null && (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1)) ||
    (operation !== "submit" && body.expectedVersion === null)) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Invalid recipe command.");
  const command = { operation, requestId: body.requestId, expectedVersion: body.expectedVersion };
  if (operation === "submit") {
    const content = normalizeCatalogRecipeContent(body.content);
    if (!content || !identifier(body.sourceTemplateId)) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Check the recipe contents.");
    return { ...command, sourceTemplateId: body.sourceTemplateId, content };
  }
  if (operation === "reject") {
    if (typeof body.reason !== "string" || body.reason.trim().length < 3 || body.reason.length > 500) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "A review reason is required.");
    command.reason = body.reason.trim();
  }
  return command;
};

// Every adapter calls this inside its existing catalog transaction, with fresh user/template reads.
export const transitionCatalogRecipe = (current, publicationId, command, actor, template, now) => {
  const review = command.operation === "approve" || command.operation === "reject";
  assertCatalogRecipeActor(actor, review);
  if (!isCatalogRecipeId(publicationId) || (current && !isCatalogRecipeRecord(current))) fail();
  if (!review && current && current.ownerUserId !== actor.id) throw new PlatformApiError("FORBIDDEN", "This recipe belongs to another account.");
  const envelope = current?.facts?.catalogRecipe;
  if (current && envelope?.schema !== 1) fail("STATE_SYNC_UNAVAILABLE");
  const commandHash = hash({ actorId: actor.id, publicationId, ...command });
  const previous = envelope?.receipts?.find((item) => item.requestId === command.requestId);
  if (previous) { if (previous.commandHash !== commandHash) fail(); return { record: current, replay: true }; }
  if ((current?.version ?? null) !== command.expectedVersion) fail();
  let next = envelope ? { ...envelope } : { schema: 1, sourceTemplateId: command.sourceTemplateId, approved: null, receipts: [] };
  const version = (current?.version ?? 0) + 1;
  if (command.operation === "submit") {
    if (catalogRecipeId(actor.id, command.sourceTemplateId) !== publicationId || (envelope && envelope.sourceTemplateId !== command.sourceTemplateId)) fail();
    const source = template && normalizeCatalogRecipeContent({ ...command.content, mealType: template.mealType, items: template.items });
    if (!source || template.id !== command.sourceTemplateId || hash(source) !== hash(command.content)) fail();
    next = { ...next, content: command.content, status: "pending", reason: null };
  } else {
    if (!current) fail();
    if (review && next.status !== "pending") fail();
    if (command.operation === "approve") next = { ...next, status: "approved", reason: null, approved: { content: next.content, version, publishedAt: now } };
    if (command.operation === "reject") next = { ...next, status: "rejected", reason: command.reason };
    if (command.operation === "withdraw") next = { ...next, status: "withdrawn", approved: null, reason: null };
  }
  next.receipts = [...next.receipts, { requestId: command.requestId, commandHash }].slice(-32);
  const visible = next.approved?.content ?? next.content;
  next.searchTitle = visible.title.toLowerCase();
  const record = { id: publicationId, ownerUserId: current?.ownerUserId ?? actor.id, name: visible.title,
    unit: "g", source: "Recipe", category: "recipe", nutrients: catalogRecipeTotals(visible), facts: { catalogRecipe: next },
    status: next.approved ? "approved" : next.status === "pending" ? "pending" : "rejected",
    version, createdAt: current?.createdAt ?? now, updatedAt: now,
    approvedAt: next.approved?.publishedAt ?? null, approvedByUserId: command.operation === "approve" ? actor.id : current?.approvedByUserId ?? null,
    rejectionReason: next.reason };
  const versionEntry = { id: `${publicationId}:${version}`, productId: publicationId, version, editorUserId: actor.id,
    note: command.operation, snapshot: record, createdAt: now };
  const audit = { id: `recipe-audit:${publicationId}:${version}`, actorUserId: actor.id, actorRole: actor.role,
    action: `catalog.recipe_${command.operation}`, targetType: "catalog_recipe", targetId: publicationId,
    details: { version, status: next.status }, createdAt: now };
  return { record, versionEntry, audit, replay: false };
};

export const projectCatalogRecipe = (record, mode = "public") => {
  const data = record?.facts?.catalogRecipe;
  if (!isCatalogRecipeId(record?.id) || data?.schema !== 1) return null;
  const content = normalizeCatalogRecipeContent(mode === "public" ? data.approved?.content : data.content);
  if (!content) return null;
  if (mode === "public") return data.approved && data.status !== "withdrawn" ? {
    id: record.id, ownerUserId: record.ownerUserId, version: data.approved.version, updatedAt: data.approved.publishedAt,
    status: "approved", content, publishedAt: data.approved.publishedAt,
  } : null;
  return { id: record.id, ownerUserId: record.ownerUserId, version: record.version, updatedAt: record.updatedAt,
    status: data.status, content, sourceTemplateId: data.sourceTemplateId, reason: data.reason,
    hasPublishedVersion: Boolean(data.approved) };
};
