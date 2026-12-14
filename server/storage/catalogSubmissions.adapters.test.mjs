import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const drivers = vi.hoisted(() => ({ pool: null, mongo: null }));
vi.mock("pg", () => ({ Pool: class { constructor() { return drivers.pool; } } }));
vi.mock("mongodb", () => ({ MongoClient: class { constructor() { return drivers.mongo; } } }));
import { createPostgresStorage } from "./postgres.mjs";
import { createMongoStorage } from "./mongo.mjs";
import { prepareCatalogSubmission, transitionCatalogSubmission } from "../lib/catalogSubmissions.mjs";

const PREFIX = "smart-nutrition-catalog-drivers-";
const VERSION = "2026-12-14T12:00:00.000Z";
const REQUEST = "driver-catalog-request";
const actor = { id: "driver-owner", role: "MODERATOR", emailVerified: true };
const product = { id: "unused", ownerUserId: actor.id, name: "Driver oats", brand: null, barcode: null, category: null, imageUrl: null,
  unit: "g", source: "Manual", nutrients: { calories: 100, protein: 4, fat: 2, carbs: 16.5 }, status: "pending", version: 1,
  createdAt: VERSION, updatedAt: VERSION, approvedAt: null, approvedByUserId: null, rejectionReason: null };
const command = { ...prepareCatalogSubmission(REQUEST, product), duplicateCount: 0 };
const saved = () => transitionCatalogSubmission({ actor, command, current: null, initialSnapshot: null, count: 0, dailyLimit: 10 });
const userRow = { id: actor.id, role: actor.role, email_verified: true };
const productRow = (item) => ({ id: item.id, owner_user_id: item.ownerUserId, name: item.name, unit: item.unit, source: item.source,
  nutrients_json: item.nutrients, facts_json: item.facts, status: item.status, version: item.version, created_at: item.createdAt, updated_at: item.updatedAt });
let directory, storage;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), PREFIX)); });
afterEach(async () => {
  vi.restoreAllMocks(); await storage?.close(); storage = undefined;
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe catalog driver QA cleanup");
  await rm(target, { recursive: true, force: true });
});
const postgres = async () => {
  const poolQuery = vi.fn(async () => ({ rows: [] })), release = vi.fn();
  drivers.pool = { query: poolQuery, connect: vi.fn(async () => ({ query: poolQuery, release: vi.fn() })), end: vi.fn() };
  storage = await createPostgresStorage({ postgresUrl: "postgres://synthetic@localhost/unit", backupDir: directory });
  const state = { current: null, initial: null, count: 0, actor: userRow };
  const query = vi.fn(async (sql) => {
    if (sql.includes("FROM users")) return { rows: state.actor ? [state.actor] : [] };
    if (sql.includes("FROM catalog_product_versions")) return { rows: state.initial ? [{ snapshot_json: state.initial }] : [] };
    if (sql.includes("COUNT(*)")) return { rows: [{ count: state.count }] };
    if (sql.includes("FROM catalog_products")) return { rows: state.current ? [productRow(state.current)] : [] };
    return { rows: [], rowCount: 1 };
  });
  drivers.pool.connect.mockResolvedValue({ query, release }); poolQuery.mockClear();
  return { query, release, poolQuery, state };
};
const mongo = async () => {
  const collections = new Map(), collection = (name) => {
    if (!collections.has(name)) collections.set(name, { createIndex: vi.fn(), findOne: vi.fn(async () => null),
      find: vi.fn(() => ({ toArray: async () => [] })), aggregate: vi.fn(() => ({ toArray: async () => [] })),
      updateOne: vi.fn(async () => ({ matchedCount: 1 })), insertOne: vi.fn(), countDocuments: vi.fn(async () => 0) });
    return collections.get(name);
  };
  const session = { withTransaction: vi.fn(async (work) => work()), endSession: vi.fn() };
  drivers.mongo = { connect: vi.fn(), db: () => ({ collection, command: async () => ({ ok: 1 }) }), startSession: () => session, close: vi.fn() };
  storage = await createMongoStorage({ mongoUri: "mongodb://localhost/unit", mongoDatabaseName: "unit", backupDir: directory });
  collection("users").findOne.mockResolvedValue(actor);
  return { collection, session };
};

describe("catalog creation PostgreSQL driver contract (not native acceptance)", () => {
  it("locks the fresh owner and writes all three records through the same connection", async () => {
    const { query, release, poolQuery } = await postgres();
    expect(await storage.createCatalogSubmission(actor.id, command, 10)).toMatchObject({ item: command.product, acknowledgedRequestId: REQUEST });
    expect(query.mock.calls[0][0]).toBe("BEGIN"); expect(query.mock.calls[1]).toEqual(["SELECT * FROM users WHERE id = $1 FOR UPDATE", [actor.id]]);
    const inserts = query.mock.calls.filter(([sql]) => sql.startsWith("INSERT"));
    expect(inserts).toHaveLength(3); expect(JSON.parse(inserts[1][1][5]).catalogSubmissionReceipt.requestId).toBe(REQUEST);
    expect(query.mock.calls.at(-1)[0]).toBe("COMMIT"); expect(poolQuery).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledOnce();
  });
  it.each(["catalog_products", "catalog_product_versions", "audit_logs"])("rolls back %s failure without pool fallback", async (table) => {
    const { query, release, poolQuery } = await postgres(), normal = query.getMockImplementation();
    query.mockImplementation(async (sql, ...args) => { if (sql.startsWith(`INSERT INTO ${table} `)) throw new Error("Synthetic insert failure"); return normal(sql, ...args); });
    await expect(storage.createCatalogSubmission(actor.id, command, 10)).rejects.toThrow("Synthetic insert failure");
    expect(query.mock.calls.at(-1)[0]).toBe("ROLLBACK"); expect(query.mock.calls.some(([sql]) => sql === "COMMIT")).toBe(false);
    expect(poolQuery).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledOnce();
  });
  it("replays the initial version without writes or quota consumption even if current moderation changed", async () => {
    const { query, state } = await postgres(), initial = saved();
    state.current = { ...initial.item, status: "approved", version: 2 }; state.initial = initial.versionEntry.snapshot; state.count = 100;
    expect(await storage.createCatalogSubmission(actor.id, command, 1)).toMatchObject({ item: command.product, acknowledgedRequestId: REQUEST });
    expect(query.mock.calls.some(([sql]) => sql.startsWith("INSERT") || sql.startsWith("UPDATE") || sql.includes("COUNT(*)"))).toBe(false);
  });
  it("checks fresh bans and rolls changed-content replays back", async () => {
    const { query, state } = await postgres(), initial = saved(); state.current = initial.item; state.initial = initial.versionEntry.snapshot;
    await expect(storage.createCatalogSubmission(actor.id, prepareCatalogSubmission(REQUEST, { ...product, name: "Changed" }), 10)).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    state.actor = { ...userRow, banned_at: VERSION };
    await expect(storage.createCatalogSubmission(actor.id, command, 10)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(query.mock.calls.filter(([sql]) => sql === "ROLLBACK")).toHaveLength(2);
  });
});

describe("catalog creation Mongo driver contract (not native acceptance)", () => {
  it("uses snapshot/majority, a real owner lock, and the same session for all reads/writes", async () => {
    const { collection, session } = await mongo();
    expect(await storage.createCatalogSubmission(actor.id, command, 10)).toMatchObject({ item: command.product, acknowledgedRequestId: REQUEST });
    expect(session.withTransaction).toHaveBeenCalledWith(expect.any(Function), { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    expect(collection("users").updateOne).toHaveBeenCalledWith({ id: actor.id }, { $inc: { catalogSubmissionRevision: 1 } }, { session });
    for (const name of ["catalog_products", "catalog_product_versions", "audit_logs"]) {
      expect(collection(name).insertOne).toHaveBeenCalledOnce(); expect(collection(name).insertOne.mock.calls[0][1]).toEqual({ session });
    }
    expect(collection("users").findOne).toHaveBeenCalledWith({ id: actor.id }, { session });
    expect(collection("catalog_products").findOne).toHaveBeenCalledWith({ id: command.product.id }, { session });
    expect(collection("catalog_product_versions").findOne).toHaveBeenCalledWith({ productId: command.product.id, version: 1 }, { session });
    expect(collection("catalog_products").countDocuments.mock.calls[0][1]).toEqual({ session });
    expect(session.endSession).toHaveBeenCalledOnce();
  });
  it.each(["catalog_products", "catalog_product_versions", "audit_logs"])("propagates %s failure to the transaction without unscoped writes", async (table) => {
    const { collection, session } = await mongo(); collection(table).insertOne.mockRejectedValueOnce(new Error("Synthetic insert failure"));
    await expect(storage.createCatalogSubmission(actor.id, command, 10)).rejects.toThrow("Synthetic insert failure");
    expect(session.withTransaction).toHaveBeenCalledOnce(); expect(session.endSession).toHaveBeenCalledOnce();
    for (const name of ["catalog_products", "catalog_product_versions", "audit_logs"]) {
      for (const call of collection(name).insertOne.mock.calls) expect(call[1]).toEqual({ session });
    }
  });
  it("fails closed when transactions are unavailable", async () => {
    const { collection, session } = await mongo(); session.withTransaction.mockRejectedValueOnce(new Error("Transactions unavailable"));
    await expect(storage.createCatalogSubmission(actor.id, command, 10)).rejects.toThrow("Transactions unavailable");
    expect(collection("catalog_products").insertOne).not.toHaveBeenCalled(); expect(session.endSession).toHaveBeenCalledOnce();
  });
  it("replays the original receipt without rewriting moderation, product, version or audit", async () => {
    const { collection } = await mongo(), initial = saved();
    collection("catalog_products").findOne.mockResolvedValue({ ...initial.item, status: "approved", version: 2 });
    collection("catalog_product_versions").findOne.mockResolvedValue(initial.versionEntry);
    expect(await storage.createCatalogSubmission(actor.id, command, 1)).toMatchObject({ item: initial.item, acknowledgedRequestId: REQUEST });
    for (const name of ["catalog_products", "catalog_product_versions", "audit_logs"]) expect(collection(name).insertOne).not.toHaveBeenCalled();
    expect(collection("catalog_products").countDocuments).not.toHaveBeenCalled();
  });
  it.each(["missing-owner", "banned-owner", "changed-command"])("refuses %s inside the session", async (failure) => {
    const { collection, session } = await mongo(), initial = saved();
    collection("catalog_products").findOne.mockResolvedValue(initial.item); collection("catalog_product_versions").findOne.mockResolvedValue(initial.versionEntry);
    if (failure === "missing-owner") collection("users").updateOne.mockResolvedValue({ matchedCount: 0 });
    if (failure === "banned-owner") collection("users").findOne.mockResolvedValue({ ...actor, bannedAt: VERSION });
    const input = failure === "changed-command" ? prepareCatalogSubmission(REQUEST, { ...product, calories: 500, name: "Changed" }) : command;
    await expect(storage.createCatalogSubmission(actor.id, input, 10)).rejects.toMatchObject({ code: failure === "changed-command" ? "STATE_CONFLICT" : "FORBIDDEN" });
    expect(collection("catalog_products").insertOne).not.toHaveBeenCalled(); expect(session.endSession).toHaveBeenCalledOnce();
  });
});
