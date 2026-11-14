import { describe, expect, it, vi } from "vitest";
import { createMongoSupportRepository } from "./supportMongo.mjs";
import { createPostgresSupportRepository } from "./supportPostgres.mjs";
import { POSTGRES_SCHEMA_MIGRATIONS } from "./postgres.mjs";
import { readFileSync } from "node:fs";

const ticketRow = { id: "ticket-a", user_id: "user-a", user_email: "a@example.test", user_name: "QA User", language: "uk",
  category: "bug", subject: "Synthetic issue", status: "new", source_path: "/meals", client_context_json: null,
  created_at: "2026-11-14T10:00:00.000Z", updated_at: "2026-11-14T10:00:00.000Z", last_user_message_at: "2026-11-14T10:00:00.000Z",
  last_support_message_at: null, message_sequence: 1, last_user_message_sequence: 1, last_support_message_sequence: 0,
  last_user_read_sequence: 1, last_support_read_sequence: 0, client_request_id: null };
const mongoFixture = async () => {
  const collections = new Map();
  const database = { collection: (name) => {
    if (!collections.has(name)) collections.set(name, { createIndex: vi.fn(), findOne: vi.fn(async () => null),
      updateOne: vi.fn(async () => ({ matchedCount: 1 })), replaceOne: vi.fn(async () => ({ matchedCount: 1 })), insertOne: vi.fn(),
      deleteMany: vi.fn(), updateMany: vi.fn(), find: vi.fn(() => ({ toArray: async () => [] })) });
    return collections.get(name);
  } };
  const session = { withTransaction: vi.fn(async (work) => work()), endSession: vi.fn() };
  const client = { startSession: () => session };
  database.collection("users").findOne.mockResolvedValue({ id: "admin", appRole: "ADMIN", emailVerified: true });
  const repository = await createMongoSupportRepository({ client, database });
  return { repository, database, session };
};
const pgFixture = (failAudit = false) => {
  const connection = { query: vi.fn(async (sql) => {
    if (sql.includes("INSERT INTO audit_logs") && failAudit) throw new Error("QA audit unavailable");
    if (sql.includes("FROM users")) return { rows: [{ id: "admin", role: "ADMIN", email_verified: true }] };
    if (sql.includes("FROM support_tickets")) return { rows: [ticketRow] };
    return { rows: [] };
  }), release: vi.fn() };
  const repository = createPostgresSupportRepository({ connect: async () => connection, query: connection.query });
  return { repository, connection };
};

describe("Support Mongo/PostgreSQL driver contracts (not native DB acceptance)", () => {
  it("creates required Mongo indexes including bounded ordering and retry uniqueness", async () => {
    const { database } = await mongoFixture();
    expect(database.collection("support_tickets").createIndex).toHaveBeenCalledWith({ id: 1 }, { unique: true });
    expect(database.collection("support_tickets").createIndex).toHaveBeenCalledWith({ userId: 1, updatedAt: -1, id: -1 }, {});
    expect(database.collection("support_tickets").createIndex).toHaveBeenCalledWith({ status: 1, updatedAt: -1, id: -1 }, {});
    expect(database.collection("support_tickets").createIndex).toHaveBeenCalledWith({ category: 1, updatedAt: -1, id: -1 }, {});
    expect(database.collection("support_messages").createIndex).toHaveBeenCalledWith({ ticketId: 1, createdAt: 1 }, {});
    expect(database.collection("support_messages").createIndex).toHaveBeenCalledWith({ ticketId: 1, sequence: 1 }, { unique: true });
    expect(database.collection("support_tickets").createIndex).toHaveBeenCalledWith({ userId: 1, clientRequestId: 1 },
      { unique: true, partialFilterExpression: { clientRequestId: { $type: "string" } } });
  });
  it("puts Mongo actor lock, ticket, reply and audit into one snapshot/majority transaction", async () => {
    const { repository, database, session } = await mongoFixture();
    database.collection("support_tickets").findOne.mockResolvedValue({ id: "ticket-a" });
    const ticket = { id: "ticket-a", status: "in_progress" }, message = { id: "reply-a", text: "Synthetic answer" };
    const audit = { id: "audit-a", action: "support.ticket_replied", details: { ticketId: ticket.id, previousStatus: "new", nextStatus: ticket.status } };
    const result = await repository.mutate(ticket.id, "admin", null, ({ actor }) => {
      expect(actor.role).toBe("ADMIN"); return { ticket, message, audit, result: { confirmed: true } };
    });
    expect(result).toEqual({ confirmed: true });
    expect(database.collection("users").updateOne).toHaveBeenCalledWith({ id: "admin" }, { $inc: { supportRevision: 1 } }, { session });
    expect(database.collection("support_tickets").replaceOne).toHaveBeenCalledWith({ id: ticket.id }, ticket, { session });
    expect(database.collection("support_messages").insertOne).toHaveBeenCalledWith(message, { session });
    expect(database.collection("audit_logs").insertOne).toHaveBeenCalledWith(audit, { session });
    expect(session.withTransaction).toHaveBeenCalledWith(expect.any(Function), { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    expect(session.endSession).toHaveBeenCalledOnce();
  });
  it("does not fall back to transactionless Mongo writes", async () => {
    const { repository, database, session } = await mongoFixture();
    session.withTransaction.mockRejectedValue(new Error("Transactions unavailable"));
    await expect(repository.create("a", null, () => ({ insert: true, ticket: {} }))).rejects.toThrow("Transactions unavailable");
    expect(database.collection("support_tickets").insertOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });
  it("erases owned Mongo tickets/messages and anonymizes deleted support authors with the deletion session", async () => {
    const { repository, database, session } = await mongoFixture();
    database.collection("support_tickets").find.mockReturnValue({ toArray: async () => [{ id: "ticket-a" }] });
    await repository.eraseUserData("user-a", session);
    expect(database.collection("support_messages").deleteMany).toHaveBeenCalledWith({ ticketId: { $in: ["ticket-a"] } }, { session });
    expect(database.collection("support_tickets").deleteMany).toHaveBeenCalledWith({ userId: "user-a" }, { session });
    expect(database.collection("support_messages").updateMany).toHaveBeenCalledWith({ authorUserId: "user-a" },
      { $set: { authorUserId: "deleted-user" }, $unset: { clientRequestId: "" } }, { session });
    const storageSource = readFileSync(new URL("./mongo.mjs", import.meta.url), "utf8");
    expect(storageSource).toContain("await support.eraseUserData(userId, session)");
  });
  it("uses locked PG rows and parameterized writes; audit failure rolls everything back", async () => {
    const { repository, connection } = pgFixture(true);
    await expect(repository.mutate("ticket-a", "admin", null, ({ actor, ticket }) => {
      expect(actor.role).toBe("ADMIN");
      return { ticket: { ...ticket, status: "in_progress" }, message: { id: "reply", ticketId: ticket.id, authorType: "support", authorUserId: actor.id,
        text: "Synthetic support answer", createdAt: ticket.createdAt, sequence: 2, clientRequestId: null },
      audit: { id: "audit-a", actorUserId: actor.id, actorRole: actor.role, action: "support.ticket_replied", targetId: ticket.id,
        details: { ticketId: ticket.id, previousStatus: "new", nextStatus: "in_progress" }, createdAt: ticket.createdAt }, result: {} };
    })).rejects.toThrow("QA audit unavailable");
    const locks = connection.query.mock.calls.filter(([sql]) => sql.includes("FROM users") || sql.includes("FROM support_tickets"));
    expect(locks.every(([sql]) => sql.endsWith("FOR UPDATE"))).toBe(true);
    expect(connection.query).toHaveBeenCalledWith("ROLLBACK");
    expect(connection.query).not.toHaveBeenCalledWith("COMMIT");
    expect(connection.release).toHaveBeenCalledOnce();
  });
  it("never interpolates search text or cursor fields into PG SQL", async () => {
    const { repository, connection } = pgFixture();
    const search = "' OR 1=1 -- %_";
    await repository.list({ userId: "user-a", search, cursor: { updatedAt: "2026-11-14T00:00:00.000Z", id: "cursor-a" }, limit: 21 });
    const [sql, values] = connection.query.mock.calls[0];
    expect(sql).not.toContain(search); expect(sql).toContain("user_id=$1"); expect(sql).toContain("LIMIT $");
    expect(values[0]).toBe("user-a"); expect(values.at(-1)).toBe(21);
    expect(values.some((value) => typeof value === "string" && value.includes("!%!_"))).toBe(true);
  });
  it("adds a new frozen SQL migration with separate messages and user deletion cascades", () => {
    const migration = POSTGRES_SCHEMA_MIGRATIONS.find((item) => item.id === "202611140001");
    expect(migration.sql).toContain("CREATE TABLE IF NOT EXISTS support_tickets");
    expect(migration.sql).toContain("CREATE TABLE IF NOT EXISTS support_messages");
    expect(migration.sql).toContain("REFERENCES users(id) ON DELETE CASCADE");
    expect(migration.sql).toContain("REFERENCES support_tickets(id) ON DELETE CASCADE");
    expect(migration.sql).toContain("UNIQUE(ticket_id, sequence)");
    expect(migration.sql).toContain("support_author_deleted_v1");
    expect(migration.sql).toContain("author_user_id = 'deleted-user', client_request_id = NULL");
  });
  it("exports PG support tickets/messages in a repeatable read snapshot", async () => {
    const { repository, connection } = pgFixture();
    await repository.exportForUser("user-a");
    expect(connection.query.mock.calls[0][0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(connection.query.mock.calls.at(-1)[0]).toBe("COMMIT");
    expect(connection.release).toHaveBeenCalledOnce();
  });
});
