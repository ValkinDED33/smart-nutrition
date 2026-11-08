import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const fixture = vi.hoisted(() => ({ database: null, client: null }));
vi.mock("mongodb", () => ({ MongoClient: class {
  constructor() { return fixture.client; }
} }));
import { createMongoStorage } from "./mongo.mjs";

let directory;
afterEach(async () => {
  if (directory) {
    if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith("smart-nutrition-deletion-")) throw new Error("Unexpected test directory");
    await rm(directory, { recursive: true, force: true });
  }
  directory = undefined;
});

const setup = async () => {
  const rows = new Map();
  const collections = new Map();
  const matches = (row, filter) => Object.entries(filter).every(([key, value]) => {
    const actual = Object.entries(row).find(([name]) => name === key)?.[1];
    return value && typeof value === "object" && "$in" in value ? value.$in.includes(actual) :
      Array.isArray(actual) ? actual.includes(value) : actual === value;
  });
  const collection = (name) => {
    if (!rows.has(name)) rows.set(name, []);
    if (!collections.has(name)) {
      const remove = (filter) => { const previous = rows.get(name); rows.set(name, previous.filter((row) => !matches(row, filter))); return { deletedCount: previous.length - rows.get(name).length }; };
      collections.set(name, {
        createIndex: vi.fn(async () => {}),
        aggregate: vi.fn(() => ({ toArray: async () => [] })),
        find: vi.fn((filter = {}) => ({ toArray: async () => structuredClone(rows.get(name).filter((row) => matches(row, filter))) })),
        findOne: vi.fn(async (filter) => structuredClone(rows.get(name).find((row) => matches(row, filter)) ?? null)),
        deleteOne: vi.fn(async (filter) => remove(filter)), deleteMany: vi.fn(async (filter) => remove(filter)),
        updateMany: vi.fn(async (filter, change) => {
          for (const row of rows.get(name).filter((row) => matches(row, filter))) Object.assign(row, change.$set);
        }),
      });
    }
    return collections.get(name);
  };
  const database = { collection, command: async () => ({ ok: 1 }) };
  const session = { withTransaction: vi.fn(async (work) => {
    const before = structuredClone(rows);
    try { return await work(); }
    catch (error) { rows.clear(); for (const [name, data] of before) rows.set(name, data); throw error; }
  }), endSession: vi.fn() };
  fixture.database = database;
  fixture.client = { connect: async () => {}, db: () => database, startSession: () => session, close: vi.fn() };
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-deletion-"));
  const storage = await createMongoStorage({ mongoUri: "mongodb://127.0.0.1:27017/smart_nutrition_qa_unit", mongoDatabaseName: "smart_nutrition_qa_unit",
    backupDir: directory, communityV2Enabled: false });
  rows.set("users", [{ id: "a", email: "a@example.test" }, { id: "b", email: "b@example.test" }]);
  for (const name of ["sessions", "states", "profiles", "meals", "assistant_memory", "companion_progress", "companion_reward_receipts", "assistant_messages", "aiRequests", "password_reset_tokens", "registration_verification_tokens", "community_profiles", "community_archives", "community_reports"]) {
    rows.set(name, [{ userId: "a", reporterId: "a" }, { userId: "b", reporterId: "b" }]);
  }
  rows.set("catalog_products", [{ id: "product-a", ownerUserId: "a" }, { id: "product-b", ownerUserId: "b" }]);
  rows.set("catalog_product_versions", [{ productId: "product-a" }, { productId: "product-b" }]);
  rows.set("community_pairs", [{ members: ["a", "b"], closed: false }]);
  rows.set("community_messages", [{ senderId: "a", text: "A private text" }, { senderId: "b", text: "B retained text" }]);
  return { storage, rows, collections, session };
};

describe("Mongo account deletion transaction (driver double, not native integration)", () => {
  it("closes the database connection when canonical initialization fails", async () => {
    const { storage, collections } = await setup();
    await storage.close(); fixture.client.close.mockClear();
    collections.get("assistant_memory").createIndex.mockRejectedValueOnce(new Error("Initialization unavailable"));
    await expect(createMongoStorage({ mongoUri: "mongodb://127.0.0.1:27017/smart_nutrition_qa_unit", mongoDatabaseName: "smart_nutrition_qa_unit",
      backupDir: directory, communityV2Enabled: false })).rejects.toThrow("Initialization unavailable");
    expect(fixture.client.close).toHaveBeenCalledOnce();
  });
  it("deletes all owned data, memory and product history in the same majority session with the feature off", async () => {
    const { storage, rows, collections, session } = await setup();
    await storage.deleteUser("a");
    expect(rows.get("users").map((row) => row.id)).toEqual(["b"]);
    expect(rows.get("assistant_memory").map((row) => row.userId)).toEqual(["b"]);
    expect(rows.get("companion_progress").map((row) => row.userId)).toEqual(["b"]);
    expect(rows.get("companion_reward_receipts").map((row) => row.userId)).toEqual(["b"]);
    expect(rows.get("catalog_product_versions")).toEqual([{ productId: "product-b" }]);
    expect(rows.get("community_pairs")[0].closed).toBe(true);
    expect(rows.get("community_messages")).toEqual([{ senderId: "a", text: "", deleted: true }, { senderId: "b", text: "B retained text" }]);
    for (const methods of collections.values()) for (const method of [methods.deleteOne, methods.deleteMany, methods.updateMany]) {
      for (const call of method.mock.calls) expect(call.at(-1)).toEqual({ session });
    }
    expect(session.withTransaction).toHaveBeenCalledWith(expect.any(Function), { writeConcern: { w: "majority" } });
    expect(session.endSession).toHaveBeenCalledOnce();
    await storage.close();
  });

  it("rolls the user, sessions and memory back when any later cleanup fails", async () => {
    const { storage, rows, collections, session } = await setup();
    collections.get("meals").deleteOne.mockRejectedValue(new Error("Cleanup unavailable"));
    const before = structuredClone(rows);
    await expect(storage.deleteUser("a")).rejects.toThrow("Cleanup unavailable");
    expect(rows).toEqual(before);
    expect(session.endSession).toHaveBeenCalledOnce();
    await storage.close();
  });
});
