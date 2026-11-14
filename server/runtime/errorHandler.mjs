import {
  AssistantApiError,
  AuthApiError,
  CommunityApiError,
  PlatformApiError,
  StateApiError,
} from "../lib/domain.mjs";
import { sendError } from "../lib/http.mjs";
import { SupportApiError } from "../lib/support.mjs";

const authErrorMessages = {
  ACCOUNT_BANNED: "This account cannot be used right now.",
    ACCOUNT_EXPORT_UNAVAILABLE: "A complete account export is temporarily unavailable.",
  BACKUP_NOT_FOUND: "Backup was not found.",
  EMAIL_DELIVERY_UNAVAILABLE: "Email delivery is temporarily unavailable.",
  EMAIL_IN_USE: "This email is already used.",
  FORBIDDEN: "This action is not available for this account.",
  INVALID_CREDENTIALS: "Invalid email or password.",
  INVALID_PROFILE: "Profile data is invalid.",
  INVALID_REFRESH_TOKEN: "Session expired.",
  INVALID_RESET_TOKEN: "Password reset link is invalid or expired.",
  INVALID_VERIFICATION_LINK: "Confirmation link is invalid or expired.",
  NAME_IN_USE: "This name is already used.",
  REGISTRATION_NOT_VERIFIED: "Please confirm your email before signing in.",
  STATE_SYNC_UNAVAILABLE: "Cloud profile sync is temporarily unavailable.",
  TOO_MANY_ATTEMPTS: "Too many attempts. Try again later.",
  VERIFICATION_DELIVERY_UNAVAILABLE:
    "Confirmation email delivery is temporarily unavailable.",
  WEAK_PASSWORD: "Password is too weak.",
};

const platformErrorMessages = {
    REPORT_NOT_FOUND: "Report was not found.",
    REPORT_CONFLICT: "This report has already been reviewed. Refresh before continuing.",
    INVALID_CONTENT_REPORT: "Check the report details.",
  FOOD_NOT_FOUND: "Product submission was not found.",
  FORBIDDEN: "This action requires elevated access.",
  INVALID_FOOD_SUBMISSION: "Product submission data is invalid.",
  INVALID_ROLE: "User role is invalid.",
  ROLE_CHANGE_NOT_ALLOWED: "This role change is not allowed.",
  SUBMISSION_LIMIT_REACHED: "Submission limit was reached. Try again later.",
  USER_NOT_FOUND: "Target user was not found.",
};

const assistantErrorMessages = {
  ASSISTANT_MEMORY_UNAVAILABLE: "Saved assistant memory is temporarily unavailable. Please try again.",
  ASSISTANT_CONTEXT_UNAVAILABLE: "Saved assistant context is temporarily unavailable. Please try again.",
  ASSISTANT_MEMORY_CONFLICT: "Assistant memory changed. Refresh it before saving again.",
  INVALID_ASSISTANT_MEMORY: "Check the assistant memory entries and try again.",
  ASSISTANT_COOLDOWN: "The assistant is cooling down. Try again shortly.",
  ASSISTANT_QUOTA_EXCEEDED:
    "The assistant is temporarily limited. Try again later.",
  ASSISTANT_REQUEST_BLOCKED: "The assistant cannot help with that request.",
  ASSISTANT_RUNTIME_FAILED:
    "The assistant could not complete this request right now.",
  ASSISTANT_RUNTIME_UNAVAILABLE:
    "The assistant is temporarily unavailable.",
};

const stateErrorMessages = {
  ACCOUNT_BANNED: "This account cannot be used right now.",
  COMPANION_UPGRADE_REQUIRED: "Refresh the application to update your companion.",
  COMPANION_PROGRESS_UNAVAILABLE: "Companion progress is temporarily unavailable. Please try again.",
  COMPANION_ITEM_UNAVAILABLE: "This appearance is unavailable.",
  COMPANION_COINS_REQUIRED: "Not enough coins for this appearance.",
  COMPANION_PROGRESS_REVIEW_REQUIRED: "Companion progress needs review before it can change.",
  INVALID_COMPANION_ACTION: "Choose a valid companion action.",
  INVALID_IDEMPOTENCY_KEY: "Request confirmation key is missing.",
  INVALID_INTAKE_SOURCE: "Meal source is invalid.",
  INVALID_MEAL_TYPE: "Meal type is invalid.",
  INVALID_PARTNER_INVITE: "Partner invite code is invalid.",
  INVALID_PHOTO_PAYLOAD: "Photo could not be prepared for analysis.",
  INVALID_PRODUCT: "Product data is invalid.",
  INVALID_QUANTITY: "Meal quantity must be positive.",
  PARTNER_INVITE_EXPIRED: "Partner invite has expired.",
  PARTNER_INVITE_NOT_FOUND: "Partner invite was not found.",
  PARTNER_LINK_NOT_FOUND: "Partner connection was not found.",
  PARTNER_CONTEXT_REQUIRED: "Enable pregnancy or planning mode before inviting a partner.",
  PHOTO_ANALYSIS_FAILED: "Photo analysis could not be completed right now.",
  PHOTO_ANALYSIS_UNAVAILABLE: "Photo analysis is temporarily unavailable.",
  PRODUCT_NOT_FOUND: "Product could not be resolved.",
  PROFILE_NOT_FOUND: "Cloud profile is unavailable.",
  STATE_SYNC_UNAVAILABLE: "Cloud profile sync is temporarily unavailable.",
  STATE_CONFLICT:
    "Cloud data changed on another device. Use the latest cloud version before retrying.",
};

const communityErrorMessages = {
  COMMUNITY_INVALID_INPUT: "Community request data is invalid.",
  COMMUNITY_NOT_FOUND: "Community item was not found.",
  COMMUNITY_FORBIDDEN: "This community action is not permitted.",
  COMMUNITY_CONFLICT: "Community data changed. Refresh before trying again.",
  COMMUNITY_HANDLE_TAKEN: "This public handle is already used.",
  COMMUNITY_UNAVAILABLE: "Community is temporarily unavailable.",
  COMMUNITY_UPGRADE_REQUIRED: "Update the app to use the shared community.",
};

const getPublicMessage = (messages, code, fallback) =>
  messages[code] ?? fallback;

const getPublicAssistantDetails = (details) => {
  const retryAfterMs = Number(details?.retryAfterMs);

  return Number.isFinite(retryAfterMs) && retryAfterMs > 0
    ? { retryAfterMs }
    : undefined;
};

const getPublicEmailDeliveryDetails = (details) => {
  const provider =
    typeof details?.provider === "string" && details.provider.trim()
      ? details.provider.trim().slice(0, 40)
      : undefined;
  const providerCode =
    typeof details?.providerCode === "string" && details.providerCode.trim()
      ? details.providerCode.trim().slice(0, 80)
      : undefined;
  const attempts = Number(details?.attempts);

  return provider || providerCode || Number.isFinite(attempts)
    ? {
        diagnostics: {
          ...(provider ? { provider } : {}),
          ...(providerCode ? { providerCode } : {}),
          ...(Number.isFinite(attempts) ? { attempts: Math.max(attempts, 0) } : {}),
        },
      }
    : undefined;
};

const getPublicAuthDetails = (code, details) => {
  if (
    code === "EMAIL_DELIVERY_UNAVAILABLE" ||
    code === "VERIFICATION_DELIVERY_UNAVAILABLE"
  ) {
    return getPublicEmailDeliveryDetails(details);
  }

  if (code !== "STATE_SYNC_UNAVAILABLE") {
    return undefined;
  }

  const syncStage =
    typeof details?.syncStage === "string" && details.syncStage.trim()
      ? details.syncStage.trim().slice(0, 80)
      : undefined;
  const reasonCode =
    typeof details?.reasonCode === "string" && details.reasonCode.trim()
      ? details.reasonCode.trim().slice(0, 80)
      : undefined;

  return syncStage || reasonCode
    ? {
        diagnostics: {
          ...(syncStage ? { syncStage } : {}),
          ...(reasonCode ? { reasonCode } : {}),
        },
      }
    : undefined;
};

const getPublicStateDetails = (code, details) => {
  if (code !== "STATE_CONFLICT") {
    return undefined;
  }

  const meta =
    details && typeof details === "object" && details.meta && typeof details.meta === "object"
      ? details.meta
      : undefined;

  return meta ? { meta } : undefined;
};

export const handleRouteError = (error, response) => {
  if (error instanceof SupportApiError) {
    sendError(response, error.status, error.code, "Support request could not be completed.");
    return true;
  }
  if (error instanceof AuthApiError) {
    const statusCode =
      error.code === "INVALID_PROFILE"
        ? 400
        : error.code === "EMAIL_IN_USE"
          ? 409
          : error.code === "NAME_IN_USE"
            ? 409
            : error.code === "INVALID_VERIFICATION_LINK"
              ? 400
              : error.code === "REGISTRATION_NOT_VERIFIED"
                ? 403
                : error.code === "ACCOUNT_BANNED"
                  ? 403
                  : error.code === "INVALID_REFRESH_TOKEN"
                    ? 401
                    : error.code === "TOO_MANY_ATTEMPTS"
                      ? 429
                        : error.code === "STATE_SYNC_UNAVAILABLE" || error.code === "ACCOUNT_EXPORT_UNAVAILABLE"
                        ? 503
                      : error.code === "EMAIL_DELIVERY_UNAVAILABLE"
                        ? 503
                        : error.code === "VERIFICATION_DELIVERY_UNAVAILABLE"
                          ? 503
                          : error.code === "INVALID_RESET_TOKEN" ||
                              error.code === "WEAK_PASSWORD"
                            ? 400
                            : error.code === "BACKUP_NOT_FOUND"
                              ? 404
                              : error.code === "FORBIDDEN"
                                ? 403
                                : 401;
    sendError(
      response,
      statusCode,
      error.code,
      getPublicMessage(authErrorMessages, error.code, "Authentication request failed."),
      getPublicAuthDetails(error.code, error.details)
    );
    return true;
  }

  if (error instanceof CommunityApiError) {
    const status = [400, 403, 404, 409, 429, 503].includes(error.status) ? error.status : 503;
    sendError(response, status, error.code,
      getPublicMessage(communityErrorMessages, error.code, "Community request failed."));
    return true;
  }

  if (error instanceof PlatformApiError) {
    const statusCode =
      error.code === "FORBIDDEN" || error.code === "ROLE_CHANGE_NOT_ALLOWED"
        ? 403
          : error.code === "FOOD_NOT_FOUND" || error.code === "USER_NOT_FOUND" || error.code === "REPORT_NOT_FOUND"
          ? 404
          : error.code === "SUBMISSION_LIMIT_REACHED"
            ? 429
              : error.code === "INVALID_ROLE" || error.code === "INVALID_FOOD_SUBMISSION" || error.code === "INVALID_CONTENT_REPORT"
              ? 400
              : 409;
    sendError(
      response,
      statusCode,
      error.code,
      getPublicMessage(platformErrorMessages, error.code, "Platform request failed.")
    );
    return true;
  }

  if (error instanceof AssistantApiError) {
    const statusCode =
      ["ASSISTANT_RUNTIME_UNAVAILABLE", "ASSISTANT_MEMORY_UNAVAILABLE", "ASSISTANT_CONTEXT_UNAVAILABLE"].includes(error.code)
        ? 503
        : error.code === "ASSISTANT_RUNTIME_FAILED"
          ? 502
          : error.code === "ASSISTANT_COOLDOWN" ||
              error.code === "ASSISTANT_QUOTA_EXCEEDED"
            ? 429
            : error.code === "ASSISTANT_REQUEST_BLOCKED"
              ? 403
              : error.code === "ASSISTANT_MEMORY_CONFLICT" ? 409 : 400;
    if (Number.isFinite(Number(error.details?.retryAfterMs))) {
      response.setHeader(
        "Retry-After",
        String(Math.ceil(Number(error.details.retryAfterMs) / 1000))
      );
    }
    sendError(
      response,
      statusCode,
      error.code,
      getPublicMessage(
        assistantErrorMessages,
        error.code,
        "The assistant could not complete this request right now."
      ),
      getPublicAssistantDetails(error.details)
    );
    return true;
  }

  if (error instanceof StateApiError) {
    const statusCode =
      ["PHOTO_ANALYSIS_UNAVAILABLE", "STATE_SYNC_UNAVAILABLE", "COMPANION_PROGRESS_UNAVAILABLE"].includes(error.code)
        ? 503
        : error.code === "ACCOUNT_BANNED" ? 403
        : error.code === "PHOTO_ANALYSIS_FAILED"
          ? 502
          : ["STATE_CONFLICT", "COMPANION_UPGRADE_REQUIRED", "COMPANION_COINS_REQUIRED", "COMPANION_PROGRESS_REVIEW_REQUIRED"].includes(error.code)
            ? 409
            : 400;
    sendError(
      response,
      statusCode,
      error.code,
      getPublicMessage(stateErrorMessages, error.code, "Cloud request failed."),
      getPublicStateDetails(error.code, error.details)
    );
    return true;
  }

  if (
    error instanceof Error &&
    error.code === "PRODUCT_LOOKUP_PROVIDER_UNAVAILABLE"
  ) {
    sendError(
      response,
      Number.isFinite(Number(error.statusCode)) ? Number(error.statusCode) : 502,
      error.code,
      "Product catalog is temporarily unavailable."
    );
    return true;
  }

  if (error instanceof Error && error.message === "INVALID_JSON") {
    sendError(response, 400, "INVALID_JSON", "Request body must be valid JSON.");
    return true;
  }

  if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
    response.setHeader("Connection", "close");
    sendError(response, 413, "BODY_TOO_LARGE", "Request body is too large.");
    return true;
  }

  if (error instanceof Error && error.message === "UNSUPPORTED_MEDIA_TYPE") {
    response.setHeader("Connection", "close");
    sendError(
      response,
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "JSON requests must use Content-Type: application/json."
    );
    return true;
  }

  return false;
};
