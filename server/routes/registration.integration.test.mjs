import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createAuthRepository } from "../repositories/authRepository.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createAuthService } from "../services/authService.mjs";
import { createAuthSessionHelpers } from "../runtime/authCookies.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";
import { sendError } from "../lib/http.mjs";
import { createAuthController, createAuthRoutes } from "./auth.routes.mjs";

const registration = {
  name: "Registration QA", email: "registration@example.test", password: "Test1234",
  age: 30, weight: 70, height: 175, gender: "female", activity: "moderate",
  goal: "maintain", languagePreference: "pl",
};
let directory, storage, server, baseUrl, mail, repository;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-registration-qa-"));
  storage = await createSqliteStorage({
    dataDir: directory, sqlitePath: join(directory, "test.sqlite"),
    legacyJsonPath: join(directory, "unused.json"), backupDir: join(directory, "backups"),
    backupIntervalMs: 60_000, maxBackupFilesPerUser: 2,
  });
  repository = createAuthRepository(storage);
  mail = vi.fn(async () => ({ ok: true, provider: "captured", messageId: "qa-email" }));
  const config = {
    jwtSecret: "registration-qa-only-".repeat(3), passwordIterations: 1000,
    accessTokenTtlMs: 900_000, refreshTokenTtlMs: 604_800_000,
    registrationVerificationTokenTtlMs: 900_000, maxLoginAttempts: 5, loginLockMs: 300_000,
    appBaseUrl: "https://app.example.test", authAccessCookieName: "smart-nutrition-access",
    authRefreshCookieName: "smart-nutrition-refresh", authCookieSameSite: "Lax", authCookieSecure: false,
  };
  const authService = createAuthService({
    authRepository: repository, stateRepository: createStateRepository(storage), config,
    emailService: { sendRegistrationVerificationEmail: mail }, logger: { warn() {} },
  });
  const routes = createAuthRoutes({ authRouteScope: "public", authController: createAuthController({
    authService, bodyLimitBytes: 32_768, ...createAuthSessionHelpers(config),
  }) });
  server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, "http://127.0.0.1").pathname;
      const route = routes.find((item) => item.method === request.method && item.pathname === pathname);
      if (!route) return sendError(response, 404, "NOT_FOUND", "Not found.");
      await route.handler({ request, response });
    } catch (error) {
      if (!handleRouteError(error, response)) sendError(response, 500, "TEST_FAILURE", "Unexpected failure.");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (server?.listening) {
    await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  }
  storage?.close();
  if (!directory) return;
  const target = resolve(directory);
  if (!target.startsWith(join(resolve(tmpdir()), "smart-nutrition-registration-qa-"))) {
    throw new Error("Unexpected registration QA cleanup path");
  }
  await rm(target, { recursive: true, force: true });
});

const request = async (path, body, cookie) => {
  const response = await fetch(`${baseUrl}/api/auth/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = response.status === 204 ? null : await response.json();
  return { response, data };
};
const capturedToken = () => new URL(mail.mock.calls.at(-1)[0].verificationUrl).searchParams.get("token");

describe("registration through canonical HTTP routes and isolated SQLite", () => {
  it("requires confirmation, resends a new link, then restores a real cookie session", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const available = await request("availability", { email: registration.email, name: registration.name });
    expect(available.data).toMatchObject({ email: { available: true }, name: { available: true } });
    const signup = await request("register", registration);
    expect(signup.response.status).toBe(201);
    expect(signup.data).toMatchObject({ ok: true, requiresVerification: true, delivery: "email" });
    expect(signup.data.token).toBeUndefined();
    expect(signup.response.headers.getSetCookie()).toEqual([]);
    const firstToken = capturedToken();
    const rejectedLogin = await request("login", registration);
    expect(rejectedLogin.response.status).toBe(403);
    expect(rejectedLogin.data.code).toBe("REGISTRATION_NOT_VERIFIED");
    expect((await request("resend-verification", { email: registration.email })).response.status).toBe(200);
    const nextToken = capturedToken();
    expect(nextToken).not.toBe(firstToken);
    expect((await request("verify-registration", { token: firstToken })).response.status).toBe(400);
    const verified = await request("verify-registration", { token: nextToken });
    expect(verified.response.status).toBe(200);
    expect(verified.data.user).toMatchObject({ emailVerified: true, role: "USER", gender: "female", languagePreference: "pl" });
    expect(verified.data.snapshot.profile).toMatchObject({ languagePreference: "pl", assistant: { onboarding: { completedAt: null } } });
    expect(verified.data.token).toBeUndefined();
    expect(verified.data.refreshToken).toBeUndefined();
    const cookies = verified.response.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies.every((cookie) => cookie.includes("HttpOnly"))).toBe(true);
    const cookieHeader = cookies.map((cookie) => cookie.split(";")[0]).join("; ");
    expect((await request("session", undefined, cookieHeader)).data.user.id).toBe(verified.data.user.id);
    expect((await request("login", registration)).data.user.id).toBe(verified.data.user.id);
    expect((await request("register", registration)).data.code).toBe("EMAIL_IN_USE");
  });

  it("rolls back failed mail delivery and permits registration retry without a ghost account", async () => {
    mail.mockResolvedValueOnce({ ok: false, provider: "captured", code: "QA_DELIVERY_FAILED" });
    const failed = await request("register", registration);
    expect(failed.response.status).toBe(503);
    expect(failed.data.code).toBe("VERIFICATION_DELIVERY_UNAVAILABLE");
    expect(failed.data.token).toBeUndefined();
    expect(await repository.findUserByEmail(registration.email)).toBeNull();
    expect((await request("availability", { email: registration.email, name: registration.name })).data)
      .toMatchObject({ email: { available: true }, name: { available: true } });
    expect((await request("register", registration)).response.status).toBe(201);
  });

  it("rotates a verified refresh session and revokes it on logout before a fresh login", async () => {
    await request("register", registration);
    const verified = await request("verify-registration", { token: capturedToken() });
    const refreshCookie = verified.response.headers.getSetCookie()
      .find((cookie) => cookie.startsWith("smart-nutrition-refresh="))?.split(";")[0];
    expect(refreshCookie).toBeTruthy();
    const renewed = await request("refresh", {}, refreshCookie);
    expect(renewed.response.status).toBe(200);
    expect(renewed.data.user.id).toBe(verified.data.user.id);
    expect(renewed.data.snapshot.profile.assistant.onboarding.completedAt).toBeNull();
    const renewedRefreshCookie = renewed.response.headers.getSetCookie()
      .find((cookie) => cookie.startsWith("smart-nutrition-refresh="))?.split(";")[0];
    expect(renewedRefreshCookie).toBeTruthy();
    expect(renewedRefreshCookie).not.toBe(refreshCookie);
    expect((await request("refresh", {}, refreshCookie)).response.status).toBe(401);
    const loggedOut = await request("logout", {}, renewedRefreshCookie);
    expect(loggedOut.response.status).toBe(204);
    expect(loggedOut.response.headers.getSetCookie()).toHaveLength(2);
    expect((await request("refresh", {}, renewedRefreshCookie)).response.status).toBe(401);
    const signedIn = await request("login", registration);
    expect(signedIn.response.status).toBe(200);
    expect(signedIn.data.user.id).toBe(verified.data.user.id);
    expect(signedIn.data.snapshot.profile.assistant.onboarding.completedAt).toBeNull();
  });

  it("rejects invalid inputs without sending mail or creating sessions", async () => {
    expect((await request("register", { ...registration, email: "invalid" })).response.status).toBe(400);
    expect((await request("register", { ...registration, password: "weak" })).data.code).toBe("WEAK_PASSWORD");
    expect((await request("verify-registration", { token: "invalid" })).data.code).toBe("INVALID_VERIFICATION_LINK");
    expect((await request("resend-verification", { email: registration.email })).data.code).toBe("INVALID_VERIFICATION_LINK");
    expect(mail).not.toHaveBeenCalled();
    expect((await request("session")).response.status).toBe(401);
  });

  it("recovers an expired link and a failed resend without losing the pending account", async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    await request("register", registration);
    const expiredToken = capturedToken();
    clock.mockReturnValue(now + 900_001);
    expect((await request("verify-registration", { token: expiredToken })).data.code).toBe("INVALID_VERIFICATION_LINK");
    mail.mockResolvedValueOnce({ ok: false, provider: "captured", code: "QA_DELIVERY_FAILED" });
    expect((await request("resend-verification", { email: registration.email })).response.status).toBe(503);
    expect(await repository.findUserByEmail(registration.email)).toMatchObject({ emailVerified: false });
    expect((await request("login", registration)).data.code).toBe("REGISTRATION_NOT_VERIFIED");
    expect((await request("resend-verification", { email: registration.email })).response.status).toBe(200);
    expect((await request("verify-registration", { token: capturedToken() })).data.user.emailVerified).toBe(true);
  });
});
