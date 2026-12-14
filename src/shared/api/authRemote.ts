import type {
  AuthResponse,
  RegistrationVerificationPending,
  User,
} from "@domain/user/types";
import type { AppSnapshot, AppSnapshotMeta } from "../types/appSnapshot";
import type { MealEntry, MealTemplate } from "@domain/meal/types";
import type { PhotoMealAnalysis } from "../types/photo";
import type { Product } from "@domain/products/types";
import { normalizeMealDraftProduct, normalizeMealDraftState, normalizeMealIntakeDraftInput, type MealEntryDraftCommandBody, type MealIntakeDraftCommandBody } from "../../../contracts/mealEntryDraft.mjs";
import { getRemoteDeviceId } from "../lib/remoteDevice";
import {
  clearCachedRemoteState,
  captureRemoteStateOwner,
  isCurrentRemoteStateMeta,
  readCachedRemoteMeta,
  readCachedRemoteSnapshot,
  setCachedRemoteStateOwner,
  writeCachedRemoteMeta,
  writeCachedRemoteSnapshot,
} from "../lib/remoteStateCache";
import {
  getClientStorageItem,
  removeClientStorageItem,
  setClientStorageItem,
} from "../lib/clientPersistence";
import {
  clearAuthSessionHint,
  writeAuthSessionHint,
} from "../lib/authSessionHint";
import { AuthApiError } from "./authProvider";
import type {
  AccountBackupPayload,
  AccountBackupSummary,
  AccountExportPayload,
  AuthApiErrorDiagnostics,
  AuthProvider,
  AuthRuntimeInfo,
  PasswordResetRequestResult,
  PasswordResetResult,
  RegisterPayload,
  RegistrationAvailabilityResult,
  RegistrationResult,
} from "./authProvider";

export interface RemoteSyncResult {
  ok: boolean;
  message?: string;
  code?: string;
  status?: number;
  diagnostics?: AuthApiErrorDiagnostics;
  meta?: AppSnapshotMeta | null;
  profile?: unknown;
  meal?: unknown;
  community?: unknown;
  companion?: unknown;
  companionSync?: "confirmed" | "pending";
}

export interface RemoteProfileSaveScope {
  expectedUserId: string;
  baseVersion?: string;
  signal?: AbortSignal;
  assertCurrent: () => void;
}
export const createRemoteProfileSaveScope = (expectedUserId: string, signal?: AbortSignal, isMounted: () => boolean = () => true): RemoteProfileSaveScope => {
  const owner = captureRemoteStateOwner();
  return { expectedUserId, signal, assertCurrent: () => {
    if (owner.ownerUserId !== expectedUserId || !owner.isCurrent() || signal?.aborted || !isMounted()) throw new Error("Profile save account changed.");
  } };
};

const REMOTE_API_UNAVAILABLE_MESSAGE =
  "The Smart Nutrition cloud service is temporarily unavailable. Try again in a moment.";
const CLOUD_SYNC_DISABLED_MESSAGE = "Cloud sync is not active for this account.";
const AUTH_API_ERROR_MESSAGES: Record<AuthApiError["code"], string> = {
  EMAIL_IN_USE: "A user with this email already exists.",
  NAME_IN_USE: "This name is already used.",
  INVALID_CREDENTIALS: "Invalid email or password.",
  INVALID_REFRESH_TOKEN: "Session expired. Log in again.",
  TOO_MANY_ATTEMPTS: "Too many failed attempts. Try again later.",
  INVALID_RESET_TOKEN: "The reset link is invalid or has expired.",
  EMAIL_DELIVERY_UNAVAILABLE:
    "Password reset by email is temporarily unavailable. Try again later.",
  VERIFICATION_DELIVERY_UNAVAILABLE:
    "The confirmation email could not be sent. Try again shortly or contact support.",
  INVALID_VERIFICATION_LINK: "Invalid or expired confirmation link.",
  REGISTRATION_NOT_VERIFIED:
    "Confirm your email with the button in the message before logging in.",
  ACCOUNT_BANNED: "This account has been blocked by an administrator.",
  WEAK_PASSWORD:
    "Password must be 8 to 10 characters and include an uppercase letter and a digit.",
  INVALID_PROFILE: "Could not save profile.",
  REMOTE_API_UNAVAILABLE: REMOTE_API_UNAVAILABLE_MESSAGE,
};

const getAuthApiErrorMessage = (code: AuthApiError["code"]) => {
  switch (code) {
    case "EMAIL_IN_USE":
      return AUTH_API_ERROR_MESSAGES.EMAIL_IN_USE;
    case "NAME_IN_USE":
      return AUTH_API_ERROR_MESSAGES.NAME_IN_USE;
    case "INVALID_CREDENTIALS":
      return AUTH_API_ERROR_MESSAGES.INVALID_CREDENTIALS;
    case "INVALID_REFRESH_TOKEN":
      return AUTH_API_ERROR_MESSAGES.INVALID_REFRESH_TOKEN;
    case "TOO_MANY_ATTEMPTS":
      return AUTH_API_ERROR_MESSAGES.TOO_MANY_ATTEMPTS;
    case "INVALID_RESET_TOKEN":
      return AUTH_API_ERROR_MESSAGES.INVALID_RESET_TOKEN;
    case "EMAIL_DELIVERY_UNAVAILABLE":
      return AUTH_API_ERROR_MESSAGES.EMAIL_DELIVERY_UNAVAILABLE;
    case "VERIFICATION_DELIVERY_UNAVAILABLE":
      return AUTH_API_ERROR_MESSAGES.VERIFICATION_DELIVERY_UNAVAILABLE;
    case "INVALID_VERIFICATION_LINK":
      return AUTH_API_ERROR_MESSAGES.INVALID_VERIFICATION_LINK;
    case "REGISTRATION_NOT_VERIFIED":
      return AUTH_API_ERROR_MESSAGES.REGISTRATION_NOT_VERIFIED;
    case "ACCOUNT_BANNED":
      return AUTH_API_ERROR_MESSAGES.ACCOUNT_BANNED;
    case "WEAK_PASSWORD":
      return AUTH_API_ERROR_MESSAGES.WEAK_PASSWORD;
    case "INVALID_PROFILE":
      return AUTH_API_ERROR_MESSAGES.INVALID_PROFILE;
    case "REMOTE_API_UNAVAILABLE":
      return AUTH_API_ERROR_MESSAGES.REMOTE_API_UNAVAILABLE;
  }
};

export interface ProductIntakePayload {
  source: "barcode" | "search" | "manual" | "recommendation" | "photo";
  product?: Product;
  barcode?: string;
  query?: string;
  quantity: number;
  mealType: MealEntry["mealType"];
  eatenAt?: string;
  idempotencyKey: string;
  draftCompletion?: {
    draftId: string;
    expectedRevision: string;
    baseVersion: string;
  };
  options?: {
    saveToLibrary?: boolean;
    submitToCatalog?: boolean;
  };
}

export interface ProductIntakeResult extends RemoteSyncResult {
  meal?: unknown;
  entry?: MealEntry;
  product?: Product;
  outcomes?: {
    mealAdded: boolean;
    librarySaved: boolean;
    catalogAccepted: boolean;
    catalogFailedRetryable: boolean;
  };
  catalog?: {
    requestId?: string | null;
    acknowledgedRequestId?: string;
    requested: boolean;
    accepted: boolean;
    failed: boolean;
    retryable: boolean;
    message: string | null;
  };
}

export interface TelegramConnectionStatus {
  configured: boolean;
  provider: "telegram";
  botUsername: string | null;
  connected: boolean;
  connectedAt: string | null;
}

export interface TelegramConnectLink extends TelegramConnectionStatus {
  url: string;
  expiresAt: string;
}

export interface PartnerInviteResult {
  code: string;
  inviteUrl: string;
  expiresAt: string;
  permissions: ["pregnancy_timeline"];
  email?: {
    requested: boolean;
    delivered: boolean;
    target: string | null;
    code: string | null;
  };
}

export interface PartnerPregnancyShare {
  owner: {
    id: string;
    name: string;
  };
  pregnancy: {
    mode: "none" | "trying_to_conceive" | "pregnant" | "postpartum";
    pregnancyWeek: number | null;
    pregnancyDay: number | null;
    dueDate: string | null;
    lastPeriodStartDate: string | null;
    updatedAt: string | null;
  };
  timeline: {
    week: number;
    completedWeeks: number;
    days: number;
    totalDays: number;
    trimester: number | null;
    month: number | null;
    daysRemaining: number;
    asOfDate: string;
  } | null;
  baby: {
    milestoneWeek: number;
    sizeKey: string;
    lengthCm: number;
    weightG: number;
    note: string;
    disclaimer: string;
  } | null;
}

export interface PartnerConnectionResult {
  ok: boolean;
  profile?: unknown;
  meta?: AppSnapshotMeta | null;
}

export interface PartnerAcceptResult extends PartnerConnectionResult {
  share: PartnerPregnancyShare;
}

export interface PartnerPregnancySharesResult {
  items: PartnerPregnancyShare[];
}

interface RemoteMutationResponse {
  ok: true;
  meta: AppSnapshotMeta | null;
  profile?: unknown;
  meal?: unknown;
  community?: unknown;
  companion?: unknown;
  companionSync?: "confirmed" | "pending";
}

interface RemoteProfileAndStateResponse extends RemoteMutationResponse {
  user: User;
  profile?: unknown;
}

interface RemoteBackupListResponse {
  userId: string;
  items: AccountBackupSummary[];
}

export class RemoteRequestError extends Error {
  code: string;
  status: number;
  meta: AppSnapshotMeta | null;
  diagnostics?: AuthApiErrorDiagnostics;
  requestId?: string;

  constructor({
    code,
    message,
    status,
    meta = null,
    diagnostics,
    requestId,
  }: {
    code: string;
    message: string;
    status: number;
    meta?: AppSnapshotMeta | null;
    diagnostics?: AuthApiErrorDiagnostics;
    requestId?: string;
  }) {
    super(message);
    this.code = code;
    this.status = status;
    this.meta = meta;
    this.diagnostics = diagnostics;
    this.requestId = requestId;
  }
}

const REMOTE_BASE_URL_KEY = "smart-nutrition.remote-base-url";
const PUBLIC_REMOTE_API_BASE_URL =
  "https://smart-nutrition-sk5r.onrender.com/api";
const REMOTE_HEALTH_TIMEOUT_MS = 3_500;
const REMOTE_STARTUP_HEALTH_TIMEOUT_MS = 2_000;
const REMOTE_AUTH_REFRESH_TIMEOUT_MS = 12_000;
const REMOTE_REQUEST_TIMEOUT_MS = 18_000;
const REMOTE_LONG_REQUEST_TIMEOUT_MS = 45_000;
// Both mail providers can take three 8s attempts plus retry backoff (50.4s).
const REMOTE_EMAIL_REQUEST_TIMEOUT_MS = 60_000;
const REQUEST_ID_HEADER = "X-Request-Id";
const PUBLIC_FRONTEND_HOSTNAMES = new Set([
  "www.smart-nutrition.club",
  "smart-nutrition.club",
  "smart-nutrition-alpha.vercel.app",
  "smart-nutrition-topaz.vercel.app",
  "smart-nutrition-git-master-valkindeds-projects.vercel.app",
  "smart-nutrition-ibgl50b69-valkindeds-projects.vercel.app",
]);
const LEGACY_BROWSER_AUTH_KEYS = [
  "smart-nutrition.users",
  "smart-nutrition.session",
  "smart-nutrition.login-attempts",
  "smart-nutrition.password-reset-tokens",
  "smart-nutrition.registration-verification-tokens",
  "smart-nutrition.auth-mode",
  "smart-nutrition.remote-user",
];

const remoteRuntimeInfo: AuthRuntimeInfo = {
  mode: "remote-cloud",
  providerLabel: "Remote API account",
  sessionLabel: "Secure cookie session",
  syncLabel:
    "Profile, meal, water, fridge, and community changes are synchronized through remote state endpoints.",
  securityLabel:
    "Authentication relies on httpOnly cookie sessions, so tokens are never exposed to client-side JavaScript.",
  supportsAccountDeletion: true,
  supportsDataExport: true,
  supportsSessionRevocation: true,
};

let remoteBaseProbePromise: Promise<string | null> | null = null;
let remoteRefreshPromise: Promise<void> | null = null;
let remoteSessionActive = false;

const loopbackHostnames = new Set([
  ["local", "host"].join(""),
  ["127", "0", "0", "1"].join("."),
  "::1",
  "[::1]",
]);

const dedupe = (values: string[]) => [...new Set(values.filter(Boolean))];

const createTimedAbortSignal = (
  timeoutMs: number,
  upstreamSignal?: AbortSignal | null
) => {
  const controller = new AbortController();
  let settled = false;
  const abort = () => {
    if (!settled) {
      controller.abort();
    }
  };
  const timerId = globalThis.setTimeout(abort, timeoutMs);
  const abortFromUpstream = () => abort();

  if (upstreamSignal?.aborted) {
    abort();
  } else {
    upstreamSignal?.addEventListener("abort", abortFromUpstream, {
      once: true,
    });
  }

  return {
    signal: controller.signal,
    clear: () => {
      settled = true;
      globalThis.clearTimeout(timerId);
      upstreamSignal?.removeEventListener("abort", abortFromUpstream);
    },
  };
};

const normalizeRemoteBaseUrl = (value: unknown) => {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  try {
    const parsedUrl = new URL(value.trim());

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      return null;
    }

    parsedUrl.hash = "";
    parsedUrl.search = "";

    return parsedUrl.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
};

const isLoopbackBaseUrl = (value: string) => {
  try {
    const { hostname } = new URL(value);
    return loopbackHostnames.has(hostname);
  } catch {
    return false;
  }
};

export const canUseRemoteBaseUrlInCurrentBrowser = (value: string) =>
  !isLoopbackBaseUrl(value);

const isVercelPreviewHostname = (hostname: string) =>
  hostname.endsWith(".vercel.app");

const getPublicDeploymentRemoteBaseUrl = () => {
  if (typeof window === "undefined") {
    return null;
  }

  const { hostname, origin } = window.location;

  return PUBLIC_FRONTEND_HOSTNAMES.has(hostname) ||
    isVercelPreviewHostname(hostname)
    ? `${origin}/api`
    : null;
};

const getSameOriginDevProxyBaseUrl = () => {
  if (typeof window === "undefined") {
    return null;
  }

  const { hostname, origin } = window.location;

  return loopbackHostnames.has(hostname) ? `${origin}/api` : null;
};

const getConfiguredRemoteBaseUrl = () => {
  const envBaseUrl = normalizeRemoteBaseUrl(
    import.meta.env.VITE_SMART_NUTRITION_API_BASE_URL
  );
  const deploymentBaseUrl = normalizeRemoteBaseUrl(
    getPublicDeploymentRemoteBaseUrl()
  );
  const configuredBaseUrl = deploymentBaseUrl ?? envBaseUrl;

  if (
    !configuredBaseUrl ||
    !canUseRemoteBaseUrlInCurrentBrowser(configuredBaseUrl)
  ) {
    return null;
  }

  return configuredBaseUrl;
};

const getStoredRemoteBaseUrl = () => {
  const storedBaseUrl = normalizeRemoteBaseUrl(
    getClientStorageItem(REMOTE_BASE_URL_KEY)
  );

  if (!storedBaseUrl) {
    return null;
  }

  if (!canUseRemoteBaseUrlInCurrentBrowser(storedBaseUrl)) {
    return null;
  }

  return storedBaseUrl;
};

const getPreferredRemoteBaseUrl = () =>
  getConfiguredRemoteBaseUrl() ?? getStoredRemoteBaseUrl() ?? getSameOriginDevProxyBaseUrl();

export const purgeLegacyBrowserAuthStorage = () => {
  LEGACY_BROWSER_AUTH_KEYS.forEach((key) => {
    removeClientStorageItem(key);
  });
};

const setRemoteSession = (baseUrl: string) => {
  purgeLegacyBrowserAuthStorage();
  setClientStorageItem(REMOTE_BASE_URL_KEY, baseUrl);
  writeAuthSessionHint(baseUrl);
  remoteSessionActive = true;
};

const rememberRemoteBaseUrl = (baseUrl: string) => {
  setClientStorageItem(REMOTE_BASE_URL_KEY, baseUrl);
};

const clearRemoteSession = () => {
  remoteSessionActive = false;
  setCachedRemoteStateOwner(null);
  removeClientStorageItem(REMOTE_BASE_URL_KEY);
  clearAuthSessionHint();
  clearCachedRemoteState();
  purgeLegacyBrowserAuthStorage();
};

const isRegistrationVerificationPending = (
  value: unknown
): value is RegistrationVerificationPending =>
  typeof value === "object" &&
  value !== null &&
  (value as { requiresVerification?: unknown }).requiresVerification === true;

const createDiagnosticRequestId = () => {
  const randomPart =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  return `sn-web-${randomPart}`;
};

const shouldAttachDiagnosticRequestId = (init: RequestInit) => {
  const method = (init.method ?? "GET").toUpperCase();
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
};

const readJsonResponse = async <T>(response: Response) => {
  if (response.status === 204) {
    return undefined as T;
  }

  const responseText = await response.text();

  if (!responseText.trim()) {
    return undefined as T;
  }

  return JSON.parse(responseText) as T;
};

const readRemoteErrorPayload = async (response: Response) => {
  try {
    return (await response.json()) as {
      code?: string;
      message?: string;
      meta?: AppSnapshotMeta | null;
      diagnostics?: AuthApiErrorDiagnostics;
      requestId?: string;
    };
  } catch {
    return {
      code: undefined,
      message: undefined,
      meta: null,
    };
  }
};

const toRemoteRequestError = async (
  response: Response,
  fallbackCode = "REMOTE_REQUEST_FAILED",
  fallbackMessage = "Remote request failed."
) => {
  const payload = await readRemoteErrorPayload(response);
  const requestId =
    payload.requestId ??
    payload.diagnostics?.requestId ??
    response.headers.get(REQUEST_ID_HEADER) ??
    undefined;

  return new RemoteRequestError({
    code: payload.code ?? fallbackCode,
    message: payload.message ?? fallbackMessage,
    status: response.status,
    meta: payload.meta ?? null,
    diagnostics: {
      ...(payload.diagnostics ?? {}),
      ...(requestId ? { requestId } : {}),
    },
    requestId,
  });
};

const toAuthApiError = (error: unknown): AuthApiError | null => {
  if (error instanceof AuthApiError) {
    return error;
  }

  if (error instanceof RemoteRequestError) {
    const createAuthError = (code: AuthApiError["code"]) =>
      new AuthApiError(code, getAuthApiErrorMessage(code), {
        status: error.status,
        diagnostics: error.diagnostics,
        requestId: error.requestId,
      });

    if (error.code === "EMAIL_IN_USE") {
      return createAuthError("EMAIL_IN_USE");
    }

    if (error.code === "NAME_IN_USE") {
      return createAuthError("NAME_IN_USE");
    }

    if (error.code === "TOO_MANY_ATTEMPTS") {
      return createAuthError("TOO_MANY_ATTEMPTS");
    }

    if (error.code === "INVALID_RESET_TOKEN") {
      return createAuthError("INVALID_RESET_TOKEN");
    }

    if (error.code === "EMAIL_DELIVERY_UNAVAILABLE") {
      return createAuthError("EMAIL_DELIVERY_UNAVAILABLE");
    }

    if (error.code === "VERIFICATION_DELIVERY_UNAVAILABLE") {
      return createAuthError("VERIFICATION_DELIVERY_UNAVAILABLE");
    }

    if (error.code === "INVALID_VERIFICATION_LINK") {
      return createAuthError("INVALID_VERIFICATION_LINK");
    }

    if (error.code === "REGISTRATION_NOT_VERIFIED") {
      return createAuthError("REGISTRATION_NOT_VERIFIED");
    }

    if (error.code === "ACCOUNT_BANNED") {
      return createAuthError("ACCOUNT_BANNED");
    }

    if (error.code === "WEAK_PASSWORD") {
      return createAuthError("WEAK_PASSWORD");
    }

    if (error.code === "INVALID_PROFILE") {
      return createAuthError("INVALID_PROFILE");
    }

    if (error.code === "INVALID_REFRESH_TOKEN") {
      return createAuthError("INVALID_REFRESH_TOKEN");
    }

    if (error.status === 401 || error.code === "INVALID_CREDENTIALS") {
      return createAuthError("INVALID_CREDENTIALS");
    }

    return null;
  }

  return null;
};

const toRemoteSyncResult = (
  error: unknown,
  fallbackMessage = "Cloud sync could not save the latest change."
): RemoteSyncResult => {
  if (error instanceof AuthApiError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      meta: null,
    };
  }

  if (error instanceof RemoteRequestError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      status: error.status,
      diagnostics: error.diagnostics,
      meta: error.meta,
    };
  }

  return {
    ok: false,
    code: "SYNC_FAILED",
    message: fallbackMessage,
    meta: null,
  };
};

const getCurrentRemoteStateVersion = () =>
  readCachedRemoteMeta({ allowStale: true })?.updatedAt ??
  readCachedRemoteSnapshot()?.updatedAt ??
  null;

const refreshRemoteAccessToken = async (baseUrl: string) => {
  if (remoteRefreshPromise) {
    return remoteRefreshPromise;
  }

  const owner = captureRemoteStateOwner();
  remoteRefreshPromise = (async () => {
    let response: Response;
    const timeout = createTimedAbortSignal(REMOTE_AUTH_REFRESH_TIMEOUT_MS);

    try {
      response = await fetch(`${baseUrl}/auth/refresh`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          [REQUEST_ID_HEADER]: createDiagnosticRequestId(),
        },
        credentials: "include",
        signal: timeout.signal,
      });
    } catch {
      throw new AuthApiError(
        "REMOTE_API_UNAVAILABLE",
        REMOTE_API_UNAVAILABLE_MESSAGE
      );
    } finally {
      timeout.clear();
    }

    if (!owner.isCurrent()) throw new Error("Refresh account changed.");
    if (!response.ok) {
      const authError = toAuthApiError(await toRemoteRequestError(response));

      if (authError) {
        clearRemoteSession();
        throw authError;
      }

      throw new Error("Remote refresh request failed.");
    }

    const payload = await readJsonResponse<AuthResponse>(response);
    if (!owner.isCurrent()) throw new Error("Refresh account changed.");
    setRemoteSession(baseUrl);
    setCachedRemoteStateOwner(payload.user.id);

    if (payload.snapshot) {
      writeCachedRemoteSnapshot(payload.snapshot);
    }
  })().finally(() => {
    remoteRefreshPromise = null;
  });

  return remoteRefreshPromise;
};

const getCandidateBaseUrls = () => {
  const candidates = [
    getConfiguredRemoteBaseUrl(),
    normalizeRemoteBaseUrl(getSameOriginDevProxyBaseUrl()),
    getStoredRemoteBaseUrl(),
  ];

  const primaryCandidates = dedupe(
    candidates.filter((value): value is string => Boolean(value))
  );

  return primaryCandidates.length > 0
    ? primaryCandidates
    : [PUBLIC_REMOTE_API_BASE_URL];
};

const isRemoteHealthPayload = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  "ok" in value &&
  (value as { ok?: unknown }).ok === true &&
  (isLegacyRemoteHealthPayload(value) || isPublicRemoteHealthPayload(value));

const isLegacyRemoteHealthPayload = (value: object) =>
  "provider" in value &&
  ((value as { provider?: unknown }).provider ===
    "smart-nutrition-sqlite-api" ||
    (value as { provider?: unknown }).provider ===
      "smart-nutrition-postgres-api" ||
    (value as { provider?: unknown }).provider ===
      "smart-nutrition-mongodb-api");

const isPublicRemoteHealthPayload = (value: object) => {
  const payload = value as {
    auth?: unknown;
    mode?: unknown;
    storage?: { engine?: unknown } | null;
  };

  return (
    payload.auth === "httpOnly-cookie-session" &&
    typeof payload.mode === "string" &&
    typeof payload.storage === "object" &&
    payload.storage !== null &&
    ["mongodb", "postgres", "sqlite"].includes(String(payload.storage.engine))
  );
};

interface RemoteProbeOptions {
  force?: boolean;
  signal?: AbortSignal | null;
  timeoutMs?: number;
}

const probeRemoteBaseUrl = async ({
  force = false,
  signal = null,
  timeoutMs = REMOTE_HEALTH_TIMEOUT_MS,
}: RemoteProbeOptions = {}): Promise<string | null> => {
  const canReuseSharedProbe = !force && !signal && timeoutMs === REMOTE_HEALTH_TIMEOUT_MS;

  if (canReuseSharedProbe && remoteBaseProbePromise) {
    return remoteBaseProbePromise;
  }

  const probePromise = (async () => {
    for (const baseUrl of getCandidateBaseUrls()) {
      if (signal?.aborted) {
        return null;
      }

      const timeout = createTimedAbortSignal(timeoutMs, signal);

      try {
        const response = await fetch(`${baseUrl}/health`, {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "include",
          signal: timeout.signal,
        });

        if (
          response.ok &&
          isRemoteHealthPayload(await readJsonResponse<unknown>(response))
        ) {
          return baseUrl;
        }
      } catch {
        if (signal?.aborted) {
          return null;
        }

        continue;
      } finally {
        timeout.clear();
      }
    }

    return null;
  })();

  if (canReuseSharedProbe) {
    remoteBaseProbePromise = probePromise;
  }

  const baseUrl = await probePromise;

  if (canReuseSharedProbe && !baseUrl) {
    remoteBaseProbePromise = null;
  }

  return baseUrl;
};

export const requestRemote = async <T>(
  path: string,
  init: RequestInit = {},
  {
    requireAuth = false,
    allowRefresh = true,
    withSyncContext = false,
    timeoutMs = REMOTE_REQUEST_TIMEOUT_MS,
    scope,
  }: {
    requireAuth?: boolean;
    allowRefresh?: boolean;
    withSyncContext?: boolean;
    timeoutMs?: number;
    scope?: RemoteProfileSaveScope;
  } = {}
): Promise<{ data: T; baseUrl: string }> => {
  scope?.assertCurrent();
  // Keep the command's original version across discovery and token refresh.
  const baseVersion = withSyncContext ? scope?.baseVersion ?? getCurrentRemoteStateVersion() : null;
  const upstreamSignal = init.signal ?? null;
  const baseUrl =
    getPreferredRemoteBaseUrl() ??
    (await probeRemoteBaseUrl({ signal: upstreamSignal, timeoutMs })) ??
    (await probeRemoteBaseUrl({ force: true, signal: upstreamSignal, timeoutMs }));

  if (!baseUrl) {
    throw new AuthApiError(
      "REMOTE_API_UNAVAILABLE",
      REMOTE_API_UNAVAILABLE_MESSAGE
    );
  }

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");

  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  if (
    shouldAttachDiagnosticRequestId(init) &&
    !headers.has(REQUEST_ID_HEADER)
  ) {
    headers.set(REQUEST_ID_HEADER, createDiagnosticRequestId());
  }

  const performRequest = async () => {
    scope?.assertCurrent();
    const nextHeaders = new Headers(headers);
    const { signal: upstreamSignal, ...requestInit } = init;
    const timeout = createTimedAbortSignal(timeoutMs, upstreamSignal);

    if (withSyncContext) {
      const deviceId = getRemoteDeviceId();

      if (deviceId) {
        nextHeaders.set("X-Device-Id", deviceId);
      }

      if (baseVersion) {
        nextHeaders.set("X-State-Version", baseVersion);
      }
    }

    try {
      return await fetch(`${baseUrl}${path}`, {
        ...requestInit,
        headers: nextHeaders,
        credentials: "include",
        signal: timeout.signal,
      });
    } finally {
      timeout.clear();
    }
  };

  let response: Response;

  try {
    response = await performRequest();
  } catch {
    throw new AuthApiError(
      "REMOTE_API_UNAVAILABLE",
      REMOTE_API_UNAVAILABLE_MESSAGE
    );
  }

  if (response.status === 401 && requireAuth && allowRefresh) {
    scope?.assertCurrent();
    try {
      await refreshRemoteAccessToken(baseUrl);
      try {
        response = await performRequest();
      } catch {
        throw new AuthApiError(
          "REMOTE_API_UNAVAILABLE",
          REMOTE_API_UNAVAILABLE_MESSAGE
        );
      }
    } catch (error) {
      scope?.assertCurrent();
      const authError = toAuthApiError(error);

      if (authError) {
        clearRemoteSession();
        throw authError;
      }

      throw error;
    }
  }

  if (!response.ok) {
    throw await toRemoteRequestError(response);
  }

  const data = await readJsonResponse<T>(response);
  scope?.assertCurrent();
  return { data, baseUrl };
};

export const checkRemoteBackendAvailability = async (force = false) =>
  Boolean(await probeRemoteBaseUrl({ force }));

export const isRemoteAuthMode = () => remoteSessionActive;

export const getRemoteBaseUrl = getPreferredRemoteBaseUrl;

export const fetchRemoteAppState = async ({
  preferCache = false,
  force = false,
  scope,
  cacheResult = true,
}: {
  preferCache?: boolean;
  force?: boolean;
  scope?: RemoteProfileSaveScope;
  cacheResult?: boolean;
} = {}): Promise<AppSnapshot | null> => {
  if (!isRemoteAuthMode()) {
    return null;
  }

  const ownerId = captureRemoteStateOwner().ownerUserId;
  const readScope = scope ?? (ownerId ? createRemoteProfileSaveScope(ownerId) : undefined);
  if (!readScope) return null;
  try { readScope.assertCurrent(); } catch { return null; }

  if (preferCache && !force) {
    const cachedSnapshot = readCachedRemoteSnapshot();

    if (cachedSnapshot) {
      return cachedSnapshot;
    }
  }

  try {
    const { data } = await requestRemote<AppSnapshot>(
      getOwnerBoundMutationPath("/state", readScope),
      { method: "GET", signal: readScope.signal },
      { requireAuth: true, scope: readScope }
    );
    readScope.assertCurrent();
    if (!isCurrentRemoteStateMeta(data)) return null;
    const nextData = cacheResult ? preserveCachedCompanionState(data) : data;

    if (nextData && cacheResult) {
      writeCachedRemoteSnapshot(nextData);
    }
    return nextData;
  } catch {
    try { readScope.assertCurrent(); } catch { return null; }
    return preferCache ? readCachedRemoteSnapshot() : null;
  }
};

const preserveCachedCompanionState = (snapshot: AppSnapshot | null) => {
  if (!snapshot || snapshot.companion !== undefined) {
    return snapshot;
  }

  const cachedCompanion = readCachedRemoteSnapshot()?.companion;

  return cachedCompanion === undefined
    ? snapshot
    : {
        ...snapshot,
        companion: cachedCompanion,
      };
};

export const pushRemoteAppSnapshot = async (
  snapshot: AppSnapshot
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  const result = await getRemoteMutationResult("/state", {
    method: "PUT",
    body: JSON.stringify(snapshot),
  });

  if (result.ok) {
    writeCachedRemoteSnapshot({
      ...snapshot,
      updatedAt: result.meta?.updatedAt ?? snapshot.updatedAt ?? null,
      profileUpdatedAt:
        result.meta?.profileUpdatedAt ??
        result.meta?.updatedAt ??
        snapshot.profileUpdatedAt ??
        null,
      mealUpdatedAt:
        result.meta?.mealUpdatedAt ??
        result.meta?.updatedAt ??
        snapshot.mealUpdatedAt ??
        null,
      waterUpdatedAt:
        result.meta?.waterUpdatedAt ??
        result.meta?.updatedAt ??
        snapshot.waterUpdatedAt ??
        null,
      backupEnabled: result.meta?.backupEnabled ?? snapshot.backupEnabled,
      lastWriterDeviceId:
        result.meta?.lastWriterDeviceId ?? snapshot.lastWriterDeviceId ?? null,
    });
  }

  return result;
};

export const isCurrentMealMutationResult = (result: RemoteSyncResult) => {
  const meta = readCachedRemoteMeta({ allowStale: true });
  const snapshot = readCachedRemoteSnapshot();
  const notOlder = (incoming: string | null | undefined, current: string | null | undefined) =>
    !current || (Number.isFinite(Date.parse(incoming ?? "")) && Date.parse(incoming!) >= Date.parse(current));
  return notOlder(result.meta?.updatedAt, meta?.updatedAt) &&
    notOlder(result.meta?.updatedAt, snapshot?.updatedAt) &&
    notOlder(result.meta?.mealUpdatedAt, meta?.mealUpdatedAt) &&
    notOlder(result.meta?.mealUpdatedAt, snapshot?.mealUpdatedAt);
};

const cacheMealMutationResult = (result: RemoteSyncResult) => {
  if (!isCurrentMealMutationResult(result)) {
    throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409,
      message: "A newer cloud state has already been received. Refresh the diary." });
  }
  const snapshot = readCachedRemoteSnapshot();
  if (result.meal && snapshot) {
    writeCachedRemoteSnapshot({ ...snapshot, ...result.meta, meal: result.meal });
  } else if (result.meta) {
    writeCachedRemoteMeta(result.meta);
  }
};

const assertProfileMutationReceipt = (data: RemoteMutationResponse, scope: RemoteProfileSaveScope) => {
  scope.assertCurrent();
  if (!data.profile || typeof data.profile !== "object" || Array.isArray(data.profile) ||
    !Number.isFinite(Date.parse(data.meta?.updatedAt ?? ""))) {
    throw new RemoteRequestError({ code: "STATE_SYNC_UNAVAILABLE", status: 503,
      message: "Cloud profile save did not return confirmed data." });
  }
  const draft = (data.profile as { onboardingDraft?: { ownerUserId?: string } }).onboardingDraft;
  if (draft && draft.ownerUserId !== scope.expectedUserId) {
    throw new RemoteRequestError({ code: "STATE_SYNC_UNAVAILABLE", status: 503,
      message: "Cloud profile save did not return confirmed data." });
  }
  if (!isCurrentRemoteStateMeta(data.meta)) {
    throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409,
      message: "A newer cloud state has already been received. Refresh before retrying." });
  }
};

const getRemoteMutationResult = async (
  path: string,
  init: RequestInit,
  scope?: RemoteProfileSaveScope,
  mealMutation = false,
  profileMutation = false,
  validateReceipt?: (data: RemoteMutationResponse) => void,
  allowRefresh = true
): Promise<RemoteSyncResult> => {
  try {
    const { data } = await requestRemote<RemoteMutationResponse>(path, init, {
      requireAuth: true,
      withSyncContext: true,
      scope,
      allowRefresh,
    });
    scope?.assertCurrent();
    validateReceipt?.(data);
    if (profileMutation && scope) assertProfileMutationReceipt(data, scope);
    if (scope && data.profile && (data.profile as { onboardingDraft?: { ownerUserId?: string } }).onboardingDraft && (data.profile as { onboardingDraft: { ownerUserId?: string } }).onboardingDraft.ownerUserId !== scope.expectedUserId) throw new Error("Draft response account changed.");
    if (data.meta && !isCurrentRemoteStateMeta(data.meta)) {
      throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409,
        message: "A newer cloud state has already been received. Refresh before retrying." });
    }

    if (mealMutation) {
      cacheMealMutationResult(data);
    } else if (data.meta) {
      writeCachedRemoteMeta(data.meta);
    }

    if (profileMutation && data.profile) {
      const cachedSnapshot = readCachedRemoteSnapshot();
      if (cachedSnapshot) writeCachedRemoteSnapshot({ ...cachedSnapshot, ...data.meta, profile: data.profile });
    }

    if (data.meal && !mealMutation) {
      const cachedSnapshot = readCachedRemoteSnapshot();

      if (cachedSnapshot) {
        writeCachedRemoteSnapshot({
          ...cachedSnapshot,
          meal: data.meal,
          mealUpdatedAt: data.meta?.mealUpdatedAt ?? cachedSnapshot.mealUpdatedAt,
          updatedAt: data.meta?.updatedAt ?? cachedSnapshot.updatedAt,
        });
      }
    }

    if (data.community) {
      const cachedSnapshot = readCachedRemoteSnapshot();

      if (cachedSnapshot) {
        writeCachedRemoteSnapshot({
          ...cachedSnapshot,
          community: data.community,
          communityUpdatedAt:
            data.meta?.communityUpdatedAt ?? cachedSnapshot.communityUpdatedAt,
          updatedAt: data.meta?.updatedAt ?? cachedSnapshot.updatedAt,
        });
      }
    }

    return {
      ok: true,
      meta: data.meta,
      meal: data.meal,
      community: data.community,
      companion: data.companion,
      companionSync: data.companionSync,
      ...(data.profile ? { profile: data.profile } : {}),
    };
  } catch (error) {
    return toRemoteSyncResult(error);
  }
};

export const pushRemoteProfileState = async (
  profile: unknown,
  scope = createRemoteProfileSaveScope(captureRemoteStateOwner().ownerUserId ?? "")
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMutationResult("/profile-state", {
    method: "PUT",
    body: JSON.stringify(scope ? { ...(profile as object), expectedUserId: scope.expectedUserId } : profile),
    ...(scope ? { signal: scope.signal } : {}),
  }, scope, false, true);
};

export const updateRemoteAccountName = async (name: string, expectedUserId: string, signal?: AbortSignal): Promise<User> => {
  const normalized = name.trim().replace(/\s+/g, " ");
  if (normalized.length < 2 || normalized.length > 80) throw new AuthApiError("INVALID_PROFILE", getAuthApiErrorMessage("INVALID_PROFILE"));
  const { data } = await requestRemote<User>("/auth/profile", {
    method: "PATCH", body: JSON.stringify({ name: normalized, expectedUserId }), signal,
  }, { requireAuth: true }).catch((error) => { throw toAuthApiError(error) ?? error; });
  if (data?.id !== expectedUserId || data.name !== normalized || typeof data.email !== "string" || typeof data.role !== "string") {
    throw new AuthApiError("REMOTE_API_UNAVAILABLE", REMOTE_API_UNAVAILABLE_MESSAGE);
  }
  return data;
};

export const updateRemoteProfileWithState = async (
  user: User,
  profile: unknown,
  scope = createRemoteProfileSaveScope(user.id)
): Promise<RemoteSyncResult & { user?: User }> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  try {
    const { data } = await requestRemote<RemoteProfileAndStateResponse>(
      "/auth/profile-state",
      {
        method: "PATCH",
        body: JSON.stringify({ user, profile, ...(scope ? { expectedUserId: scope.expectedUserId } : {}) }),
        ...(scope ? { signal: scope.signal } : {}),
      },
      { requireAuth: true, withSyncContext: true, scope }
    );
    assertProfileMutationReceipt(data, scope);
    if (data.user?.id !== scope.expectedUserId) throw new Error("Profile response account changed.");

    if (data.meta) {
      writeCachedRemoteMeta(data.meta);
    }

    if (data.profile) {
      const cachedSnapshot = readCachedRemoteSnapshot();

      if (cachedSnapshot) {
        writeCachedRemoteSnapshot({
          ...cachedSnapshot,
          profile: data.profile,
          profileUpdatedAt:
            data.meta?.profileUpdatedAt ?? cachedSnapshot.profileUpdatedAt,
          updatedAt: data.meta?.updatedAt ?? cachedSnapshot.updatedAt,
        });
      }
    }

    return {
      ok: true,
      user: data.user,
      profile: data.profile,
      companion: data.companion,
      companionSync: data.companionSync,
      meta: data.meta,
    };
  } catch (error) {
    return toRemoteSyncResult(error);
  }
};

const getOwnerBoundMutationPath = (path: string, scope: RemoteProfileSaveScope) =>
  path + "?" + new URLSearchParams({ expectedUserId: scope.expectedUserId });

const INTAKE_DRAFT_UNCONFIRMED_MESSAGE = "The product draft command was not confirmed by the backend.";
const INTAKE_DRAFT_CHANGED_MESSAGE = "The product draft has already changed. Refresh before retrying.";

const assertMealIntakeDraftReceipt = (
  data: RemoteSyncResult,
  requestId: string,
  baseVersion: string,
  expectedRevision: string | null,
  ownerUserId: string,
  completesIntake = false
) => {
  const raw = data.meal as { items?: MealEntry[]; entryDrafts?: unknown[]; entryDraftReceipts?: unknown[];
    intakeDrafts?: unknown[]; intakeDraftReceipts?: unknown[] } | undefined;
  const state = normalizeMealDraftState(raw, ownerUserId);
  const receipts = state.intakeDraftReceipts.filter((receipt) => receipt.requestId === requestId);
  if (data.ok === false || !Array.isArray(raw?.items) ||
    !Array.isArray(raw.entryDrafts) || raw.entryDrafts.length !== state.entryDrafts.length ||
    !Array.isArray(raw.entryDraftReceipts) || raw.entryDraftReceipts.length !== state.entryDraftReceipts.length ||
    !Array.isArray(raw.intakeDrafts) || raw.intakeDrafts.length !== state.intakeDrafts.length ||
    !Array.isArray(raw.intakeDraftReceipts) || raw.intakeDraftReceipts.length !== state.intakeDraftReceipts.length ||
    !Number.isFinite(Date.parse(data.meta?.updatedAt ?? "")) || !Object.hasOwn(data.meta ?? {}, "mealUpdatedAt") ||
    (data.meta?.mealUpdatedAt !== null && !Number.isFinite(Date.parse(data.meta?.mealUpdatedAt ?? ""))) ||
    (completesIntake && !Number.isFinite(Date.parse(data.meta?.mealUpdatedAt ?? ""))) ||
    receipts.length !== 1) {
    throw new RemoteRequestError({ code: "STATE_SYNC_UNAVAILABLE", status: 503, message: INTAKE_DRAFT_UNCONFIRMED_MESSAGE });
  }
  const receipt = receipts[0]!;
  const version = Date.parse(receipt.updatedAt);
  if (version <= Date.parse(baseVersion) || (expectedRevision !== null && version <= Date.parse(expectedRevision)) ||
    version > Date.parse(data.meta!.updatedAt!) || (completesIntake && version > Date.parse(data.meta!.mealUpdatedAt!))) {
    throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409, message: INTAKE_DRAFT_CHANGED_MESSAGE });
  }
  return { state, receipt, items: raw.items };
};

export const mutateRemoteMealIntakeDraft = (
  operation: "save" | "discard",
  draftId: string,
  body: MealIntakeDraftCommandBody,
  baseVersion: string,
  scope: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!Number.isFinite(Date.parse(baseVersion)) ||
    (body.expectedRevision !== null && (!Number.isFinite(Date.parse(body.expectedRevision)) || Date.parse(body.expectedRevision) > Date.parse(baseVersion))) ||
    (operation === "discard" && body.expectedRevision === null)) {
    return Promise.resolve({ ok: false, code: "STATE_CONFLICT", message: INTAKE_DRAFT_CHANGED_MESSAGE });
  }
  const commandScope = { ...scope, baseVersion };
  const serializedBody = JSON.stringify(body);
  const command = JSON.parse(serializedBody) as MealIntakeDraftCommandBody;
  return getRemoteMutationResult(getOwnerBoundMutationPath(`/meal-intake-drafts/${encodeURIComponent(draftId)}`, commandScope), {
    method: operation === "save" ? "PUT" : "DELETE", body: serializedBody, signal: scope.signal,
  }, commandScope, true, false, (data) => {
    const { state, receipt } = assertMealIntakeDraftReceipt(data, command.requestId, baseVersion, command.expectedRevision, scope.expectedUserId);
    const draft = state.intakeDrafts.find((item) => item.draftId === draftId);
    const expected = normalizeMealIntakeDraftInput(command.input);
    if (operation === "save" ? !draft || !expected || draft.requestId !== command.requestId ||
      draft.revision !== receipt.updatedAt || draft.updatedAt !== receipt.updatedAt ||
      JSON.stringify(normalizeMealIntakeDraftInput(draft)) !== JSON.stringify(expected) : Boolean(draft)) {
      throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409, message: INTAKE_DRAFT_CHANGED_MESSAGE });
    }
  }, false);
};

export const mutateRemoteMealEntry = (
  operation: "save" | "discard" | "apply",
  entryId: string,
  body: MealEntryDraftCommandBody,
  baseVersion: string,
  scope: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!Number.isFinite(Date.parse(baseVersion))) return Promise.resolve({ ok: false, code: "STATE_CONFLICT", message: "Refresh the diary before saving a draft." });
  const commandScope = { ...scope, baseVersion };
  const path = operation === "apply" ? `/meal-entries/${encodeURIComponent(entryId)}` : `/meal-entry-drafts/${encodeURIComponent(entryId)}`;
  return getRemoteMutationResult(getOwnerBoundMutationPath(path, commandScope), {
    method: operation === "apply" ? "PATCH" : operation === "discard" ? "DELETE" : "PUT",
    body: JSON.stringify(body), signal: scope.signal,
  }, commandScope, true, false, (data) => {
    const raw = data.meal as { items?: MealEntry[]; entryDrafts?: unknown[]; entryDraftReceipts?: unknown[] } | undefined;
    const state = normalizeMealDraftState(raw, scope.expectedUserId);
    if (!Array.isArray(raw?.items) || !Number.isFinite(Date.parse(data.meta?.updatedAt ?? "")) || !Number.isFinite(Date.parse(data.meta?.mealUpdatedAt ?? "")) ||
      !Array.isArray(raw?.entryDrafts) || !Array.isArray(raw?.entryDraftReceipts) ||
      raw.entryDrafts.length !== state.entryDrafts.length || raw.entryDraftReceipts.length !== state.entryDraftReceipts.length ||
      !state.entryDraftReceipts.some((receipt) => receipt.requestId === body.requestId)) {
      throw new RemoteRequestError({ code: "STATE_SYNC_UNAVAILABLE", status: 503, message: "The draft command was not confirmed by the backend." });
    }
    const draft = state.entryDrafts.find((item) => item.entryId === entryId);
    if ((operation === "save" && draft?.requestId !== body.requestId) || (operation !== "save" && draft)) {
      throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409, message: "The saved draft has already changed. Refresh before retrying." });
    }
    if (operation === "apply") {
      const current = raw.items.find((item) => item?.id === entryId);
      const actual = normalizeMealDraftProduct(current?.product), expected = normalizeMealDraftProduct(body.input?.product);
      if (actual) delete actual.status;
      if (expected) delete expected.status;
      if (!current || !body.input || current.quantity !== Number(body.input.quantityInput.replace(",", ".")) || current.mealType !== body.input.mealType ||
        !actual || !expected || JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409, message: "The edited entry has already changed. Refresh before retrying." });
      }
    }
  });
};

const getRemoteMealMutationResult = (
  path: string,
  init: RequestInit,
  scope = createRemoteProfileSaveScope(captureRemoteStateOwner().ownerUserId ?? "")
) => {
  if (path === "/meal-state" && !getCurrentRemoteStateVersion()) {
    return Promise.resolve<RemoteSyncResult>({ ok: false, code: "STATE_CONFLICT",
      message: "Refresh the diary before replacing cloud meal data." });
  }
  return getRemoteMutationResult(getOwnerBoundMutationPath(path, scope), { ...init, signal: scope.signal }, scope, true);
};

export const pushRemoteMealState = async (
  meal: unknown,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMealMutationResult("/meal-state", {
    method: "PUT",
    body: JSON.stringify(meal),
  }, scope);
};

export const pushRemoteWaterState = async (
  water: unknown,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMutationResult(scope ? getOwnerBoundMutationPath("/water-state", scope) : "/water-state", {
    method: "PUT",
    body: JSON.stringify(water),
    ...(scope ? { signal: scope.signal } : {}),
  }, scope);
};

export const pushRemoteFridgeState = async (
  fridge: unknown,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMutationResult(scope ? getOwnerBoundMutationPath("/fridge-state", scope) : "/fridge-state", {
    method: "PUT",
    body: JSON.stringify(fridge),
    ...(scope ? { signal: scope.signal } : {}),
  }, scope);
};

export const pushRemoteCommunityState = async (
  community: unknown
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMutationResult("/community-state", {
    method: "PUT",
    body: JSON.stringify(community),
  });
};

export const addRemoteMealEntries = async (
  entries: MealEntry[],
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode() || entries.length === 0) {
    return {
      ok: false,
      code: "INVALID_ENTRIES",
      message: "Meal entries are required for cloud sync.",
      meta: null,
    };
  }

  return getRemoteMealMutationResult("/meal-entries", {
    method: "POST",
    body: JSON.stringify({ entries }),
  }, scope);
};

export const addRemoteProductIntake = async (
  payload: ProductIntakePayload,
  scope?: RemoteProfileSaveScope
): Promise<ProductIntakeResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  const ownerScope = scope ?? createRemoteProfileSaveScope(captureRemoteStateOwner().ownerUserId ?? "");
  try {
    // Validate the same frozen JSON that was sent, not a caller's later edits.
    const serializedPayload = JSON.stringify(payload);
    const command = JSON.parse(serializedPayload) as ProductIntakePayload;
    const completion = command.draftCompletion;
    if (completion && (!completion.draftId || !command.idempotencyKey ||
      !Number.isFinite(Date.parse(completion.baseVersion)) || !Number.isFinite(Date.parse(completion.expectedRevision)) ||
      Date.parse(completion.expectedRevision) > Date.parse(completion.baseVersion))) {
      throw new RemoteRequestError({ code: "STATE_CONFLICT", status: 409, message: INTAKE_DRAFT_CHANGED_MESSAGE });
    }
    const mutationScope = completion ? { ...ownerScope, baseVersion: completion.baseVersion } : ownerScope;
    const expectedOrigin = completion ? normalizeMealDraftState(readCachedRemoteSnapshot()?.meal, mutationScope.expectedUserId).intakeDrafts
      .find((draft) => draft.draftId === completion.draftId && draft.revision === completion.expectedRevision)?.origin : undefined;
    const { data } = await requestRemote<ProductIntakeResult>(
      getOwnerBoundMutationPath("/meal/product-intake", mutationScope),
      {
        method: "POST",
        body: serializedPayload,
        signal: mutationScope.signal,
      },
      {
        requireAuth: true,
        withSyncContext: true,
        scope: mutationScope,
        allowRefresh: !completion,
      }
    );

    mutationScope.assertCurrent();
    if (command.options?.submitToCatalog && (data.catalog?.accepted || data.outcomes?.catalogAccepted) &&
      (data.catalog?.requested !== true || data.catalog.requestId !== command.idempotencyKey ||
        data.catalog.acknowledgedRequestId !== command.idempotencyKey || data.outcomes?.catalogAccepted !== true)) {
      // An uncertain catalog receipt must not undo the separately confirmed meal.
      data.catalog = { requested: true, requestId: command.idempotencyKey, accepted: false, failed: true, retryable: true,
        message: "Catalog submission could not be confirmed." };
      if (data.outcomes) data.outcomes = { ...data.outcomes, catalogAccepted: false, catalogFailedRetryable: true };
    }
    if (completion) assertMealIntakeCompletionReceipt(data, command, completion, mutationScope.expectedUserId, expectedOrigin);
    cacheMealMutationResult(data);

    return data;
  } catch (error) {
    return toRemoteSyncResult(error);
  }
};

const sameMealDraftProduct = (actual: unknown, expected: unknown) => {
  const left = normalizeMealDraftProduct(actual), right = normalizeMealDraftProduct(expected);
  if (!left || !right) return false;
  delete left.status;
  delete right.status;
  return JSON.stringify(left) === JSON.stringify(right);
};

const assertMealIntakeCompletionReceipt = (
  data: ProductIntakeResult,
  command: ProductIntakePayload,
  completion: NonNullable<ProductIntakePayload["draftCompletion"]>,
  ownerUserId: string,
  expectedOrigin?: MealEntry["origin"]
) => {
  const { state, items } = assertMealIntakeDraftReceipt(data, command.idempotencyKey,
    completion.baseVersion, completion.expectedRevision, ownerUserId, true);
  const entry = data.entry;
  const matches = items.filter((item) => item?.id === entry?.id);
  const canonical = matches[0];
  const outcomes = data.outcomes;
  if (data.ok !== true || state.intakeDrafts.some((draft) => draft.draftId === completion.draftId) ||
    !outcomes || outcomes.mealAdded !== true || typeof outcomes.librarySaved !== "boolean" ||
    typeof outcomes.catalogAccepted !== "boolean" || typeof outcomes.catalogFailedRetryable !== "boolean" ||
    !entry || !entry.id || matches.length !== 1 || !canonical ||
    !sameMealDraftProduct(data.product, command.product) || !sameMealDraftProduct(entry.product, command.product) ||
    !sameMealDraftProduct(canonical.product, command.product) ||
    entry.quantity !== command.quantity || canonical.quantity !== command.quantity ||
    entry.mealType !== command.mealType || canonical.mealType !== command.mealType ||
    !["manual", "barcode", "recipe"].includes(entry.origin) || canonical.origin !== entry.origin ||
    (expectedOrigin !== undefined && entry.origin !== expectedOrigin) ||
    (command.source === "barcode" && entry.origin !== "barcode") ||
    !Number.isFinite(Date.parse(entry.eatenAt)) || canonical.eatenAt !== entry.eatenAt ||
    (command.eatenAt !== undefined && Date.parse(entry.eatenAt) !== Date.parse(command.eatenAt))) {
    throw new RemoteRequestError({ code: "STATE_SYNC_UNAVAILABLE", status: 503, message: INTAKE_DRAFT_UNCONFIRMED_MESSAGE });
  }
};

export const removeRemoteMealEntry = async (
  entryId: string,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode() || !entryId) {
    return {
      ok: false,
      code: "INVALID_ENTRY_ID",
      message: "Meal entry id is required for cloud sync.",
      meta: null,
    };
  }

  return getRemoteMealMutationResult(
    `/meal-entries/${encodeURIComponent(entryId)}`,
    {
      method: "DELETE",
    },
    scope
  );
};

export const addRemoteMealTemplate = async (
  template: MealTemplate,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMealMutationResult("/meal-templates", {
    method: "POST",
    body: JSON.stringify(template),
  }, scope);
};

export const removeRemoteMealTemplate = async (
  templateId: string,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode() || !templateId) {
    return {
      ok: false,
      code: "INVALID_TEMPLATE_ID",
      message: "Meal template id is required for cloud sync.",
      meta: null,
    };
  }

  return getRemoteMealMutationResult(
    `/meal-templates/${encodeURIComponent(templateId)}`,
    {
      method: "DELETE",
    },
    scope
  );
};

export const upsertRemoteMealProduct = async (
  bucket: "saved" | "recent",
  product: Product,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode()) {
    return {
      ok: false,
      code: "SYNC_DISABLED",
      message: CLOUD_SYNC_DISABLED_MESSAGE,
      meta: null,
    };
  }

  return getRemoteMealMutationResult(`/meal-products/${bucket}`, {
    method: "POST",
    body: JSON.stringify(product),
  }, scope);
};

export const removeRemoteMealProduct = async (
  bucket: "saved" | "recent",
  productKey: string,
  scope?: RemoteProfileSaveScope
): Promise<RemoteSyncResult> => {
  if (!isRemoteAuthMode() || !productKey) {
    return {
      ok: false,
      code: "INVALID_PRODUCT_KEY",
      message: "Meal product key is required for cloud sync.",
      meta: null,
    };
  }

  return getRemoteMealMutationResult(
    `/meal-products/${bucket}/${encodeURIComponent(productKey)}`,
    { method: "DELETE" },
    scope
  );
};

export const analyzeRemoteMealPhoto = async (
  imageDataUrl: string,
  mealType: string,
  language?: string,
  scope = createRemoteProfileSaveScope(captureRemoteStateOwner().ownerUserId ?? "")
): Promise<PhotoMealAnalysis | null> => {
  if (!isRemoteAuthMode()) {
    return null;
  }

  try {
    const { data } = await requestRemote<PhotoMealAnalysis>(
      getOwnerBoundMutationPath("/photo-analysis", scope),
      {
        method: "POST",
        signal: scope.signal,
        body: JSON.stringify({
          imageDataUrl,
          mealType,
          language,
        }),
      },
      { requireAuth: true, timeoutMs: REMOTE_LONG_REQUEST_TIMEOUT_MS, scope }
    );

    scope.assertCurrent();
    return data;
  } catch {
    return null;
  }
};

export const fetchRemoteAccountExport =
  async (expectedUserId: string, signal?: AbortSignal): Promise<AccountExportPayload> => {
    const { data } = await requestRemote<AccountExportPayload>(
      `/account/export?${new URLSearchParams({ expectedUserId })}`,
      { method: "GET", cache: "no-store", signal },
      { requireAuth: true }
    );

    if (data.user?.id !== expectedUserId) throw new AuthApiError("REMOTE_API_UNAVAILABLE", REMOTE_API_UNAVAILABLE_MESSAGE);

    return data;
  };

export const listRemoteAccountBackups = async (expectedUserId: string, signal?: AbortSignal): Promise<
  AccountBackupSummary[]
> => {
  const { data } = await requestRemote<RemoteBackupListResponse>(
    `/account/backups?${new URLSearchParams({ expectedUserId })}`,
    { method: "GET", cache: "no-store", signal },
    { requireAuth: true }
  );

  if (data.userId !== expectedUserId || !Array.isArray(data.items)) {
    throw new AuthApiError("REMOTE_API_UNAVAILABLE", REMOTE_API_UNAVAILABLE_MESSAGE);
  }
  return data.items;
};

export const fetchRemoteAccountBackup = async (
  backupId: string, expectedUserId: string, signal?: AbortSignal
): Promise<AccountBackupPayload> => {
  const { data } = await requestRemote<AccountBackupPayload>(
    `/account/backups/${encodeURIComponent(backupId)}?${new URLSearchParams({ expectedUserId })}`,
    { method: "GET", cache: "no-store", signal },
    { requireAuth: true }
  );

  if (data.userId !== expectedUserId || data.id !== backupId) {
    throw new AuthApiError("REMOTE_API_UNAVAILABLE", REMOTE_API_UNAVAILABLE_MESSAGE);
  }
  return data;
};

export const fetchRemoteTelegramStatus =
  async (): Promise<TelegramConnectionStatus> => {
    const { data } = await requestRemote<TelegramConnectionStatus>(
      "/telegram/status",
      { method: "GET" },
      { requireAuth: true }
    );

    return data;
  };

export const createRemoteTelegramConnectLink =
  async (): Promise<TelegramConnectLink> => {
    const { data } = await requestRemote<TelegramConnectLink>(
      "/telegram/connect",
      { method: "POST" },
      { requireAuth: true }
    );

    return data;
  };

export const disconnectRemoteTelegram =
  async (): Promise<TelegramConnectionStatus> => {
    const { data } = await requestRemote<TelegramConnectionStatus>(
      "/telegram/disconnect",
      { method: "POST" },
      { requireAuth: true }
    );

    return data;
  };

export const createRemotePartnerInvite =
  async (partnerEmail?: string): Promise<PartnerInviteResult> => {
    const { data } = await requestRemote<PartnerInviteResult>(
      "/partner/invites",
      {
        method: "POST",
        body: JSON.stringify({ partnerEmail: partnerEmail?.trim() || null }),
      },
      { requireAuth: true }
    );

    return data;
  };

const cachePartnerProfile = (data: PartnerConnectionResult) => {
  if (!data.ok || !data.profile) {
    return;
  }
  if (data.meta) {
    writeCachedRemoteMeta(data.meta);
  }
  const cachedSnapshot = readCachedRemoteSnapshot();
  if (cachedSnapshot) {
    writeCachedRemoteSnapshot({
      ...cachedSnapshot,
      profile: data.profile,
      updatedAt: data.meta?.updatedAt ?? cachedSnapshot.updatedAt,
      profileUpdatedAt: data.meta?.profileUpdatedAt ?? cachedSnapshot.profileUpdatedAt,
    });
  }
};

export const disconnectRemotePartner = async (partnerUserId: string): Promise<PartnerConnectionResult> => {
  const { data } = await requestRemote<PartnerConnectionResult>(
    "/partner/disconnect",
    { method: "POST", body: JSON.stringify({ partnerUserId }) },
    { requireAuth: true }
  );
  cachePartnerProfile(data);
  return data;
};

export const acceptRemotePartnerInvite = async (
  code: string
): Promise<PartnerAcceptResult> => {
  const { data } = await requestRemote<PartnerAcceptResult>(
    "/partner/invites/accept",
    {
      method: "POST",
      body: JSON.stringify({ code }),
    },
    { requireAuth: true }
  );

  cachePartnerProfile(data);
  return data;
};

export const fetchRemotePartnerPregnancyShares =
  async (): Promise<PartnerPregnancySharesResult> => {
    const { data } = await requestRemote<PartnerPregnancySharesResult>(
      "/partner/pregnancy",
      { method: "GET" },
      { requireAuth: true }
    );

    return {
      items: Array.isArray(data.items) ? data.items : [],
    };
  };

const mapAuthResponse = async (payload: AuthResponse, baseUrl: string) => {
  setRemoteSession(baseUrl);
  setCachedRemoteStateOwner(payload.user.id);
  const nextSnapshot = preserveCachedCompanionState(
    payload.snapshot ?? null
  );

  if (nextSnapshot) {
    writeCachedRemoteSnapshot(nextSnapshot);
  }

  return {
    ...payload,
    token: "cookie-session",
    refreshToken: undefined,
    snapshot: nextSnapshot,
  };
};

export const remoteAuthProvider: AuthProvider = {
  restoreSession: async ({
    signal,
    timeoutMs = REMOTE_REQUEST_TIMEOUT_MS,
  } = {}) => {
    if (signal?.aborted) {
      throw new AuthApiError(
        "REMOTE_API_UNAVAILABLE",
        REMOTE_API_UNAVAILABLE_MESSAGE
      );
    }

    if (
      !getStoredRemoteBaseUrl() &&
      !(await probeRemoteBaseUrl({
        signal,
        timeoutMs: Math.min(timeoutMs, REMOTE_STARTUP_HEALTH_TIMEOUT_MS),
      }))
    ) {
      throw new AuthApiError("REMOTE_API_UNAVAILABLE", REMOTE_API_UNAVAILABLE_MESSAGE);
    }

    try {
      const { data, baseUrl } = await requestRemote<AuthResponse>(
        "/auth/session",
        { method: "GET", signal },
        { requireAuth: true, allowRefresh: true, timeoutMs }
      );

      return mapAuthResponse(data, baseUrl);
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.code === "REMOTE_API_UNAVAILABLE") {
          throw error;
        }

        clearRemoteSession();
        return null;
      }

      if (
        error instanceof RemoteRequestError &&
        (error.status === 401 || error.code === "INVALID_CREDENTIALS")
      ) {
        clearRemoteSession();
        return null;
      }

      throw error;
    }
  },

  logout: async () => {
    if (getPreferredRemoteBaseUrl()) {
      try {
        await requestRemote(
          "/auth/logout",
          {
            method: "POST",
          },
          { requireAuth: false, allowRefresh: false }
        );
      } catch {
        // local cleanup still matters even if the request fails
      }
    }

    clearRemoteSession();
  },

  logoutEverywhere: async (expectedUserId: string, signal?: AbortSignal) => {
    await requestRemote(
      `/auth/logout-all/${encodeURIComponent(expectedUserId)}`,
      { method: "POST", signal },
      { requireAuth: true }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });
    if (!signal?.aborted) clearRemoteSession();
  },

  updateStoredProfile: async (user: User) => {
    const { data, baseUrl } = await requestRemote<User>(
      "/auth/profile",
      {
        method: "PATCH",
        body: JSON.stringify(user),
      },
      { requireAuth: true }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    setRemoteSession(baseUrl);

    return data;
  },

  register: async (payload: RegisterPayload) => {
    const { data, baseUrl } = await requestRemote<RegistrationResult>(
      "/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { timeoutMs: REMOTE_EMAIL_REQUEST_TIMEOUT_MS }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    if (isRegistrationVerificationPending(data)) {
      rememberRemoteBaseUrl(baseUrl);
      return data;
    }

    return mapAuthResponse(data, baseUrl);
  },

  checkRegistrationAvailability: async (payload: {
    name?: string;
    email?: string;
  }) => {
    const { data } = await requestRemote<RegistrationAvailabilityResult>(
      "/auth/availability",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    return data;
  },

  verifyRegistration: async (payload) => {
    const { data, baseUrl } = await requestRemote<AuthResponse>(
      "/auth/verify-registration",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    return mapAuthResponse(data, baseUrl);
  },

  resendRegistrationVerification: async (payload) => {
    const { data, baseUrl } =
      await requestRemote<RegistrationVerificationPending>(
        "/auth/resend-verification",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        { timeoutMs: REMOTE_EMAIL_REQUEST_TIMEOUT_MS }
      ).catch((error) => {
        const authError = toAuthApiError(error);
        throw authError ?? error;
      });

    rememberRemoteBaseUrl(baseUrl);
    return data;
  },

  login: async (email: string, password: string) => {
    const { data, baseUrl } = await requestRemote<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    return mapAuthResponse(data, baseUrl);
  },

  requestPasswordReset: async (email: string) => {
    const { data } = await requestRemote<PasswordResetRequestResult>(
      "/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      },
      { timeoutMs: REMOTE_EMAIL_REQUEST_TIMEOUT_MS }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    return data;
  },

  resetPassword: async (token: string, password: string) => {
    const { data } = await requestRemote<PasswordResetResult>(
      "/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({ token, password }),
      }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    return data;
  },

  deleteAccount: async (_email: string, expectedUserId: string, signal?: AbortSignal) => {
    void _email;

    await requestRemote(
      `/account/${encodeURIComponent(expectedUserId)}`,
      { method: "DELETE", signal },
      { requireAuth: true }
    ).catch((error) => {
      const authError = toAuthApiError(error);
      throw authError ?? error;
    });

    if (!signal?.aborted) clearRemoteSession();
  },

  getRuntimeInfo: () => remoteRuntimeInfo,
};
