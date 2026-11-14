import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createSupportService } from "./supportService.mjs";

const person = (id, role = "USER") => ({ id, name: `QA ${id}`, email: `${id}@example.test`, role,
  age: 30, height: 175, weight: 70, gender: "male", activity: "moderate", goal: "maintain",
  emailVerified: true, passwordHash: "unused-qa-hash", passwordSalt: "unused-qa-salt", passwordVersion: "pbkdf2-sha256", createdAt: new Date().toISOString() });
const a = person("support-a"), b = person("support-b"), admin = person("support-admin", "ADMIN");
const payload = { category: "bug", subject: "  Scanner unavailable  ", message: "  Nothing happens after scanning.  ", language: "uk" };
let directory, config, storage, service;
const makeService = () => createSupportService({ supportRepository: storage.support, logger: { warn: vi.fn() } });
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-support-qa-"));
  config = { dataDir: directory, sqlitePath: join(directory, "test.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config);
  for (const user of [a, b, admin]) storage.insertUser(user);
  service = makeService();
});
afterEach(async () => {
  storage?.close();
  if (!directory) return;
  const target = resolve(directory);
  if (!target.startsWith(join(resolve(tmpdir()), "smart-nutrition-support-qa-"))) throw new Error("Unexpected support QA cleanup target");
  await rm(target, { recursive: true, force: true });
});

describe("Support service and actual SQLite persistence", () => {
  it("creates a real ticket and separate first message using only authenticated identity", async () => {
    const result = await service.create(a, { ...payload, userId: b.id, userEmail: "spoof@example.test", userName: "Spoof",
      sourcePath: "/meals?token=private#scanner", clientContext: { userAgent: "Mozilla/5.0", platform: "Windows",
        screen: "390x844", cookie: "secret", token: "secret", password: "secret", localStorage: "secret" } });
    const stored = storage.support.ticket(result.ticket.id);
    expect(stored).toMatchObject({ userId: a.id, userEmail: a.email, userName: a.name,
      subject: "Scanner unavailable", sourcePath: "/meals", status: "new",
      clientContext: { userAgent: "Mozilla/5.0", platform: "Windows", screen: "390x844" } });
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toMatchObject({ text: "Nothing happens after scanning.", authorType: "user", sequence: 1 });
    expect(stored.messages).toBeUndefined();
    expect(storage.listAuditLogs()).toHaveLength(0);
  });
  it("rejects anonymous access and invalid fields without saving anything", async () => {
    await expect(service.create(null, payload)).rejects.toMatchObject({ status: 401 });
    for (const patch of [{ category: "invalid" }, { subject: " " }, { subject: "x".repeat(121) },
      { message: "short" }, { message: "x".repeat(4001) }, { language: "en" }]) {
      await expect(service.create(a, { ...payload, ...patch })).rejects.toMatchObject({ code: "SUPPORT_VALIDATION" });
    }
    expect((await service.list(a)).items).toEqual([]);
    for (const body of [null, [], "text"]) await expect(service.create(a, body)).rejects.toMatchObject({ code: "SUPPORT_VALIDATION" });
  });
  it("lists only own tickets and hides foreign details and replies", async () => {
    const { ticket } = await service.create(a, payload);
    await service.create(b, { ...payload, language: "pl" });
    expect((await service.list(a)).items.map((item) => item.id)).toEqual([ticket.id]);
    await expect(service.get(b, ticket.id)).rejects.toMatchObject({ code: "SUPPORT_NOT_FOUND", status: 404 });
    await expect(service.reply(b, ticket.id, { message: "Trying someone else's ticket" })).rejects.toMatchObject({ status: 404 });
    await expect(service.markRead(b, ticket.id, { sequence: 1 })).rejects.toMatchObject({ status: 404 });
    expect((await service.get(a, ticket.id)).messages).toHaveLength(1);
  });
  it.each(["USER", "VERIFIED_USER", "HELPER", "MODERATOR", "NUTRITIONIST"])("denies admin support actions for %s", async (role) => {
    const actor = { ...a, role };
    await expect(service.list(actor, {}, true)).rejects.toMatchObject({ status: 403 });
    await expect(service.get(actor, "missing", {}, true)).rejects.toMatchObject({ status: 403 });
    await expect(service.reply(actor, "missing", { message: "Not an admin reply" }, true)).rejects.toMatchObject({ status: 403 });
    await expect(service.updateStatus(actor, "missing", { status: "closed" })).rejects.toMatchObject({ status: 403 });
  });
  it("delivers replies, maintains durable unread cursors and records metadata-only audits", async () => {
    const { ticket } = await service.create(a, payload);
    expect((await service.list(admin, {}, true)).items[0].unread).toBe(true);
    await service.markRead(admin, ticket.id, { sequence: 1 }, true);
    expect((await service.list(admin, {}, true)).items[0].unread).toBe(false);
    const answer = await service.reply(admin, ticket.id, { message: "Please tell us your device model." }, true);
    expect(answer.ticket.status).toBe("in_progress");
    expect((await service.list(a)).items[0].unread).toBe(true);
    const thread = await service.get(a, ticket.id);
    expect(thread.messages.map((message) => message.authorType)).toEqual(["user", "support"]);
    await service.markRead(a, ticket.id, { sequence: 2 });
    await service.markRead(a, ticket.id, { sequence: 1 });
    expect((await service.list(a)).items[0].unread).toBe(false);
    await service.updateStatus(admin, ticket.id, { status: "waiting_for_user" });
    const reply = await service.reply(a, ticket.id, { message: "It is a synthetic QA phone model." });
    expect(reply.ticket.status).toBe("in_progress");
    expect((await service.list(admin, { search: a.email }, true)).items[0].unread).toBe(true);
    const audits = storage.listAuditLogs();
    expect(audits.map((entry) => entry.action).sort()).toEqual(["support.ticket_replied", "support.ticket_status_changed"]);
    for (const audit of audits) expect(Object.keys(audit.details).sort()).toEqual(["nextStatus", "previousStatus", "ticketId"]);
    expect(JSON.stringify(audits)).not.toContain("Please tell us");
  });
  it("checks fresh stored roles, not stale administrator objects", async () => {
    storage.updateUserRole({ userId: admin.id, role: "USER" });
    await expect(service.list(admin, {}, true)).rejects.toMatchObject({ status: 403 });
  });
  it("prevents writes to closed tickets, but permits administrative reopening", async () => {
    const { ticket } = await service.create(a, payload);
    await service.updateStatus(admin, ticket.id, { status: "closed" });
    await expect(service.reply(a, ticket.id, { message: "Cannot append this message" })).rejects.toMatchObject({ code: "SUPPORT_CLOSED" });
    await expect(service.reply(admin, ticket.id, { message: "Reopen before answering." }, true)).rejects.toMatchObject({ code: "SUPPORT_CLOSED" });
    await expect(service.updateStatus(admin, ticket.id, { status: "invalid" })).rejects.toMatchObject({ code: "SUPPORT_VALIDATION" });
    await service.updateStatus(admin, ticket.id, { status: "resolved" });
    expect((await service.reply(a, ticket.id, { message: "The issue is still happening." })).ticket.status).toBe("in_progress");
  });
  it("deduplicates safe retries and rejects reuse with different text", async () => {
    const first = await service.create(a, { ...payload, clientRequestId: "qa-create-123" });
    const second = await service.create(a, { ...payload, clientRequestId: "qa-create-123" });
    expect(second.ticket.id).toBe(first.ticket.id);
    await expect(service.create(a, { ...payload, subject: "Changed", clientRequestId: "qa-create-123" })).rejects.toMatchObject({ code: "SUPPORT_CONFLICT" });
    const body = { message: "A retry-safe support answer.", clientRequestId: "qa-message-123" };
    const one = await service.reply(admin, first.ticket.id, body, true);
    const two = await service.reply(admin, first.ticket.id, body, true);
    expect(two.message.id).toBe(one.message.id);
    expect((await service.get(a, first.ticket.id)).messages).toHaveLength(2);
    expect(storage.listAuditLogs()).toHaveLength(1);
  });
  it("rolls back the reply and status if its administrative audit cannot be saved", async () => {
    const { ticket } = await service.create(a, payload);
    const database = new DatabaseSync(config.sqlitePath);
    try { database.exec(`CREATE TRIGGER support_qa_audit_failure BEFORE INSERT ON audit_logs
      WHEN NEW.action = 'support.ticket_replied' BEGIN SELECT RAISE(ABORT, 'QA audit failure'); END`); }
    finally { database.close(); }
    await expect(service.reply(admin, ticket.id, { message: "This reply must not be saved." }, true)).rejects.toMatchObject({ code: "SUPPORT_UNAVAILABLE" });
    const result = await service.get(a, ticket.id);
    expect(result.ticket.status).toBe("new");
    expect(result.messages).toHaveLength(1);
  });
  it("persists across storage reopen, paginates threads and erases deleted user data", async () => {
    const { ticket } = await service.create(a, payload);
    for (let index = 0; index < 4; index++) await service.reply(a, ticket.id, { message: `Synthetic follow-up ${index}` });
    storage.close(); storage = await createSqliteStorage(config); service = makeService();
    const page = await service.get(a, ticket.id, { limit: 2 });
    expect(page.messages.map((message) => message.sequence)).toEqual([4, 5]);
    expect((await service.get(a, ticket.id, { limit: 2, beforeSequence: page.nextBeforeSequence })).messages.map((m) => m.sequence)).toEqual([2, 3]);
    expect(storage.support.exportForUser(a.id).messages).toHaveLength(5);
    storage.deleteUser(a.id);
    expect(storage.support.ticket(ticket.id)).toBeNull();
    expect(storage.support.messages(ticket.id, 100, 10)).toEqual([]);
    expect(storage.support.exportForUser(a.id)).toEqual({ tickets: [], messages: [] });
  });
  it("supports bounded ticket pagination and literal category/status/search filters", async () => {
    const first = await service.create(a, { ...payload, subject: "Literal %_ match" });
    await service.create(a, { ...payload, category: "suggestion", subject: "Different topic" });
    await service.create(a, { ...payload, category: "account", subject: "Account topic" });
    const page = await service.list(a, { limit: 2 });
    expect(page.items).toHaveLength(2); expect(page.nextCursor).toBeTruthy();
    const next = await service.list(a, { limit: 2, cursor: page.nextCursor });
    expect(new Set([...page.items, ...next.items].map((ticket) => ticket.id)).size).toBe(3);
    expect((await service.list(admin, { search: "%_" }, true)).items.map((ticket) => ticket.id)).toEqual([first.ticket.id]);
    expect((await service.list(admin, { category: "suggestion", status: "new" }, true)).items).toHaveLength(1);
    for (const query of [{ limit: 51 }, { status: "unknown" }, { category: "unknown" }, { cursor: "invalid" }]) {
      await expect(service.list(a, query)).rejects.toMatchObject({ code: "SUPPORT_VALIDATION" });
    }
  });
  it("does not clear a later unread answer with an older read watermark", async () => {
    const { ticket } = await service.create(a, payload);
    await service.reply(admin, ticket.id, { message: "First support response." }, true);
    await service.markRead(a, ticket.id, { sequence: 2 });
    await service.reply(admin, ticket.id, { message: "Second support response." }, true);
    await service.markRead(a, ticket.id, { sequence: 2 });
    expect((await service.list(a)).items[0].unread).toBe(true);
    await service.markRead(a, ticket.id, { sequence: 3 });
    expect((await service.list(a)).items[0].unread).toBe(false);
  });
  it("searches Ukrainian and Polish subject text without ASCII-only case folding", async () => {
    const ukrainian = await service.create(a, { ...payload, subject: "Не ВІДКРИВАЄТЬСЯ сканер" });
    const polish = await service.create(b, { ...payload, language: "pl", subject: "BŁĄD ŁĄCZENIA" });
    expect((await service.list(admin, { search: "відкривається" }, true)).items.map((ticket) => ticket.id)).toEqual([ukrainian.ticket.id]);
    expect((await service.list(admin, { search: "błąd łączenia" }, true)).items.map((ticket) => ticket.id)).toEqual([polish.ticket.id]);
  });
  it("anonymizes deleted support authors without retaining their account identifier", async () => {
    const { ticket } = await service.create(a, payload);
    await service.reply(admin, ticket.id, { message: "A retained service response." }, true);
    storage.deleteUser(admin.id);
    const messages = storage.support.messages(ticket.id, 100, 10);
    expect(messages.find((message) => message.authorType === "support").authorUserId).toBe("deleted-user");
    expect(messages).toHaveLength(2);
  });
  it("deletes two support authors with identical retry keys without a uniqueness conflict", async () => {
    const otherAdmin = person("support-admin-two", "ADMIN");
    storage.insertUser(otherAdmin);
    const { ticket } = await service.create(a, payload);
    const body = { message: "An independently confirmed reply.", clientRequestId: "same-request-key" };
    await service.reply(admin, ticket.id, body, true);
    await service.reply(otherAdmin, ticket.id, body, true);
    storage.deleteUser(admin.id);
    storage.deleteUser(otherAdmin.id);
    const replies = storage.support.messages(ticket.id, 100, 10).filter((message) => message.authorType === "support");
    expect(replies).toHaveLength(2);
    expect(replies.every((message) => message.authorUserId === "deleted-user" && message.clientRequestId === null)).toBe(true);
  });
  it("does not persist cookies, token-shaped diagnostics or stale account creations", async () => {
    await expect(service.create(a, { ...payload, expectedUserId: b.id })).rejects.toMatchObject({ code: "SUPPORT_CONFLICT" });
    const { ticket } = await service.create(a, { ...payload, sourcePath: "https://external.example/path?token=hidden",
      clientContext: { userAgent: "Bearer fake-private-token", platform: "eyJhbGc.eyJzdWI.signature", screen: "390x844", cookie: "hidden" } });
    expect(storage.support.ticket(ticket.id)).toMatchObject({ sourcePath: null,
      clientContext: { userAgent: null, platform: null, screen: "390x844" } });
  });
});
