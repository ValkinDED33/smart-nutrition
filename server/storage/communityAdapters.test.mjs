import { describe, expect, it, vi } from "vitest";
import { createMongoCommunityRepository } from "./communityMongo.mjs";
import { createPostgresCommunityRepository } from "./communityPostgres.mjs";
import { POSTGRES_SCHEMA_MIGRATIONS } from "./postgres.mjs";

const createMongoFixture = () => {
  const collections = new Map();
  const database = { collection: (name) => {
    if (!collections.has(name)) collections.set(name, {
      createIndex: vi.fn(async () => {}),
      aggregate: vi.fn(() => ({ toArray: async () => [] })),
      findOne: vi.fn(async () => null),
      updateOne: vi.fn(async () => ({ acknowledged: true, matchedCount: 1 })),
      insertOne: vi.fn(async () => ({ acknowledged: true })),
      deleteOne: vi.fn(async () => ({ deletedCount: 1 })),
      deleteMany: vi.fn(async () => ({ deletedCount: 1 })),
      updateMany: vi.fn(async () => ({ modifiedCount: 1 })),
    });
    return collections.get(name);
  } };
  database.collection("users").findOne.mockImplementation(async ({ id }) => ({ id, emailVerified: true }));
  const session = { withTransaction: vi.fn(async (work) => work()), endSession: vi.fn(async () => {}) };
  const client = { startSession: () => session };
  return { database, session, client };
};

describe("community adapter contracts (not live Mongo/PG integration)", () => {
  it("writes a Mongo moderation decision and privacy-safe audit in the same majority transaction", async () => {
    const fixture = createMongoFixture();
    const repository = await createMongoCommunityRepository({ ...fixture, archiveLegacy: false });
    const report = { id: "report-1", targetUserId: "a", status: "reviewed" };
    const audit = { id: "audit-1", action: "community.report_reviewed" };
    fixture.database.collection("community_reports").findOne.mockResolvedValue(report);
    await repository.moderateReport(report.id, "moderator", () => ({ report, audit, result: { status: report.status } }));
    expect(fixture.database.collection("community_reports").updateOne).toHaveBeenCalledWith({ id: report.id }, { $inc: { moderationRevision: 1 } }, { session: fixture.session });
    expect(fixture.database.collection("community_reports").updateOne).toHaveBeenCalledWith({ id: report.id }, { $set: report }, { session: fixture.session });
    expect(fixture.database.collection("audit_logs").insertOne).toHaveBeenCalledWith(audit, { session: fixture.session });
    expect(fixture.database.collection("states").aggregate).not.toHaveBeenCalled();
    expect(fixture.session.withTransaction).toHaveBeenCalledWith(expect.any(Function), { writeConcern: { w: "majority" } });
  });

  it("locks the canonical PG moderator and report and rolls back if the audit write fails", async () => {
    const client = { query: vi.fn(async (sql) => {
      if (sql.includes("INSERT INTO audit_logs")) throw new Error("Audit unavailable");
      if (sql.includes("FROM users")) return { rows: [{ id: "moderator", role: "MODERATOR", email_verified: true }] };
      if (sql.includes("FROM community_reports")) return { rows: [{ data_json: { id: "report-1", status: "open", targetUserId: "a" } }] };
      return { rows: [] };
    }), release: vi.fn() };
    const repository = await createPostgresCommunityRepository({ connect: async () => client, query: client.query }, { archiveLegacy: false });
    await expect(repository.moderateReport("report-1", "moderator", ({ actor, report }) => {
      expect(actor.role).toBe("MODERATOR");
      return { report: { ...report, status: "reviewed" }, audit: { id: "audit-1" }, result: {} };
    })).rejects.toThrow("Audit unavailable");
    const locks = client.query.mock.calls.filter(([sql]) => /FROM users|FROM community_reports/.test(sql));
    expect(locks.every(([sql]) => sql.endsWith("FOR UPDATE"))).toBe(true);
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
    expect(client.query).not.toHaveBeenCalledWith("COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
  });
  it("uses one Mongo session for user serialization, the pair and message, with no null-token unique index", async () => {
    const fixture = createMongoFixture();
    const repository = await createMongoCommunityRepository(fixture);
    const pair = { id: "pair", members: ["a", "b"], requestId: null };
    const message = { id: "message" };
    const result = await repository.changePair({ actorId: "b", peerId: "a", pairId: pair.id }, () => ({ pair, message, result: { saved: true } }));
    expect(result).toEqual({ saved: true });
    expect(fixture.database.collection("users").updateOne.mock.calls.map(([filter]) => filter.id)).toEqual(["a", "b"]);
    expect(fixture.database.collection("community_pairs").updateOne).toHaveBeenCalledWith(
      { id: pair.id }, { $set: pair }, { upsert: true, session: fixture.session });
    expect(fixture.database.collection("community_messages").insertOne).toHaveBeenCalledWith(message, { session: fixture.session });
    expect(fixture.database.collection("community_pairs").createIndex).toHaveBeenCalledWith(
      { requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $type: "string" } } });
    expect(fixture.database.collection("states").aggregate.mock.calls[0][0].at(-1).$merge.whenMatched).toBe("keepExisting");
    expect(fixture.session.withTransaction).toHaveBeenCalledWith(expect.any(Function), { writeConcern: { w: "majority" } });
    expect(fixture.session.endSession).toHaveBeenCalledOnce();
  });

  it("does not fall back to unlocked Mongo writes when transactions are unavailable", async () => {
    const fixture = createMongoFixture();
    const repository = await createMongoCommunityRepository(fixture);
    fixture.session.withTransaction.mockRejectedValue(new Error("Transactions unavailable"));
    await expect(repository.changePair({ actorId: "a", peerId: "b", pairId: "pair" }, () => ({ pair: {} }))).rejects.toThrow("Transactions unavailable");
    expect(fixture.database.collection("community_pairs").updateOne).not.toHaveBeenCalled();
    expect(fixture.session.endSession).toHaveBeenCalledOnce();
  });

  it("deletes the canonical Mongo user and redacts messages in the same transaction", async () => {
    const fixture = createMongoFixture();
    const repository = await createMongoCommunityRepository(fixture);
    const removeUser = vi.fn(async () => {});
    await repository.eraseUserData("a", removeUser);
    expect(removeUser).toHaveBeenCalledWith(fixture.session);
    expect(fixture.database.collection("community_messages").updateMany).toHaveBeenCalledWith(
      { senderId: "a" }, { $set: { text: "", deleted: true } }, { session: fixture.session });
    expect(fixture.database.collection("community_archives").deleteOne).toHaveBeenCalledWith({ userId: "a" }, { session: fixture.session });
  });

  it("locks PG users in stable order and rolls back a failed mutation before releasing the client", async () => {
    const client = { query: vi.fn(async (sql, params = []) => ({ rows: sql.includes("FROM users")
      ? [{ id: params[0], banned_at: null, email_verified: true }] : [] })), release: vi.fn() };
    const pool = { connect: async () => client, query: client.query };
    const repository = await createPostgresCommunityRepository(pool);
    client.query.mockClear(); client.release.mockClear();
    await expect(repository.changePair({ actorId: "b", peerId: "a", pairId: "pair" }, () => { throw new Error("Rejected operation"); }))
      .rejects.toThrow("Rejected operation");
    const locks = client.query.mock.calls.filter(([sql]) => sql.includes("FROM users"));
    expect(locks.map(([, params]) => params[0])).toEqual(["a", "b"]);
    expect(locks.every(([sql]) => sql.endsWith("FOR UPDATE"))).toBe(true);
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
    expect(client.query).not.toHaveBeenCalledWith("COMMIT");
    expect(client.release).toHaveBeenCalledOnce();
    expect(repository.savePair).toBeUndefined();
    expect(repository.insertMessage).toBeUndefined();
  });

  it("tracks PG schema, unique idempotency constraints and sender redaction in its existing migration registry", () => {
    const migration = POSTGRES_SCHEMA_MIGRATIONS.find((entry) => entry.id === "202610310001");
    expect(migration.sql).toContain("UNIQUE(pair_id, sender_id, client_id)");
    expect(migration.sql).toContain("AFTER DELETE ON users");
    expect(migration.sql).toContain("SET body = '', deleted = 1 WHERE sender_id = OLD.id");
    expect(migration.sql).toContain("community_archives");
  });
});
