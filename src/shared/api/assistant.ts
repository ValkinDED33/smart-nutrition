import type {
  AssistantQuestionInput,
  AssistantConversationMessage,
  AssistantRuntimeActionReceipt,
  AssistantRuntimeAction,
  AssistantRuntimeResponse,
  AssistantRuntimeStatus,
  AssistantRuntimeStatusProvider,
  AssistantMemoryPatch,
  AssistantMemoryView,
  SavedAssistantMemory,
} from "@domain/assistant/types";
import {
  assistantQuickQuestionIds,
  isAssistantQuickQuestionId,
} from "@domain/assistant/types";
import {
  getRemoteAuthBaseUrl,
  isCloudSyncActive,
} from "./auth";
import { requestRemote, RemoteRequestError } from "./authRemote";
import { AuthApiError } from "./authProvider";

const AI_PATH = "/ai";
const AI_STATUS_PATH = "/ai/status";
const AGENT_ACTION_MODE = "agent-action";
const REMOTE_CLOUD_MODE = "remote-cloud";

const memoryRequest = async <T>(options: RequestInit = {}): Promise<T> => {
  try { return (await requestRemote<T>("/assistant/memory", { ...options, cache: "no-store" }, { requireAuth: true, timeoutMs: 20_000 })).data; }
  catch (error) {
    if (error instanceof RemoteRequestError || error instanceof AuthApiError) throw new AssistantApiError(error.status === 401 ? "ASSISTANT_AUTH_REQUIRED" : "ASSISTANT_REQUEST_FAILED", error.status);
    throw new AssistantApiError("ASSISTANT_UNAVAILABLE");
  }
};
const requireSavedMemory = (value: SavedAssistantMemory | undefined) => {
  if (!value || typeof value.userId !== "string" || typeof value.enabled !== "boolean" || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
    ![value.goals, value.struggles, value.habits, value.motivationTriggers, value.favoriteFoods, value.recentProblems].every((items) => Array.isArray(items) && items.every((item) => typeof item === "string"))) {
    throw new AssistantApiError("ASSISTANT_RESPONSE_INVALID");
  }
  return value;
};
export const fetchAssistantMemory = async (signal?: AbortSignal, expectedUserId?: string) => {
  const result = await memoryRequest<AssistantMemoryView>({ signal });
  requireSavedMemory(result.memory);
  if (expectedUserId && result.memory.userId !== expectedUserId) throw new AssistantApiError("ASSISTANT_AUTH_REQUIRED");
  if (!result.profileContext || ![result.profileContext.goals, result.profileContext.struggles, result.profileContext.supportStyles].every((items) => Array.isArray(items) && items.every((item) => typeof item === "string"))) throw new AssistantApiError("ASSISTANT_RESPONSE_INVALID");
  return result;
};
export const saveAssistantMemory = async (patch: AssistantMemoryPatch) => {
  const result = await memoryRequest<{ memory?: SavedAssistantMemory }>({ method: "PATCH", body: JSON.stringify(patch) });
  const memory = requireSavedMemory(result.memory);
  if (patch.expectedUserId && memory.userId !== patch.expectedUserId) throw new AssistantApiError("ASSISTANT_AUTH_REQUIRED");
  if (memory.revision <= patch.revision) throw new AssistantApiError("ASSISTANT_RESPONSE_INVALID");
  return memory;
};
export const forgetAssistantMemory = async (revision: number, expectedUserId?: string) => {
  const result = await memoryRequest<{ memory?: SavedAssistantMemory }>({ method: "DELETE", body: JSON.stringify({ revision, expectedUserId }) });
  const memory = requireSavedMemory(result.memory);
  if (expectedUserId && memory.userId !== expectedUserId) throw new AssistantApiError("ASSISTANT_AUTH_REQUIRED");
  if (memory.revision <= revision || memory.enabled || [memory.goals, memory.struggles, memory.habits, memory.motivationTriggers, memory.favoriteFoods, memory.recentProblems].some((items) => items.length)) throw new AssistantApiError("ASSISTANT_RESPONSE_INVALID");
  return memory;
};

export type AssistantApiErrorCode =
  | "ASSISTANT_AUTH_REQUIRED"
  | "ASSISTANT_UNAVAILABLE"
  | "ASSISTANT_REQUEST_FAILED"
  | "ASSISTANT_RESPONSE_INVALID";

const getAssistantSafeMessage = (code: AssistantApiErrorCode): string => {
  switch (code) {
    case "ASSISTANT_AUTH_REQUIRED":
      return "The assistant needs your protected Smart Nutrition session before it can answer.";
    case "ASSISTANT_UNAVAILABLE":
      return "The assistant is temporarily unavailable. Try again in a moment.";
    case "ASSISTANT_RESPONSE_INVALID":
      return "The assistant response could not be read safely. Try again in a moment.";
    case "ASSISTANT_REQUEST_FAILED":
    default:
      return "The assistant could not complete this request. Try again in a moment.";
  }
};

export class AssistantApiError extends Error {
  code: AssistantApiErrorCode;
  status?: number;

  constructor(code: AssistantApiErrorCode, status?: number) {
    super(getAssistantSafeMessage(code));
    this.name = "AssistantApiError";
    this.code = code;
    this.status = status;
  }
}

const isSafeInternalRoute = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !/[\r\n]/u.test(value) &&
  value.length <= 180;

const parseAssistantActionReceipt = (
  value: unknown
): AssistantRuntimeActionReceipt | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const receipt = value as Partial<AssistantRuntimeActionReceipt>;

  if (typeof receipt.id !== "string" || !receipt.id.trim()) {
    return null;
  }

  const targetRoute = isSafeInternalRoute(receipt.targetRoute)
    ? receipt.targetRoute
    : null;
  const targetSurface =
    receipt.targetSurface === "scanner" ||
    receipt.targetSurface === "photo_meal" ||
    receipt.targetSurface === "food"
      ? receipt.targetSurface
      : null;
  const confirmed = receipt.confirmed === true || receipt.status === "confirmed";

  return {
    id: receipt.id.trim(),
    status: confirmed ? "confirmed" : "failed",
    confirmed,
    source: "backend",
    resultType:
      typeof receipt.resultType === "string" && receipt.resultType.trim()
        ? receipt.resultType.trim()
        : null,
    code:
      typeof receipt.code === "string" && receipt.code.trim()
        ? receipt.code.trim()
        : null,
    message:
      typeof receipt.message === "string" && receipt.message.trim()
        ? receipt.message.trim().slice(0, 180)
        : null,
    targetRoute,
    targetSurface,
    retryable: receipt.retryable === true,
  };
};

const parseAssistantActions = (value: unknown): AssistantRuntimeAction[] =>
  Array.isArray(value)
    ? value
        .map((item): AssistantRuntimeAction | null => {
          if (!item || typeof item !== "object") {
            return null;
          }

          const action = item as Partial<AssistantRuntimeAction>;

          if (typeof action.id !== "string" || !action.id.trim()) {
            return null;
          }

          const targetRoute = isSafeInternalRoute(action.targetRoute)
            ? action.targetRoute
            : null;
          const targetSurface =
            action.targetSurface === "scanner" ||
            action.targetSurface === "photo_meal" ||
            action.targetSurface === "food"
              ? action.targetSurface
              : null;
          const receipt = parseAssistantActionReceipt(action.receipt);

          return {
            id: action.id.trim(),
            ok: action.ok === true,
            resultType:
              typeof action.resultType === "string" && action.resultType.trim()
                ? action.resultType.trim()
                : null,
            code:
              typeof action.code === "string" && action.code.trim()
                ? action.code.trim()
                : null,
            targetRoute,
            targetSurface,
            receipt,
          };
        })
        .filter((item): item is AssistantRuntimeAction => item !== null)
    : [];

const getRequiredAssistantBaseUrl = () => {
  if (!isCloudSyncActive()) {
    throw new AssistantApiError("ASSISTANT_AUTH_REQUIRED");
  }

  const baseUrl = getRemoteAuthBaseUrl();

  if (!baseUrl) {
    throw new AssistantApiError("ASSISTANT_UNAVAILABLE");
  }

  return baseUrl;
};

const parseAiResponse = async (
  response: Response
): Promise<AssistantRuntimeResponse> => {
  const payload = (await response.json()) as Partial<AssistantRuntimeResponse>;

  if (typeof payload.text !== "string" || !payload.text.trim()) {
    throw new AssistantApiError("ASSISTANT_RESPONSE_INVALID", response.status);
  }

  return {
    text: payload.text.trim(),
    mode: payload.mode === AGENT_ACTION_MODE ? AGENT_ACTION_MODE : REMOTE_CLOUD_MODE,
    actions: parseAssistantActions(payload.actions),
    followUpQuestionIds: Array.isArray(payload.followUpQuestionIds)
      ? payload.followUpQuestionIds.filter(isAssistantQuickQuestionId)
      : [],
  };
};

const isAssistantMessageRole = (
  value: unknown
): value is AssistantConversationMessage["role"] =>
  value === "assistant" || value === "user";

const parseAiHistory = async (
  response: Response
): Promise<AssistantConversationMessage[]> => {
  const payload = (await response.json()) as {
    items?: Array<Partial<AssistantConversationMessage>>;
  };

  if (!Array.isArray(payload.items)) {
    throw new AssistantApiError("ASSISTANT_RESPONSE_INVALID", response.status);
  }

  return payload.items
    .map((item) => {
      if (
        !item ||
        typeof item.id !== "string" ||
        !isAssistantMessageRole(item.role) ||
        typeof item.text !== "string"
      ) {
        return null;
      }

      const text = item.text.trim();

      if (!text) {
        return null;
      }

      return {
        id: item.id,
        role: item.role,
        text,
        mode: item.mode === AGENT_ACTION_MODE ? AGENT_ACTION_MODE : REMOTE_CLOUD_MODE,
        followUpQuestionIds: Array.isArray(item.followUpQuestionIds)
          ? item.followUpQuestionIds.filter((value): value is (typeof assistantQuickQuestionIds)[number] =>
              isAssistantQuickQuestionId(value)
            )
          : undefined,
        createdAt:
          typeof item.createdAt === "string" && item.createdAt.trim()
            ? item.createdAt
            : undefined,
      };
    })
    .filter(Boolean) as AssistantConversationMessage[];
};

export const askAssistantQuestion = async (
  input: AssistantQuestionInput
): Promise<AssistantRuntimeResponse> => {
  const baseUrl = getRequiredAssistantBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${baseUrl}${AI_PATH}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify({
        question: input.question,
        quickQuestionId: input.quickQuestionId ?? null,
        context: input.context,
      }),
    });
  } catch {
    throw new AssistantApiError("ASSISTANT_UNAVAILABLE");
  }

  if (!response.ok) {
    throw new AssistantApiError("ASSISTANT_REQUEST_FAILED", response.status);
  }

  return parseAiResponse(response);
};

export const getAssistantConversationHistory = async (): Promise<
  AssistantConversationMessage[]
> => {
  const baseUrl = getRequiredAssistantBaseUrl();

  let response: Response;

  try {
    response = await fetch(`${baseUrl}${AI_PATH}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      credentials: "include",
    });
  } catch {
    throw new AssistantApiError("ASSISTANT_UNAVAILABLE");
  }

  if (!response.ok) {
    throw new AssistantApiError("ASSISTANT_REQUEST_FAILED", response.status);
  }

  return parseAiHistory(response);
};

export const clearAssistantConversationHistory = async () => {
  const baseUrl = getRequiredAssistantBaseUrl();

  let response: Response;

  try {
    response = await fetch(`${baseUrl}${AI_PATH}`, {
      method: "DELETE",
      headers: {
        Accept: "application/json",
      },
      credentials: "include",
    });
  } catch {
    throw new AssistantApiError("ASSISTANT_UNAVAILABLE");
  }

  if (!response.ok) {
    throw new AssistantApiError("ASSISTANT_REQUEST_FAILED", response.status);
  }

  return true;
};

const parseAiRuntimeStatus = async (
  response: Response
): Promise<AssistantRuntimeStatus> => {
  const payload = (await response.json()) as Partial<AssistantRuntimeStatus>;
  const providers = Array.isArray(payload.providers)
    ? payload.providers.map((provider, index) => {
        const item = provider as Partial<AssistantRuntimeStatusProvider>;

        return {
          id: typeof item.id === "string" ? item.id : `provider-${index + 1}`,
          label: typeof item.label === "string" ? item.label : `Provider ${index + 1}`,
          model: typeof item.model === "string" ? item.model : null,
          baseUrl: typeof item.baseUrl === "string" ? item.baseUrl : null,
          priority:
            typeof item.priority === "number" && Number.isFinite(item.priority)
              ? item.priority
              : index + 1,
          primary: Boolean(item.primary),
          coolingDown: Boolean(item.coolingDown),
          coolingDownUntil:
            typeof item.coolingDownUntil === "string" ? item.coolingDownUntil : null,
          lastAttemptedAt:
            typeof item.lastAttemptedAt === "string" ? item.lastAttemptedAt : null,
          lastSuccessAt: typeof item.lastSuccessAt === "string" ? item.lastSuccessAt : null,
          lastFailureAt: typeof item.lastFailureAt === "string" ? item.lastFailureAt : null,
          consecutiveFailures:
            typeof item.consecutiveFailures === "number" &&
            Number.isFinite(item.consecutiveFailures)
              ? item.consecutiveFailures
              : 0,
          lastError: typeof item.lastError === "string" ? item.lastError : null,
          lastErrorCode: typeof item.lastErrorCode === "string" ? item.lastErrorCode : null,
          lastErrorStatus:
            typeof item.lastErrorStatus === "number" && Number.isFinite(item.lastErrorStatus)
              ? item.lastErrorStatus
              : null,
        };
      })
    : [];

  return {
    configured: Boolean(payload.configured),
    providerCount:
      typeof payload.providerCount === "number" && Number.isFinite(payload.providerCount)
        ? payload.providerCount
        : providers.length,
    fallbackEnabled: Boolean(payload.fallbackEnabled),
    model: typeof payload.model === "string" ? payload.model : null,
    baseUrl: typeof payload.baseUrl === "string" ? payload.baseUrl : null,
    primaryProviderId:
      typeof payload.primaryProviderId === "string" ? payload.primaryProviderId : null,
    primaryProviderLabel:
      typeof payload.primaryProviderLabel === "string" ? payload.primaryProviderLabel : null,
    memoryMessageLimit:
      typeof payload.memoryMessageLimit === "number" &&
      Number.isFinite(payload.memoryMessageLimit)
        ? payload.memoryMessageLimit
        : 0,
    retryCooldownMs:
      typeof payload.retryCooldownMs === "number" && Number.isFinite(payload.retryCooldownMs)
        ? payload.retryCooldownMs
        : 0,
    providers,
  };
};

export const getAssistantRuntimeStatus = async (): Promise<AssistantRuntimeStatus | null> => {
  if (!isCloudSyncActive()) {
    return null;
  }

  const baseUrl = getRemoteAuthBaseUrl();

  if (!baseUrl) {
    return null;
  }

  try {
    const response = await fetch(`${baseUrl}${AI_STATUS_PATH}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      credentials: "include",
    });

    if (!response.ok) {
      return null;
    }

    return await parseAiRuntimeStatus(response);
  } catch {
    return null;
  }
};
