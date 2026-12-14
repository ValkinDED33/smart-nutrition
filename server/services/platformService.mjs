import {
  PlatformApiError,
  StateApiError,
  createId,
  hasRoleAtLeast,
  isOwnerRole,
  isUserRole,
  toPublicUser,
} from "../lib/domain.mjs";
import { catalogRecipeId, assertCatalogRecipeActor, requireCatalogRecipeCommand, projectCatalogRecipe } from "../lib/catalogRecipes.mjs";
import { isCatalogRecipeId, isCatalogRecipeRecord } from "../../contracts/catalogRecipe.mjs";
import { requireCatalogRequestId, prepareCatalogSubmission, confirmCatalogSubmission } from "../lib/catalogSubmissions.mjs";

const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isStatus = (value) =>
  value === "pending" || value === "approved" || value === "rejected";

const isUnit = (value) => value === "g" || value === "ml" || value === "piece";

const normalizeText = (value, { maxLength = 160, fallback = "" } = {}) => {
  const nextValue = String(value ?? "").trim().replace(/\s+/g, " ");
  return nextValue ? nextValue.slice(0, maxLength) : fallback;
};

const normalizeOptionalText = (value, maxLength = 160) => {
  const nextValue = normalizeText(value, { maxLength });
  return nextValue || null;
};

const toFiniteNumber = (value, fallback = 0) => {
  const nextValue = Number(value);
  return Number.isFinite(nextValue) ? nextValue : fallback;
};

const clampNumber = (value, { min = 0, max = 100000 } = {}) =>
  Math.min(Math.max(value, min), max);

const readListLimit = (value, { fallback = 48, max = 120 } = {}) => {
  const nextValue = Math.trunc(Number(value));

  if (!Number.isFinite(nextValue)) {
    return fallback;
  }

  return clampNumber(nextValue, { min: 1, max });
};

const normalizeSearchQuery = (value) => normalizeText(value, { maxLength: 120 });

const createProductIdentity = (product) =>
  product?.barcode?.replace(/\D/g, "") ||
  `${String(product?.source ?? "").trim().toLowerCase()}-${String(product?.name ?? "")
    .trim()
    .toLowerCase()}-${String(product?.brand ?? "").trim().toLowerCase()}`;

const mergeCatalogProducts = (products) => {
  const merged = new Map();

  products.forEach((product) => {
    const identity = createProductIdentity(product);

    if (!identity || merged.has(identity)) {
      return;
    }

    merged.set(identity, product);
  });

  return [...merged.values()];
};

const normalizeImageUrl = (value) => {
  if (typeof value !== "string") {
    return null;
  }

  const nextValue = value.trim();

  if (!nextValue || nextValue.length > 512000) {
    return null;
  }

  if (/^data:image\/(?:jpeg|jpg|png|webp);base64,/i.test(nextValue)) {
    return nextValue;
  }

  if (nextValue.length > 500) {
    return null;
  }

  try {
    const url = new URL(nextValue);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
};

const assignableRoles = ["USER", "HELPER", "MODERATOR", "ADMIN"];

const toAdminUserSummary = (user) => ({
  ...toPublicUser(user),
  createdAt: user.createdAt,
  lastSessionAt: user.lastSessionAt ?? null,
  hasActiveSession: Boolean(user.hasActiveSession),
});

const canModerate = (role) =>
  role === "NUTRITIONIST" || hasRoleAtLeast(role, "MODERATOR");

const canReviewReports = (role) => role === "HELPER" || canModerate(role);

const canAssignRole = (actorRole, nextRole) => {
  if (!assignableRoles.includes(nextRole)) {
    return false;
  }

  if (isOwnerRole(actorRole)) {
    return true;
  }

  return actorRole === "ADMIN" && nextRole !== "ADMIN";
};

const createPermissions = (role) => ({
  moderateContent: canModerate(role),
  reviewReports: canReviewReports(role),
  reviewCatalog: canModerate(role),
  manageModerators: hasRoleAtLeast(role, "ADMIN"),
  manageAdmins: isOwnerRole(role),
  banUsers: hasRoleAtLeast(role, "ADMIN"),
  manageSystem: hasRoleAtLeast(role, "ADMIN"),
  viewAuditLogs: hasRoleAtLeast(role, "ADMIN"),
  accessAdminCenter: role === "HELPER" || canModerate(role),
});

const assertModerationAccess = (user) => {
  if (!canModerate(user.role)) {
    throw new PlatformApiError("FORBIDDEN", "Moderator access is required.");
  }
};

const assertReportAccess = (user) => {
  if (!canReviewReports(user.role)) {
    throw new PlatformApiError("FORBIDDEN", "Report review access is required.");
  }
};

const assertAdminAccess = (user) => {
  if (!hasRoleAtLeast(user.role, "ADMIN")) {
    throw new PlatformApiError("FORBIDDEN", "Admin access is required.");
  }
};

const normalizeStatusFilters = (status) => {
  if (Array.isArray(status)) {
    return status.filter(isStatus);
  }

  if (typeof status === "string" && status.trim().length > 0) {
    return status
      .split(",")
      .map((item) => item.trim())
      .filter(isStatus);
  }

  return [];
};

const buildCatalogNutrients = (payload, existingNutrients = {}) => {
  const nextNutrients = isRecord(payload?.nutrients)
    ? { ...existingNutrients, ...payload.nutrients }
    : { ...existingNutrients };

  const calories = toFiniteNumber(payload?.calories ?? nextNutrients.calories, NaN);
  const protein = toFiniteNumber(payload?.protein ?? nextNutrients.protein, NaN);
  const fat = toFiniteNumber(payload?.fat ?? nextNutrients.fat, NaN);
  const carbs = toFiniteNumber(payload?.carbs ?? nextNutrients.carbs, NaN);

  if (
    !Number.isFinite(calories) ||
    !Number.isFinite(protein) ||
    !Number.isFinite(fat) ||
    !Number.isFinite(carbs)
  ) {
    throw new PlatformApiError(
      "INVALID_FOOD_SUBMISSION",
      "Calories, protein, fat, and carbs are required."
    );
  }

  nextNutrients.calories = clampNumber(calories);
  nextNutrients.protein = clampNumber(protein);
  nextNutrients.fat = clampNumber(fat);
  nextNutrients.carbs = clampNumber(carbs);

  return nextNutrients;
};

const buildCatalogProduct = (payload, currentUser) => {
  const name = normalizeText(payload?.name, { maxLength: 160 });

  if (!name) {
    throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Product name is required.");
  }

  const now = new Date().toISOString();

  return {
    id: createId("food"),
    ownerUserId: currentUser.id,
    name,
    brand: normalizeOptionalText(payload?.brand, 120),
    barcode: normalizeOptionalText(payload?.barcode, 64),
    category: normalizeOptionalText(payload?.category, 120),
    imageUrl: normalizeImageUrl(payload?.imageUrl ?? payload?.photo),
    unit: isUnit(payload?.unit) ? payload.unit : "g",
    source: "Manual",
    nutrients: buildCatalogNutrients(payload),
    facts: isRecord(payload?.facts) ? payload.facts : undefined,
    status: "pending",
    createdAt: now,
    updatedAt: now,
    approvedAt: null,
    approvedByUserId: null,
    rejectionReason: null,
    version: 1,
  };
};

const createCatalogVersionEntry = (product, editorUserId, note) => ({
  id: createId("food-version"),
  productId: product.id,
  version: product.version,
  editorUserId,
  note,
  snapshot: product,
  createdAt: product.updatedAt,
});

const createAuditDetails = (extra = {}) => ({
  ...extra,
});

const isReportTargetType = (value) =>
  value === "post" ||
  value === "comment" ||
  value === "progress" ||
  value === "recipe" ||
  value === "meal";

const mapAuditLogToContentReport = (entry) => ({
  id: entry.id,
  reporterUserId: entry.actorUserId ?? null,
  reporterName: normalizeText(entry.details?.reporterName, {
    maxLength: 80,
    fallback: "Smart User",
  }),
  targetType: normalizeText(entry.targetType, { maxLength: 40, fallback: "content" }),
  targetId: normalizeText(entry.targetId, { maxLength: 96 }),
  reason: normalizeText(entry.details?.reason, {
    maxLength: 600,
    fallback: "Content reported by user.",
  }),
  status: "open",
  createdAt: entry.createdAt,
});

export const createPlatformService = ({
  platformRepository,
  config,
  cacheRepository = null,
  productLookupService = null,
  communityModeration = null,
}) => {
  const recipeActor = async (user, expectedUserId, review = false) => {
    if (!user?.id || expectedUserId !== user.id) throw new PlatformApiError("FORBIDDEN", "Account changed.");
    const actor = await platformRepository.findUserById(user.id);
    assertCatalogRecipeActor(actor, review); return actor;
  };
  const mutateRecipe = async (user, publicationId, operation, body) => {
    const actor = await recipeActor(user, body?.expectedUserId, operation === "approve" || operation === "reject");
    const command = requireCatalogRecipeCommand(operation, body);
    const id = operation === "submit" ? catalogRecipeId(actor.id, command.sourceTemplateId) : publicationId;
    if (!isCatalogRecipeId(id)) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Invalid publication.");
    if (typeof platformRepository.mutateCatalogRecipe !== "function") throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Recipe publication is unavailable.");
    if (operation === "submit" && command.expectedVersion === null && !await platformRepository.findCatalogProductById(id)) {
      const start = new Date(); start.setUTCHours(0, 0, 0, 0);
      if (await platformRepository.countCatalogProductsByOwnerSince(actor.id, start.toISOString()) >= config.productSubmissionDailyLimit) {
        throw new PlatformApiError("SUBMISSION_LIMIT_REACHED", "Submission limit reached.");
      }
    }
    try {
      const saved = await platformRepository.mutateCatalogRecipe(actor.id, id, command);
      if (!saved?.facts?.catalogRecipe?.receipts?.some((receipt) => receipt.requestId === command.requestId)) throw new Error("Missing publication receipt");
      const item = projectCatalogRecipe(saved, "own");
      if (!item) throw new Error("Missing publication");
      return { viewerUserId: actor.id, acknowledgedRequestId: command.requestId, item };
    } catch (error) {
      if (error instanceof PlatformApiError || error instanceof StateApiError) throw error;
      throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Recipe publication could not be confirmed.");
    }
  };
  const freshReportActor = async (currentUser) => {
    const user = await platformRepository.findUserById(currentUser.id);
    if (!user || user.bannedAt || user.emailVerified === false) {
      throw new PlatformApiError("FORBIDDEN", "Report access is unavailable.");
    }
    assertReportAccess(user);
    return user;
  };
  const reportSummary = (report) => ({
    id: report.id, source: "community", reporterUserId: null, reporterName: "Community",
    targetType: report.messageId ? "community_message" : "community_profile",
    targetId: report.id, reason: "", status: report.status, createdAt: report.createdAt,
  });
  const readCommunityPage = async (query) => {
    if (!communityModeration) return { items: [], nextCommunityCursor: null };
    const after = query.afterCommunity ?? "";
    const status = query.status ?? "open";
    if (!["open", "reviewed", "dismissed", "all"].includes(status)) throw new PlatformApiError("INVALID_CONTENT_REPORT", "Invalid report status.");
    if (typeof after !== "string" || !/^[a-zA-Z0-9_-]{0,96}$/.test(after)) {
      throw new PlatformApiError("INVALID_CONTENT_REPORT", "Invalid report cursor.");
    }
    const limit = readListLimit(query.limit, { fallback: 40, max: 100 });
    const reports = await communityModeration.reports(after, limit + 1, status);
    const items = reports.slice(0, limit);
    return { items: items.map(reportSummary), nextCommunityCursor: reports.length > limit ? items.at(-1).id : null };
  };
  const moderateCommunityReport = async (currentUser, reportId, input = null, expectedUserId = undefined) => {
    if (expectedUserId !== undefined && expectedUserId !== currentUser.id) throw new PlatformApiError("FORBIDDEN", "Account changed.");
    if (!communityModeration) throw new PlatformApiError("REPORT_NOT_FOUND", "Report not found.");
    if (typeof reportId !== "string" || !/^[a-zA-Z0-9_-]{1,96}$/.test(reportId)) {
      throw new PlatformApiError("INVALID_CONTENT_REPORT", "Invalid report.");
    }
    return communityModeration.moderateReport(reportId, currentUser.id, ({ actor, report, message, profile }) => {
      // Private evidence requires content moderation, not the broader HELPER inbox permission.
      if (!actor || actor.bannedAt || actor.emailVerified === false) throw new PlatformApiError("FORBIDDEN", "Report access is unavailable.");
      assertModerationAccess(actor);
      if (!report) throw new PlatformApiError("REPORT_NOT_FOUND", "Report not found.");
      const now = new Date().toISOString();
      let updated = report;
      if (input) {
        if ([report.reporterId, report.targetUserId].includes(actor.id)) throw new PlatformApiError("FORBIDDEN", "An independent moderator must review this report.");
        if (!["reviewed", "dismissed"].includes(input.decision) || input.expectedStatus !== "open" ||
          typeof input.note !== "string" || input.note.trim().length < 3 || input.note.trim().length > 500) {
          throw new PlatformApiError("INVALID_CONTENT_REPORT", "Check the moderation decision.");
        }
        if (report.status !== "open") throw new PlatformApiError("REPORT_CONFLICT", "Report already reviewed.");
        updated = { ...report, status: input.decision, reviewedAt: now, reviewedBy: actor.id, reviewNote: input.note.trim() };
      }
      const evidence = report.messageId
        ? message && !message.deleted && message.conversationId === report.conversationId && message.senderId === report.targetUserId
          ? { type: "message", text: message.text, createdAt: message.createdAt } : null
        : profile ? { type: "profile", displayName: profile.displayName, handle: profile.handle } : null;
      return {
        ...(input ? { report: updated } : {}),
        audit: { id: createId("audit"), actorUserId: actor.id, actorRole: actor.role,
          action: input ? "community.report_reviewed" : "community.report_evidence_viewed",
          targetType: "community_report", targetId: report.id,
          details: input ? { decision: updated.status } : { evidenceAvailable: Boolean(evidence) }, createdAt: now },
        result: { ...reportSummary(updated), reason: report.reason, evidence,
          canDecide: ![report.reporterId, report.targetUserId].includes(actor.id),
          reviewedAt: updated.reviewedAt ?? null, reviewNote: updated.reviewNote ?? null },
      };
    });
  };
  const withCache = async (key, ttlSeconds, producer) => {
    if (!cacheRepository?.enabled) {
      return producer();
    }

    const cachedValue = await cacheRepository.getJson(key).catch(() => null);

    if (cachedValue !== null) {
      return cachedValue;
    }

    const nextValue = await producer();
    await cacheRepository.setJson(key, nextValue, ttlSeconds).catch(() => false);
    return nextValue;
  };

  const findCatalogDuplicates = async (currentUser, query = {}, { fresh = false } = {}) => {
    const options = {
      viewerUserId: currentUser.id,
      name: normalizeSearchQuery(query.name ?? query.search),
      barcode: normalizeSearchQuery(query.barcode),
      limit: readListLimit(query.limit, { fallback: 6, max: 12 }),
      ...(query.excludeProductId ? { excludeProductId: query.excludeProductId } : {}),
    };
    const read = () => platformRepository.findCatalogDuplicateCandidates(options);
    const candidates = await (fresh ? read() : withCache(
      `catalog:duplicates:${JSON.stringify(options)}`,
      config.catalogCacheTtlSeconds ?? 60,
      read
    ));
    return candidates.filter((product) => !isCatalogRecipeRecord(product) &&
      (product.status === "approved" || product.ownerUserId === currentUser.id)).slice(0, options.limit);
  };

  const writeAuditLog = async ({
    actorUserId = null,
    actorRole = "USER",
    action,
    targetType = null,
    targetId = null,
    details = null,
  }) => {
    await platformRepository.createAuditLog({
      id: createId("audit"),
      actorUserId,
      actorRole,
      action,
      targetType,
      targetId,
      details,
      createdAt: new Date().toISOString(),
    });
  };

  const readFreshAdminUserSummary = async (fallbackUser) => {
    const users = await platformRepository.listUsers?.();
    const freshUser = users?.find((item) => item.id === fallbackUser.id);

    return toAdminUserSummary(freshUser ?? fallbackUser);
  };

  return {
    bootstrapAccessControl: async () => {
      if (config.superAdminEmail) {
        const promoteConfiguredOwner =
          platformRepository.promoteUserByEmailToOwner ??
          platformRepository.promoteUserByEmailToSuperAdmin;
        await promoteConfiguredOwner?.(config.superAdminEmail);
      }
    },

    getAccessOverview: (currentUser) => ({
      role: currentUser.role,
      permissions: createPermissions(currentUser.role),
      twoFactorEnabled: Boolean(currentUser.twoFactorEnabled),
      twoFactorRequired: Boolean(currentUser.twoFactorRequired),
    }),

    listVisibleCatalogProducts: async (currentUser, query = {}) => {
      const statuses = normalizeStatusFilters(query.status);
      const options = {
        viewerUserId: currentUser.id,
        includeUnapproved: false,
        statuses,
        search: normalizeSearchQuery(query.search),
        limit: readListLimit(query.limit),
      };
      const cacheKey = `catalog:visible:${JSON.stringify(options)}`;

      return withCache(cacheKey, config.catalogCacheTtlSeconds ?? 60, async () => {
        const catalogProducts = await platformRepository.listCatalogProducts(options);
        const shouldUseExternalLookup =
          productLookupService?.isConfigured?.() &&
          (statuses.length === 0 || statuses.includes("approved")) &&
          catalogProducts.length < options.limit;

        if (!shouldUseExternalLookup) {
          return catalogProducts;
        }

        let externalProducts = [];

        try {
          externalProducts = await productLookupService.searchProducts({
            search: options.search,
            limit: Math.max(options.limit - catalogProducts.length, 1),
          });
        } catch (error) {
          if (catalogProducts.length > 0) {
            return catalogProducts;
          }

          throw error;
        }

        return mergeCatalogProducts([...catalogProducts, ...externalProducts]).slice(
          0,
          options.limit
        );
      });
    },

    listRecipePublications: async (user, mode, query = {}) => {
      const actor = await recipeActor(user, query.expectedUserId, mode === "moderation");
      if (!["public", "own", "moderation"].includes(mode) || (query.afterId && !isCatalogRecipeId(query.afterId)) ||
        typeof (query.search ?? "") !== "string" || (query.search?.length ?? 0) > 160) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Invalid recipe search.");
      if (typeof platformRepository.listCatalogRecipes !== "function") throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Recipe catalog is unavailable.");
      try {
        const rows = await platformRepository.listCatalogRecipes({ mode, ownerId: actor.id, afterId: query.afterId ?? "", search: (query.search ?? "").trim(), limit: 21 });
        const selected = rows.slice(0, 20);
        return { viewerUserId: actor.id, items: selected.map((row) => projectCatalogRecipe(row, mode)).filter(Boolean),
          nextCursor: rows.length > 20 ? selected.at(-1).id : null };
      } catch (error) {
        if (error instanceof PlatformApiError || error instanceof StateApiError) throw error;
        throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Recipe catalog is unavailable.");
      }
    },
    submitRecipePublication: (user, body) => mutateRecipe(user, null, "submit", body),
    getOwnRecipePublication: async (user, sourceTemplateId, expectedUserId) => {
      const actor = await recipeActor(user, expectedUserId);
      if (typeof sourceTemplateId !== "string" || !sourceTemplateId.trim() || sourceTemplateId.length > 160) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Invalid source dish.");
      try {
        const saved = await platformRepository.findCatalogProductById(catalogRecipeId(actor.id, sourceTemplateId));
        return { viewerUserId: actor.id, item: saved ? projectCatalogRecipe(saved, "own") : null };
      } catch (error) {
        if (error instanceof PlatformApiError || error instanceof StateApiError) throw error;
        throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Recipe catalog is unavailable.");
      }
    },
    withdrawRecipePublication: (user, id, body) => mutateRecipe(user, id, "withdraw", body),
    reviewRecipePublication: async (user, id, body) => {
      if (!["approve", "reject"].includes(body?.decision)) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Invalid review decision.");
      return mutateRecipe(user, id, body.decision, body);
    },

    listOwnCatalogProducts: async (currentUser, query = {}) =>
      platformRepository.listCatalogProducts({
        viewerUserId: currentUser.id,
        includeUnapproved: true,
        ownerUserId: currentUser.id,
        statuses: normalizeStatusFilters(query.status),
        search: normalizeSearchQuery(query.search),
        limit: readListLimit(query.limit),
      }),

    findCatalogDuplicates: (currentUser, query = {}) => findCatalogDuplicates(currentUser, query),

    submitCatalogProduct: async (currentUser, payload) => {
      if (payload?.expectedUserId !== undefined && payload.expectedUserId !== currentUser.id) throw new PlatformApiError("FORBIDDEN", "Account changed.");
      const requestId = requireCatalogRequestId(payload?.requestId);
      const command = prepareCatalogSubmission(requestId, buildCatalogProduct(payload, currentUser));
      if (typeof platformRepository.createCatalogSubmission !== "function") throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Product submission is unavailable.");
      const possibleDuplicates = await findCatalogDuplicates(currentUser, {
        name: command.product.name,
        barcode: command.product.barcode ?? "",
        excludeProductId: command.product.id,
        limit: 6,
      }, { fresh: true });
      try {
        const saved = await platformRepository.createCatalogSubmission(currentUser.id, { ...command, duplicateCount: possibleDuplicates.length }, config.productSubmissionDailyLimit);
        return { ...confirmCatalogSubmission(saved, command), possibleDuplicates };
      } catch (error) {
        if (error instanceof PlatformApiError || error instanceof StateApiError) throw error;
        throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Product submission could not be confirmed.");
      }
    },

    listModerationQueue: async (currentUser, query = {}) => {
      assertModerationAccess(currentUser);
      const statuses = normalizeStatusFilters(query.status);

      return platformRepository.listCatalogProducts({
        viewerUserId: currentUser.id,
        includeUnapproved: true,
        statuses: statuses.length > 0 ? statuses : ["pending", "approved", "rejected"],
        search: normalizeSearchQuery(query.search),
        limit: readListLimit(query.limit, { fallback: 80, max: 160 }),
      });
    },

    reviewCatalogProduct: async (currentUser, productId, payload) => {
      assertModerationAccess(currentUser);

      const existingProduct = await platformRepository.findCatalogProductById(productId);

      if (!existingProduct) {
        throw new PlatformApiError("FOOD_NOT_FOUND", "Product submission was not found.");
      }

      if (isCatalogRecipeRecord(existingProduct)) throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Use recipe review.");

      const decision = payload?.decision === "reject" ? "reject" : "approve";
      const now = new Date().toISOString();
      const nextProduct = {
        ...existingProduct,
        name: normalizeText(payload?.name ?? existingProduct.name, { maxLength: 160 }),
        brand: normalizeOptionalText(payload?.brand ?? existingProduct.brand, 120),
        barcode: normalizeOptionalText(payload?.barcode ?? existingProduct.barcode, 64),
        category: normalizeOptionalText(payload?.category ?? existingProduct.category, 120),
        imageUrl: normalizeImageUrl(
          payload?.imageUrl ?? payload?.photo ?? existingProduct.imageUrl
        ),
        unit: isUnit(payload?.unit) ? payload.unit : existingProduct.unit,
        source: existingProduct.source,
        nutrients: buildCatalogNutrients(payload ?? {}, existingProduct.nutrients),
        facts: isRecord(payload?.facts) ? payload.facts : existingProduct.facts,
        status: decision === "approve" ? "approved" : "rejected",
        updatedAt: now,
        approvedAt: decision === "approve" ? now : null,
        approvedByUserId: decision === "approve" ? currentUser.id : null,
        rejectionReason:
          decision === "reject"
            ? normalizeOptionalText(payload?.reason ?? payload?.rejectionReason, 240)
            : null,
        version: existingProduct.version + 1,
      };

      const updatedProduct = await platformRepository.updateCatalogProduct(nextProduct);
      await platformRepository.createCatalogProductVersion(
        createCatalogVersionEntry(
          updatedProduct ?? nextProduct,
          currentUser.id,
          decision === "approve" ? "approved" : "rejected"
        )
      );

      await writeAuditLog({
        actorUserId: currentUser.id,
        actorRole: currentUser.role,
        action:
          decision === "approve"
            ? "catalog.product_approved"
            : "catalog.product_rejected",
        targetType: "catalog_product",
        targetId: nextProduct.id,
        details: createAuditDetails({
          previousStatus: existingProduct.status,
          nextStatus: nextProduct.status,
          rejectionReason: nextProduct.rejectionReason,
        }),
      });

      return updatedProduct ?? nextProduct;
    },

    listAuditLogs: async (currentUser, query = {}) => {
      assertAdminAccess(currentUser);

      return platformRepository.listAuditLogs(
        readListLimit(query.limit, { fallback: 80, max: 200 })
      );
    },

    createContentReport: async (currentUser, payload) => {
      const targetType = isReportTargetType(payload?.targetType)
        ? payload.targetType
        : "post";
      const targetId = normalizeText(payload?.targetId, { maxLength: 96 });
      const reason = normalizeText(payload?.reason, { maxLength: 600 });

      if (!targetId || !reason) {
        throw new PlatformApiError(
          "INVALID_CONTENT_REPORT",
          "Report target and reason are required."
        );
      }

      const entry = {
        id: createId("report"),
        actorUserId: currentUser.id,
        actorRole: currentUser.role,
        action: "content.report_created",
        targetType,
        targetId,
        details: {
          reason,
          reporterName: normalizeText(payload?.reporterName ?? currentUser.name, {
            maxLength: 80,
            fallback: "Smart User",
          }),
        },
        createdAt: new Date().toISOString(),
      };

      await platformRepository.createAuditLog(entry);
      return mapAuditLogToContentReport(entry);
    },

    listContentReportsPage: async (currentUser, query = {}) => {
      if (query.expectedUserId !== undefined && query.expectedUserId !== currentUser.id) throw new PlatformApiError("FORBIDDEN", "Account changed.");
      const actor = await freshReportActor(currentUser);
      const page = await readCommunityPage(query);
      const legacyItems = query.afterCommunity || ["reviewed", "dismissed"].includes(query.status) ? [] :
        (await platformRepository.listContentReportLogs(200)).map(mapAuditLogToContentReport);
      return { ...page, items: [...page.items, ...legacyItems].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        canReviewCommunity: canModerate(actor.role) };
    },
    getCommunityReport: (currentUser, reportId, expectedUserId) => moderateCommunityReport(currentUser, reportId, null, expectedUserId),
    reviewCommunityReport: async (currentUser, reportId, input) => {
      if (!isRecord(input)) throw new PlatformApiError("INVALID_CONTENT_REPORT", "Check the moderation decision.");
      return moderateCommunityReport(currentUser, reportId, input, input.expectedUserId);
    },

    listUsers: async (currentUser) => {
      assertAdminAccess(currentUser);

      return (await platformRepository.listUsers()).map(toAdminUserSummary);
    },

    updateUserRole: async (currentUser, targetUserId, payload) => {
      assertAdminAccess(currentUser);

      const nextRole = payload?.role;

      if (!isUserRole(nextRole) || !assignableRoles.includes(nextRole)) {
        throw new PlatformApiError(
          "INVALID_ROLE",
          "Role must be USER, HELPER, MODERATOR, or ADMIN."
        );
      }

      const targetUser = await platformRepository.findUserById(targetUserId);

      if (!targetUser) {
        throw new PlatformApiError("USER_NOT_FOUND", "Target user was not found.");
      }

      if (targetUser.id === currentUser.id || isOwnerRole(targetUser.role)) {
        throw new PlatformApiError(
          "ROLE_CHANGE_NOT_ALLOWED",
          "This account cannot be changed from the admin center."
        );
      }

      if (!canAssignRole(currentUser.role, nextRole)) {
        throw new PlatformApiError(
          "ROLE_CHANGE_NOT_ALLOWED",
          "This role change is not allowed for the current account."
        );
      }

      if (currentUser.role === "ADMIN" && hasRoleAtLeast(targetUser.role, "ADMIN")) {
        throw new PlatformApiError(
          "ROLE_CHANGE_NOT_ALLOWED",
          "Admins cannot change other admins or owners."
        );
      }

      const updatedUser = await platformRepository.updateUserRole({
        userId: targetUserId,
        role: nextRole,
        twoFactorRequired: nextRole === "ADMIN",
      });

      await writeAuditLog({
        actorUserId: currentUser.id,
        actorRole: currentUser.role,
        action: "access.role_updated",
        targetType: "user",
        targetId: targetUserId,
        details: createAuditDetails({
          previousRole: targetUser.role,
          nextRole,
        }),
      });

      return readFreshAdminUserSummary(updatedUser);
    },

    updateUserBan: async (currentUser, targetUserId, payload) => {
      assertAdminAccess(currentUser);

      const targetUser = await platformRepository.findUserById(targetUserId);

      if (!targetUser) {
        throw new PlatformApiError("USER_NOT_FOUND", "Target user was not found.");
      }

      if (isOwnerRole(targetUser.role) || targetUser.id === currentUser.id) {
        throw new PlatformApiError(
          "ROLE_CHANGE_NOT_ALLOWED",
          "This account cannot be banned from the admin center."
        );
      }

      if (currentUser.role === "ADMIN" && targetUser.role === "ADMIN") {
        throw new PlatformApiError(
          "ROLE_CHANGE_NOT_ALLOWED",
          "Admins cannot ban other admins."
        );
      }

      const shouldBan = Boolean(payload?.banned);
      const reason = shouldBan
        ? normalizeOptionalText(payload?.reason ?? "Admin action", 240) ?? "Admin action"
        : null;
      const updatedUser = await platformRepository.updateUserBan({
        userId: targetUserId,
        bannedAt: shouldBan ? new Date().toISOString() : null,
        bannedReason: reason,
      });

      await writeAuditLog({
        actorUserId: currentUser.id,
        actorRole: currentUser.role,
        action: shouldBan ? "access.user_banned" : "access.user_unbanned",
        targetType: "user",
        targetId: targetUserId,
        details: createAuditDetails({
          reason,
        }),
      });

      return readFreshAdminUserSummary(updatedUser);
    },
  };
};
