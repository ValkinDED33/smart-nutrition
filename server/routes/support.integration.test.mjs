import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createAuthRepository } from "../repositories/authRepository.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createAuthService } from "../services/authService.mjs";
import { createSupportService } from "../services/supportService.mjs";
import { createPasswordRecord } from "../lib/domain.mjs";
import { isUnsafeCrossSiteMutation, sendError } from "../lib/http.mjs";
import { createAuthSessionHelpers } from "../runtime/authCookies.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";
import { createRateLimiters } from "../runtime/rateLimits.mjs";
import { createAuthController } from "./auth.routes.mjs";
import { createAccountController } from "./account.routes.mjs";
import { createSupportController } from "./support.routes.mjs";
import { createApiRouter } from "./index.mjs";

const password = "Test1234";
const user = (id, role = "USER") => ({ id, role, name: `QA ${id}`, email: `${id.toLowerCase()}@example.test`,
  age: 30, weight: 70, height: 175, gender: "male", activity: "moderate", goal: "maintain",
  emailVerified: true, createdAt: new Date().toISOString(), ...createPasswordRecord(password, 1000) });
const ticketInput = { category: "bug", subject: "Scanner does not open", message: "Nothing happens when I press the scanner.", language: "uk" };
let directory, storage, server, origin, request;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-support-http-qa-"));
  storage = await createSqliteStorage({ dataDir: directory, sqlitePath: join(directory, "qa.sqlite"),
    legacyJsonPath: join(directory, "unused.json"), backupDir: join(directory, "backups"),
    backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 });
  for (const actor of [user("A"), user("B"), user("owner", "OWNER")]) storage.insertUser(actor);
  const config = { jwtSecret: "support-http-qa-only-".repeat(3), passwordIterations: 1000,
    accessTokenTtlMs: 900_000, refreshTokenTtlMs: 604_800_000, maxLoginAttempts: 5, loginLockMs: 300_000,
    authAccessCookieName: "smart-nutrition-access", authRefreshCookieName: "smart-nutrition-refresh",
    authCookieSameSite: "Lax", authCookieSecure: false,
    requestLimitMax: 1000, requestLimitWindowMs: 60_000, aiRateLimitMax: 10, aiRateLimitWindowMs: 60_000,
    authRateLimits: {}, authRateLimitWindowMs: 60_000 };
  const auth = createAuthService({ authRepository: createAuthRepository(storage), stateRepository: createStateRepository(storage),
    supportRepository: storage.support, config, logger: { warn() {} } });
  const publicRouter = createApiRouter({ authRouteScope: "public", authController: createAuthController({
    authService: auth, bodyLimitBytes: 32768, ...createAuthSessionHelpers(config) }) });
  const router = createApiRouter({ accountController: createAccountController({ authService: auth }), supportController: createSupportController({
    supportService: createSupportService({ supportRepository: storage.support, logger: { warn() {} } }), bodyLimitBytes: 32768 }) });
  const { consumeSupportRateLimit } = createRateLimiters({ redisCache: { enabled: false }, serverConfig: config, getClientAddress: () => "qa" });
  server = createServer(async (req, response) => {
    try {
      const url = new URL(req.url, origin), pathname = url.pathname;
      if (isUnsafeCrossSiteMutation(req, [origin], [])) return sendError(response, 403, "CSRF_BLOCKED", "Origin denied");
      if (await publicRouter({ request: req, response, url, pathname })) return;
      const session = await auth.authenticateRequest(req);
      if (!session) return sendError(response, 401, "INVALID_CREDENTIALS", "Session required");
      const limited = await consumeSupportRateLimit(session.user.id, pathname, req.method);
      if (limited && !limited.allowed) {
        response.setHeader("Retry-After", "60");
        return sendError(response, 429, "SUPPORT_RATE_LIMITED", "Try later");
      }
      if (!await router({ request: req, response, auth: session, url, pathname })) sendError(response, 404, "NOT_FOUND", "Not found");
    } catch (error) { if (!handleRouteError(error, response)) sendError(response, 500, "TEST_FAILURE", "Unexpected failure"); }
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  request = async (path, { method = "GET", body, cookie, source = origin } = {}) => {
    const response = await fetch(origin + path, { method, headers: { Origin: source, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { response, data: response.status === 204 ? null : await response.json() };
  };
});
afterEach(async () => {
  if (server?.listening) await new Promise((done, reject) => server.close((error) => error ? reject(error) : done()));
  storage?.close();
  if (!directory) return;
  const target = resolve(directory);
  if (!target.startsWith(join(resolve(tmpdir()), "smart-nutrition-support-http-qa-"))) throw new Error("Unexpected support HTTP cleanup target");
  await rm(target, { recursive: true, force: true });
});
const login = async (id) => {
  const result = await request("/api/auth/login", { method: "POST", body: { email: `${id}@example.test`, password } });
  expect(result.response.status).toBe(200);
  return result.response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
};
const base = "/api/support/tickets", adminBase = "/api/admin/support/tickets";

describe("Support HTTP end-to-end with actual auth and isolated SQLite", () => {
  it("rejects anonymous creation, normal-user admin access and foreign ticket IDs", async () => {
    expect((await request(base, { method: "POST", body: ticketInput })).response.status).toBe(401);
    const cookieA = await login("A"), cookieB = await login("B");
    const created = await request(base, { cookie: cookieA, method: "POST", body: { ...ticketInput, userId: "B", userEmail: "forged@example.test" } });
    expect(created.response.status).toBe(201);
    const id = created.data.ticket.id;
    expect(created.data.ticket.userId).toBe("A");
    expect((await request(`${base}/${id}`, { cookie: cookieB })).response.status).toBe(404);
    expect((await request(`${base}/${id}/messages`, { cookie: cookieB, method: "POST", body: { message: "Foreign ticket attack" } })).response.status).toBe(404);
    expect((await request(base, { cookie: cookieB })).data.items).toEqual([]);
    for (const [path, method, body] of [[adminBase,"GET"], [`${adminBase}/${id}`,"GET"],
      [`${adminBase}/${id}/messages`,"POST",{ message: "Pretend to be support" }], [`${adminBase}/${id}/status`,"PATCH",{ status: "closed" }]]) {
      expect((await request(path, { cookie: cookieA, method, body })).response.status).toBe(403);
    }
  });
  it("completes user -> owner -> user conversation, read marks and durable resolution", async () => {
    const cookie = await login("A"), owner = await login("owner");
    const create = await request(base, { cookie, method: "POST", body: ticketInput });
    const id = create.data.ticket.id;
    const freshLogin = await login("A");
    expect((await request(base, { cookie: freshLogin })).data.items[0].id).toBe(id);
    const adminList = await request(adminBase, { cookie: owner });
    expect(adminList.data.counters.new).toBe(1);
    expect(adminList.data.items[0]).toMatchObject({ id, userEmail: "a@example.test", userName: "QA A", unread: true });
    const detail = await request(`${adminBase}/${id}`, { cookie: owner });
    expect(detail.data.messages[0].text).toBe(ticketInput.message);
    expect((await request(`${adminBase}/${id}/read`, { cookie: owner, method: "POST", body: { sequence: 1 } })).data.ticket.unread).toBe(false);
    const reply = await request(`${adminBase}/${id}/messages`, { cookie: owner, method: "POST", body: { message: "Please tell us your browser version." } });
    expect(reply.data.ticket.status).toBe("in_progress");
    expect((await request(base, { cookie })).data.items[0].unread).toBe(true);
    const seen = await request(`${base}/${id}`, { cookie });
    expect(seen.data.messages.map((message) => message.authorType)).toEqual(["user", "support"]);
    await request(`${base}/${id}/read`, { cookie, method: "POST", body: { sequence: 2 } });
    expect((await request(base, { cookie })).data.items[0].unread).toBe(false);
    await request(`${adminBase}/${id}/status`, { cookie: owner, method: "PATCH", body: { status: "waiting_for_user" } });
    expect((await request(`${base}/${id}/messages`, { cookie, method: "POST", body: { message: "It is a synthetic QA browser." } })).data.ticket.status).toBe("in_progress");
    expect((await request(`${adminBase}/${id}`, { cookie: owner })).data.messages).toHaveLength(3);
    await request(`${adminBase}/${id}/status`, { cookie: owner, method: "PATCH", body: { status: "resolved" } });
    expect((await request(`${base}/${id}`, { cookie: await login("A") })).data.ticket.status).toBe("resolved");
    const exported = await request("/api/account/export", { cookie });
    expect(exported.response.status).toBe(200);
    expect(exported.response.headers.get("cache-control")).toBe("no-store");
    expect(exported.data.support.messages).toHaveLength(3);
    expect(exported.data.support.tickets.map((item) => item.id)).toEqual([id]);
    expect((await request("/api/account/export", { cookie: await login("B") })).data.support).toEqual({ tickets: [], messages: [] });
    expect(JSON.stringify(storage.listAuditLogs())).not.toContain("Please tell us");
  });
  it("validates fields, account changes, CSRF and closed-ticket writes", async () => {
    const cookie = await login("A"), owner = await login("owner");
    expect((await request(base, { cookie, method: "POST", body: { ...ticketInput, message: "short" } })).response.status).toBe(400);
    expect((await request(base, { cookie, method: "POST", body: { ...ticketInput, expectedUserId: "B" } })).response.status).toBe(409);
    expect((await request(base, { cookie, method: "POST", body: ticketInput, source: "https://evil.example" })).response.status).toBe(403);
    const created = await request(base, { cookie, method: "POST", body: ticketInput });
    const id = created.data.ticket.id;
    await request(`${adminBase}/${id}/status`, { cookie: owner, method: "PATCH", body: { status: "closed" } });
    expect((await request(`${base}/${id}/messages`, { cookie, method: "POST", body: { message: "Must not be appended" } })).response.status).toBe(409);
    expect((await request(`${base}/${id}`, { cookie })).data.messages).toHaveLength(1);
  });
  it("limits creation per authenticated user and keeps the next user independent", async () => {
    const cookie = await login("A");
    for (let index = 0; index < 5; index++) expect((await request(base, { cookie, method: "POST", body: ticketInput })).response.status).toBe(201);
    const limited = await request(base, { cookie, method: "POST", body: ticketInput });
    expect(limited.response.status).toBe(429);
    expect(limited.response.headers.get("retry-after")).toBeTruthy();
    expect((await request(base, { cookie: await login("B"), method: "POST", body: ticketInput })).response.status).toBe(201);
  });
});
