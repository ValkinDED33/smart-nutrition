import { describe, expect, it, vi } from "vitest";
import { normalizeCompanionState } from "../lib/domain.mjs";
import { createPostgresCompanionProgress } from "./companionProgressPostgres.mjs";
import { createMongoCompanionProgress } from "./companionProgressMongo.mjs";
import { POSTGRES_SCHEMA_MIGRATIONS } from "./postgres.mjs";

const state = normalizeCompanionState({ coins: 100 });
const source = { user: { id: "A" }, snapshot: { water: { consumedMl: 250, lastLoggedOn: new Date().toISOString().slice(0, 10) } } };

describe("companion adapter driver contracts (not native acceptance)", () => {
  const postgres = (failReceipts = false) => {
    const connection = { query: vi.fn(async (sql) => {
      if (sql.includes("FOR UPDATE")) return { rows: [{ id: "A" }] };
      if (sql.startsWith("SELECT * FROM companion_progress")) return { rows: [{ state_json: JSON.stringify(state), revision: 1 }] };
      if (failReceipts && sql.startsWith("INSERT INTO companion_reward_receipts")) throw new Error("receipt unavailable");
      return { rows: [] };
    }), release: vi.fn() };
    const readSource = vi.fn(async () => source);
    const onChanged = vi.fn();
    const progress = createPostgresCompanionProgress({ connect: async () => connection }, { readSource, onChanged });
    return { progress, connection, readSource, onChanged };
  };

  it("pins PostgreSQL source, balance, unique receipts and metadata to one locked transaction", async () => {
    const { progress, connection, readSource, onChanged } = postgres();
    expect(await progress.reconcile("A")).toMatchObject({ state: { coins: 101 }, awardedEvents: ["water_logged"] });
    expect(readSource).toHaveBeenCalledWith(connection, "A", { id: "A" });
    const sql = connection.query.mock.calls.map(([query]) => query);
    expect(sql[0]).toBe("BEGIN");
    expect(sql[1]).toContain("FOR UPDATE");
    expect(sql.at(-1)).toBe("COMMIT");
    const receipt = connection.query.mock.calls.find(([query]) => query.startsWith("INSERT INTO companion_reward_receipts"));
    expect(receipt[0]).toContain("ON CONFLICT(user_id,event_key) DO NOTHING");
    expect(receipt[1]).toHaveLength(18);
    expect(onChanged).toHaveBeenCalledWith(connection, "A", expect.any(String));
    expect(connection.release).toHaveBeenCalledOnce();
  });

  it("rolls back rejected PostgreSQL receipts and never reports a granted reward", async () => {
    const { progress, connection, onChanged } = postgres(true);
    await expect(progress.reconcile("A")).rejects.toThrow("receipt unavailable");
    expect(connection.query).toHaveBeenCalledWith("ROLLBACK");
    expect(connection.query).not.toHaveBeenCalledWith("COMMIT");
    expect(onChanged).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledWith(expect.any(Error));
  });

  const mongo = async ({ missing = false, unsupported = false, failReceipts = false } = {}) => {
    const session = { withTransaction: vi.fn(async (work) => {
      if (unsupported) throw new Error("transactions unavailable");
      return work();
    }), endSession: vi.fn() };
    const users = { updateOne: vi.fn(async () => ({ matchedCount: missing ? 0 : 1 })) };
    const records = { createIndex: vi.fn(), findOne: vi.fn(async () => ({ state, revision: 1 })), updateOne: vi.fn() };
    const receipts = { createIndex: vi.fn(), find: vi.fn(() => ({ toArray: async () => [] })), bulkWrite: vi.fn(async () => {
      if (failReceipts) throw new Error("receipt unavailable");
    }) };
    const readSource = vi.fn(async () => source), onChanged = vi.fn();
    const database = { collection: (name) => name === "users" ? users : name === "companion_progress" ? records : receipts };
    const progress = await createMongoCompanionProgress({ client: { startSession: () => session }, database, readSource, onChanged });
    return { progress, session, users, records, receipts, readSource, onChanged };
  };

  it("uses a unique ledger and canonical-user lock in a Mongo snapshot/majority transaction", async () => {
    const { progress, session, users, records, receipts, readSource, onChanged } = await mongo();
    expect(await progress.reconcile("A")).toMatchObject({ state: { coins: 101 }, revision: 2 });
    expect(session.withTransaction.mock.calls[0][1]).toEqual({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    expect(users.updateOne).toHaveBeenCalledWith({ id: "A" }, { $inc: { companionProgressVersion: 1 } }, { session });
    expect(readSource).toHaveBeenCalledWith("A", session);
    expect(records.updateOne.mock.calls[0][2]).toEqual({ upsert: true, session });
    expect(receipts.createIndex).toHaveBeenCalledWith({ userId: 1, eventKey: 1 }, { unique: true });
    expect(receipts.bulkWrite.mock.calls[0][1]).toEqual({ session, ordered: true });
    expect(receipts.bulkWrite.mock.calls[0][0]).toHaveLength(3);
    expect(onChanged).toHaveBeenCalledWith("A", expect.any(String), session);
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it("does not create Mongo orphan rewards after deletion", async () => {
    const { progress, readSource, records, session } = await mongo({ missing: true });
    expect(await progress.reconcile("A")).toBeNull();
    expect(readSource).not.toHaveBeenCalled();
    expect(records.updateOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  it.each([{ unsupported: true }, { failReceipts: true }])("fails closed without a transactionless Mongo fallback: %j", async (options) => {
    const { progress, onChanged, session } = await mongo(options);
    await expect(progress.reconcile("A")).rejects.toThrow();
    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(session.endSession).toHaveBeenCalledOnce();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("adds a new frozen PostgreSQL migration with unique receipts and deletion cascades", () => {
    const sql = POSTGRES_SCHEMA_MIGRATIONS.find((migration) => migration.id === "202611080001").sql;
    expect(sql).toContain("PRIMARY KEY (user_id, event_key)");
    expect(sql).toContain("REFERENCES companion_progress(user_id) ON DELETE CASCADE");
    expect(sql).toContain("REFERENCES users(id) ON DELETE CASCADE");
  });

  it("exports the PostgreSQL balance and ledger from one repeatable-read snapshot", async () => {
    const { progress, connection } = postgres();
    await progress.exportForUser("A");
    expect(connection.query.mock.calls[0][0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(connection.query.mock.calls.at(-1)[0]).toBe("COMMIT");
    expect(connection.release).toHaveBeenCalledOnce();
  });

  it("migrates private receipts and appearance once and refuses overwriting active target progress", async () => {
    let record = null;
    const receipts = [];
    const connection = { query: vi.fn(async (sql, params) => {
      if (sql.includes("FOR UPDATE")) return { rows: [{ id: "A" }] };
      if (sql.startsWith("SELECT *")) return { rows: record ? [record] : [] };
      if (sql.startsWith("SELECT event_key")) return { rows: receipts };
      if (sql.startsWith("INSERT INTO companion_progress")) record = { state_json: params[1], appearance_kind: params[2], imported_at: params[3], revision: params[4] };
      if (sql.startsWith("INSERT INTO companion_reward_receipts")) {
        for (let index = 0; index < params.length; index += 6) receipts.push({ event_key: params[index + 1], event_type: params[index + 2], source_id: params[index + 3], recorded_at: params[index + 4], granted: params[index + 5] });
      }
      return { rows: [] };
    }), release: vi.fn() };
    const progress = createPostgresCompanionProgress({ connect: async () => connection }, { readSource: vi.fn() });
    const bundle = { progress: { state, revision: 4, appearanceKind: "robot", importedAt: "2026-11-08T10:00:00.000Z" },
      receipts: [{ event_key: "meal_added:2026-11-08", event_type: "meal_added", source_id: "2026-11-08", recorded_at: "2026-11-08T10:00:00.000Z", granted: 1 }] };
    expect(await progress.importForUser("A", bundle)).toEqual({ imported: true });
    expect(await progress.importForUser("A", bundle)).toEqual({ imported: false });
    expect(receipts).toEqual(bundle.receipts);
    await expect(progress.importForUser("A", { ...bundle, progress: { ...bundle.progress, state: { ...state, coins: 9999 } } })).rejects.toMatchObject({ code: "COMPANION_MIGRATION_CONFLICT" });
    expect(connection.query.mock.calls.at(-1)[0]).toBe("ROLLBACK");
    expect(JSON.parse(record.state_json).coins).toBe(100);
  });

  it("exports Mongo progress and source receipts in the same snapshot session", async () => {
    const { progress, session, records, receipts } = await mongo();
    await progress.exportForUser("A");
    expect(records.findOne).toHaveBeenCalledWith({ userId: "A" }, { session });
    expect(receipts.find.mock.calls[0][1]).toMatchObject({ session, projection: { eventKey: 1 } });
    expect(session.withTransaction.mock.calls[0][1].readConcern).toEqual({ level: "snapshot" });
  });
});
