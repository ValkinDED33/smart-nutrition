import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { Worker } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteStorage } from "./sqlite.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createAuthRepository } from "../repositories/authRepository.mjs";
import { createStateService } from "../services/stateService.mjs";
import { createAuthService } from "../services/authService.mjs";
import { createStateController } from "../controllers/state.controller.mjs";
import { createApiRouter } from "../routes/index.mjs";
import { createPasswordRecord } from "../lib/domain.mjs";
import { requireMealIntakeCommand } from "../lib/mealEntryDrafts.mjs";
import { sendError } from "../lib/http.mjs";
import { getSyncContext } from "../runtime/requestContext.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";

const PREFIX = "smart-nutrition-intake-draft-";
const VERSION = "2026-12-13T10:00:00.000Z";
const DRAFT_ID = "selected-product";
const password = "Synthetic-QA-1234";
const user = { id: "intake-owner", email: "intake@example.test", name: "Intake QA", role: "USER", emailVerified: true,
  age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate",
  ...createPasswordRecord(password, 1000), createdAt: VERSION };
const product = { id: "intake-product", name: "QA oats", source: "Manual", unit: "g", barcode: "590123",
  imageUrl: "data:image/png;base64,private", nutrients: { calories: 100, protein: 4, vitaminD: 2 },
  facts: { ingredientsText: "oats, milk ".repeat(150), allergens: Array.from({ length: 20 }, (_, index) => `allergen-${index}`),
    servingQuantity: 40, servingUnit: "g" } };
const entry = { id: "existing-food", product, quantity: 150, mealType: "lunch", eatenAt: VERSION, origin: "manual" };
const input = { product, quantityInput: "", mealType: "dinner", origin: "manual" };
let directory, config, storage, service;
const context = () => ({ baseVersion: storage.getSnapshotMetaByUserId(user.id).updatedAt, deviceId: "intake-qa" });
const state = () => storage.getMealStateByUserId(user.id);
const draft = () => state().intakeDrafts.find((item) => item.draftId === DRAFT_ID);
const save = (changes = {}, sync = context(), draftId = DRAFT_ID) => service.saveMealIntakeDraft(user, draftId,
  { requestId: "save", expectedRevision: null, input, ...changes }, sync);
const intakeRequest = (changes = {}) => ({ product, source: "manual", quantity: 42, mealType: "dinner", idempotencyKey: "apply",
  draftCompletion: { draftId: DRAFT_ID, expectedRevision: draft().revision, baseVersion: context().baseVersion }, ...changes });
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), PREFIX));
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config);
  storage.insertUser(user);
  storage.addMealEntries(user.id, [entry]);
  service = createStateService({ stateRepository: createStateRepository(storage) });
});
afterEach(async () => {
  vi.useRealTimers(); vi.restoreAllMocks(); storage?.close();
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe intake test cleanup");
  await rm(target, { recursive: true, force: true });
});

describe("D2 isolated SQLite intake drafts", () => {
  it("saves and completes the first selected product for a profile with no logged food", async () => {
    const emptyUser = { ...user, id: "empty-owner", email: "empty@example.test" };
    storage.insertUser(emptyUser);
    storage.upsertSnapshot(emptyUser.id, { profile: storage.getProfileStateByUserId(emptyUser.id, emptyUser), meal: { items: [] } });
    const before = storage.getSnapshotMetaByUserId(emptyUser.id);
    await service.saveMealIntakeDraft(emptyUser, DRAFT_ID, { requestId: "first-save", expectedRevision: null, input }, { baseVersion: before.updatedAt });
    const saved = await service.getMealStateReceipt(emptyUser);
    expect(saved.meal.items).toEqual([]); expect(saved.meal.totalNutrients.calories).toBe(0);
    expect(saved.meta.mealUpdatedAt).toBe(before.mealUpdatedAt);
    const result = await service.addProductIntake(emptyUser, { source: "manual", product, quantity: 42, idempotencyKey: "first-apply",
      draftCompletion: { draftId: DRAFT_ID, expectedRevision: saved.meal.intakeDrafts[0].revision, baseVersion: saved.meta.updatedAt } });
    expect(result.outcomes.mealAdded).toBe(true); expect(result.meal.items).toHaveLength(1);
    expect(result.meal.intakeDrafts).toEqual([]);
  });
  it("restores unfinished work after restart without food rows, food time or rewards changing", async () => {
    const before = storage.getMealStateReceiptByUserId(user.id);
    const database = new DatabaseSync(config.sqlitePath);
    const reconcile = vi.spyOn(storage.companionProgress, "reconcile");
    const initialize = vi.spyOn(storage.companionProgress, "initialize");
    try {
      const rows = database.prepare("SELECT * FROM meal_entries WHERE user_id = ?").all(user.id);
      await save();
      expect(database.prepare("SELECT * FROM meal_entries WHERE user_id = ?").all(user.id)).toEqual(rows);
      expect(reconcile).not.toHaveBeenCalled(); expect(initialize).not.toHaveBeenCalled();
    } finally { database.close(); }
    storage.close(); storage = await createSqliteStorage(config);
    service = createStateService({ stateRepository: createStateRepository(storage) });
    const receipt = storage.getMealStateReceiptByUserId(user.id);
    expect(receipt.meal.items).toEqual(before.meal.items);
    expect(receipt.meal.totalNutrients).toEqual(before.meal.totalNutrients);
    expect(receipt.meta.mealUpdatedAt).toBe(before.meta.mealUpdatedAt);
    expect(Date.parse(receipt.meta.updatedAt)).toBeGreaterThan(Date.parse(before.meta.updatedAt));
    expect(draft()).toMatchObject({ draftId: DRAFT_ID, ownerUserId: user.id, quantityInput: "", mealType: "dinner", origin: "manual" });
    expect(draft().product.facts).toEqual(product.facts);
    expect(draft().product.nutrients.vitaminD).toBe(2);
    expect(JSON.stringify(receipt.meal.intakeDrafts)).not.toContain("private");
    const sync = context(), body = { requestId: "discard", expectedRevision: draft().revision };
    await service.discardMealIntakeDraft(user, DRAFT_ID, body, sync);
    const discarded = storage.getMealStateReceiptByUserId(user.id);
    await service.discardMealIntakeDraft(user, DRAFT_ID, body, sync);
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(discarded);
    expect(discarded.meal.intakeDrafts).toEqual([]);
    expect(discarded.meta.mealUpdatedAt).toBe(before.meta.mealUpdatedAt);
  });

  it("replays a save with its frozen version without another snapshot write", async () => {
    const sync = context(); await save({}, sync);
    const saved = storage.getMealStateReceiptByUserId(user.id);
    await save({}, sync);
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(saved);
  });

  it("keeps a newer saved intent when an older discard/save acknowledgement is replayed", async () => {
    const first = context(); await save({}, first);
    const discardContext = context(), discard = { requestId: "discard", expectedRevision: draft().revision };
    await service.discardMealIntakeDraft(user, DRAFT_ID, discard, discardContext);
    await save({ requestId: "new-intent", input: { ...input, quantityInput: "99" } });
    const newer = storage.getMealStateReceiptByUserId(user.id);
    await service.discardMealIntakeDraft(user, DRAFT_ID, discard, discardContext);
    await save({}, first);
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(newer);
    expect(draft().quantityInput).toBe("99");
  });

  it.each([undefined, VERSION])("adds once and consumes only its draft atomically, eatenAt=%s", async (eatenAt) => {
    await save(); await save({ requestId: "other" }, context(), "other-draft");
    const request = intakeRequest(eatenAt === undefined ? {} : { eatenAt });
    const result = await service.addProductIntake(user, request);
    const applied = storage.getMealStateReceiptByUserId(user.id);
    expect(result.outcomes.mealAdded).toBe(true);
    expect(result.entry).toMatchObject({ id: "meal-intake-apply", quantity: 42, mealType: "dinner",
      eatenAt: eatenAt ?? applied.meal.intakeDraftReceipts.find((item) => item.requestId === request.idempotencyKey).updatedAt,
      product: { facts: product.facts } });
    expect(applied.meal.items).toHaveLength(2);
    expect(applied.meal.intakeDrafts.map((item) => item.draftId)).toEqual(["other-draft"]);
    expect(applied.meal.totalNutrients.calories).toBe(192);
    storage.close(); storage = await createSqliteStorage(config);
    service = createStateService({ stateRepository: createStateRepository(storage) });
    const retry = await service.addProductIntake(user, request);
    expect(retry.entry).toEqual(result.entry);
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(applied);
  });

  it.each(["manual", "barcode", "recipe"])("returns canonical origin %s after restore even when request source differs", async (origin) => {
    await save({ input: { ...input, origin } });
    const request = intakeRequest({ source: origin === "barcode" ? "search" : "barcode" });
    const result = await service.addProductIntake(user, request);
    expect(result.entry.origin).toBe(origin);
    const canonical = storage.getMealStateReceiptByUserId(user.id);
    expect(result.entry).toEqual(canonical.meal.items.find((item) => item.id === result.entry.id));
    expect(result.entry.eatenAt).toBe(canonical.meal.intakeDraftReceipts.find((item) => item.requestId === request.idempotencyKey).updatedAt);
  });

  it("rolls food rows, draft removal and acknowledgement back on snapshot failure", async () => {
    await save(); const before = storage.getMealStateReceiptByUserId(user.id), request = intakeRequest();
    const database = new DatabaseSync(config.sqlitePath);
    try {
      database.exec("CREATE TRIGGER reject_intake_apply BEFORE INSERT ON snapshots BEGIN SELECT RAISE(ABORT, 'QA rollback'); END");
      await expect(service.addProductIntake(user, request)).rejects.toThrow("QA rollback");
      expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
    } finally { database.close(); }
  });

  it.each(["meal", "snapshot", "profile", "water", "fridge", "add", "delete", "template", "product"])("keeps both draft kinds/receipts through legacy %s writes", async (kind) => {
    await service.saveMealEntryDraft(user, entry.id, { requestId: "edit", expectedRevision: null, originalEntry: entry,
      input: { product, quantityInput: "", mealType: "lunch", searchQuery: "QA" } }, context());
    await save(); const saved = structuredClone(state()), snapshot = storage.getSnapshotByUserId(user.id);
    const meal = { ...saved, entryDrafts: [], entryDraftReceipts: [], intakeDrafts: [], intakeDraftReceipts: [] };
    const operations = {
      meal: () => storage.upsertMealState(user.id, meal), snapshot: () => storage.upsertSnapshot(user.id, { ...snapshot, meal }),
      profile: () => storage.upsertProfileState(user.id, snapshot.profile), water: () => storage.upsertWaterState(user.id, snapshot.water),
      fridge: () => storage.upsertFridgeState(user.id, snapshot.fridge), add: () => storage.addMealEntries(user.id, [{ ...entry, id: "another" }]),
      delete: () => storage.removeMealEntry(user.id, entry.id),
      template: () => storage.addMealTemplate(user.id, { id: "template", name: "QA", mealType: "lunch", items: [] }),
      product: () => storage.upsertMealProduct(user.id, "saved", product),
    };
    await operations[kind]();
    for (const key of ["entryDrafts", "entryDraftReceipts", "intakeDrafts", "intakeDraftReceipts"]) expect(state()[key]).toEqual(saved[key]);
  });

  it("neither forges drafts in snapshot imports nor leaks another owner's drafts", async () => {
    await save(); const foreign = { ...user, id: "other-owner", email: "other@example.test" };
    storage.insertUser(foreign);
    const snapshot = storage.getSnapshotByUserId(user.id);
    storage.upsertSnapshot(foreign.id, { ...snapshot, meal: { ...snapshot.meal, items: [], intakeDrafts: [{ ...draft(), ownerUserId: foreign.id }] } });
    expect(storage.getMealStateByUserId(foreign.id).intakeDrafts).toEqual([]);
    await expect(service.discardMealIntakeDraft(foreign, DRAFT_ID, { requestId: "foreign", expectedRevision: draft().revision },
      { baseVersion: storage.getSnapshotMetaByUserId(foreign.id).updatedAt })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(draft().ownerUserId).toBe(user.id);
  });

  it.each(["stale-version", "changed-draft", "discarded", "reused-request", "header-version"])("retains work and adds no food on %s", async (kind) => {
    await save(); const request = intakeRequest();
    if (kind === "stale-version") storage.upsertFridgeState(user.id, {});
    if (kind === "changed-draft") await save({ requestId: "newer", expectedRevision: draft().revision, input: { ...input, quantityInput: "99" } });
    if (kind === "discarded") await service.discardMealIntakeDraft(user, DRAFT_ID, { requestId: "discard", expectedRevision: draft().revision }, context());
    if (kind === "reused-request") request.idempotencyKey = "save";
    const before = storage.getMealStateReceiptByUserId(user.id);
    await expect(service.addProductIntake(user, request, undefined, kind === "header-version" ? { baseVersion: VERSION } : undefined))
      .rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
  });

  it("rejects changed payloads reusing a confirmed apply identity", async () => {
    await save(); const request = intakeRequest(); await service.addProductIntake(user, request);
    const before = storage.getMealStateReceiptByUserId(user.id);
    await expect(service.addProductIntake(user, { ...request, quantity: 43 })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
  });

  it("limits drafts to ten without eviction and keeps only 64 acknowledgements", async () => {
    for (let index = 0; index < 10; index++) await save({ requestId: `save-${index}` }, context(), `draft-${index}`);
    const before = storage.getMealStateReceiptByUserId(user.id);
    await expect(save({ requestId: "overflow" })).rejects.toMatchObject({ code: "MEAL_DRAFT_LIMIT" });
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
    for (let index = 0; index < 56; index++) {
      const current = state().intakeDrafts.find((item) => item.draftId === "draft-0");
      await save({ requestId: `update-${index}`, expectedRevision: current.revision }, context(), "draft-0");
    }
    expect(state().intakeDrafts).toHaveLength(10);
    expect(state().intakeDraftReceipts).toHaveLength(64);
    expect(state().intakeDraftReceipts[0].requestId).toBe("save-2");
  });

  it("fails closed rather than duplicating an intake after its apply receipt leaves the 64-item window", async () => {
    await save(); const request = intakeRequest(); await service.addProductIntake(user, request);
    await save({ requestId: "next-intent" });
    for (let index = 0; index < 64; index++) await save({ requestId: `later-${index}`, expectedRevision: draft().revision });
    expect(state().intakeDraftReceipts.some((item) => item.requestId === request.idempotencyKey)).toBe(false);
    const before = storage.getMealStateReceiptByUserId(user.id);
    await expect(service.addProductIntake(user, request)).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
    expect(state().items.filter((item) => item.id === "meal-intake-apply")).toHaveLength(1);
  });

  it.each(["competing", "identical"])("serializes two independent %s applies against the same frozen draft", async (kind) => {
    await save(); const sync = context(), revision = draft().revision;
    const source = `
      const { parentPort, workerData } = require("node:worker_threads");
      (async () => {
        const { createSqliteStorage } = await import(workerData.adapter);
        const storage = await createSqliteStorage(workerData.config);
        parentPort.once("message", () => {
          try { storage.mutateMealIntakeDraft(workerData.userId, workerData.command, workerData.sync); parentPort.postMessage({ ok: true }); }
          catch (error) { parentPort.postMessage({ ok: false, code: error.code }); }
          finally { storage.close(); parentPort.close(); }
        });
        parentPort.postMessage("ready");
      })().catch((error) => { throw error; });
    `;
    const workers = ["worker-a", kind === "identical" ? "worker-a" : "worker-b"].map((requestId) => new Worker(source, { eval: true, workerData: {
      adapter: new URL("./sqlite.mjs", import.meta.url).href, config, userId: user.id, sync,
      command: requireMealIntakeCommand("apply", DRAFT_ID, { requestId, expectedRevision: revision,
        input: { ...input, quantityInput: "42" }, entry: { id: `meal-intake-${requestId}` } }, sync),
    } }));
    try {
      await Promise.all(workers.map((worker) => once(worker, "message")));
      const pending = Promise.all(workers.map((worker) => once(worker, "message")));
      workers.forEach((worker) => worker.postMessage("go"));
      const results = (await pending).map(([result]) => result);
      expect(results.filter((result) => result.ok)).toHaveLength(kind === "identical" ? 2 : 1);
      if (kind === "competing") expect(results.find((result) => !result.ok).code).toBe("STATE_CONFLICT");
      expect(state().items).toHaveLength(2); expect(state().intakeDrafts).toEqual([]);
      expect(state().intakeDraftReceipts).toHaveLength(2);
    } finally { await Promise.all(workers.map((worker) => worker.terminate())); }
  });
});

class MemoryResponse {
  statusCode = 200; headers = {}; body = "";
  setHeader(name, value) { this.headers[name] = value; }
  getHeader(name) { return this.headers[name]; }
  writeHead(status, headers = {}) { this.statusCode = status; this.headers = { ...this.headers, ...headers }; }
  end(body = "") { this.body = String(body); }
}
const httpFixture = async (activeService = service) => {
  const auth = createAuthService({ authRepository: createAuthRepository(storage), stateRepository: createStateRepository(storage),
    config: { jwtSecret: "intake-http-qa-only-".repeat(3), passwordIterations: 1000, accessTokenTtlMs: 900_000,
      refreshTokenTtlMs: 604_800_000, maxLoginAttempts: 5, loginLockMs: 300_000 }, logger: { warn() {} } });
  const token = (await auth.login({ email: user.email, password })).token;
  const controller = createStateController({ stateService: activeService, platformService: {}, bodyLimitBytes: 32768,
    getSyncContext, broadcastStateMeta: async () => {} });
  const router = createApiRouter({ stateController: controller });
  return async (path, { method = "PUT", body = {}, accessToken = token, headers = {} } = {}) => {
    const request = Readable.from([Buffer.from(JSON.stringify(body))]);
    request.method = method; request.headers = { "content-type": "application/json", authorization: `Bearer ${accessToken}`, ...headers };
    const response = new MemoryResponse(), url = new URL(path, "http://local");
    try {
      const session = await auth.authenticateRequest(request);
      if (!session) sendError(response, 401, "INVALID_CREDENTIALS", "Session required");
      else if (!await router({ request, response, auth: session, url, pathname: url.pathname })) sendError(response, 404, "NOT_FOUND", "Not found");
    } catch (error) { if (!handleRouteError(error, response)) throw error; }
    return { status: response.statusCode, data: JSON.parse(response.body), headers: response.headers };
  };
};

describe("D2 in-process HTTP -> actual auth -> SQLite (no network)", () => {
  it("saves, restores and applies once on the existing routes with canonical receipts", async () => {
    const request = await httpFixture();
    const reconcile = vi.spyOn(storage.companionProgress, "reconcile");
    const saved = await request(`/api/meal-intake-drafts/${DRAFT_ID}?expectedUserId=${user.id}`, {
      body: { requestId: "save", expectedRevision: null, input: { ...input, origin: "recipe" } }, headers: { "x-state-version": context().baseVersion } });
    expect(saved.status).toBe(200); expect(saved.headers["Cache-Control"]).toBe("no-store");
    expect(saved.data.meal.intakeDrafts[0].ownerUserId).toBe(user.id);
    expect(reconcile).not.toHaveBeenCalled();
    const restored = await request(`/api/state?expectedUserId=${user.id}`, { method: "GET" });
    expect(restored.data.meal.intakeDrafts).toEqual(saved.data.meal.intakeDrafts);
    const body = intakeRequest(), path = `/api/meal/product-intake?expectedUserId=${user.id}`;
    const applied = await request(path, { method: "POST", body });
    expect(applied.status).toBe(201); expect(applied.data.outcomes.mealAdded).toBe(true);
    expect(applied.data.entry.origin).toBe("recipe");
    expect(applied.data.entry.eatenAt).toBe(applied.data.meal.intakeDraftReceipts.find((item) => item.requestId === body.idempotencyKey).updatedAt);
    expect(applied.data.meal.intakeDrafts).toEqual([]); expect(applied.data.meal.items).toHaveLength(2);
    const retry = await request(path, { method: "POST", body });
    expect(retry.status).toBe(201); expect(retry.data.entry).toEqual(applied.data.entry);
    expect(retry.data.meal.items).toHaveLength(2);
  });

  it("discards unfinished input through DELETE without requiring a product or valid quantity", async () => {
    const request = await httpFixture(); await save();
    const before = storage.getSnapshotMetaByUserId(user.id);
    const result = await request(`/api/meal-intake-drafts/${DRAFT_ID}?expectedUserId=${user.id}`, { method: "DELETE",
      body: { requestId: "discard", expectedRevision: draft().revision }, headers: { "x-state-version": before.updatedAt } });
    expect(result.status).toBe(200); expect(result.data.meal.intakeDrafts).toEqual([]);
    expect(result.data.meta.mealUpdatedAt).toBe(before.mealUpdatedAt);
    expect(result.data.meal.items).toHaveLength(1);
  });

  it("reports library failure independently of confirmed food and retries without duplicate intake", async () => {
    const request = await httpFixture(); await save();
    const write = vi.spyOn(storage, "upsertMealProduct").mockRejectedValueOnce(new Error("Private library failure"));
    const body = intakeRequest({ options: { saveToLibrary: true } }), path = `/api/meal/product-intake?expectedUserId=${user.id}`;
    const first = await request(path, { method: "POST", body });
    expect(first.status).toBe(201);
    expect(first.data.outcomes).toMatchObject({ mealAdded: true, librarySaved: false });
    expect(first.data.meal.items).toHaveLength(2); expect(first.data.meal.intakeDrafts).toEqual([]);
    expect(JSON.stringify(first.data)).not.toContain("Private");
    const retry = await request(path, { method: "POST", body });
    expect(retry.status).toBe(201); expect(retry.data.outcomes).toMatchObject({ mealAdded: true, librarySaved: true });
    expect(retry.data.meal.items).toHaveLength(2); expect(write).toHaveBeenCalledTimes(2);
  });

  it("does not manufacture HTTP confirmation if the receipt read fails after a committed apply", async () => {
    const request = await httpFixture(); await save();
    const receipt = vi.spyOn(storage, "getMealStateReceiptByUserId").mockRejectedValueOnce(new Error("Private read failure"));
    const body = intakeRequest(), path = `/api/meal/product-intake?expectedUserId=${user.id}`;
    const first = await request(path, { method: "POST", body });
    expect(first.status).toBe(503); expect(first.data.code).toBe("STATE_SYNC_UNAVAILABLE");
    expect(first.data).not.toHaveProperty("outcomes"); expect(state().items).toHaveLength(2);
    const retry = await request(path, { method: "POST", body });
    expect(retry.status).toBe(201); expect(retry.data.outcomes.mealAdded).toBe(true);
    expect(retry.data.meal.items).toHaveLength(2); expect(receipt).toHaveBeenCalledTimes(2);
  });

  it("rejects absent authentication, absent owner and changed account before body consumption", async () => {
    const request = await httpFixture();
    const path = `/api/meal-intake-drafts/${DRAFT_ID}`;
    expect((await request(`${path}?expectedUserId=${user.id}`, { accessToken: "invalid" })).status).toBe(401);
    expect((await request(path)).status).toBe(403);
    expect((await request(`${path}?expectedUserId=other-owner`)).status).toBe(403);
    for (const method of ["saveMealIntakeDraft", "discardMealIntakeDraft"]) {
      const read = vi.fn(), call = vi.fn();
      const controller = createStateController({ stateService: { [method]: call } });
      await expect(controller[method]({ request: { [Symbol.asyncIterator]: read }, response: new MemoryResponse(),
        auth: { user }, url: new URL(`${path}?expectedUserId=other-owner`, "http://local"), params: { draftId: DRAFT_ID } }))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(read).not.toHaveBeenCalled(); expect(call).not.toHaveBeenCalled();
    }
    expect(state().intakeDrafts).toEqual([]);
  });

  it("fails recoverably without atomic capability and never falls back to replacement/add/delete", async () => {
    const legacy = { ...storage }; delete legacy.mutateMealIntakeDraft;
    const add = vi.spyOn(legacy, "addMealEntries"), replace = vi.spyOn(legacy, "upsertMealState");
    const active = createStateService({ stateRepository: createStateRepository(legacy) });
    expect(createStateRepository(legacy)).not.toHaveProperty("mutateMealIntakeDraft");
    const request = await httpFixture(active);
    const result = await request(`/api/meal-intake-drafts/${DRAFT_ID}?expectedUserId=${user.id}`, {
      body: { requestId: "save", expectedRevision: null, input }, headers: { "x-state-version": context().baseVersion } });
    expect(result.status).toBe(503); expect(result.data.code).toBe("STATE_SYNC_UNAVAILABLE");
    await save();
    const applied = await request(`/api/meal/product-intake?expectedUserId=${user.id}`, { method: "POST", body: intakeRequest() });
    expect(applied.status).toBe(503); expect(add).not.toHaveBeenCalled(); expect(replace).not.toHaveBeenCalled();
    expect(draft()).toBeDefined(); expect(state().items).toHaveLength(1);
  });
});
