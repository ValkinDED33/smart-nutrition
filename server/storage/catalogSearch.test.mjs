import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const driver = vi.hoisted(() => ({ client: null }));
vi.mock("mongodb", () => ({ MongoClient: class { constructor() { return driver.client; } } }));
import { createMongoStorage } from "./mongo.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createPlatformService } from "../services/platformService.mjs";

const PREFIX = "smart-nutrition-catalog-search-";
const VERSION = "2026-12-14T12:00:00.000Z";
const reader = { id: "search-reader", role: "USER" };
const author = { id: "search-author", role: "USER" };
const moderator = { id: "search-moderator", role: "MODERATOR" };
const product = (id, changes = {}) => ({ id, ownerUserId: author.id, name: "Unrelated food", status: "approved",
  source: "Manual", unit: "g", nutrients: { calories: 100 }, createdAt: VERSION, updatedAt: VERSION, ...changes });
const newer = () => Array.from({ length: 501 }, (_, index) => product(`newer-${index}`));
const oldProduct = (changes = {}) => product("old-product", { name: "Shared oats", updatedAt: "2026-01-01T12:00:00.000Z", ...changes });

const cursorFor = (rows, failAt = -1) => {
  let maximum = Infinity;
  const cursor = { sort: vi.fn(() => cursor), limit: vi.fn((count) => { maximum = count; return cursor; }),
    toArray: vi.fn(async () => rows.slice(0, maximum)), close: vi.fn(), visited: vi.fn(),
    async *[Symbol.asyncIterator]() {
      for (let index = 0; index < Math.min(rows.length, maximum); index++) {
        cursor.visited();
        if (index === failAt) throw new Error("Synthetic catalog cursor failure");
        yield rows[index];
      }
    } };
  return cursor;
};

let directory, storage, catalog, collection;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), PREFIX));
  const collections = new Map();
  const getCollection = (name) => {
    if (!collections.has(name)) collections.set(name, { createIndex: vi.fn(), findOne: vi.fn(async () => null),
      aggregate: vi.fn(() => ({ toArray: async () => [] })), find: vi.fn(() => cursorFor([])) });
    return collections.get(name);
  };
  driver.client = { connect: vi.fn(), db: () => ({ collection: getCollection, command: async () => ({ ok: 1 }) }), close: vi.fn() };
  storage = await createMongoStorage({ mongoUri: "mongodb://localhost/unit", mongoDatabaseName: "unit", backupDir: directory });
  collection = getCollection("catalog_products"); collection.find.mockClear();
  catalog = createPlatformService({ platformRepository: createPlatformRepository(storage), config: { catalogCacheTtlSeconds: 0 } });
});
afterEach(async () => {
  await storage?.close(); storage = undefined; vi.restoreAllMocks();
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe catalog search cleanup");
  await rm(target, { recursive: true, force: true });
});
const rowsFor = (rows, failAt) => { const cursor = cursorFor(rows, failAt); collection.find.mockReturnValue(cursor); return cursor; };

describe("complete shared Mongo catalog reads (driver contract, not native database acceptance)", () => {
  it.each(["Shared oats", "Вівсянка з молоком", "Łosoś z ryżem"])("finds an approved product older than 500 unrelated records: %s", async (name) => {
    const cursor = rowsFor([...newer(), oldProduct({ name })]);
    expect((await catalog.listVisibleCatalogProducts(reader, { search: name.toUpperCase(), limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
    expect(cursor.sort).toHaveBeenCalledWith({ updatedAt: -1, createdAt: -1 });
    expect(collection.find).toHaveBeenCalledWith({ id: { $not: /^shared-recipe-/ }, $or: [{ status: "approved" }, { ownerUserId: reader.id }] });
  });
  it("keeps multi-field tokens and punctuation literal, without changing search semantics", async () => {
    rowsFor([...newer(), oldProduct({ name: "Oats [plain]", brand: "QA+", barcode: "0123456789012", category: "Breakfast" })]);
    expect((await catalog.listVisibleCatalogProducts(reader, { search: "[plain] qa+ 012345 breakfast" })).map((entry) => entry.id)).toEqual(["old-product"]);
    expect(await catalog.listVisibleCatalogProducts(reader, { search: "[.*]" })).toEqual([]);
  });
  it("keeps pending and rejected products private while searching the entire shared catalog", async () => {
    rowsFor([...newer(), oldProduct({ id: "private-pending", status: "pending" }), oldProduct({ id: "private-rejected", status: "rejected" }),
      oldProduct({ id: "shared-recipe-not-a-product" }), oldProduct()]);
    expect((await catalog.listVisibleCatalogProducts(reader, { search: "shared oats", limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
  });
  it("finds the author's older pending and rejected submissions without borrowing another owner's products", async () => {
    rowsFor([...newer().map((entry) => ({ ...entry, ownerUserId: reader.id })), oldProduct({ status: "pending" }),
      oldProduct({ id: "old-rejected", status: "rejected" })]);
    expect((await catalog.listOwnCatalogProducts(author, { limit: 2 })).map((entry) => entry.id)).toEqual(["old-product", "old-rejected"]);
    expect(collection.find).toHaveBeenLastCalledWith({ id: { $not: /^shared-recipe-/ }, ownerUserId: author.id });
    expect((await catalog.listVisibleCatalogProducts(author, { search: "Shared oats", status: "pending" })).map((entry) => entry.id)).toEqual(["old-product"]);
    expect(await catalog.listVisibleCatalogProducts(reader, { search: "Shared oats", status: "pending" })).toEqual([]);
  });
  it("preserves legacy pending normalization for the author without exposing it to another reader", async () => {
    rowsFor([...newer().map((entry) => ({ ...entry, ownerUserId: reader.id })), oldProduct({ status: undefined })]);
    expect((await catalog.listOwnCatalogProducts(author, { status: "pending" }))[0]).toMatchObject({ id: "old-product", status: "pending" });
    expect((await catalog.listVisibleCatalogProducts(author, { search: "Shared oats" }))[0]).toMatchObject({ id: "old-product", status: "pending" });
    expect(await catalog.listVisibleCatalogProducts(reader, { search: "Shared oats" })).toEqual([]);
  });
  it("finds older pending records in the existing moderator queue", async () => {
    rowsFor([...newer(), oldProduct({ status: "pending" })]);
    expect((await catalog.listModerationQueue(moderator, { status: "pending", limit: 1 })).map((entry) => entry.id)).toEqual(["old-product"]);
    await expect(catalog.listModerationQueue(reader)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("limits matching results, stops reading early and closes its cursor", async () => {
    const cursor = rowsFor([oldProduct({ id: "hidden", status: "pending" }), oldProduct({ id: "first" }), oldProduct({ id: "second" })]);
    expect((await storage.listCatalogProducts({ viewerUserId: reader.id, search: "Shared oats", limit: 1 })).map((entry) => entry.id)).toEqual(["first"]);
    expect(cursor.visited).toHaveBeenCalledTimes(2); expect(cursor.close).toHaveBeenCalledOnce();
    expect(cursor.toArray).not.toHaveBeenCalled(); expect(cursor.limit).not.toHaveBeenCalled();
  });
  it("closes exhausted cursors and returns no matches without loading the entire result array", async () => {
    const cursor = rowsFor(newer());
    expect(await storage.listCatalogProducts({ viewerUserId: reader.id, search: "Missing food" })).toEqual([]);
    expect(cursor.visited).toHaveBeenCalledTimes(501); expect(cursor.close).toHaveBeenCalledOnce(); expect(cursor.toArray).not.toHaveBeenCalled();
  });
  it("propagates a late cursor failure instead of reporting an empty successful lookup", async () => {
    const cursor = rowsFor([...newer(), oldProduct()], 501);
    await expect(catalog.listVisibleCatalogProducts(reader, { search: "Shared oats" })).rejects.toThrow("Synthetic catalog cursor failure");
    expect(cursor.close).toHaveBeenCalledOnce();
  });
});
