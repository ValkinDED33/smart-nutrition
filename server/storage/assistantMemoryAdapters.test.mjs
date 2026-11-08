import { describe, expect, it, vi } from "vitest";
import { createPostgresAssistantMemoryStorage } from "./assistantMemoryPostgres.mjs";
import { createMongoAssistantMemoryStorage } from "./assistantMemoryMongo.mjs";
import { POSTGRES_SCHEMA_MIGRATIONS } from "./postgres.mjs";

describe("assistant memory adapter contracts (not native DB integration)", () => {
  it("locks the canonical PostgreSQL user before reading and writing a memory revision", async () => {
    const row = { user_id: "actor-a", revision: 3, data_json: JSON.stringify({ goals: ["existing"] }) };
    const client = { query: vi.fn(async (sql, params) => {
      if (sql.startsWith("SELECT id")) return { rows: [{ id: "actor-a" }] };
      if (sql.startsWith("SELECT *")) return { rows: [row] };
      if (sql.startsWith("INSERT")) return { rows: [{ ...row, revision: 4, data_json: params[1] }] };
      return { rows: [] };
    }), release: vi.fn() };
    const repository = createPostgresAssistantMemoryStorage({ connect: async () => client });
    const result = await repository.mutate("actor-a", (previous) => ({ ...previous, goals: [...previous.goals, "new"] }));
    expect(result).toMatchObject({ userId: "actor-a", revision: 4, goals: ["existing", "new"] });
    const sql = client.query.mock.calls.map(([value]) => value);
    expect(sql[0]).toBe("BEGIN");
    expect(sql[1]).toContain("FOR UPDATE");
    expect(sql.at(-1)).toBe("COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
  });
  it("rolls back a rejected PostgreSQL mutation and releases its client", async () => {
    const client = { query: vi.fn(async (sql) => ({ rows: sql.startsWith("SELECT id") ? [{ id: "a" }] : [] })), release: vi.fn() };
    const repository = createPostgresAssistantMemoryStorage({ connect: async () => client });
    await expect(repository.mutate("a", () => { throw new Error("conflict"); })).rejects.toThrow("conflict");
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
    expect(client.query.mock.calls.some(([sql]) => sql.startsWith("INSERT"))).toBe(false);
    expect(client.release).toHaveBeenCalledOnce();
  });
  it("uses a majority Mongo transaction and the same canonical-user lock/session", async () => {
    const session = { withTransaction: vi.fn(async (work) => work()), endSession: vi.fn() };
    const memories = { createIndex: vi.fn(), findOne: vi.fn(async () => ({ userId: "a", revision: 2, data: { habits: ["old"] } })), updateOne: vi.fn(), deleteOne: vi.fn() };
    const users = { updateOne: vi.fn(async () => ({ matchedCount: 1 })) };
    const database = { collection: (name) => name === "users" ? users : memories };
    const repository = await createMongoAssistantMemoryStorage({ client: { startSession: () => session }, database });
    expect(await repository.mutate("a", (previous) => ({ ...previous, habits: [...previous.habits, "new"] }))).toMatchObject({ revision: 3, habits: ["old", "new"] });
    expect(memories.createIndex).toHaveBeenCalledWith({ userId: 1 }, { unique: true });
    expect(users.updateOne).toHaveBeenCalledWith({ id: "a" }, { $inc: { assistantMemoryRevision: 1 } }, { session });
    expect(memories.updateOne.mock.calls[0][2]).toMatchObject({ session, upsert: true });
    expect(session.withTransaction.mock.calls[0][1]).toEqual({ writeConcern: { w: "majority" } });
    expect(session.endSession).toHaveBeenCalledOnce();
  });
  it("does not write an orphan Mongo memory after canonical account deletion", async () => {
    const session = { withTransaction: async (work) => work(), endSession: vi.fn() };
    const memories = { createIndex: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() };
    const repository = await createMongoAssistantMemoryStorage({ client: { startSession: () => session }, database: { collection: (name) => name === "users" ? { updateOne: async () => ({ matchedCount: 0 }) } : memories } });
    expect(await repository.mutate("deleted", () => ({ goals: ["orphan"] }))).toBeNull();
    expect(memories.findOne).not.toHaveBeenCalled();
    expect(memories.updateOne).not.toHaveBeenCalled();
  });
  it("fails closed when Mongo transactions cannot execute, without a file fallback", async () => {
    const session = { withTransaction: vi.fn(async () => { throw new Error("transactions unavailable"); }), endSession: vi.fn() };
    const collection = { createIndex: vi.fn(), updateOne: vi.fn() };
    const repository = await createMongoAssistantMemoryStorage({ client: { startSession: () => session }, database: { collection: () => collection } });
    await expect(repository.mutate("a", () => ({ goals: ["x"] }))).rejects.toThrow("transactions unavailable");
    expect(collection.updateOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });
  it("registers the memory schema with a deletion cascade in the existing migration ledger", () => {
    const migration = POSTGRES_SCHEMA_MIGRATIONS.find((item) => item.id === "202611050001");
    expect(migration.sql).toContain("assistant_memory");
    expect(migration.sql).toContain("REFERENCES users(id) ON DELETE CASCADE");
  });
});
