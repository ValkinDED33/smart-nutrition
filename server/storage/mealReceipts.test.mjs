import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const drivers = vi.hoisted(() => ({ pool: null, mongo: null }));
vi.mock("pg", () => ({ Pool: class { constructor() { return drivers.pool; } } }));
vi.mock("mongodb", () => ({ MongoClient: class { constructor() { return drivers.mongo; } } }));
import { createPostgresStorage } from "./postgres.mjs";
import { createMongoStorage } from "./mongo.mjs";
import { createInitialProfileState, normalizeCompanionState } from "../lib/domain.mjs";
import { requireMealEntryCommand, requireMealIntakeCommand } from "../lib/mealEntryDrafts.mjs";
import { catalogRecipeId, requireCatalogRecipeCommand, transitionCatalogRecipe } from "../lib/catalogRecipes.mjs";

const VERSION = "2026-12-12T12:00:00Z";
const meal = { items: [{ id: "receipt-food", quantity: 150, mealType: "lunch", eatenAt: VERSION,
  product: { id: "receipt-product", name: "QA oats", unit: "g", source: "Manual", nutrients: { calories: 100 } } }] };
let directory, storage;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), "smart-nutrition-meal-receipt-")); });
afterEach(async () => {
  vi.useRealTimers(); vi.restoreAllMocks();
  await storage?.close(); storage = undefined;
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith("smart-nutrition-meal-receipt-")) throw new Error("Unsafe receipt test cleanup");
  await rm(target, { recursive: true, force: true });
});

const postgres = async () => {
  const query = vi.fn(async () => ({ rows: [] }));
  drivers.pool = { query, connect: async () => ({ query, release: vi.fn() }), end: vi.fn() };
  storage = await createPostgresStorage({ postgresUrl: "postgres://synthetic@localhost/unit", backupDir: directory });
  query.mockClear();
  return query;
};
const mongo = async () => {
  const collections = new Map();
  const collection = (name) => {
    if (!collections.has(name)) collections.set(name, { createIndex: vi.fn(), findOne: vi.fn(async () => null),
      aggregate: vi.fn(() => ({ toArray: async () => [] })), find: vi.fn(() => ({ toArray: async () => [] })),
      updateOne: vi.fn(async () => ({ matchedCount: 1 })), bulkWrite: vi.fn() });
    return collections.get(name);
  };
  const session = { withTransaction: vi.fn(async (work) => work()), endSession: vi.fn() };
  drivers.mongo = { connect: vi.fn(), db: () => ({ collection, command: async () => ({ ok: 1 }) }),
    startSession: () => session, close: vi.fn() };
  storage = await createMongoStorage({ mongoUri: "mongodb://localhost/unit", mongoDatabaseName: "unit", backupDir: directory });
  return { collections, session };
};

describe("consistent meal receipts (driver contracts, not native database acceptance)", () => {
  it("pins the entire PostgreSQL snapshot and companion read to one repeatable-read connection", async () => {
    const poolQuery = await postgres();
    poolQuery.mockRejectedValue(new Error("Unexpected pool read"));
    const query = vi.fn(async (sql) => ({ rows: sql.includes("FROM snapshots") ? [{ meal_json: meal,
      profile_json: createInitialProfileState(user), updated_at: VERSION, meal_updated_at: VERSION }] : [] }));
    const release = vi.fn(); drivers.pool.connect = async () => ({ query, release });
    const snapshot = await storage.getSnapshotByUserId("A", user);
    expect(snapshot.meal.items).toMatchObject(meal.items);
    expect(snapshot.updatedAt).toBe(VERSION);
    expect(query.mock.calls[0][0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(query.mock.calls.at(-1)[0]).toBe("COMMIT");
    expect(query.mock.calls.some(([sql]) => sql.includes("FROM companion_progress"))).toBe(true);
    expect(poolQuery).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledOnce();
  });

  it("rolls a failed PostgreSQL snapshot read back without a nontransactional fallback", async () => {
    const poolQuery = await postgres();
    const query = vi.fn(async (sql) => {
      if (sql.includes("FROM snapshots")) throw new Error("Private read failure");
      return { rows: [] };
    });
    const release = vi.fn(); drivers.pool.connect = async () => ({ query, release });
    await expect(storage.getSnapshotByUserId("A", user)).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
    expect(query).toHaveBeenCalledWith("ROLLBACK"); expect(query).not.toHaveBeenCalledWith("COMMIT");
    expect(poolQuery).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledWith(expect.any(Error));
  });

  it("reports a recoverable PostgreSQL snapshot failure when no connection can be acquired", async () => {
    const query = await postgres();
    drivers.pool.connect = async () => { throw new Error("Private connection failure"); };
    await expect(storage.getSnapshotByUserId("A", user)).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
    expect(query).not.toHaveBeenCalled();
  });

  it("reads every Mongo snapshot document and companion through one snapshot session", async () => {
    const { collections, session } = await mongo();
    collections.get("users").findOne.mockResolvedValue(user);
    collections.get("profiles").findOne.mockResolvedValue({ state: createInitialProfileState(user) });
    collections.get("meals").findOne.mockResolvedValue({ state: meal });
    collections.get("states").findOne.mockResolvedValue({ updatedAt: VERSION, mealUpdatedAt: VERSION });
    const snapshot = await storage.getSnapshotByUserId("A");
    expect(snapshot.meal.items).toMatchObject(meal.items); expect(snapshot.updatedAt).toBe(VERSION);
    for (const name of ["users", "profiles", "meals", "states", "companion_progress"]) {
      expect(collections.get(name).findOne).toHaveBeenCalledOnce();
      expect(collections.get(name).findOne.mock.calls[0].at(-1)).toEqual({ session });
    }
    expect(session.withTransaction).toHaveBeenCalledOnce(); expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("does not return a mixed Mongo snapshot when snapshot transactions fail", async () => {
    const { session, collections } = await mongo();
    session.withTransaction.mockRejectedValueOnce(new Error("Transactions unavailable"));
    await expect(storage.getSnapshotByUserId("A", user)).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
    expect(collections.get("meals").findOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("reports a recoverable Mongo snapshot failure when no session can be created", async () => {
    await mongo(); drivers.mongo.startSession = () => { throw new Error("Private session failure"); };
    await expect(storage.getSnapshotByUserId("A", user)).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
  });

  it("reads PostgreSQL food and every version from one row and one SELECT", async () => {
    const query = await postgres();
    query.mockResolvedValueOnce({ rows: [{ meal_json: meal, updated_at: VERSION, meal_updated_at: VERSION,
      water_updated_at: VERSION, last_writer_device_id: "device-a" }] });
    const receipt = await storage.getMealStateReceiptByUserId("A");
    expect(receipt.meal.items).toMatchObject(meal.items);
    expect(receipt.meta).toMatchObject({ updatedAt: VERSION, mealUpdatedAt: VERSION, waterUpdatedAt: VERSION, lastWriterDeviceId: "device-a" });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain("meal_json");
    expect(query.mock.calls[0][0]).toContain("meal_updated_at");
    expect(query.mock.calls[0][1]).toEqual(["A"]);
  });

  it("does not produce a PostgreSQL receipt after query failure", async () => {
    const query = await postgres(); query.mockRejectedValueOnce(new Error("Read unavailable"));
    await expect(storage.getMealStateReceiptByUserId("A")).rejects.toThrow("Read unavailable");
    expect(query).toHaveBeenCalledOnce();
  });

  it("pins Mongo food and metadata to one snapshot session", async () => {
    const { collections, session } = await mongo();
    collections.get("meals").findOne.mockResolvedValueOnce({ state: meal });
    collections.get("states").findOne.mockResolvedValueOnce({ updatedAt: VERSION, mealUpdatedAt: VERSION });
    const receipt = await storage.getMealStateReceiptByUserId("A");
    expect(receipt.meal.items).toMatchObject(meal.items);
    expect(receipt.meta).toMatchObject({ updatedAt: VERSION, mealUpdatedAt: VERSION });
    expect(collections.get("meals").findOne).toHaveBeenCalledWith({ userId: "A" }, { session });
    expect(collections.get("states").findOne).toHaveBeenCalledWith({ userId: "A" }, { session });
    expect(session.withTransaction).toHaveBeenCalledWith(expect.any(Function), { readConcern: { level: "snapshot" } });
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it.each(["unsupported transaction", "metadata read"])("fails closed on Mongo %s without unscoped fallback", async (failure) => {
    const { collections, session } = await mongo();
    if (failure === "unsupported transaction") session.withTransaction.mockRejectedValueOnce(new Error("Read unavailable"));
    else collections.get("states").findOne.mockRejectedValueOnce(new Error("Read unavailable"));
    await expect(storage.getMealStateReceiptByUserId("A")).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
    expect(session.endSession).toHaveBeenCalledOnce();
    expect(session.withTransaction).toHaveBeenCalledOnce();
    for (const methods of collections.values()) {
      for (const call of methods.findOne.mock.calls) expect(call.at(-1)).toEqual({ session });
    }
  });
});

const user = { id: "A", email: "meal-write@example.test", name: "QA", age: 30, weight: 70, height: 175,
  gender: "male", activity: "moderate", goal: "maintain", role: "USER" };
const pendingRecipe = () => {
  const template = { id: "receipt-recipe", mealType: "lunch", items: [{ product: meal.items[0].product, quantity: 150 }] };
  const id = catalogRecipeId(user.id, template.id);
  const command = requireCatalogRecipeCommand("submit", { expectedVersion: null, requestId: "submit-recipe", sourceTemplateId: template.id,
    content: { title: "Recipe", description: "", steps: ["Cook."], mealType: template.mealType, items: template.items } });
  return transitionCatalogRecipe(null, id, command, user, template, VERSION).record;
};
const recipeReview = () => requireCatalogRecipeCommand("approve", { requestId: "approve-recipe", expectedVersion: 1 });

describe("recipe catalog transactions (driver contracts, not native database acceptance)", () => {
  it.each([false, true])("uses one Mongo session and write-time catalog CAS, conflict=%s", async (conflict) => {
    const { collections, session } = await mongo(); const record = pendingRecipe();
    collections.get("users").findOne.mockResolvedValue({ ...user, role: "MODERATOR" });
    collections.get("catalog_products").findOne.mockResolvedValue(record);
    collections.get("catalog_products").updateOne.mockResolvedValue({ matchedCount: conflict ? 0 : 1 });
    collections.get("catalog_product_versions").insertOne = vi.fn(); collections.get("audit_logs").insertOne = vi.fn();
    const action = storage.mutateCatalogRecipe(user.id, record.id, recipeReview());
    if (conflict) await expect(action).rejects.toMatchObject({ code: "STATE_CONFLICT" }); else expect((await action).version).toBe(2);
    expect(collections.get("catalog_products").updateOne.mock.calls[0][0]).toEqual({ id: record.id, version: 1 });
    expect(collections.get("catalog_products").updateOne.mock.calls[0].at(-1)).toEqual({ session });
    if (conflict) expect(collections.get("audit_logs").insertOne).not.toHaveBeenCalled();
    else for (const name of ["catalog_product_versions", "audit_logs"]) expect(collections.get(name).insertOne.mock.calls[0].at(-1)).toEqual({ session });
    expect(session.withTransaction).toHaveBeenCalledOnce(); expect(session.endSession).toHaveBeenCalledOnce();
  });
  it("does not fall back to unscoped Mongo writes if recipe transactions are unavailable", async () => {
    const { collections, session } = await mongo(); const record = pendingRecipe();
    session.withTransaction.mockRejectedValueOnce(new Error("Transactions unavailable"));
    await expect(storage.mutateCatalogRecipe(user.id, record.id, recipeReview())).rejects.toThrow();
    expect(collections.get("catalog_products").updateOne).not.toHaveBeenCalled(); expect(session.endSession).toHaveBeenCalledOnce();
  });
  it.each([false, true])("pins PostgreSQL recipe/versions/audit to one connection and rolls back CAS refusal=%s", async (conflict) => {
    const poolQuery = await postgres(); const record = pendingRecipe();
    const query = vi.fn(async (sql) => {
      if (sql.includes("SELECT") && sql.includes("FROM users")) return { rows: [{ ...user, role: "MODERATOR" }] };
      if (sql.includes("SELECT") && sql.includes("FROM catalog_products")) return { rows: [{ id: record.id, owner_user_id: user.id, name: record.name,
        facts_json: record.facts, nutrients_json: record.nutrients, version: 1, created_at: VERSION, updated_at: VERSION, status: "pending" }] };
      return { rows: [], rowCount: conflict && sql.includes("UPDATE catalog_products") ? 0 : 1 };
    });
    const release = vi.fn(); drivers.pool.connect = async () => ({ query, release });
    const action = storage.mutateCatalogRecipe(user.id, record.id, recipeReview());
    if (conflict) await expect(action).rejects.toMatchObject({ code: "STATE_CONFLICT" }); else expect((await action).version).toBe(2);
    expect(query.mock.calls.some(([sql]) => sql.includes("catalog_products") && sql.includes("FOR UPDATE"))).toBe(true);
    expect(query.mock.calls.find(([sql]) => sql.includes("UPDATE catalog_products"))[0]).toContain("AND version=$11");
    expect(query).toHaveBeenCalledWith(conflict ? "ROLLBACK" : "COMMIT");
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO audit_logs"))).toBe(!conflict);
    expect(poolQuery).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledOnce();
  });
});
const commands = [
  { name: "add", run: () => storage.addMealEntries("A", [{ ...meal.items[0], id: "new-food" }]) },
  { name: "delete", run: () => storage.removeMealEntry("A", "receipt-food") },
  { name: "template", run: () => storage.addMealTemplate("A", { id: "template", name: "QA", mealType: "lunch", items: [], createdAt: VERSION }) },
  { name: "deleteTemplate", run: () => storage.deleteMealTemplate("A", "template") },
  { name: "saveProduct", run: () => storage.upsertMealProduct("A", "saved", meal.items[0].product) },
  { name: "removeProduct", run: () => storage.removeMealProduct("A", "saved", "receipt-product") },
  { name: "replace", run: () => storage.upsertMealState("A", meal) },
];

const postgresWriter = async ({ conflict = false, missing = false } = {}) => {
  const query = await postgres();
  let row = missing ? null : { meal_json: meal, profile_json: createInitialProfileState(user), updated_at: VERSION,
    meal_updated_at: VERSION, water_updated_at: VERSION };
  const release = vi.fn(); drivers.pool.connect = async () => ({ query, release });
  query.mockImplementation(async (sql, params = []) => {
    if (sql.includes("INSERT INTO snapshots")) {
      if (conflict || (row?.updated_at ?? null) !== params[12]) return { rows: [], rowCount: 0 };
      row = { ...row, profile_json: JSON.parse(params[1]), meal_json: JSON.parse(params[2]), water_json: JSON.parse(params[3]),
        fridge_json: JSON.parse(params[4]), updated_at: params[7], profile_updated_at: params[8], meal_updated_at: params[9], water_updated_at: params[10] };
      return { rows: [{ user_id: "A" }], rowCount: 1 };
    }
    if (sql.includes("SELECT") && sql.includes("FROM users")) return { rows: [user] };
    if (sql.includes("SELECT") && sql.includes("FROM snapshots")) return { rows: row ? [structuredClone(row)] : [] };
    if (sql.includes("UPDATE users")) return { rows: [user], rowCount: 1 };
    if (sql.startsWith("UPDATE snapshots SET updated_at")) { row.updated_at = params[1]; return { rows: [], rowCount: 1 }; }
    if (sql.includes("SELECT * FROM companion_progress")) return { rows: [{ state_json: JSON.stringify(normalizeCompanionState({})), revision: 1 }] };
    return { rows: [], rowCount: 1 };
  });
  return { query, release, row: () => structuredClone(row) };
};
const mongoWriter = async ({ conflict = false, missing = false } = {}) => {
  const { collections, session } = await mongo();
  collections.get("users").findOne.mockResolvedValue(user);
  collections.get("profiles").findOne.mockResolvedValue({ state: createInitialProfileState(user) });
  collections.get("meals").findOne.mockResolvedValue({ state: meal });
  collections.get("states").findOne.mockResolvedValue(missing ? null : { updatedAt: VERSION, mealUpdatedAt: VERSION });
  collections.get("states").updateOne.mockResolvedValue({ matchedCount: conflict ? 0 : 1 });
  return { collections, session };
};

const draftCommand = (operation = "save", changes = {}, baseVersion = VERSION) => requireMealEntryCommand(operation, meal.items[0].id,
  { requestId: "draft-save", expectedRevision: null, originalEntry: meal.items[0],
    input: { product: meal.items[0].product, quantityInput: "", mealType: "dinner", searchQuery: "QA" }, ...changes }, { baseVersion });

const intakeCommand = (operation = "save", changes = {}, baseVersion = VERSION) => requireMealIntakeCommand(operation, "intake-draft",
  { requestId: "intake-save", expectedRevision: null,
    input: { product: meal.items[0].product, quantityInput: "", mealType: "dinner", origin: "manual" }, ...changes }, { baseVersion });

describe("D2 intake draft driver contracts (not native database acceptance)", () => {
  it.each(["meal", "snapshot", "profile", "water", "fridge", "add", "delete", "template", "product"])("Mongo preserves both draft types and acknowledgements through %s writes", async (kind) => {
    const { collections } = await mongoWriter();
    const acceptLastWrite = () => {
      const current = collections.get("meals").updateOne.mock.calls.at(-1)[1].$set.state;
      const meta = collections.get("states").updateOne.mock.calls.at(-1)[1].$set;
      collections.get("meals").findOne.mockResolvedValue({ state: current });
      collections.get("states").findOne.mockResolvedValue(meta);
      return { current, meta };
    };
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    const edit = acceptLastWrite();
    await storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: edit.meta.updatedAt });
    const saved = acceptLastWrite();
    const forged = { ...meal, entryDrafts: [], entryDraftReceipts: [], intakeDrafts: [], intakeDraftReceipts: [] };
    const operations = {
      meal: () => storage.upsertMealState("A", forged),
      snapshot: () => storage.upsertSnapshot("A", { profile: createInitialProfileState(user), meal: forged }),
      profile: () => storage.upsertProfileState("A", createInitialProfileState(user)),
      water: () => storage.upsertWaterState("A", { consumedMl: 250 }), fridge: () => storage.upsertFridgeState("A", {}),
      add: () => storage.addMealEntries("A", [{ ...meal.items[0], id: "another" }]),
      delete: () => storage.removeMealEntry("A", meal.items[0].id),
      template: () => storage.addMealTemplate("A", { id: "template", name: "QA", mealType: "lunch", items: [] }),
      product: () => storage.upsertMealProduct("A", "saved", meal.items[0].product),
    };
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    await operations[kind]();
    const after = collections.get("meals").updateOne.mock.calls.at(-1)[1].$set.state;
    for (const key of ["entryDrafts", "entryDraftReceipts", "intakeDrafts", "intakeDraftReceipts"]) expect(after[key]).toEqual(saved.current[key]);
  });

  it.each(["add", "delete", "template", "product"])("PostgreSQL preserves both draft types and acknowledgements through %s commands", async (kind) => {
    const { row } = await postgresWriter();
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    await storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: row().updated_at });
    const saved = row().meal_json;
    const operations = {
      add: () => storage.addMealEntries("A", [{ ...meal.items[0], id: "another" }]),
      delete: () => storage.removeMealEntry("A", meal.items[0].id),
      template: () => storage.addMealTemplate("A", { id: "template", name: "QA", mealType: "lunch", items: [] }),
      product: () => storage.upsertMealProduct("A", "saved", meal.items[0].product),
    };
    await operations[kind]();
    for (const key of ["entryDrafts", "entryDraftReceipts", "intakeDrafts", "intakeDraftReceipts"]) expect(row().meal_json[key]).toEqual(saved[key]);
  });

  it("PostgreSQL saves/replays through the existing CAS and preserves both draft types through legacy writes", async () => {
    const { row, query } = await postgresWriter();
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    const baseVersion = row().updated_at, command = intakeCommand();
    await storage.mutateMealIntakeDraft("A", command, { baseVersion });
    const saved = row();
    expect(saved.meal_json.intakeDrafts[0]).toMatchObject({ draftId: "intake-draft", ownerUserId: "A", quantityInput: "" });
    expect(saved.meal_json.items).toMatchObject(meal.items);
    expect(saved.meal_updated_at).toBe(VERSION);
    query.mockClear();
    await storage.mutateMealIntakeDraft("A", command, { baseVersion });
    expect(row()).toEqual(saved); expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO snapshots"))).toBe(false);
    const forged = { ...meal, entryDrafts: [], entryDraftReceipts: [], intakeDrafts: [], intakeDraftReceipts: [] };
    await storage.upsertMealState("A", forged);
    await storage.upsertSnapshot("A", { profile: createInitialProfileState(user), meal: forged });
    await storage.upsertWaterState("A", { consumedMl: 250 });
    await storage.upsertProfileState("A", createInitialProfileState(user));
    await storage.upsertFridgeState("A", {});
    for (const key of ["entryDrafts", "entryDraftReceipts", "intakeDrafts", "intakeDraftReceipts"]) expect(row().meal_json[key]).toEqual(saved.meal_json[key]);
  });

  it("PostgreSQL inserts food and consumes the expected draft in one CAS, replaying without another write", async () => {
    const { row, query } = await postgresWriter();
    await storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION });
    const saved = row(), revision = saved.meal_json.intakeDrafts[0].revision;
    const command = intakeCommand("apply", { requestId: "intake-apply", expectedRevision: revision,
      input: { product: meal.items[0].product, quantityInput: "42", mealType: "dinner", origin: "manual" }, entry: { id: "new-intake" } }, saved.updated_at);
    query.mockClear();
    await storage.mutateMealIntakeDraft("A", command, { baseVersion: saved.updated_at });
    const writes = query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO snapshots"));
    expect(writes).toHaveLength(1); expect(writes[0][1][12]).toBe(saved.updated_at);
    const applied = row();
    expect(applied.meal_json.items).toHaveLength(2); expect(applied.meal_json.intakeDrafts).toEqual([]);
    expect(applied.meal_json.items.find((item) => item.id === "new-intake")).toMatchObject({ quantity: 42, eatenAt: applied.updated_at });
    expect(applied.meal_updated_at).toBe(applied.updated_at);
    await storage.mutateMealIntakeDraft("A", command, { baseVersion: saved.updated_at });
    expect(row()).toEqual(applied);
    expect(query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO snapshots"))).toHaveLength(1);
  });

  it("PostgreSQL fails a lost CAS without acknowledging a D2 save", async () => {
    const { row, query } = await postgresWriter({ conflict: true });
    const before = row();
    await expect(storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(row()).toEqual(before);
    const write = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO snapshots"));
    expect(write[0]).toContain("WHERE snapshots.updated_at IS NOT DISTINCT FROM $13"); expect(write[1][12]).toBe(VERSION);
  });

  it("Mongo saves/replays through a mandatory transaction, preserving food time and drafts through legacy replacement", async () => {
    const { collections, session } = await mongoWriter();
    await storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION });
    const saved = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    const meta = collections.get("states").updateOne.mock.calls[0][1].$set;
    expect(saved.intakeDrafts[0]).toMatchObject({ draftId: "intake-draft", ownerUserId: "A", quantityInput: "" });
    expect(saved.items).toMatchObject(meal.items); expect(meta.mealUpdatedAt).toBe(VERSION);
    expect(session.withTransaction).toHaveBeenCalledTimes(2);
    expect(collections.get("states").updateOne.mock.calls[0][0]).toEqual({ userId: "A", updatedAt: VERSION });
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne.mock.calls[0].at(-1)).toMatchObject({ session });
    collections.get("meals").findOne.mockResolvedValue({ state: saved }); collections.get("states").findOne.mockResolvedValue(meta);
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    await storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION });
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne).not.toHaveBeenCalled();
    await storage.upsertMealState("A", { ...meal, intakeDrafts: [], intakeDraftReceipts: [] });
    const legacy = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    expect(legacy.intakeDrafts).toEqual(saved.intakeDrafts); expect(legacy.intakeDraftReceipts).toEqual(saved.intakeDraftReceipts);
  });

  it("Mongo writes intake and consumption together and replays the same apply without a second write", async () => {
    const { collections } = await mongoWriter();
    await storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION });
    const saved = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    const meta = collections.get("states").updateOne.mock.calls[0][1].$set;
    collections.get("meals").findOne.mockResolvedValue({ state: saved }); collections.get("states").findOne.mockResolvedValue(meta);
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    const command = intakeCommand("apply", { requestId: "intake-apply", expectedRevision: saved.intakeDrafts[0].revision,
      input: { product: meal.items[0].product, quantityInput: "42", mealType: "dinner", origin: "manual" }, entry: { id: "new-intake" } }, meta.updatedAt);
    await storage.mutateMealIntakeDraft("A", command, { baseVersion: meta.updatedAt });
    expect(collections.get("meals").updateOne).toHaveBeenCalledOnce();
    const applied = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    const appliedMeta = collections.get("states").updateOne.mock.calls[0][1].$set;
    expect(applied.items).toHaveLength(2); expect(applied.intakeDrafts).toEqual([]);
    expect(applied.items.find((item) => item.id === "new-intake")).toMatchObject({ quantity: 42, eatenAt: appliedMeta.updatedAt });
    expect(appliedMeta.mealUpdatedAt).toBe(appliedMeta.updatedAt);
    collections.get("meals").findOne.mockResolvedValue({ state: applied }); collections.get("states").findOne.mockResolvedValue(appliedMeta);
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    await storage.mutateMealIntakeDraft("A", command, { baseVersion: meta.updatedAt });
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne).not.toHaveBeenCalled();
  });

  it("Mongo never downgrades a D2 CAS failure or unsupported transaction to an unscoped write", async () => {
    const { collections, session } = await mongoWriter({ conflict: true });
    await expect(storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(collections.get("states").updateOne.mock.calls[0][0]).toEqual({ userId: "A", updatedAt: VERSION });
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    session.withTransaction.mockImplementation(async (work) => work()).mockImplementationOnce(async (work) => work())
      .mockRejectedValueOnce(new Error("Transaction numbers are only allowed on a replica set member or mongos"));
    await expect(storage.mutateMealIntakeDraft("A", intakeCommand(), { baseVersion: VERSION })).rejects.toThrow();
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne).not.toHaveBeenCalled();
  });
});

describe("meal draft storage driver contracts (not native database acceptance)", () => {
  it("PostgreSQL saves/replays drafts without changing food time and preserves them through legacy replacements", async () => {
    const { row, query } = await postgresWriter();
    const command = draftCommand();
    await storage.mutateMealEntry("A", command, { baseVersion: VERSION });
    const saved = row();
    expect(saved.meal_json.entryDrafts[0]).toMatchObject({ ownerUserId: "A", quantityInput: "" });
    expect(saved.meal_updated_at).toBe(VERSION);
    await storage.mutateMealEntry("A", command, { baseVersion: VERSION });
    expect(row()).toEqual(saved);
    expect(query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO snapshots"))).toHaveLength(1);
    await storage.upsertMealState("A", { ...meal, entryDrafts: [], entryDraftReceipts: [] });
    await storage.upsertSnapshot("A", { profile: createInitialProfileState(user), meal });
    await storage.upsertWaterState("A", { consumedMl: 250 });
    await storage.upsertProfileState("A", createInitialProfileState(user));
    await storage.upsertFridgeState("A", {});
    expect(row().meal_json.entryDrafts).toEqual(saved.meal_json.entryDrafts);
    expect(row().meal_json.entryDraftReceipts).toEqual(saved.meal_json.entryDraftReceipts);
  });
  it("PostgreSQL applies the food edit and draft removal in one CAS write", async () => {
    const { row, query } = await postgresWriter();
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    const before = row(); const revision = before.meal_json.entryDrafts[0].revision;
    query.mockClear();
    const command = draftCommand("apply", { requestId: "apply", expectedRevision: revision,
      input: { product: meal.items[0].product, quantityInput: "42", mealType: "dinner", searchQuery: "QA" } }, before.updated_at);
    await storage.mutateMealEntry("A", command, { baseVersion: before.updated_at });
    const writes = query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO snapshots"));
    expect(writes).toHaveLength(1);
    expect(writes[0][1][12]).toBe(before.updated_at);
    expect(row().meal_json.items).toHaveLength(1);
    expect(row().meal_json.items[0]).toMatchObject({ id: meal.items[0].id, quantity: 42 });
    expect(row().meal_json.entryDrafts).toEqual([]);
    const finished = row();
    await storage.mutateMealEntry("A", command, { baseVersion: before.updated_at });
    expect(row()).toEqual(finished);
  });
  it("PostgreSQL rejects a draft save after losing the atomic version race", async () => {
    const { query } = await postgresWriter({ conflict: true });
    await expect(storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    const write = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO snapshots"));
    expect(write[0]).toContain("WHERE snapshots.updated_at IS NOT DISTINCT FROM $13");
    expect(write[1][12]).toBe(VERSION);
  });
  it("Mongo saves drafts only through a required transaction and preserves food time", async () => {
    const { collections, session } = await mongoWriter();
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    const savedMeal = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    const savedMeta = collections.get("states").updateOne.mock.calls[0][1].$set;
    expect(savedMeal.entryDrafts[0]).toMatchObject({ ownerUserId: "A", quantityInput: "" });
    expect(savedMeta.mealUpdatedAt).toBe(VERSION);
    expect(session.withTransaction).toHaveBeenCalledTimes(2);
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne.mock.calls[0].at(-1)).toMatchObject({ session });
    collections.get("meals").findOne.mockResolvedValue({ state: savedMeal });
    collections.get("states").findOne.mockResolvedValue(savedMeta);
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne).not.toHaveBeenCalled();
    await storage.upsertMealState("A", { ...meal, entryDrafts: [], entryDraftReceipts: [] });
    const legacy = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    expect(legacy.entryDrafts).toEqual(savedMeal.entryDrafts);
    expect(legacy.entryDraftReceipts).toEqual(savedMeal.entryDraftReceipts);
  });
  it("Mongo never replays draft writes without a transaction, and binds CAS before reading its mutation source", async () => {
    const { collections, session } = await mongoWriter({ conflict: true });
    await expect(storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(collections.get("states").updateOne.mock.calls[0][0]).toEqual({ userId: "A", updatedAt: VERSION });
    for (const name of ["profiles", "meals", "states"]) collections.get(name).updateOne.mockClear();
    session.withTransaction.mockImplementation(async (work) => work()).mockImplementationOnce(async (work) => work())
      .mockRejectedValueOnce(new Error("Transaction numbers are only allowed on a replica set member or mongos"));
    await expect(storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION })).rejects.toThrow();
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne).not.toHaveBeenCalled();
  });
  it("Mongo applies edit and draft removal together, never as a second delete", async () => {
    const { collections } = await mongoWriter();
    await storage.mutateMealEntry("A", draftCommand(), { baseVersion: VERSION });
    const saved = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    const meta = collections.get("states").updateOne.mock.calls[0][1].$set;
    collections.get("meals").findOne.mockResolvedValue({ state: saved });
    collections.get("states").findOne.mockResolvedValue(meta);
    collections.get("meals").updateOne.mockClear();
    const command = draftCommand("apply", { requestId: "apply", expectedRevision: saved.entryDrafts[0].revision,
      input: { product: meal.items[0].product, quantityInput: "42", mealType: "dinner", searchQuery: "QA" } }, meta.updatedAt);
    await storage.mutateMealEntry("A", command, { baseVersion: meta.updatedAt });
    expect(collections.get("meals").updateOne).toHaveBeenCalledOnce();
    const state = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    expect(state.items).toHaveLength(1); expect(state.items[0].quantity).toBe(42); expect(state.entryDrafts).toEqual([]);
  });
});

describe("optimistic meal writes (driver contracts, not native database acceptance)", () => {
  it.each(commands)("PostgreSQL $name rejects a failed atomic version match even without a client header", async ({ run }) => {
    const { query } = await postgresWriter({ conflict: true });
    await expect(run()).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    const writes = query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO snapshots"));
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toContain("WHERE snapshots.updated_at IS NOT DISTINCT FROM $13");
    expect(writes[0][1][12]).toBe(VERSION);
  });

  it("PostgreSQL combined profile/user save rolls back when its snapshot version changed", async () => {
    const { query, release } = await postgresWriter({ conflict: true });
    await expect(storage.upsertUserProfileAndState("A", createInitialProfileState(user), user))
      .rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(query).toHaveBeenCalledWith("ROLLBACK");
    expect(query).not.toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
    const write = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO snapshots"));
    expect(write[0]).toContain("WHERE snapshots.updated_at IS NOT DISTINCT FROM $13");
    expect(write[1][12]).toBe(VERSION);
  });

  it("PostgreSQL advances versions for all snapshot writers despite a backward clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2020-01-01T12:00:00Z"));
    const { row } = await postgresWriter();
    let previous = VERSION;
    for (const run of [commands[0].run, () => storage.upsertWaterState("A", { consumedMl: 250 }),
      () => storage.upsertFridgeState("A", {}), () => storage.upsertProfileState("A", createInitialProfileState(user)),
      () => storage.upsertSnapshot("A", { profile: createInitialProfileState(user), meal, updatedAt: "2000-01-01T00:00:00Z" }),
      () => storage.upsertUserProfileAndState("A", createInitialProfileState(user), user)]) {
      await run(); expect(Date.parse(row().updated_at)).toBeGreaterThan(Date.parse(previous)); previous = row().updated_at;
    }
  });

  it("PostgreSQL refuses an old version after a same-millisecond success", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(VERSION));
    const { row, query } = await postgresWriter();
    await storage.addMealEntries("A", [{ ...meal.items[0], id: "first-food" }], { baseVersion: VERSION });
    const saved = row();
    await expect(storage.addMealEntries("A", [{ ...meal.items[0], id: "stale-food" }], { baseVersion: VERSION }))
      .rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(row()).toEqual(saved);
    expect(query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO snapshots"))).toHaveLength(1);
  });

  it("PostgreSQL refuses a supplied version when no snapshot exists", async () => {
    const { query } = await postgresWriter({ missing: true });
    await expect(storage.upsertMealState("A", meal, { baseVersion: VERSION })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO snapshots"))).toBe(false);
  });

  it.each(commands)("Mongo $name binds the mutation to metadata read before its source, without unscoped replay", async ({ run }) => {
    const { collections, session } = await mongoWriter({ conflict: true });
    collections.get("states").findOne.mockResolvedValueOnce({ updatedAt: VERSION, mealUpdatedAt: VERSION })
      .mockResolvedValue({ updatedAt: "2026-12-12T13:00:00Z", mealUpdatedAt: "2026-12-12T13:00:00Z" });
    await expect(run()).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(collections.get("states").findOne.mock.invocationCallOrder[0]).toBeLessThan(collections.get("meals").findOne.mock.invocationCallOrder[0]);
    expect(collections.get("states").updateOne.mock.calls[0][0]).toEqual({ userId: "A", updatedAt: VERSION });
    for (const name of ["profiles", "meals", "states"]) {
      for (const call of collections.get(name).updateOne.mock.calls) expect(call.at(-1)).toMatchObject({ session });
    }
    expect(session.withTransaction).toHaveBeenCalledOnce(); expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("Mongo computes the next version above its source when the clock is behind", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2020-01-01T12:00:00Z"));
    const { collections } = await mongoWriter();
    await commands[0].run();
    const update = collections.get("states").updateOne.mock.calls[0][1].$set;
    expect(Date.parse(update.updatedAt)).toBeGreaterThan(Date.parse(VERSION));
    expect(update.mealUpdatedAt).toBe(update.updatedAt);
    const candidate = collections.get("meals").updateOne.mock.calls[0][1].$set.state;
    expect(candidate.items.map((item) => item.id)).toEqual(["new-food", "receipt-food"]);
  });

  it("Mongo never replays meal writes outside a required transaction", async () => {
    const { collections, session } = await mongoWriter();
    session.withTransaction.mockRejectedValueOnce(new Error("Transaction numbers are only allowed on a replica set member or mongos"));
    await expect(commands[0].run()).rejects.toThrow();
    for (const name of ["profiles", "meals", "states"]) expect(collections.get(name).updateOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("Mongo guards first creation with a null-version filter and reports its unique-index race", async () => {
    const { collections, session } = await mongoWriter({ missing: true });
    collections.get("states").updateOne.mockRejectedValueOnce(Object.assign(new Error("Duplicate initial state"), { code: 11000 }));
    await expect(commands[0].run()).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(collections.get("states").updateOne.mock.calls[0][0]).toEqual({ userId: "A", updatedAt: null });
    expect(session.withTransaction).toHaveBeenCalledOnce();
  });

  it("PostgreSQL reward reconciliation cannot move the snapshot version backwards", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(VERSION));
    const { query } = await postgresWriter();
    await storage.companionProgress.reconcile("A");
    const update = query.mock.calls.find(([sql]) => sql.startsWith("UPDATE snapshots SET updated_at"));
    expect(update).toBeDefined();
    expect(Date.parse(update[1][1])).toBeGreaterThan(Date.parse(VERSION));
    expect(query.mock.calls.some(([sql]) => sql.includes("SELECT updated_at FROM snapshots") && sql.includes("FOR UPDATE"))).toBe(true);
  });

  it("Mongo reward reconciliation advances metadata inside its own snapshot session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(VERSION));
    const { collections, session } = await mongoWriter();
    collections.get("companion_progress").findOne.mockResolvedValue({ state: normalizeCompanionState({}), revision: 1 });
    await storage.companionProgress.reconcile("A");
    const update = collections.get("states").updateOne.mock.calls[0];
    expect(update).toBeDefined();
    expect(Date.parse(update[1].$set.updatedAt)).toBeGreaterThan(Date.parse(VERSION));
    expect(update.at(-1)).toEqual({ session });
  });
});
