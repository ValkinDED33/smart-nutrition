import crypto from "node:crypto";
import { normalizeOnboardingDraft } from "../../contracts/onboardingDraft.mjs";
import { createEmptyNutrients, StateApiError } from "../lib/domain.mjs";
import { requireMealEntryCommand, requireMealIntakeCommand } from "../lib/mealEntryDrafts.mjs";

const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const requireNonEmptyString = (value, code, message) => {
  const normalized = String(value ?? "").trim();

  if (!normalized) {
    throw new StateApiError(code, message);
  }

  return normalized;
};

const requireRecord = (value, code, message) => {
  if (!isRecord(value)) {
    throw new StateApiError(code, message);
  }

  return value;
};

const requireEntries = (value) => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new StateApiError(
      "INVALID_MEAL_ENTRIES",
      "Meal entries payload must contain at least one entry."
    );
  }

  return value;
};

const mealTypes = new Set(["breakfast", "lunch", "dinner", "snack"]);
const intakeSources = new Set(["barcode", "search", "manual", "recommendation", "photo"]);
const productCatalogStatuses = new Set(["pending", "approved", "rejected", "personal"]);
const CATALOG_SUBMISSION_RETRY_MESSAGE =
  "Catalog review is temporarily unavailable. The meal was saved; try catalog submission again later.";

const toSafeIdPart = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);

const createIntakeEntryId = (idempotencyKey) => {
  const safeKey = toSafeIdPart(idempotencyKey);

  if (safeKey) {
    return `meal-intake-${safeKey}`;
  }

  return `meal-intake-${crypto.randomUUID()}`;
};

const toNumber = (value) => {
  const nextValue = Number(value);
  return Number.isFinite(nextValue) ? nextValue : 0;
};

const normalizeNutrients = (value) => {
  const raw = isRecord(value) ? value : {};
  const nutrients = createEmptyNutrients();

  Object.keys(nutrients).forEach((key) => {
    nutrients[key] = Math.min(Math.max(toNumber(raw[key]), 0), 100000);
  });

  return nutrients;
};

const requireProductPayload = (value) => {
  const product = requireRecord(value, "INVALID_PRODUCT", "Product payload is required.");
  const id = String(product.id ?? "").trim() || `manual-${crypto.randomUUID()}`;
  const name = String(product.name ?? "").trim().replace(/\s+/g, " ").slice(0, 160);

  if (!name) {
    throw new StateApiError("INVALID_PRODUCT", "Product name is required.");
  }

  const nutrients = normalizeNutrients(product.nutrients);

  if (
    nutrients.calories <= 0 &&
    nutrients.protein <= 0 &&
    nutrients.fat <= 0 &&
    nutrients.carbs <= 0
  ) {
    throw new StateApiError(
      "INVALID_PRODUCT_NUTRITION",
      "Product nutrition must include calories or macros."
    );
  }

  return {
    id,
    name,
    unit: ["g", "ml", "piece"].includes(product.unit) ? product.unit : "g",
    source: ["USDA", "OpenFoodFacts", "Manual", "Recipe"].includes(product.source)
      ? product.source
      : "Manual",
    nutrients,
    brand: String(product.brand ?? "").trim().slice(0, 120) || undefined,
    barcode: String(product.barcode ?? "").trim().slice(0, 64) || undefined,
    category: String(product.category ?? "").trim().slice(0, 120) || undefined,
    imageUrl: String(product.imageUrl ?? "").trim().slice(0, 1700000) || undefined,
    status: productCatalogStatuses.has(product.status) ? product.status : undefined,
    facts: isRecord(product.facts) ? product.facts : undefined,
  };
};

const requireProductIntakeRequest = (body) => {
  const request = requireRecord(
    body,
    "INVALID_PRODUCT_INTAKE",
    "Product intake payload is required."
  );
  const source = String(request.source ?? "").trim();
  const mealType = String(request.mealType ?? request.mealTarget?.mealType ?? "snack").trim();
  const quantity = toNumber(request.quantity ?? request.mealTarget?.quantity);
  const idempotencyKey = String(request.idempotencyKey ?? "").trim();
  const options = isRecord(request.options) ? request.options : {};

  if (!intakeSources.has(source)) {
    throw new StateApiError("INVALID_INTAKE_SOURCE", "Product intake source is invalid.");
  }

  if (!mealTypes.has(mealType)) {
    throw new StateApiError("INVALID_MEAL_TYPE", "Meal type is invalid.");
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new StateApiError("INVALID_QUANTITY", "Meal quantity must be positive.");
  }

  if (!idempotencyKey) {
    throw new StateApiError("INVALID_IDEMPOTENCY_KEY", "Idempotency key is required.");
  }

  return {
    source,
    mealType,
    quantity: Math.min(Math.max(quantity, 0.1), 100000),
    eatenAt:
      typeof request.eatenAt === "string" && request.eatenAt.trim()
        ? request.eatenAt.trim()
        : new Date().toISOString(),
    product: request.product ? requireProductPayload(request.product) : null,
    barcode: String(request.barcode ?? "").replace(/\D/g, ""),
    query: String(request.query ?? "").trim().slice(0, 120),
    idempotencyKey,
    options: {
      saveToLibrary: options.saveToLibrary === true,
      submitToCatalog: options.submitToCatalog === true,
    },
  };
};

const requireMealProductBucket = (bucket) => {
  if (bucket !== "saved" && bucket !== "recent") {
    throw new StateApiError(
      "INVALID_BUCKET",
      "Meal product bucket must be either 'saved' or 'recent'."
    );
  }

  return bucket;
};

const requireWaterState = (value) =>
  requireRecord(value, "INVALID_WATER_STATE", "Water state payload is required.");
const requireProfileState = (value) =>
  requireRecord(value, "INVALID_PROFILE_STATE", "Profile state payload is required.");
const requireMealState = (value) =>
  requireRecord(value, "INVALID_MEAL_STATE", "Meal state payload is required.");
const requireFridgeState = (value) =>
  requireRecord(value, "INVALID_FRIDGE_STATE", "Fridge state payload is required.");
const requireCommunityState = (value) =>
  requireRecord(value, "INVALID_COMMUNITY_STATE", "Community state payload is required.");
const requireCompanionState = (value) =>
  requireRecord(value, "INVALID_COMPANION_STATE", "Companion state payload is required.");

const requireSnapshot = (value) => {
  const snapshot = requireRecord(value, "INVALID_STATE", "Full state snapshot is required.");

  return {
    profile: requireProfileState(snapshot.profile),
    meal: requireMealState(snapshot.meal),
    water: requireWaterState(snapshot.water),
    fridge: requireFridgeState(snapshot.fridge),
    community: requireCommunityState(snapshot.community),
    companion: requireCompanionState(snapshot.companion),
  };
};

const requireSavedState = (value) =>
  requireRecord(value, "STATE_SYNC_UNAVAILABLE", "Cloud write did not return confirmed state.");

export const createStateService = ({ stateRepository }) => {
  const mutateMealEntry = async (user, operation, entryId, body, syncContext) => {
    const command = requireMealEntryCommand(operation, entryId, body, syncContext);
    if (typeof stateRepository.mutateMealEntry !== "function") throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Meal entry drafts are not supported by this storage adapter.");
    return requireSavedState(await stateRepository.mutateMealEntry(user.id, command, syncContext));
  };
  const mutateMealIntakeDraft = async (user, operation, draftId, body, syncContext) => {
    const command = requireMealIntakeCommand(operation, draftId, body, syncContext);
    if (typeof stateRepository.mutateMealIntakeDraft !== "function") throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Product intake drafts are not supported by this storage adapter.");
    return requireSavedState(await stateRepository.mutateMealIntakeDraft(user.id, command, syncContext));
  };
  const prepareProfile = async (user, value) => {
    const profile = requireProfileState(value);
    if (!profile.onboardingDraft) return profile;
    const draft = normalizeOnboardingDraft(profile.onboardingDraft, user.id);
    if (!draft) throw new StateApiError("INVALID_PROFILE_STATE", "Invalid account-scoped onboarding draft.");
    if (profile.assistant?.onboarding?.completedAt) return { ...profile, onboardingDraft: null };
    const current = await stateRepository.getProfileStateByUserId(user.id, user);
    if (current?.assistant?.onboarding?.completedAt) throw new StateApiError("STATE_CONFLICT", "Onboarding was completed. Reload the saved profile.");
    return { ...profile, onboardingDraft: { ...draft, updatedAt: new Date().toISOString() } };
  };
  const service = {
  getSnapshot: async (user) => stateRepository.getSnapshotByUserId(user.id, user),

  getSnapshotMeta: async (user) => stateRepository.getSnapshotMetaByUserId(user.id),

  saveSnapshot: async (user, snapshot, syncContext = undefined) => {
    const nextSnapshot = requireSnapshot(snapshot);
    nextSnapshot.profile = await prepareProfile(user, nextSnapshot.profile);

    return requireSavedState(await stateRepository.upsertSnapshot(user.id, {
      ...nextSnapshot,
      updatedAt: new Date().toISOString(),
    }, syncContext));
  },

  getProfileState: async (user) => stateRepository.getProfileStateByUserId(user.id, user),

  saveProfileState: async (user, profileState, syncContext = undefined) =>
    requireSavedState(await stateRepository.upsertProfileState(
      user.id,
      await prepareProfile(user, profileState),
      syncContext
    )),

  getMealState: async (user) => stateRepository.getMealStateByUserId(user.id),

  saveMealEntryDraft: (user, entryId, body, syncContext) => mutateMealEntry(user, "save", entryId, body, syncContext),
  discardMealEntryDraft: (user, entryId, body, syncContext) => mutateMealEntry(user, "discard", entryId, body, syncContext),
  updateMealEntry: (user, entryId, body, syncContext) => mutateMealEntry(user, "apply", entryId, body, syncContext),
  saveMealIntakeDraft: (user, draftId, body, syncContext) => mutateMealIntakeDraft(user, "save", draftId, body, syncContext),
  discardMealIntakeDraft: (user, draftId, body, syncContext) => mutateMealIntakeDraft(user, "discard", draftId, body, syncContext),

  getMealStateReceipt: async (user) => {
    try {
      const receipt = await stateRepository.getMealStateReceiptByUserId?.(user.id);
      if (!isRecord(receipt?.meal) || !Array.isArray(receipt.meal.items) ||
        !Number.isFinite(Date.parse(receipt?.meta?.updatedAt ?? "")) ||
        !Number.isFinite(Date.parse(receipt?.meta?.mealUpdatedAt ?? ""))) {
        throw new Error("Unconfirmed meal receipt");
      }
      return receipt;
    } catch (error) {
      if (error instanceof StateApiError) throw error;
      throw new StateApiError("STATE_SYNC_UNAVAILABLE", "The saved diary could not be confirmed. Refresh before retrying.");
    }
  },

  saveMealState: async (user, mealState, syncContext = undefined) =>
    requireSavedState(await stateRepository.upsertMealState(user.id, requireMealState(mealState), syncContext)),

  getWaterState: async (user) => stateRepository.getWaterStateByUserId(user.id),

  saveWaterState: async (user, waterState, syncContext = undefined) =>
    requireSavedState(await stateRepository.upsertWaterState(user.id, requireWaterState(waterState), syncContext)),

  getFridgeState: async (user) => stateRepository.getFridgeStateByUserId(user.id),

  saveFridgeState: async (user, fridgeState, syncContext = undefined) =>
    requireSavedState(await stateRepository.upsertFridgeState(
      user.id,
      requireFridgeState(fridgeState),
      syncContext
    )),

  getCommunityState: async (user) => stateRepository.getCommunityStateByUserId(user.id),

  saveCommunityState: async (user, communityState, syncContext = undefined) =>
    requireSavedState(await stateRepository.upsertCommunityState(
      user.id,
      requireCommunityState(communityState),
      syncContext
    )),

  getCompanionState: async (user) => stateRepository.getCompanionStateByUserId(user.id),

  saveCompanionState: async () => {
    throw new StateApiError("COMPANION_UPGRADE_REQUIRED", "Refresh the application to update your companion.");
  },

  addMealEntries: async (user, requestBody, syncContext = undefined) =>
    stateRepository.addMealEntries(user.id, requireEntries(requestBody?.entries), syncContext),

  addProductIntake: async (
    user,
    requestBody,
    { resolveProduct, submitCatalog } = {},
    syncContext = undefined
  ) => {
    const intake = requireProductIntakeRequest(requestBody);
    let product = intake.product;

    if (!product && resolveProduct) {
      product = await resolveProduct({
        barcode: intake.barcode,
        query: intake.query,
        source: intake.source,
      });
    }

    if (!product) {
      throw new StateApiError("PRODUCT_NOT_FOUND", "Product could not be resolved.");
    }

    product = requireProductPayload(product);

    const entry = {
      id: createIntakeEntryId(intake.idempotencyKey),
      product,
      quantity: intake.quantity,
      mealType: intake.mealType,
      eatenAt: intake.eatenAt,
      origin: intake.source === "barcode" ? "barcode" : "manual",
    };

    let catalogStatus = {
      requested: intake.options.submitToCatalog,
      requestId: intake.options.submitToCatalog ? intake.idempotencyKey : null,
      accepted: false,
      failed: false,
      retryable: false,
      message: null,
    };

    const completion = requestBody.draftCompletion;
    let meal;
    if (completion !== undefined) {
      requireRecord(completion, "INVALID_MEAL_DRAFT", "Invalid product intake draft completion.");
      if (syncContext?.baseVersion != null && syncContext.baseVersion !== completion.baseVersion) {
        throw new StateApiError("STATE_CONFLICT", "Draft completion version differs from the request version.");
      }
      meal = await mutateMealIntakeDraft(user, "apply", completion.draftId, {
        requestId: intake.idempotencyKey,
        expectedRevision: completion.expectedRevision,
        input: { product, quantityInput: String(intake.quantity), mealType: intake.mealType, origin: entry.origin },
        entry: { id: entry.id, ...(requestBody.eatenAt === undefined ? {} : { eatenAt: requestBody.eatenAt }) },
      }, { ...syncContext, baseVersion: completion.baseVersion });
    } else {
      meal = await stateRepository.addMealEntries(user.id, [entry], syncContext);
    }
    if (!Array.isArray(meal?.items) || !meal.items.some((item) => item.id === entry.id)) {
      throw new StateApiError("STATE_SYNC_UNAVAILABLE", "The product intake could not be confirmed. Refresh before retrying.");
    }

    let libraryWriteFailed = false;
    if (intake.options.saveToLibrary) {
      try { await stateRepository.upsertMealProduct(user.id, "saved", product, undefined); }
      catch { libraryWriteFailed = true; }
    }

    if (intake.options.submitToCatalog && submitCatalog) {
      try {
        const receipt = await submitCatalog(product, intake.idempotencyKey);
        if (receipt?.acknowledgedRequestId !== intake.idempotencyKey || receipt.item?.ownerUserId !== user.id) {
          throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Catalog submission could not be confirmed.");
        }
        catalogStatus = {
          requested: true,
          requestId: intake.idempotencyKey,
          acknowledgedRequestId: receipt.acknowledgedRequestId,
          accepted: true,
          failed: false,
          retryable: false,
          message: null,
        };
      } catch {
        catalogStatus = {
          requested: true,
          requestId: intake.idempotencyKey,
          accepted: false,
          failed: true,
          retryable: true,
          message: CATALOG_SUBMISSION_RETRY_MESSAGE,
        };
      }
    }

    let canonicalMeal = meal;
    try {
      const latestMeal = await stateRepository.getMealStateByUserId(user.id);
      if (Array.isArray(latestMeal?.items)) canonicalMeal = latestMeal;
    } catch { /* The confirmed write remains authoritative if a secondary refresh fails. */ }
    const canonicalEntry = canonicalMeal.items.find((item) => item.id === entry.id);
    const mealAdded = Boolean(canonicalEntry);
    const librarySaved = intake.options.saveToLibrary && !libraryWriteFailed
      ? canonicalMeal?.savedProducts?.some((item) => item.id === product.id) === true
      : false;

    return {
      ok: true,
      meal: canonicalMeal ?? meal,
      entry: canonicalEntry ?? entry,
      product,
      outcomes: {
        mealAdded,
        librarySaved,
        catalogAccepted: catalogStatus.accepted,
        catalogFailedRetryable: catalogStatus.failed && catalogStatus.retryable,
      },
      catalog: catalogStatus,
    };
  },

  removeMealEntry: async (user, entryId, syncContext = undefined) =>
    stateRepository.removeMealEntry(
      user.id,
      requireNonEmptyString(entryId, "INVALID_MEAL_ENTRY_ID", "Meal entry id is required."),
      syncContext
    ),

  addMealTemplate: async (user, template, syncContext = undefined) =>
    stateRepository.addMealTemplate(
      user.id,
      requireRecord(template, "INVALID_MEAL_TEMPLATE", "Meal template payload is required."),
      syncContext
    ),

  deleteMealTemplate: async (user, templateId, syncContext = undefined) =>
    stateRepository.deleteMealTemplate(
      user.id,
      requireNonEmptyString(
        templateId,
        "INVALID_MEAL_TEMPLATE_ID",
        "Meal template id is required."
      ),
      syncContext
    ),

  upsertMealProduct: async (user, bucket, product, syncContext = undefined) =>
    stateRepository.upsertMealProduct(
      user.id,
      requireMealProductBucket(bucket),
      requireRecord(product, "INVALID_MEAL_PRODUCT", "Meal product payload is required."),
      syncContext
    ),

  removeMealProduct: async (user, bucket, productKey, syncContext = undefined) =>
    stateRepository.removeMealProduct(
      user.id,
      requireMealProductBucket(bucket),
      requireNonEmptyString(
        productKey,
        "INVALID_MEAL_PRODUCT_KEY",
        "Meal product key is required."
      ),
      syncContext
    ),
  };

  if (typeof stateRepository.upsertUserProfileAndState === "function") {
    service.saveProfileStateWithUser = async (
      user,
      profileState,
      nextUser,
      syncContext = undefined
    ) =>
      stateRepository.upsertUserProfileAndState(
        user.id,
        await prepareProfile(user, profileState),
        nextUser,
        syncContext
      );
  }

  if (typeof stateRepository.reconcileCompanionProgress === "function") {
    service.reconcileCompanionProgress = async (user) =>
      requireSavedState(await stateRepository.reconcileCompanionProgress(user.id));
    service.selectCompanionItem = async (user, body) => {
      if (!isRecord(body) || Object.keys(body).some((key) => key !== "itemId") ||
          typeof body.itemId !== "string" || !/^[a-zA-Z0-9_-]{1,96}$/.test(body.itemId)) {
        throw new StateApiError("INVALID_COMPANION_ACTION", "Choose a valid appearance.");
      }
      return requireSavedState(await stateRepository.selectCompanionItem(user.id, body.itemId));
    };
  }

  return service;
};
