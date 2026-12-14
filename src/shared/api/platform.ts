import type {
  AccessOverview,
  AdminPlatformStats,
  AdminUserSummary,
  AuditLogEntry,
  CatalogProductItem,
  CatalogProductSubmissionPayload,
  CatalogSubmissionResponse,
  ContentReportItem,
  ContentReportPayload,
  ContentReportsPage,
  CommunityReportDetail,
} from "../types/platform";
import type { AssignableUserRole } from "@domain/user/roles";
import { getRemoteAuthBaseUrl } from "./auth";
import { createRemoteProfileSaveScope, RemoteRequestError, requestRemote, type RemoteProfileSaveScope } from "./authRemote";
import { AuthApiError } from "./authProvider";
import { captureRemoteStateOwner } from "../lib/remoteStateCache";
import { isCatalogRecipeId, isCatalogRecipeRecord, normalizeCatalogRecipeItem, type CatalogRecipeItem, type CatalogRecipePage, type CatalogRecipeCommand, type CatalogRecipeReceipt } from "../../../contracts/catalogRecipe.mjs";

export class PlatformApiError extends Error {
  code: string;
  status: number | null;

  constructor(code: string, message: string, status: number | null = null) {
    super(message);
    this.name = "PlatformApiError";
    this.code = code;
    this.status = status;
  }
}

const PLATFORM_ERROR_MESSAGES = {
  REMOTE_API_UNAVAILABLE:
    "The cloud service is temporarily unavailable. Try again later.",
  UNAUTHORIZED: "Sign in again before using platform tools.",
  FORBIDDEN: "Your account does not have access to this platform action.",
  NOT_FOUND: "This platform item is no longer available.",
  VALIDATION_ERROR: "Check the platform form and try again.",
  CONFLICT: "This platform item changed in the cloud. Refresh and try again.",
  TOO_MANY_REQUESTS: "Too many platform requests. Wait a moment and try again.",
  PLATFORM_REQUEST_FAILED: "The platform action could not be completed.",
} as const;

const getPlatformErrorMessage = (code: string, status: number) => {
  switch (code) {
    case "REMOTE_API_UNAVAILABLE":
      return PLATFORM_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE;
    case "UNAUTHORIZED":
      return PLATFORM_ERROR_MESSAGES.UNAUTHORIZED;
    case "FORBIDDEN":
      return PLATFORM_ERROR_MESSAGES.FORBIDDEN;
    case "NOT_FOUND":
      return PLATFORM_ERROR_MESSAGES.NOT_FOUND;
    case "VALIDATION_ERROR":
      return PLATFORM_ERROR_MESSAGES.VALIDATION_ERROR;
    case "CONFLICT":
      return PLATFORM_ERROR_MESSAGES.CONFLICT;
    case "TOO_MANY_REQUESTS":
      return PLATFORM_ERROR_MESSAGES.TOO_MANY_REQUESTS;
    case "PLATFORM_REQUEST_FAILED":
      return PLATFORM_ERROR_MESSAGES.PLATFORM_REQUEST_FAILED;
    default:
      break;
  }

  if (status === 401) {
    return PLATFORM_ERROR_MESSAGES.UNAUTHORIZED;
  }

  if (status === 403) {
    return PLATFORM_ERROR_MESSAGES.FORBIDDEN;
  }

  if (status === 404) {
    return PLATFORM_ERROR_MESSAGES.NOT_FOUND;
  }

  if (status === 409) {
    return PLATFORM_ERROR_MESSAGES.CONFLICT;
  }

  if (status === 422) {
    return PLATFORM_ERROR_MESSAGES.VALIDATION_ERROR;
  }

  if (status === 429) {
    return PLATFORM_ERROR_MESSAGES.TOO_MANY_REQUESTS;
  }

  if (status >= 500) {
    return PLATFORM_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE;
  }

  return PLATFORM_ERROR_MESSAGES.PLATFORM_REQUEST_FAILED;
};

const requestPlatform = async <T>(
  pathname: string,
  options: RequestInit = {}
): Promise<T> => {
  const baseUrl = getRemoteAuthBaseUrl();

  if (!baseUrl) {
    throw new PlatformApiError(
      "REMOTE_API_UNAVAILABLE",
      PLATFORM_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE
    );
  }

  const response = await fetch(buildPlatformUrl(baseUrl, pathname), {
    ...options,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
  } & T;

  if (!response.ok) {
    const code: string = payload.code ?? "PLATFORM_REQUEST_FAILED";

    throw new PlatformApiError(
      code,
      getPlatformErrorMessage(code, response.status),
      response.status
    );
  }

  return payload;
};

const buildPlatformUrl = (baseUrl: string, pathname: string) => {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  const normalizedPathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const pathForBase = /\/api$/i.test(normalizedBaseUrl)
    ? normalizedPathname.replace(/^\/api(?=\/|$)/i, "") || "/"
    : normalizedPathname;

  return `${normalizedBaseUrl}${pathForBase}`;
};

export const getPlatformAccessOverview = () =>
  requestPlatform<AccessOverview>("/api/access");

const isCatalogProductItem = (value: unknown): value is CatalogProductItem => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Partial<CatalogProductItem>;
  return Boolean(typeof item.id === "string" && item.id.length > 0 && !isCatalogRecipeRecord(item) &&
    typeof item.ownerUserId === "string" && item.ownerUserId.length > 0 && typeof item.name === "string" && item.name.trim() &&
    ["pending", "approved", "rejected"].includes(item.status ?? "") && ["g", "ml", "piece"].includes(item.unit ?? "") &&
    ["Manual", "Recipe", "USDA", "OpenFoodFacts"].includes(item.source ?? "") &&
    typeof item.version === "number" && Number.isSafeInteger(item.version) && item.version > 0 &&
    typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt)) &&
    typeof item.updatedAt === "string" && Number.isFinite(Date.parse(item.updatedAt)) && item.nutrients &&
    [item.nutrients.calories, item.nutrients.protein, item.nutrients.fat, item.nutrients.carbs]
      .every((number) => typeof number === "number" && Number.isFinite(number) && number >= 0));
};
const assertCatalogViewer = (viewerUserId: unknown, owner: PlatformOwner) => {
  if (!owner.isCurrent() || !owner.ownerUserId || viewerUserId !== owner.ownerUserId) throw invalidPlatformReceipt();
};
const readCatalogItems = (items: unknown, owner: PlatformOwner, ownOnly = false): CatalogProductItem[] => {
  if (!Array.isArray(items) || !items.every(isCatalogProductItem) || items.some((item) =>
    ownOnly ? item.ownerUserId !== owner.ownerUserId : item.status !== "approved" && item.ownerUserId !== owner.ownerUserId) ||
    new Set(items.map((item) => item.id)).size !== items.length) throw invalidPlatformReceipt();
  return items;
};

export const listOwnCatalogSubmissions = async (owner = captureRemoteStateOwner(), signal?: AbortSignal) => {
  const data = await requestReport<{ viewerUserId: string; items: unknown }>(
    ownerBoundPlatformPath("/foods/submissions", owner), { signal }, platformOwnerScope(owner, signal));
  assertCatalogViewer(data?.viewerUserId, owner);
  return readCatalogItems(data.items, owner, true);
};

export const findCatalogDuplicateCandidates = async ({
  name,
  barcode = "",
  limit = 6,
}: {
  name: string;
  barcode?: string;
  limit?: number;
}, owner = captureRemoteStateOwner(), signal?: AbortSignal) => {
  const params = new URLSearchParams({
    name,
    barcode,
    limit: String(limit),
  });

  const data = await requestReport<{ viewerUserId: string; items: unknown }>(
    ownerBoundPlatformPath("/foods/duplicates", owner, Object.fromEntries(params)), { signal }, platformOwnerScope(owner, signal));
  assertCatalogViewer(data?.viewerUserId, owner);
  return readCatalogItems(data.items, owner);
};

export const submitCatalogSubmission = async (
  payload: CatalogProductSubmissionPayload,
  owner = captureRemoteStateOwner()
): Promise<CatalogSubmissionResponse> => {
  const frozen = JSON.parse(JSON.stringify(payload)) as CatalogProductSubmissionPayload;
  if (typeof frozen.requestId !== "string" || !frozen.requestId.trim() || frozen.requestId.length > 200 ||
    [...frozen.requestId].some((character) => character.codePointAt(0)! < 32)) throw invalidPlatformReceipt();
  const data = await requestReport<CatalogSubmissionResponse & { viewerUserId: string }>(ownerBoundPlatformPath("/foods/submissions", owner), {
    method: "POST", body: JSON.stringify({ ...frozen, expectedUserId: owner.ownerUserId }),
  }, platformOwnerScope(owner));
  assertCatalogViewer(data?.viewerUserId, owner);
  const item = data.item, clamp = (value: number) => Math.min(Math.max(value, 0), 100000);
  if (data.acknowledgedRequestId !== frozen.requestId || !isCatalogProductItem(item) || item.ownerUserId !== owner.ownerUserId ||
    item.name !== frozen.name.trim().replace(/\s+/g, " ").slice(0, 160) || item.unit !== (frozen.unit ?? "g") ||
    item.nutrients.calories !== clamp(frozen.calories) || item.nutrients.protein !== clamp(frozen.protein) ||
    item.nutrients.fat !== clamp(frozen.fat) || item.nutrients.carbs !== clamp(frozen.carbs)) throw invalidPlatformReceipt();
  return { item, acknowledgedRequestId: frozen.requestId, possibleDuplicates: readCatalogItems(data.possibleDuplicates, owner) };
};

export const listModerationQueue = async () =>
  (
    await requestPlatform<{ items: CatalogProductItem[] }>("/api/admin/foods/submissions")
  ).items;

export const reviewCatalogSubmission = (
  submissionId: string,
  payload: { decision: "approve" | "reject"; reason?: string }
) =>
  requestPlatform<CatalogProductItem>(
    `/api/admin/foods/submissions/${encodeURIComponent(submissionId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );

export const listAdminUsers = async () =>
  (await requestPlatform<{ items: AdminUserSummary[] }>("/api/admin/users")).items;

export const getAdminPlatformStats = () =>
  requestPlatform<AdminPlatformStats>("/api/admin/stats");

export const updateAdminUserRole = (
  userId: string,
  role: AssignableUserRole
) =>
  requestPlatform<AdminUserSummary>(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });

export const updateAdminUserBan = (
  userId: string,
  payload: { banned: boolean; reason?: string }
) =>
  requestPlatform<AdminUserSummary>(`/api/admin/users/${encodeURIComponent(userId)}/ban`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const deleteAdminUser = (userId: string) =>
  requestPlatform<void>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });

export const listAuditLogs = async () =>
  (await requestPlatform<{ items: AuditLogEntry[] }>("/api/admin/audit-logs")).items;

export const submitContentReport = (payload: ContentReportPayload) =>
  requestPlatform<ContentReportItem>("/api/reports", {
    method: "POST",
    body: JSON.stringify(payload),
  });

const requestReport = async <T>(path: string, options: RequestInit, scope?: RemoteProfileSaveScope): Promise<T> => {
  try {
    return (await requestRemote<T>(path, { ...options, cache: "no-store" }, { requireAuth: true, timeoutMs: 20_000, scope, allowRefresh: !scope || !options.body })).data;
  } catch (error) {
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (error instanceof RemoteRequestError || error instanceof AuthApiError) {
      throw new PlatformApiError(error.code, getPlatformErrorMessage(error.code, error.status ?? 503), error.status);
    }
    throw error;
  }
};

export const listContentReportsPage = (ownerId: string, afterCommunity = "", signal?: AbortSignal, status = "open") =>
  requestReport<ContentReportsPage>(`/admin/reports?${new URLSearchParams({ afterCommunity, expectedUserId: ownerId, status })}`, { signal });

export const getCommunityReport = async (id: string, ownerId: string, signal?: AbortSignal) => {
  const report = await requestReport<CommunityReportDetail>(`/admin/reports/community/${encodeURIComponent(id)}?${new URLSearchParams({ expectedUserId: ownerId })}`, { signal });
  if (!report || report.id !== id || report.source !== "community" || typeof report.canDecide !== "boolean") {
    throw new PlatformApiError("REMOTE_API_UNAVAILABLE", PLATFORM_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE, 503);
  }
  return report;
};

export const reviewCommunityReport = async (id: string, payload: { expectedUserId: string; decision: "reviewed" | "dismissed"; expectedStatus: "open"; note: string }, signal?: AbortSignal) => {
  const report = await requestReport<CommunityReportDetail>(`/admin/reports/community/${encodeURIComponent(id)}`, {
    method: "PATCH", body: JSON.stringify(payload), signal,
  });
  if (!report || report.id !== id || report.status !== payload.decision || typeof report.reviewNote !== "string") {
    throw new PlatformApiError("REMOTE_API_UNAVAILABLE", PLATFORM_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE, 503);
  }
  return report;
};

type PlatformOwner = ReturnType<typeof captureRemoteStateOwner>;
type RecipeMode = "public" | "own" | "moderation";
const invalidPlatformReceipt = () => new PlatformApiError("REMOTE_API_UNAVAILABLE", PLATFORM_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE, 503);
const platformOwnerScope = (owner: PlatformOwner, signal?: AbortSignal) => {
  if (!owner.ownerUserId || !owner.isCurrent()) throw invalidPlatformReceipt();
  return createRemoteProfileSaveScope(owner.ownerUserId, signal, owner.isCurrent);
};
const ownerBoundPlatformPath = (path: string, owner: PlatformOwner, query: Record<string, string> = {}) =>
  `${path}?${new URLSearchParams({ ...query, expectedUserId: owner.ownerUserId ?? "" })}`;

export const catalogRecipesApi = {
  list: async (mode: RecipeMode, owner: PlatformOwner, search = "", after = "", signal?: AbortSignal): Promise<CatalogRecipePage> => {
    const path = mode === "moderation" ? "/admin/foods/recipes" : mode === "own" ? "/foods/recipes/submissions" : "/foods/recipes";
    const data = await requestReport<CatalogRecipePage>(ownerBoundPlatformPath(path, owner, { q: search, after }), { signal }, platformOwnerScope(owner, signal));
    if (!data || data.viewerUserId !== owner.ownerUserId || !Array.isArray(data.items) || data.items.length > 20 ||
      (data.nextCursor !== null && !isCatalogRecipeId(data.nextCursor))) throw invalidPlatformReceipt();
    const items: CatalogRecipeItem[] = [];
    for (const raw of data.items) {
      const item = normalizeCatalogRecipeItem(raw, mode);
      if (!item || (mode === "own" && item.ownerUserId !== owner.ownerUserId) || items.some((other) => other.id === item.id)) throw invalidPlatformReceipt();
      items.push(item);
    }
    return { ...data, items };
  },
  own: async (sourceTemplateId: string, owner: PlatformOwner, signal?: AbortSignal): Promise<CatalogRecipeItem | null> => {
    const data = await requestReport<{ viewerUserId: string; item: unknown }>(ownerBoundPlatformPath(`/foods/recipes/submissions/${encodeURIComponent(sourceTemplateId)}`, owner), { signal }, platformOwnerScope(owner, signal));
    if (!data || data.viewerUserId !== owner.ownerUserId) throw invalidPlatformReceipt();
    if (data.item === null) return null;
    const item = normalizeCatalogRecipeItem(data.item, "own");
    if (!item || item.ownerUserId !== owner.ownerUserId || item.sourceTemplateId !== sourceTemplateId) throw invalidPlatformReceipt();
    return item;
  },
  mutate: async (owner: PlatformOwner, command: CatalogRecipeCommand, id?: string): Promise<CatalogRecipeReceipt> => {
    const submit = command.operation === "submit", withdraw = command.operation === "withdraw";
    if (!submit && !isCatalogRecipeId(id)) throw invalidPlatformReceipt();
    const path = submit ? "/foods/recipes/submissions" : withdraw ? `/foods/recipes/submissions/${id}` : `/admin/foods/recipes/${id}`;
    const data = await requestReport<CatalogRecipeReceipt>(ownerBoundPlatformPath(path, owner), { method: submit ? "POST" : withdraw ? "DELETE" : "PATCH",
      body: JSON.stringify({ ...command, expectedUserId: owner.ownerUserId, ...(!submit && !withdraw ? { decision: command.operation } : {}) }),
    }, platformOwnerScope(owner));
    const item = normalizeCatalogRecipeItem(data?.item, "own");
    if (!item || data.viewerUserId !== owner.ownerUserId || data.acknowledgedRequestId !== command.requestId ||
      item.version <= (command.expectedVersion ?? 0) || (withdraw && item.ownerUserId !== owner.ownerUserId) ||
      (submit ? item.sourceTemplateId !== command.sourceTemplateId || item.ownerUserId !== owner.ownerUserId : item.id !== id)) throw invalidPlatformReceipt();
    return { ...data, item };
  },
};
