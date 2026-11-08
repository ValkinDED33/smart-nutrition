import { applySecurityHeaders } from "../runtime/securityHeaders.mjs";
import { randomUUID } from "node:crypto";

const readOriginHostname = (origin) => {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return "";
  }
};

const isCorsOriginSuffixAllowed = (origin, allowedOriginSuffixes = []) => {
  const hostname = readOriginHostname(origin);

  if (!hostname) {
    return false;
  }

  return allowedOriginSuffixes.some((suffix) => {
    const normalizedSuffix = String(suffix ?? "").trim().toLowerCase();
    return Boolean(normalizedSuffix) && hostname.endsWith(normalizedSuffix);
  });
};

export const isCorsOriginAllowed = (
  origin,
  allowedOrigins = [],
  allowedOriginSuffixes = []
) =>
  Boolean(origin) &&
  (allowedOrigins.includes(origin) ||
    isCorsOriginSuffixAllowed(origin, allowedOriginSuffixes));

const mutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const REQUEST_ID_HEADER = "X-Request-Id";
const allowedCorsRequestHeaders = [
  "Authorization",
  "Content-Type",
  "X-Device-Id",
  "X-Request-Id",
  "X-State-Version",
];
const exposedCorsResponseHeaders = [
  "Retry-After",
  "X-AI-RateLimit-Remaining",
  "X-Auth-RateLimit-Remaining",
  "X-RateLimit-Remaining",
  "X-Request-Id",
];
const allowedCorsRequestHeaderNames = new Map(
  allowedCorsRequestHeaders.map((header) => [header.toLowerCase(), header])
);

const readHeaderToken = (value) =>
  Array.isArray(value)
    ? String(value[0] ?? "").trim()
    : String(value ?? "").trim();

const isSafePublicRequestId = (value) =>
  /^[A-Za-z0-9._:-]{1,80}$/.test(value);

export const ensureRequestId = (response, request = undefined) => {
  const existingValue =
    typeof response.getHeader === "function"
      ? readHeaderToken(
          response.getHeader(REQUEST_ID_HEADER) ?? response.getHeader("x-request-id")
        )
      : "";
  const inboundValue = readHeaderToken(request?.headers?.["x-request-id"]);
  const requestId = isSafePublicRequestId(existingValue)
    ? existingValue
    : isSafePublicRequestId(inboundValue)
      ? inboundValue
      : `sn-${randomUUID()}`;

  response.setHeader(REQUEST_ID_HEADER, requestId);

  return requestId;
};

const readRequestOrigin = (request) => {
  const origin = request.headers.origin;

  if (Array.isArray(origin)) {
    return String(origin[0] ?? "").trim();
  }

  return String(origin ?? "").trim();
};

const readRequestRefererOrigin = (request) => {
  const referer = request.headers.referer ?? request.headers.referrer;
  const value = Array.isArray(referer)
    ? String(referer[0] ?? "").trim()
    : String(referer ?? "").trim();

  if (!value) {
    return "";
  }

  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
};

const readRequestHeader = (request, name) => {
  const value = request.headers[name];
  return Array.isArray(value)
    ? String(value[0] ?? "").trim()
    : String(value ?? "").trim();
};

const readRequestedCorsHeaders = (request) =>
  readRequestHeader(request, "access-control-request-headers")
    .split(",")
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean);

const createAllowedCorsHeaders = (request) => {
  const headers = new Map(
    allowedCorsRequestHeaders.map((header) => [header.toLowerCase(), header])
  );

  for (const requestedHeader of readRequestedCorsHeaders(request)) {
    const allowedHeader = allowedCorsRequestHeaderNames.get(requestedHeader);

    if (allowedHeader) {
      headers.set(requestedHeader, allowedHeader);
    }
  }

  return [...headers.values()].sort((left, right) => left.localeCompare(right)).join(", ");
};

export const setCorsHeaders = (
  request,
  response,
  allowedOrigins = [],
  allowedOriginSuffixes = []
) => {
  const origin = readRequestOrigin(request);

  response.setHeader("Vary", "Origin");
  response.setHeader(
    "Access-Control-Allow-Headers",
    createAllowedCorsHeaders(request)
  );
  response.setHeader(
    "Access-Control-Expose-Headers",
    exposedCorsResponseHeaders.join(", ")
  );
  response.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );

  if (isCorsOriginAllowed(origin, allowedOrigins, allowedOriginSuffixes)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Credentials", "true");
  }
};

export const isUnsafeCrossSiteMutation = (
  request,
  allowedOrigins = [],
  allowedOriginSuffixes = []
) => {
  if (!mutationMethods.has(request.method ?? "")) {
    return false;
  }

  const origin = readRequestOrigin(request);

  if (origin) {
    return !isCorsOriginAllowed(origin, allowedOrigins, allowedOriginSuffixes);
  }

  const refererOrigin = readRequestRefererOrigin(request);

  if (refererOrigin) {
    return !isCorsOriginAllowed(
      refererOrigin,
      allowedOrigins,
      allowedOriginSuffixes
    );
  }

  return (
    readRequestHeader(request, "sec-fetch-site").toLowerCase() === "cross-site"
  );
};

export const setSecurityHeaders = (response, options) =>
  applySecurityHeaders(response, options);

const serializeCookie = ({
  name,
  value,
  maxAge,
  path = "/",
  httpOnly = true,
  // Для кросс-домена (Vercel → Render) нужны эти значения:
  sameSite = "None",
  secure = true,
}) => {
  const parts = [`${encodeURIComponent(name)}=${encodeURIComponent(value)}`];

  if (Number.isFinite(maxAge)) {
    parts.push(`Max-Age=${Math.max(Math.floor(maxAge), 0)}`);
  }

  if (path) {
    parts.push(`Path=${path}`);
  }

  if (httpOnly) {
    parts.push("HttpOnly");
  }

  if (sameSite) {
    parts.push(`SameSite=${sameSite}`);
  }

  if (secure) {
    parts.push("Secure");
  }

  return parts.join("; ");
};

const appendSetCookie = (response, cookieValue) => {
  const current = response.getHeader("Set-Cookie");

  if (!current) {
    response.setHeader("Set-Cookie", cookieValue);
    return;
  }

  if (Array.isArray(current)) {
    response.setHeader("Set-Cookie", [...current, cookieValue]);
    return;
  }

  response.setHeader("Set-Cookie", [String(current), cookieValue]);
};

export const setCookie = (response, options) => {
  appendSetCookie(response, serializeCookie(options));
};

export const clearCookie = (
  response,
  {
    name,
    path = "/",
    // Должно совпадать с тем, как ставим cookie
    sameSite = "None",
    secure = true,
    httpOnly = true,
  }
) => {
  appendSetCookie(
    response,
    serializeCookie({
      name,
      value: "",
      maxAge: 0,
      path,
      httpOnly,
      sameSite,
      secure,
    })
  );
};

export const sendJson = (response, statusCode, payload) => {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload));
};

export const sendNoContent = (response, statusCode = 204) => {
  response.writeHead(statusCode);
  response.end();
};

export const sendError = (
  response,
  statusCode,
  code,
  message,
  details = undefined
) => {
  const publicRequestId = ensureRequestId(response);
  sendJson(response, statusCode, {
    success: false,
    code,
    error: message,
    message,
    requestId: publicRequestId,
    ...(details && typeof details === "object" ? details : {}),
  });
};

const readHeaderValue = (value) =>
  Array.isArray(value)
    ? String(value[0] ?? "").trim()
    : String(value ?? "").trim();

const isJsonContentType = (contentType) => {
  const mimeType = String(contentType ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  return mimeType === "application/json" || mimeType.endsWith("+json");
};

export const readJsonBody = async (request, bodyLimitBytes) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let totalLength = 0;
    let contentTypeChecked = false;
    let failed = false;
    const rejectBody = (code) => {
      if (failed) return;
      failed = true;
      chunks.length = 0;
      reject(new Error(code));
    };

    const assertJsonContentType = () => {
      if (contentTypeChecked) {
        return true;
      }

      contentTypeChecked = true;

      if (isJsonContentType(readHeaderValue(request.headers["content-type"]))) {
        return true;
      }

      rejectBody("UNSUPPORTED_MEDIA_TYPE");
      return false;
    };

    request.on("data", (chunk) => {
      if (failed) return;
      if (chunk.length > 0 && !assertJsonContentType()) {
        return;
      }

      totalLength += chunk.length;

      if (totalLength > bodyLimitBytes) {
        rejectBody("BODY_TOO_LARGE");
        return;
      }

      chunks.push(chunk);
    });

    request.on("end", () => {
      if (failed) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    request.on("error", reject);
  });
