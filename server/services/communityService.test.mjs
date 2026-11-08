import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createAuthRepository } from "../repositories/authRepository.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createStateService } from "./stateService.mjs";
import { createAuthService } from "./authService.mjs";
import { createCommunityController } from "../routes/community.routes.mjs";
import { createApiRouter } from "../routes/index.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";
import { isUnsafeCrossSiteMutation, sendError } from "../lib/http.mjs";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createCommunityService } from "./communityService.mjs";
import { createPlatformService } from "./platformService.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createAdminController } from "../controllers/admin.controller.mjs";
import { createAccountController } from "../routes/account.routes.mjs";
import { createAuthController } from "../routes/auth.routes.mjs";
import {
  createInitialProfileState, createInitialMealState, createInitialWaterState,
  createInitialFridgeState, createInitialCommunityState,
  createSessionToken,
} from "../lib/domain.mjs";

const makeUser = (id) => ({
  id, name: `Person ${id}`, email: `${id}@example.test`, age: 30, weight: 70,
  height: 175, gender: "male", goal: "maintain", activity: "moderate", role: "USER",
  passwordHash: "test-hash", passwordSalt: "test-salt", passwordVersion: 1,
  emailVerified: true, createdAt: "2026-10-31T08:00:00.000Z",
});
const a = makeUser("actor-a"), b = makeUser("actor-b"), c = makeUser("actor-c");
const publicInput = (user, discoverable = true) => ({
  displayName: user.name, handle: user.id.replaceAll("-", "_"), discoverable,
});
const FORBIDDEN_CODE = "COMMUNITY_FORBIDDEN";
const NOT_FOUND_CODE = "COMMUNITY_NOT_FOUND";
let directory, config, storage, service, legacy;
const reopen = async () => {
  storage?.close();
  storage = await createSqliteStorage({ ...config, communityV2Enabled: true });
  service = createCommunityService({ communityRepository: storage.community });
};
const publishProfiles = async () => {
  for (const user of [a, b, c]) await service.saveProfile(user, publicInput(user));
};
const connect = async () => {
  const request = await service.requestFriend(a, { userId: b.id });
  const accepted = await service.respondRequest(b, request.connection.requestId, "accept");
  return accepted.connection;
};
const send = (user, conversationId, id, text = "Test message") =>
  service.sendMessage(user, conversationId, { clientMessageId: id, text });
const moderation = () => createPlatformService({ platformRepository: createPlatformRepository(storage),
  communityModeration: storage.communityModeration, config: {} });
const reportFixture = async () => {
  await publishProfiles();
  const connection = await connect();
  const sent = await send(a, connection.id, "reported-message-1", "Only the reported message");
  await send(a, connection.id, "unreported-message", "Unreported private sibling message");
  const input = { conversationId: connection.id, messageId: sent.message.id, clientMessageId: "report-client-001", reason: "Private report reason" };
  const report = await service.reportContent(b, input);
  storage.updateUserRole({ userId: c.id, role: "MODERATOR" });
  return { input, report };
};

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-community-"));
  config = { dataDir: directory, sqlitePath: join(directory, "test.sqlite"),
    legacyJsonPath: join(directory, "legacy.json"), backupDir: join(directory, "backups"),
    backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config);
  for (const user of [a, b, c]) storage.insertUser(user);
  legacy = { ...createInitialCommunityState(), friends: [{ id: "legacy-friend", name: "Legacy draft" }], messages: [{
    id: "legacy-message", friendId: "legacy-friend", author: "self", text: "Private unsent draft", createdAt: "2026-10-30T08:00:00.000Z",
  }] };
  storage.upsertSnapshot(a.id, { profile: createInitialProfileState(a), meal: createInitialMealState(),
    water: createInitialWaterState(), fridge: createInitialFridgeState(), community: legacy });
  // Simulate a pre-upgrade database, not a new-client legacy write.
  const fixtureDatabase = new DatabaseSync(config.sqlitePath);
  fixtureDatabase.prepare("UPDATE snapshots SET community_json = ? WHERE user_id = ?").run(JSON.stringify(legacy), a.id);
  fixtureDatabase.close();
  expect(storage.community).toBeUndefined();
  await reopen();
});
afterEach(async () => {
  storage?.close(); storage = null;
  const target = resolve(directory);
  if (!target.startsWith(resolve(tmpdir()) + "\\smart-nutrition-community-") &&
      !target.startsWith(resolve(tmpdir()) + "/smart-nutrition-community-")) throw new Error("Unexpected test cleanup directory.");
  await rm(target, { recursive: true, force: true });
});

describe("shared community with real SQLite persistence", () => {
  it("rolls back user, memory and community redaction when relational cleanup fails", async () => {
    await publishProfiles(); const { id } = await connect();
    await send(a, id, "delete-rollback-message");
    storage.assistantMemory.mutate(a.id, () => ({ goals: ["Preserve on failure"] }));
    storage.upsertLoginAttempt({ email: a.email, count: 1, lockUntil: null });
    const database = new DatabaseSync(config.sqlitePath);
    database.exec("CREATE TRIGGER reject_login_cleanup BEFORE DELETE ON login_attempts BEGIN SELECT RAISE(ABORT, 'Cleanup unavailable'); END");
    try {
      expect(() => storage.deleteUser(a.id)).toThrow("Cleanup unavailable");
      expect(storage.findUserById(a.id)).toBeTruthy();
      expect(storage.assistantMemory.find(a.id).goals).toEqual(["Preserve on failure"]);
      expect((await service.listMessages(b, id)).items[0].text).toBe("Test message");
    } finally { database.exec("DROP TRIGGER reject_login_cleanup"); database.close(); }
    storage.deleteUser(a.id);
    expect(storage.assistantMemory.find(a.id)).toBeNull();
    expect(storage.getLoginAttempt(a.email)).toBeNull();
  });
  it("exports only the account's conversations and own reports without internal moderation notes", async () => {
    const { report } = await reportFixture();
    await moderation().reviewCommunityReport(c, report.reportId, { expectedStatus: "open", decision: "reviewed", note: "Internal moderator note" });
    const account = createAuthService({ authRepository: createAuthRepository(storage), stateRepository: createStateRepository(storage), communityRepository: storage.communityModeration, config: {} });
    const exported = await account.exportAccountData(b);
    expect(exported.community.messages).toHaveLength(2);
    expect(exported.community.reports).toEqual([expect.objectContaining({ id: report.reportId, reason: "Private report reason", status: "reviewed" })]);
    expect(JSON.stringify(exported)).not.toMatch(/Internal moderator note|passwordHash|passwordSalt/);
    const unrelated = await account.exportAccountData(c);
    expect(unrelated.community.messages).toEqual([]); expect(unrelated.community.reports).toEqual([]);
    expect((await account.exportAccountData(a)).community.legacyArchive.data.messages[0].text).toBe("Private unsent draft");
    storage.close(); storage = await createSqliteStorage({ ...config, communityV2Enabled: false });
    expect((await createAuthService({ authRepository: createAuthRepository(storage), stateRepository: createStateRepository(storage), communityRepository: storage.communityModeration, config: {} }).exportAccountData(b)).community.messages).toHaveLength(2);
  });
  it("delivers reports to the existing inbox, restricts evidence and atomically audits review", async () => {
    const { report, input } = await reportFixture();
    const platform = moderation();
    const page = await platform.listContentReportsPage(c);
    expect(page.items).toEqual([expect.objectContaining({ id: report.reportId, source: "community", status: "open", reason: "", reporterUserId: null })]);
    expect(JSON.stringify(page)).not.toMatch(/Private report reason|Only the reported message|Unreported private sibling/);
    const detail = await platform.getCommunityReport(c, report.reportId);
    expect(detail.evidence).toEqual({ type: "message", text: "Only the reported message", createdAt: expect.any(String) });
    expect(JSON.stringify(detail)).not.toContain("Unreported private sibling message");
    expect(storage.getAdminStats().reportsOpen).toBe(1);
    const decision = await platform.reviewCommunityReport(c, report.reportId, { expectedUserId: c.id, expectedStatus: "open", decision: "reviewed", note: "Handled privately" });
    expect(decision.status).toBe("reviewed");
    expect(storage.getAdminStats().reportsOpen).toBe(0);
    expect((await platform.listContentReportsPage(c)).items).toEqual([]);
    expect((await platform.listContentReportsPage(c, { status: "reviewed" })).items).toHaveLength(1);
    await expect(platform.listContentReportsPage(c, { status: "invalid" })).rejects.toMatchObject({ code: "INVALID_CONTENT_REPORT" });
    expect(await service.reportContent(b, input)).toEqual({ reportId: report.reportId, status: "reviewed" });
    const audit = storage.listAuditLogs(100);
    expect(audit.map((entry) => entry.action)).toContain("community.report_evidence_viewed");
    expect(audit.map((entry) => entry.action)).toContain("community.report_reviewed");
    expect(JSON.stringify(audit)).not.toMatch(/Private report reason|Only the reported message|Unreported private sibling|Handled privately/);
    await reopen();
    expect((await moderation().getCommunityReport(c, report.reportId)).reviewNote).toBe("Handled privately");
  });

  it("checks canonical roles, bans and account ownership, not stale client privileges", async () => {
    const { report } = await reportFixture(); const platform = moderation();
    await expect(platform.getCommunityReport({ ...b, role: "OWNER" }, report.reportId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    storage.updateUserRole({ userId: b.id, role: "HELPER" });
    expect((await platform.listContentReportsPage(b)).canReviewCommunity).toBe(false);
    await expect(platform.getCommunityReport(b, report.reportId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(platform.getCommunityReport(c, report.reportId, a.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(platform.listContentReportsPage(c, { expectedUserId: a.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    storage.updateUserRole({ userId: c.id, role: "USER" });
    await expect(platform.reviewCommunityReport({ ...c, role: "OWNER" }, report.reportId, { decision: "reviewed", expectedStatus: "open", note: "Stale admin" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    storage.updateUserRole({ userId: c.id, role: "MODERATOR" });
    storage.updateUserBan({ userId: c.id, bannedAt: new Date().toISOString() });
    await expect(platform.getCommunityReport(c, report.reportId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects a second reviewer, invalid decisions and self-review without claiming success", async () => {
    const { report } = await reportFixture(); const platform = moderation();
    storage.updateUserRole({ userId: a.id, role: "ADMIN" });
    await expect(platform.reviewCommunityReport(a, report.reportId, { decision: "dismissed", expectedStatus: "open", note: "Own message" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(platform.reviewCommunityReport(c, report.reportId, { decision: "ban", expectedStatus: "open", note: "Invalid action" })).rejects.toMatchObject({ code: "INVALID_CONTENT_REPORT" });
    await expect(platform.reviewCommunityReport(c, report.reportId, null)).rejects.toMatchObject({ code: "INVALID_CONTENT_REPORT" });
    const input = { decision: "dismissed", expectedStatus: "open", note: "Insufficient evidence" };
    const settled = await Promise.allSettled([platform.reviewCommunityReport(c, report.reportId, input), platform.reviewCommunityReport(c, report.reportId, input)]);
    expect(settled.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
    expect(settled[1].reason.code).toBe("REPORT_CONFLICT");
    expect(storage.listAuditLogs(100).filter((entry) => entry.action === "community.report_reviewed")).toHaveLength(1);
  });

  it("rolls back a moderation decision when its audit cannot be persisted", async () => {
    const { report } = await reportFixture();
    const database = new DatabaseSync(config.sqlitePath);
    database.exec("CREATE TRIGGER reject_review_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'Unavailable audit'); END");
    try {
      await expect(moderation().reviewCommunityReport(c, report.reportId, { decision: "reviewed", expectedStatus: "open", note: "Must roll back" })).rejects.toThrow("Unavailable audit");
      expect(storage.getAdminStats().reportsOpen).toBe(1);
    } finally { database.exec("DROP TRIGGER reject_review_audit"); database.close(); }
    expect((await moderation().getCommunityReport(c, report.reportId)).status).toBe("open");
  });

  it("paginates reports without exposing unreported objects or deleted message text", async () => {
    const { report } = await reportFixture();
    await service.reportContent(b, { targetUserId: a.id, clientMessageId: "profile-report-01", reason: "Reported public profile" });
    const platform = moderation();
    const first = await platform.listContentReportsPage(c, { limit: 1 });
    expect(first.nextCommunityCursor).toBeTruthy();
    const second = await platform.listContentReportsPage(c, { limit: 1, afterCommunity: first.nextCommunityCursor });
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(2);
    expect(second.nextCommunityCursor).toBeNull();
    await expect(platform.getCommunityReport(c, "unknown-report")).rejects.toMatchObject({ code: "REPORT_NOT_FOUND" });
    storage.deleteUser(a.id);
    expect((await platform.getCommunityReport(c, report.reportId)).evidence).toBeNull();
  });

  it("keeps legacy data read-only and moderation available when the feature is turned off", async () => {
    const { report } = await reportFixture();
    storage.close(); storage = await createSqliteStorage({ ...config, communityV2Enabled: false });
    expect(storage.community).toBeUndefined();
    const disabled = createCommunityService({ archiveRepository: storage.communityModeration });
    expect(disabled.capabilities().enabled).toBe(false);
    expect((await disabled.getArchive(a, a.id)).archive.data.messages[0].text).toBe("Private unsent draft");
    await expect(disabled.getArchive(a, b.id)).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await expect(disabled.saveProfile(a, publicInput(a))).rejects.toMatchObject({ status: 503 });
    expect(() => storage.upsertCommunityState(a.id, { messages: [] })).toThrow("COMMUNITY_UPGRADE_REQUIRED");
    const saved = storage.upsertSnapshot(a.id, { ...storage.getSnapshotByUserId(a.id), community: { messages: [] } });
    expect(saved.community.messages[0].text).toBe("Private unsent draft");
    expect((await moderation().getCommunityReport(c, report.reportId)).status).toBe("open");
    await reopen();
    expect((await service.getArchive(a)).archive.data.messages[0].text).toBe("Private unsent draft");
    expect((await service.listMessages(b, (await service.listConnections(b)).items[0].id)).items).toHaveLength(2);
  });

  it("starts a new account empty without publishing identities or copying snapshot conversations", async () => {
    const user = makeUser("new-account"); storage.insertUser(user);
    const saved = storage.upsertSnapshot(user.id, { profile: createInitialProfileState(user), community: legacy });
    expect(saved.community.messages).toEqual([]); expect(saved.community.friends).toEqual([]);
    expect(saved.community.posts).toEqual([]); expect(saved.community.progressCards).toEqual([]);
    expect(saved.community.score).toBe(0);
    expect((await service.getProfile(user)).profile).toBeNull();
    expect((await service.listConnections(user)).items).toEqual([]);
    expect((await service.searchPeople(user, { q: "anna" })).items).toEqual([]);
  });

  it("does not let unrelated audit events push legacy reports out of the moderation inbox", async () => {
    storage.updateUserRole({ userId: c.id, role: "MODERATOR" });
    const platform = moderation();
    const reported = await platform.createContentReport(b, { targetType: "post", targetId: "old-private-post", reason: "Retained report" });
    for (let index = 0; index < 210; index += 1) storage.createAuditLog({ id: `unrelated-${index}`, action: "unrelated.action", createdAt: "2099-01-01T00:00:00.000Z" });
    expect((await platform.listContentReportsPage(c)).items).toEqual([expect.objectContaining({ id: reported.id })]);
  });

  it("keeps discovery opt-in and only returns public identity fields", async () => {
    expect(await service.getProfile(a)).toEqual({ profile: null });
    expect((await service.searchPeople(a, { q: "per" })).items).toEqual([]);
    await service.saveProfile(b, { ...publicInput(b), userId: c.id, email: "do-not-publish@example.test", weight: 999 });
    const result = await service.searchPeople(a, { q: "per" });
    expect(result.items).toEqual([{ userId: b.id, displayName: b.name, handle: "actor_b" }]);
    await service.saveProfile(b, publicInput(b, false));
    expect((await service.searchPeople(a, { q: "per" })).items).toEqual([]);
  });

  it("enforces unique handles case-insensitively without revealing account data", async () => {
    await service.saveProfile(a, publicInput(a));
    await expect(service.saveProfile(b, { ...publicInput(b), handle: "ACTOR_A" }))
      .rejects.toMatchObject({ code: "COMMUNITY_HANDLE_TAKEN", status: 409 });
    expect((await service.getProfile(b)).profile).toBeNull();
  });

  it("requires an actual discoverable recipient and explicit recipient acceptance", async () => {
    await service.saveProfile(a, publicInput(a));
    await expect(service.requestFriend(a, { userId: "made-up-user" })).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    await expect(service.requestFriend(a, { userId: b.id })).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    await service.saveProfile(b, publicInput(b));
    const request = await service.requestFriend(a, { userId: b.id });
    const id = request.connection.id;
    await expect(send(a, id, "pending-0001")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await expect(service.respondRequest(a, request.connection.requestId, "accept")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await expect(service.respondRequest(c, request.connection.requestId, "accept")).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    expect((await service.respondRequest(b, request.connection.requestId, "accept")).connection.canMessage).toBe(true);
  });

  it("does not turn crossed requests into silent consent or duplicate connections", async () => {
    await publishProfiles();
    const [first, second] = await Promise.all([
      service.requestFriend(a, { userId: b.id }), service.requestFriend(b, { userId: a.id }),
    ]);
    expect(first.connection.id).toBe(second.connection.id);
    expect(first.connection.state).toBe("pending");
    expect((await service.listConnections(a)).items).toHaveLength(1);
    expect((await service.listConnections(b)).items).toHaveLength(1);
    await expect(send(b, first.connection.id, "crossed-0001")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
  });

  it("delivers A to B and B to A, restores history after reopening, and isolates C", async () => {
    await publishProfiles(); const connection = await connect();
    const first = await service.sendMessage(a, connection.id, { clientMessageId: "client-0001", text: "Hello B", senderId: c.id, createdAt: "1900-01-01" });
    expect(first.message.senderId).toBe(a.id);
    expect(first.message.createdAt).not.toBe("1900-01-01");
    expect((await service.listMessages(b, connection.id)).items[0].text).toBe("Hello B");
    await send(b, connection.id, "client-0002", "Hello A");
    await reopen();
    expect((await service.listMessages(a, connection.id)).items.map((message) => message.text)).toEqual(["Hello A", "Hello B"]);
    await expect(service.listMessages(c, connection.id)).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    await expect(send(c, connection.id, "intruder-0001")).rejects.toMatchObject({ code: NOT_FOUND_CODE });
  });

  it("deduplicates concurrent retries and rejects reuse of a key for different content", async () => {
    await publishProfiles(); const { id } = await connect();
    const results = await Promise.all([send(a, id, "retry-00001"), send(a, id, "retry-00001")]);
    expect(results[0].message.id).toBe(results[1].message.id);
    expect((await service.listMessages(b, id)).items).toHaveLength(1);
    await expect(send(a, id, "retry-00001", "Changed payload")).rejects.toMatchObject({ code: "COMMUNITY_CONFLICT" });
  });

  it("preserves pagination and monotonic read receipts, rejecting another conversation cursor", async () => {
    await publishProfiles(); const { id } = await connect();
    const first = await send(a, id, "page-00001");
    const second = await send(a, id, "page-00002");
    await send(a, id, "page-00003");
    const latest = await service.listMessages(b, id, { limit: 2 });
    expect(latest.items.map((message) => message.sequence)).toEqual([3, 2]);
    expect(latest.nextCursor).toBe("2");
    expect((await service.listMessages(b, id, { before: latest.nextCursor })).items[0].sequence).toBe(1);
    expect((await service.listConnections(b)).items[0].unread).toBe(3);
    await service.markRead(b, id, { messageId: second.message.id });
    expect((await service.markRead(b, id, { messageId: first.message.id })).readSequence).toBe(2);
    expect((await service.listConnections(b)).items[0].unread).toBe(1);
    expect((await service.listMessages(a, id)).peerReadSequence).toBe(2);
    const request = await service.requestFriend(a, { userId: c.id });
    await service.respondRequest(c, request.connection.requestId, "accept");
    const other = await send(c, request.connection.id, "other-00001");
    await expect(service.markRead(b, id, { messageId: other.message.id })).rejects.toMatchObject({ code: NOT_FOUND_CODE });
  });

  it("hiding a public profile does not lose an existing conversation", async () => {
    await publishProfiles(); const { id } = await connect();
    await service.saveProfile(b, publicInput(b, false));
    await send(a, id, "hidden-0001");
    expect((await service.listMessages(b, id)).items).toHaveLength(1);
    expect((await service.searchPeople(c, { q: "person" })).items.map((item) => item.userId)).not.toContain(b.id);
  });

  it("blocking immediately prevents sending and discovery, preserves history, and does not auto-reconnect", async () => {
    await publishProfiles(); const { id } = await connect();
    await send(a, id, "block-00001");
    await service.setBlocked(b, a.id, true);
    await expect(send(a, id, "block-00002")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await expect(service.requestFriend(a, { userId: b.id })).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    expect((await service.listMessages(b, id)).items).toHaveLength(1);
    expect((await service.searchPeople(a, { q: "person" })).items.map((item) => item.userId)).not.toContain(b.id);
    await service.setBlocked(b, a.id, false);
    await expect(send(a, id, "block-00003")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
  });

  it("disconnecting preserves history but requires another accepted request to send", async () => {
    await publishProfiles(); const { id } = await connect();
    await send(a, id, "disconnect-0001");
    await service.disconnect(a, id);
    expect((await service.listMessages(b, id)).items).toHaveLength(1);
    await expect(send(b, id, "disconnect-0002")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await connect(); await send(b, id, "disconnect-0003");
    expect((await service.listMessages(a, id)).items).toHaveLength(2);
  });

  it("rechecks canonical bans and deletion even with a stale auth user", async () => {
    await publishProfiles(); const { id } = await connect();
    storage.updateUserBan({ userId: b.id, bannedAt: new Date().toISOString() });
    await expect(send(b, id, "banned-0001")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await expect(send(a, id, "banned-0002")).rejects.toMatchObject({ code: NOT_FOUND_CODE });
  });

  it("account deletion redacts the sender's content without erasing the peer's messages", async () => {
    await publishProfiles(); const { id } = await connect();
    await send(a, id, "deleted-0001", "Remove this private text");
    await send(b, id, "deleted-0002", "Keep the peer's message");
    storage.deleteUser(a.id);
    const history = await service.listMessages(b, id);
    expect(history.canMessage).toBe(false);
    expect(history.items[0].text).toBe("Keep the peer's message");
    expect(history.items[1]).toMatchObject({ text: "", deleted: true });
    expect((await service.listConnections(b)).items[0].peer.displayName).toBeNull();
    expect(await storage.community.archive(a.id)).toBeNull();
    await expect(service.getProfile(a)).rejects.toMatchObject({ code: FORBIDDEN_CODE });
  });

  it("keeps reports idempotent and private to the authorized participant", async () => {
    await publishProfiles(); const { id } = await connect();
    const { message } = await send(a, id, "report-message-0001");
    const report = { conversationId: id, messageId: message.id, reason: "Unwanted message", clientMessageId: "report-00001" };
    expect(await service.reportContent(b, report)).toEqual(await service.reportContent(b, report));
    await expect(service.reportContent(c, report)).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    await expect(service.reportContent(a, report)).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    await expect(service.reportContent(b, { ...report, reason: "Changed complaint" })).rejects.toMatchObject({ code: "COMMUNITY_CONFLICT" });
  });

  it("pins the legacy archive and keeps full snapshot restores separate from real shared messages", async () => {
    const archived = await service.getArchive(a);
    expect(archived.archive).toMatchObject({ readOnly: true, data: { messages: [{ text: "Private unsent draft" }] } });
    await publishProfiles(); const { id } = await connect();
    await send(a, id, "legacy-00001", "Actual shared message");
    const snapshot = storage.getSnapshotByUserId(a.id, a);
    storage.upsertSnapshot(a.id, { ...snapshot, community: { messages: [{ text: "Not delivered" }] } });
    expect(() => storage.upsertCommunityState(a.id, { messages: [] }))
      .toThrow(expect.objectContaining({ code: "COMMUNITY_UPGRADE_REQUIRED", status: 409 }));
    expect(storage.getSnapshotByUserId(a.id, a).community.messages[0].text).toBe("Private unsent draft");
    await reopen();
    expect((await service.getArchive(a)).archive).toEqual(archived.archive);
    expect((await service.listMessages(b, id)).items.map((message) => message.text)).toEqual(["Actual shared message"]);
  });

  it("does not imply the disabled backend is available", async () => {
    const disabled = createCommunityService({});
    expect(disabled.capabilities().enabled).toBe(false);
    await expect(disabled.getProfile(a)).rejects.toMatchObject({ code: "COMMUNITY_UNAVAILABLE", status: 503 });
    await expect(disabled.getArchive(a)).rejects.toMatchObject({ code: "COMMUNITY_UNAVAILABLE", status: 503 });
  });

  it("accepts a profile complaint only for a public or already known peer, without creating a friendship", async () => {
    const input = { targetUserId: b.id, reason: "Repeated unwanted requests", clientMessageId: "profile-report-0001" };
    await expect(service.reportContent(a, input)).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    await service.saveProfile(b, publicInput(b));
    expect((await service.reportContent(a, input)).status).toBe("open");
    expect((await service.listConnections(a)).items).toHaveLength(0);
  });

  it("preserves explicit decline/cancel states and refuses stale request IDs", async () => {
    await publishProfiles();
    const first = (await service.requestFriend(a, { userId: b.id })).connection;
    await expect(service.respondRequest(b, first.requestId, "cancel")).rejects.toMatchObject({ code: FORBIDDEN_CODE });
    await service.respondRequest(a, first.requestId, "cancel");
    await expect(service.respondRequest(b, first.requestId, "accept")).rejects.toMatchObject({ code: "COMMUNITY_CONFLICT" });
    const second = (await service.requestFriend(a, { userId: b.id })).connection;
    expect(second.requestId).not.toBe(first.requestId);
    await expect(service.respondRequest(b, first.requestId, "accept")).rejects.toMatchObject({ code: NOT_FOUND_CODE });
    expect((await service.respondRequest(b, second.requestId, "decline")).connection.state).toBe("declined");
  });

  it("filters blocked/banned profiles before selecting a pagination cursor", async () => {
    await publishProfiles();
    await service.setBlocked(a, b.id, true);
    const found = await service.searchPeople(a, { q: "person", limit: 1 });
    expect(found.items.map((item) => item.userId)).toEqual([c.id]);
    expect(found.nextCursor).toBeNull();
    storage.updateUserBan({ userId: c.id, bannedAt: new Date().toISOString() });
    expect((await service.searchPeople(a, { q: "person", limit: 1 })).items).toEqual([]);
  });

  it("does not acknowledge a message after persistence rejects it or log its private text", async () => {
    await publishProfiles(); const { id } = await connect();
    const logger = { warn: vi.fn() };
    const unavailable = createCommunityService({ communityRepository: { ...storage.community,
      changePair: async () => { throw new Error("Private database detail"); } }, logger });
    await expect(unavailable.sendMessage(a, id, { clientMessageId: "storage-fail-0001", text: "Private message body" }))
      .rejects.toMatchObject({ code: "COMMUNITY_UNAVAILABLE", status: 503 });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("Private database detail");
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("Private message body");
    expect((await service.listMessages(b, id)).items).toHaveLength(0);
  });

  it("returns a confirmed canonical SQLite snapshot rather than losing the saved receipt", async () => {
    const states = createStateService({ stateRepository: createStateRepository(storage) });
    const snapshot = await states.getSnapshot(a);
    const saved = await states.saveSnapshot(a, { ...snapshot, water: { ...snapshot.water, consumedMl: 250 } });
    expect(saved.water.consumedMl).toBe(250);
    expect((await states.getSnapshot(a)).water.consumedMl).toBe(250);
  });

  it("rolls back a failed message insert together with its conversation counter", async () => {
    await publishProfiles(); const { id } = await connect();
    const first = await send(a, id, "rollback-0001");
    expect(() => storage.community.changePair({ actorId: a.id, peerId: b.id, pairId: id }, (context) => ({
      pair: { ...context.pair, lastSequence: 2 },
      message: { ...first.message, sequence: 2, clientMessageId: "rollback-failed" }, result: { success: true },
    }))).toThrow();
    expect((await send(a, id, "rollback-0002")).message.sequence).toBe(2);
    expect((await service.listMessages(b, id)).items).toHaveLength(2);
  });

  it("runs protected HTTP routes with real cookie authentication and real storage", async () => {
    const secret = "community-local-http-test-secret-".repeat(2);
    const authService = createAuthService({ authRepository: createAuthRepository(storage),
      stateRepository: createStateRepository(storage), communityRepository: storage.communityModeration,
      config: { jwtSecret: secret, authAccessCookieName: "smart-nutrition-access" } });
    const router = createApiRouter({ communityController: createCommunityController({ communityService: service, bodyLimitBytes: 1_000_000 }),
      adminController: createAdminController({ platformService: moderation(), adminRepository: {}, bodyLimitBytes: 10_000 }),
      authController: createAuthController({ authService, bodyLimitBytes: 10_000 }),
      accountController: createAccountController({ authService }) });
    let origin;
    const server = createServer(async (request, response) => {
      try {
        if (isUnsafeCrossSiteMutation(request, [origin], [])) { sendError(response, 403, "CSRF_BLOCKED", "Blocked origin"); return; }
        const auth = await authService.authenticateRequest(request);
        if (!auth) { sendError(response, 401, "INVALID_CREDENTIALS", "Session expired"); return; }
        const url = new URL(request.url, origin);
        if (!await router({ request, response, auth, url, pathname: url.pathname })) sendError(response, 404, "NOT_FOUND", "Not found");
      } catch (error) {
        if (!handleRouteError(error, response)) sendError(response, 500, "TEST_FAILURE", "Unexpected failure");
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (user, path, method = "GET", input, suppliedOrigin = origin) => {
      const token = user ? createSessionToken({ userId: user.id, expiresAt: Date.now() + 60_000, secret }) : null;
      const response = await fetch(origin + (path.startsWith("/api/") ? path : "/api/community" + path), { method,
        headers: { Origin: suppliedOrigin, ...(token ? { Cookie: `smart-nutrition-access=${token}` } : {}),
          ...(input ? { "Content-Type": "application/json" } : {}) },
        body: input ? JSON.stringify(input) : undefined });
      return { status: response.status, data: response.status === 204 ? null : await response.json(), cacheControl: response.headers.get("cache-control"), cookies: response.headers.get("set-cookie") };
    };
    try {
      expect((await request(null, "/profile")).status).toBe(401);
      expect((await request(a, "/profile", "PATCH", publicInput(a), "https://untrusted.example")).status).toBe(403);
      for (const user of [a, b, c]) expect((await request(user, "/profile", "PATCH", publicInput(user))).status).toBe(200);
      const created = await request(a, "/requests", "POST", { userId: b.id });
      expect(created.status).toBe(201);
      const connection = created.data.connection;
      expect((await request(a, `/requests/${connection.requestId}/accept`, "POST")).status).toBe(403);
      expect((await request(b, `/requests/${connection.requestId}/accept`, "POST")).status).toBe(200);
      const sent = await request(a, `/conversations/${connection.id}/messages`, "POST", {
        text: "Actual HTTP message", clientMessageId: "http-client-0001", senderId: c.id,
      });
      expect(sent.status).toBe(201); expect(sent.data.message.senderId).toBe(a.id);
      const received = await request(b, `/conversations/${connection.id}/messages`);
      expect(received.status).toBe(200); expect(received.data.items[0].text).toBe("Actual HTTP message");
      expect((await request(c, `/conversations/${connection.id}/messages`)).status).toBe(404);
      expect((await request(b, `/conversations/${connection.id}/read`, "POST", { messageId: sent.data.message.id })).status).toBe(200);
      const reported = await request(b, "/reports", "POST", { messageId: sent.data.message.id, conversationId: connection.id,
        clientMessageId: "http-report-0001", reason: "Please review this message" });
      expect(reported.status).toBe(201);
      storage.updateUserRole({ userId: c.id, role: "MODERATOR" });
      const inbox = await request(c, "/api/admin/reports");
      expect(inbox.status).toBe(200); expect(inbox.cacheControl).toBe("no-store");
      expect(inbox.data.items).toEqual([expect.objectContaining({ id: reported.data.reportId, source: "community", status: "open" })]);
      const reportPath = `/api/admin/reports/community/${reported.data.reportId}`;
      expect((await request(b, reportPath)).status).toBe(403);
      expect((await request(c, reportPath + `?expectedUserId=${a.id}`)).status).toBe(403);
      const evidence = await request(c, reportPath);
      expect(evidence.status).toBe(200); expect(evidence.cacheControl).toBe("no-store");
      expect(evidence.data.evidence.text).toBe("Actual HTTP message");
      const decision = { decision: "reviewed", expectedStatus: "open", expectedUserId: c.id, note: "Reviewed in HTTP QA" };
      expect((await request(c, reportPath, "PATCH", decision, "https://untrusted.example")).status).toBe(403);
      expect((await request(c, reportPath, "PATCH", decision)).data.status).toBe("reviewed");
      expect((await request(c, reportPath, "PATCH", decision)).status).toBe(409);
      expect((await request(c, "/api/admin/reports/community/not-found")).status).toBe(404);
      expect((await request(a, `/conversations/${connection.id}/messages`, "POST", { text: "x".repeat(20_000), clientMessageId: "http-large-0001" })).status).toBe(413);
      const exported = await request(a, `/api/account/export?expectedUserId=${a.id}`);
      expect(exported.status).toBe(200); expect(exported.cacheControl).toBe("no-store");
      expect(exported.data.community.messages[0].text).toBe("Actual HTTP message");
      const archived = await request(a, `/archive?expectedUserId=${a.id}`);
      expect(archived.status).toBe(200); expect(archived.data.userId).toBe(a.id); expect(archived.cacheControl).toBe("no-store");
      expect((await request(b, `/archive?expectedUserId=${a.id}`)).status).toBe(403);
      expect((await request(b, `/api/account/export?expectedUserId=${a.id}`)).status).toBe(403);
      expect((await request(b, `/api/account?expectedUserId=${a.id}`, "DELETE")).status).toBe(403);
      expect((await request(b, `/api/account/${a.id}`, "DELETE")).status).toBe(403);
      expect((await request(b, "/api/account", "DELETE")).status).toBe(403);
      expect(storage.findUserById(b.id)).toBeTruthy();
      const removed = await request(a, `/api/account/${a.id}`, "DELETE");
      expect(removed.status).toBe(204); expect(removed.cookies).toBeNull();
      expect((await request(a, "/profile")).status).toBe(401);
      expect((await request(b, `/api/auth/logout-all?expectedUserId=${a.id}`, "POST")).status).toBe(403);
      expect((await request(b, `/api/auth/logout-all/${a.id}`, "POST")).status).toBe(403);
      expect((await request(b, "/api/auth/logout-all", "POST")).status).toBe(403);
      expect((await request(b, "/profile")).status).toBe(200);
      const loggedOut = await request(b, `/api/auth/logout-all/${b.id}`, "POST");
      expect(loggedOut.status).toBe(204); expect(loggedOut.cookies).toBeNull();
      expect((await request(b, "/profile")).status).toBe(401);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
