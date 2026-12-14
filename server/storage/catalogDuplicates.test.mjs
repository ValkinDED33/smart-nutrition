import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const drivers = vi.hoisted(() => ({ mongo: null, pool: null }));
vi.mock("mongodb", () => ({ MongoClient: class { constructor() { return drivers.mongo; } } }));
vi.mock("pg", () => ({ Pool: class { constructor() { return drivers.pool; } } }));
import { createMongoStorage } from "./mongo.mjs";
import { createPostgresStorage } from "./postgres.mjs";
import { createSqliteStorage } from "./sqlite.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createPlatformService } from "../services/platformService.mjs";
import { createStateController } from "../controllers/state.controller.mjs";
import { createApiRouter } from "../routes/index.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";

const PREFIX = "smart-nutrition-catalog-duplicates-";
const VERSION = "2026-12-14T12:00:00.000Z";
const OLD_VERSION = "2020-01-01T12:00:00.000Z";
const NAME = "Shared oats";
const SUBMISSION = { requestId: "duplicates-submit", name: NAME, unit: "g", calories: 100, protein: 4, fat: 2, carbs: 16.5 };
const author = { id: "duplicates-author", role: "USER" };
const reader = { id: "duplicates-reader", role: "USER" };
const product = (id, changes = {}) => ({ id, ownerUserId: author.id, name: NAME, status: "approved", unit: "g",
  source: "Manual", nutrients: { calories: 100 }, createdAt: VERSION, updatedAt: VERSION, version: 1, ...changes });
const newer = () => Array.from({ length: 275 }, (_, index) => product(`newer-${index}`, { name: "Unrelated food" }));
const oldProduct = (changes = {}) => product("old-product", { updatedAt: OLD_VERSION, ...changes });
const toRow = (entry) => ({ id: entry.id, owner_user_id: entry.ownerUserId, name: entry.name, barcode: entry.barcode,
  unit: entry.unit, source: entry.source, nutrients_json: entry.nutrients, status: entry.status,
  created_at: entry.createdAt, updated_at: entry.updatedAt, version: entry.version });
const cursorFor = (state) => {
  let maximum = Infinity;
  const cursor = { sort: () => cursor, limit: (limit) => { maximum = limit; return cursor; },
    toArray: async () => state.rows.slice(0, maximum), close: vi.fn(), visited: vi.fn(),
    async *[Symbol.asyncIterator]() {
      for (let index = 0; index < Math.min(state.rows.length, maximum); index++) {
        cursor.visited();
        if (index === state.failAt) throw new Error("Synthetic duplicate cursor failure");
        yield state.rows[index];
      }
    } };
  return cursor;
};

describe.each(["sqlite", "mongo-driver", "postgres-driver"])("catalog duplicate completeness/privacy: %s", (provider) => {
  let directory, config, storage, catalog, state, query, collection;
  const makeService = (cacheRepository = null) => createPlatformService({ platformRepository: createPlatformRepository(storage),
    config: { productSubmissionDailyLimit: 10, catalogCacheTtlSeconds: 60 }, cacheRepository });
  const seed = (rows) => {
    state.rows = rows;
    if (provider !== "sqlite") return;
    const database = new DatabaseSync(config.sqlitePath);
    try {
      database.exec("BEGIN IMMEDIATE");
      const insert = database.prepare(`INSERT INTO catalog_products
        (id, owner_user_id, name, barcode, unit, source, nutrients_json, status, created_at, updated_at, version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const entry of rows) insert.run(entry.id, entry.ownerUserId, entry.name, entry.barcode ?? null, entry.unit, entry.source,
        JSON.stringify(entry.nutrients), entry.status, entry.createdAt, entry.updatedAt, entry.version);
      database.exec("COMMIT");
    } finally { database.close(); }
  };
  const find = (changes = {}) => storage.findCatalogDuplicateCandidates({ viewerUserId: reader.id, name: NAME, ...changes });
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), PREFIX)); state = { rows: [], failAt: -1, cursors: [] };
    config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
      backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
    if (provider === "sqlite") {
      storage = await createSqliteStorage(config);
      for (const actor of [author, reader]) storage.insertUser({ ...actor, name: actor.id, email: `${actor.id}@example.test`,
        createdAt: VERSION, emailVerified: true, passwordHash: "synthetic-unusable-hash", passwordSalt: "synthetic-unused-salt",
        passwordVersion: "pbkdf2-sha256", age: 30, weight: 70, height: 175, gender: "male", activity: "moderate", goal: "maintain" });
    } else if (provider === "postgres-driver") {
      query = vi.fn(async () => ({ rows: [] }));
      drivers.pool = { query, connect: async () => ({ query, release: vi.fn() }), end: vi.fn() };
      storage = await createPostgresStorage({ postgresUrl: "postgres://synthetic@localhost/unit", backupDir: config.backupDir });
      query.mockImplementation(async (sql) => {
        if (sql.includes("COUNT(*)")) return { rows: [{ count: 0 }] };
        return { rows: sql.includes("SELECT") && sql.includes("FROM catalog_products") ? state.rows.map(toRow) : [], rowCount: 1 };
      });
      query.mockClear();
    } else {
      const collections = new Map();
      const getCollection = (name) => {
        if (!collections.has(name)) collections.set(name, { createIndex: vi.fn(), findOne: vi.fn(async () => null),
          aggregate: vi.fn(() => ({ toArray: async () => [] })), find: vi.fn(() => ({ toArray: async () => [] })),
          insertOne: vi.fn(), countDocuments: vi.fn(async () => 0) });
        return collections.get(name);
      };
      drivers.mongo = { connect: vi.fn(), db: () => ({ collection: getCollection, command: async () => ({ ok: 1 }) }), close: vi.fn() };
      storage = await createMongoStorage({ mongoUri: "mongodb://localhost/unit", mongoDatabaseName: "unit", backupDir: config.backupDir });
      collection = getCollection("catalog_products");
      collection.find.mockImplementation(() => { const cursor = cursorFor(state); state.cursors.push(cursor); return cursor; });
    }
    if (provider !== "sqlite") vi.spyOn(storage, "createCatalogSubmission").mockImplementation(async (_actorId, command) => ({ item: command.product, acknowledgedRequestId: command.requestId }));
    catalog = makeService();
  });
  afterEach(async () => {
    vi.restoreAllMocks(); await storage?.close(); storage = undefined;
    const target = resolve(directory);
    if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe duplicate QA cleanup");
    await rm(target, { recursive: true, force: true });
  });

  it.each([[NAME, "SHARED OATS"], ["Вівсянка з молоком", "ВІВСЯНКА З МОЛОКОМ"], ["Płatki owsiane", "PŁATKI OWSIANE"],
    ["Crème brûlée", "creme brulee"]])("finds older name matches beyond 250 unrelated products: %s", async (name, search) => {
    seed([...newer(), oldProduct({ name })]);
    expect((await find({ name: search, limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
  });
  it("finds older barcode-only matches without losing leading zeroes", async () => {
    seed([...newer(), oldProduct({ name: "Different name", barcode: "0-123456789012" })]);
    expect((await find({ name: "", barcode: "0 123456789012", limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
  });
  it.each([["Blueberry", "berry"], ["Apple with red flakes", "red apple bowl"], ["Dish [A+]", "Dish [A+]"]])(
    "preserves the existing substring/token/literal heuristic: %s", async (name, search) => {
      seed([...newer(), oldProduct({ name })]);
      expect((await find({ name: search })).map((entry) => entry.id)).toEqual(["old-product"]);
      expect(await find({ name: ".*" })).toEqual([]);
    });
  it("applies visibility before the result limit so private matches cannot hide approved or owned products", async () => {
    seed([...Array.from({ length: 15 }, (_, index) => product(`private-${index}`, { status: index % 2 ? "pending" : "rejected" })),
      product("mine", { ownerUserId: reader.id, status: "pending", updatedAt: "2025-01-01T00:00:00.000Z" }), oldProduct()]);
    expect((await find({ limit: 2 })).map((entry) => entry.id)).toEqual(["mine", "old-product"]);
    expect((await catalog.findCatalogDuplicates(reader, { name: NAME, limit: 2 })).map((entry) => entry.id)).toEqual(["mine", "old-product"]);
  });
  it("excludes the source product and shared recipe records before limiting matching results", async () => {
    seed([product("excluded"), product("shared-recipe-not-a-product"), oldProduct()]);
    expect((await find({ excludeProductId: "excluded", limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
  });
  it("defaults unscoped reads to approved products only", async () => {
    seed([product("private", { status: "pending" }), oldProduct()]);
    expect((await find({ viewerUserId: null, limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
  });
  it("does not search for an empty name and barcode", async () => {
    seed(newer());
    expect(await find({ name: "  ", barcode: " -- " })).toEqual([]);
    if (provider === "mongo-driver") expect(collection.find).not.toHaveBeenCalled();
    if (provider === "postgres-driver") expect(query).not.toHaveBeenCalled();
  });
  it("keeps duplicate caches bound to the viewer instead of borrowing another account's private results", async () => {
    seed([product("author-private", { status: "pending" }), product("reader-private", { ownerUserId: reader.id, status: "pending",
      updatedAt: "2025-01-01T00:00:00.000Z" }), oldProduct()]);
    const values = new Map();
    const cache = { enabled: true, getJson: vi.fn(async (key) => values.get(key) ?? null), setJson: vi.fn(async (key, value) => { values.set(key, value); return true; }) };
    catalog = makeService(cache); const reads = vi.spyOn(storage, "findCatalogDuplicateCandidates");
    expect((await catalog.findCatalogDuplicates(reader, { name: NAME, limit: 1 })).map((entry) => entry.id)).toEqual(["reader-private"]);
    expect((await catalog.findCatalogDuplicates(author, { name: NAME, limit: 1 })).map((entry) => entry.id)).toEqual(["author-private"]);
    expect((await catalog.findCatalogDuplicates(reader, { name: NAME, limit: 1 })).map((entry) => entry.id)).toEqual(["reader-private"]);
    expect(reads).toHaveBeenCalledTimes(2); expect(values.size).toBe(2);
  });
  it("never returns another author's pending/rejected products in a successful submission response", async () => {
    seed([product("private-pending", { status: "pending" }), product("private-rejected", { status: "rejected" }),
      product("mine", { ownerUserId: reader.id, status: "rejected", updatedAt: "2025-01-01T00:00:00.000Z" }), oldProduct()]);
    const saved = await catalog.submitCatalogProduct(reader, SUBMISSION);
    expect(saved.item.ownerUserId).toBe(reader.id);
    expect(saved.possibleDuplicates.map((entry) => entry.id)).toEqual(["mine", "old-product"]);
  });
  it("does not create a product, version or audit after a failed duplicate read", async () => {
    vi.spyOn(storage, "findCatalogDuplicateCandidates").mockRejectedValueOnce(new Error("Synthetic duplicate read failure"));
    const insert = vi.spyOn(storage, "insertCatalogProduct"), version = vi.spyOn(storage, "createCatalogProductVersion"), audit = vi.spyOn(storage, "createAuditLog");
    await expect(catalog.submitCatalogProduct(reader, SUBMISSION)).rejects.toThrow("Synthetic duplicate read failure");
    expect(insert).not.toHaveBeenCalled(); expect(version).not.toHaveBeenCalled(); expect(audit).not.toHaveBeenCalled();
  });
  if (provider === "mongo-driver") {
    it("does not expose legacy ownerless pending documents through unscoped reads", async () => {
      seed([product("ownerless-pending", { ownerUserId: null, status: "pending" }), oldProduct()]);
      expect((await find({ viewerUserId: null, limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
    });
    it("stops the duplicate cursor after enough visible matches and closes it", async () => {
      seed([...newer(), oldProduct(), oldProduct({ id: "not-needed" })]);
      expect((await find({ limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
      expect(state.cursors[0].visited).toHaveBeenCalledTimes(276); expect(state.cursors[0].close).toHaveBeenCalledOnce();
    });
    it("propagates late cursor failures instead of returning false-empty duplicate suggestions", async () => {
      seed([...newer(), oldProduct()]); state.failAt = 260;
      await expect(find()).rejects.toThrow("Synthetic duplicate cursor failure");
      expect(state.cursors[0].close).toHaveBeenCalledOnce();
    });
  }
  if (provider === "sqlite") {
    it("protects actual HTTP lookup/submission responses and restores older duplicates after database restart", async () => {
      seed([...newer(), product("private", { status: "pending" }), oldProduct()]);
      const http = async (path, method = "GET", body = {}) => {
        const router = createApiRouter({ stateController: createStateController({ platformService: catalog, bodyLimitBytes: 65536 }) });
        const request = Readable.from([Buffer.from(JSON.stringify(body))]); request.method = method; request.headers = { "content-type": "application/json" };
        const response = { statusCode: 0, body: "", setHeader() {}, writeHead(code) { this.statusCode = code; }, end(value) { this.body = value; } };
        const url = new URL(path, "http://local"); url.searchParams.set("expectedUserId", reader.id);
        try { await router({ request, response, auth: { user: reader }, url, pathname: url.pathname }); }
        catch (error) { if (!handleRouteError(error, response)) throw error; }
        return { status: response.statusCode, data: JSON.parse(response.body) };
      };
      const found = await http(`/api/foods/duplicates?${new URLSearchParams({ name: NAME })}`);
      expect(found.status).toBe(200); expect(found.data.items.map((entry) => entry.id)).toEqual(["old-product"]);
      const saved = await http("/api/foods/submissions", "POST", { ...SUBMISSION, expectedUserId: reader.id });
      expect(saved.status).toBe(201); expect(saved.data.possibleDuplicates.map((entry) => entry.id)).toEqual(["old-product"]);
      storage.close(); storage = await createSqliteStorage(config); catalog = makeService();
      expect((await catalog.findCatalogDuplicates(reader, { name: NAME })).map((entry) => entry.id)).toContain("old-product");
      expect(storage.getMealStateByUserId(reader.id).items).toEqual([]); expect(storage.getMealStateByUserId(author.id).items).toEqual([]);
    });
  }
});
