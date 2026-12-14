import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteStorage } from "./sqlite.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createPlatformService } from "../services/platformService.mjs";
import { createStateService } from "../services/stateService.mjs";
import { createStateController } from "../controllers/state.controller.mjs";
import { createApiRouter } from "../routes/index.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";

const PREFIX = "smart-nutrition-catalog-atomic-";
const REQUEST = "catalog-atomic-request";
const VERSION = "2026-12-14T12:00:00.000Z";
const UNAVAILABLE = "STATE_SYNC_UNAVAILABLE";
const CONFLICT = "STATE_CONFLICT";
const command = { requestId: REQUEST, name: "Atomic oats", unit: "g", brand: "QA", category: "grains", barcode: "0123456789012",
  imageUrl: "https://example.test/oats.png", calories: 100, protein: 4, fat: 2, carbs: 16.5 };
const actor = { id: "atomic-owner", role: "USER" }, other = { id: "atomic-other", role: "USER" };
let directory, config, storage, service, limit;
const connect = async () => {
  storage = await createSqliteStorage(config);
  service = createPlatformService({ platformRepository: createPlatformRepository(storage), config: { productSubmissionDailyLimit: limit } });
};
const inspect = (sql, params = []) => {
  const db = new DatabaseSync(config.sqlitePath);
  try { return db.prepare(sql).all(...params); } finally { db.close(); }
};
const counts = () => ["catalog_products", "catalog_product_versions", "audit_logs"].map((table) =>
  inspect(`SELECT COUNT(*) AS count FROM ${table}`)[0].count);
const submit = (changes = {}, user = actor) => service.submitCatalogProduct(user, { ...command, expectedUserId: user.id, ...changes });
const http = async (path, body) => {
  const controller = createStateController({ platformService: service,
    stateService: createStateService({ stateRepository: createStateRepository(storage) }), getSyncContext: () => undefined,
    broadcastStateMeta: async () => {}, bodyLimitBytes: 65536 });
  const router = createApiRouter({ stateController: controller });
  const request = Readable.from([Buffer.from(JSON.stringify(body))]); request.method = "POST"; request.headers = { "content-type": "application/json" };
  const response = { statusCode: 0, headers: {}, body: "", setHeader(key, value) { this.headers[key] = value; },
    writeHead(status, headers) { this.statusCode = status; Object.assign(this.headers, headers); }, end(value) { this.body = value; } };
  const url = new URL(`${path}?expectedUserId=${actor.id}`, "http://local");
  try { await router({ request, response, auth: { user: actor }, url, pathname: url.pathname }); }
  catch (error) { if (!handleRouteError(error, response)) throw error; }
  return { status: response.statusCode, data: JSON.parse(response.body), headers: response.headers };
};
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), PREFIX)); limit = 10;
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60000, maxBackupFilesPerUser: 2 };
  await connect();
  for (const user of [actor, other]) storage.insertUser({ ...user, name: user.id, email: `${user.id}@example.test`, createdAt: VERSION,
    emailVerified: true, passwordHash: "synthetic-unusable", passwordSalt: "synthetic-unused", passwordVersion: "pbkdf2-sha256",
    age: 30, weight: 70, height: 175, gender: "male", activity: "moderate", goal: "maintain" });
});
afterEach(async () => {
  vi.restoreAllMocks(); await storage?.close();
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe atomic catalog QA cleanup");
  await rm(target, { recursive: true, force: true });
});

describe("atomic catalog creation on isolated SQLite", () => {
  it.each(["insertCatalogProduct", "createCatalogProductVersion", "createAuditLog"])("rolls back a failure after %s, then retries once", async (method) => {
    const original = storage[method];
    const failure = vi.spyOn(storage, method).mockImplementationOnce((input) => { original(input); throw new Error("Synthetic write failure"); });
    await expect(submit()).rejects.toMatchObject({ code: UNAVAILABLE });
    expect(counts()).toEqual([0, 0, 0]); failure.mockRestore();
    expect((await submit()).acknowledgedRequestId).toBe(REQUEST); expect(counts()).toEqual([1, 1, 1]);
  });
  it("replays a committed but lost HTTP confirmation without another product/version/audit", async () => {
    const body = { ...command, expectedUserId: actor.id };
    const lost = await http("/api/foods/submissions", body);
    expect(lost.status).toBe(201); expect(lost.headers["Cache-Control"]).toBe("no-store");
    const retry = await http("/api/foods/submissions", body);
    expect(retry.data).toEqual(lost.data); expect(counts()).toEqual([1, 1, 1]);
    expect(retry.data.item).not.toHaveProperty("catalogSubmissionReceipt");
    expect(JSON.stringify(retry.data.item.facts ?? {})).not.toContain("catalogSubmissionReceipt");
  });
  it("retains its immutable receipt through restart and replays even at the daily limit", async () => {
    const first = await submit(); await storage.close(); limit = 1; await connect();
    expect(await submit()).toEqual(first);
    await expect(submit({ requestId: "another-intent" })).rejects.toMatchObject({ code: "SUBMISSION_LIMIT_REACHED" });
    expect(counts()).toEqual([1, 1, 1]);
  });
  it.each([{ name: "Changed oats" }, { calories: 200 }, { barcode: "1111111111111" }, { imageUrl: "https://example.test/other.png" }])(
    "rejects changed contents under the same request: %j", async (changes) => {
      await submit(); await expect(submit(changes)).rejects.toMatchObject({ code: CONFLICT }); expect(counts()).toEqual([1, 1, 1]);
    });
  it("normalizes equivalent contents instead of confusing whitespace or property order with a new command", async () => {
    const first = await submit(); expect(await submit({ name: "  Atomic   oats  " })).toEqual(first);
    expect(counts()).toEqual([1, 1, 1]);
  });
  it("scopes the same request id to each owner, and rejects an explicit owner mismatch", async () => {
    const first = await submit(), second = await submit({}, other);
    expect(first.item.id).not.toBe(second.item.id);
    await expect(submit({ expectedUserId: other.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(counts()).toEqual([2, 2, 2]);
  });
  it.each([undefined, "", "x".repeat(201)])("rejects malformed request identity before writing: %j", async (requestId) => {
    await expect(submit({ requestId })).rejects.toMatchObject({ code: "INVALID_FOOD_SUBMISSION" }); expect(counts()).toEqual([0, 0, 0]);
  });
  it("confirms one product for concurrent identical requests", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => submit()));
    expect(new Set(results.map((result) => result.item.id)).size).toBe(1); expect(counts()).toEqual([1, 1, 1]);
  });
  it("does not let concurrent different intents bypass the daily limit", async () => {
    await storage.close(); limit = 1; await connect();
    const results = await Promise.allSettled([submit(), submit({ requestId: "second-intent" })]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected").reason.code).toBe("SUBMISSION_LIMIT_REACHED");
    expect(counts()).toEqual([1, 1, 1]);
  });
  it("never rewinds moderation or replaces the accepted command on replay", async () => {
    const first = await submit();
    storage.updateCatalogProduct({ ...first.item, name: "Moderator correction", status: "approved", version: 2, approvedByUserId: other.id, approvedAt: VERSION });
    expect(await submit()).toEqual(first);
    expect(storage.findCatalogProductById(first.item.id)).toMatchObject({ name: "Moderator correction", status: "approved", version: 2 });
    expect(counts()).toEqual([1, 1, 1]);
  });
  it.each(["banned", "unverified", "deleted"])("checks fresh account eligibility on replay: %s", async (state) => {
    await submit();
    const db = new DatabaseSync(config.sqlitePath);
    try {
      if (state === "banned") db.prepare("UPDATE users SET banned_at = ? WHERE id = ?").run(VERSION, actor.id);
      if (state === "unverified") db.prepare("UPDATE users SET email_verified = 0 WHERE id = ?").run(actor.id);
      if (state === "deleted") db.prepare("DELETE FROM users WHERE id = ?").run(actor.id);
    } finally { db.close(); }
    await expect(submit()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("fails closed if the initial receipt is missing instead of accepting an unrelated existing product", async () => {
    await submit(); const db = new DatabaseSync(config.sqlitePath);
    try { db.exec("DELETE FROM catalog_product_versions"); } finally { db.close(); }
    await expect(submit()).rejects.toMatchObject({ code: CONFLICT }); expect(counts()).toEqual([1, 0, 1]);
  });
  it("recovers catalog-only after a committed catalog response is lost during intake, without logging food twice", async () => {
    const create = storage.createCatalogSubmission;
    vi.spyOn(storage, "createCatalogSubmission").mockImplementationOnce((...args) => { create(...args); throw new Error("Lost catalog acknowledgment"); });
    const intake = await http("/api/meal/product-intake", { source: "manual", idempotencyKey: REQUEST, quantity: 137, mealType: "lunch",
      product: { id: "manual-product", ...command, source: "Manual", nutrients: { calories: 100, protein: 4, fat: 2, carbs: 16.5 } },
      options: { saveToLibrary: true, submitToCatalog: true } });
    expect(intake.status).toBe(201); expect(intake.data.outcomes).toMatchObject({ mealAdded: true, catalogFailedRetryable: true });
    expect(intake.data.catalog).toMatchObject({ requestId: REQUEST, accepted: false, failed: true });
    const retry = await http("/api/foods/submissions", { ...command, expectedUserId: actor.id });
    expect(retry.status).toBe(201); expect(retry.data.acknowledgedRequestId).toBe(REQUEST);
    expect(counts().slice(0, 2)).toEqual([1, 1]);
    expect(storage.getMealStateByUserId(actor.id).items).toHaveLength(1);
    expect(storage.getMealStateByUserId(actor.id).items[0].quantity).toBe(137);
  });
  it("does not advertise or fall back from an absent atomic storage capability", async () => {
    const repository = createPlatformRepository({ ...storage, createCatalogSubmission: undefined });
    expect(repository).not.toHaveProperty("createCatalogSubmission");
    const legacy = vi.spyOn(storage, "insertCatalogProduct");
    await expect(createPlatformService({ platformRepository: repository, config: { productSubmissionDailyLimit: 10 } })
      .submitCatalogProduct(actor, command)).rejects.toMatchObject({ code: UNAVAILABLE });
    expect(legacy).not.toHaveBeenCalled(); expect(counts()).toEqual([0, 0, 0]);
  });
});
