import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createAssistantMemoryRepository } from "./assistantMemoryRepository.mjs";
import { createAiService } from "../services/ai/ai.service.mjs";
import { createAuthService } from "../services/authService.mjs";
import { createAuthRepository } from "./authRepository.mjs";
import { createStateRepository } from "./stateRepository.mjs";
import { createStateService } from "../services/stateService.mjs";
import { createAiController } from "../controllers/ai.controller.mjs";
import { createApiRouter } from "../routes/index.mjs";
import { createSessionToken } from "../lib/domain.mjs";
import { isUnsafeCrossSiteMutation, sendError } from "../lib/http.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";

const user = (id) => ({ id, name: id, email: `${id}@example.test`, age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate", role: "USER", emailVerified: true, passwordHash: "test", passwordSalt: "test", passwordVersion: 1, createdAt: new Date().toISOString() });
let directory, config, storage, repository;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-memory-test-"));
  config = { dataDir: directory, sqlitePath: join(directory, "test.sqlite"), legacyJsonPath: join(directory, "db.json"), backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config);
  storage.insertUser(user("actor-a")); storage.insertUser(user("actor-b"));
  repository = await createAssistantMemoryRepository({ storage, dataDir: directory });
});
afterEach(async () => {
  storage?.close();
  const target = resolve(directory);
  if (!target.startsWith(join(resolve(tmpdir()), "smart-nutrition-memory-test-"))) throw new Error("Unexpected memory test cleanup path");
  await rm(target, { recursive: true, force: true });
});

describe("canonical assistant memory with actual SQLite", () => {
  it("keeps both confirmed concurrent users instead of overwriting a shared file", async () => {
    await Promise.all([repository.upsert({ userId: "actor-a", goals: ["A"] }), repository.upsert({ userId: "actor-b", goals: ["B"] })]);
    expect((await repository.findByUserId("actor-a")).goals).toEqual(["A"]);
    expect((await repository.findByUserId("actor-b")).goals).toEqual(["B"]);
  });
  it("serializes same-user mutations using fresh state inside the transaction", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, index) => repository.update("actor-a", (previous) => ({ ...previous, habits: [...(previous?.habits ?? []), `habit-${index}`] }))));
    const saved = await repository.findByUserId("actor-a");
    expect(saved.habits).toHaveLength(12);
    expect(saved.revision).toBe(12);
  });
  it("supports two repository/storage connections without a process-local queue as truth", async () => {
    const otherStorage = await createSqliteStorage(config);
    try {
      const other = await createAssistantMemoryRepository({ storage: otherStorage });
      await Promise.all([repository.upsert({ userId: "actor-a", goals: ["first"] }), other.upsert({ userId: "actor-a", goals: ["second"] })]);
      expect((await other.findByUserId("actor-a")).goals).toEqual(["first", "second"]);
    } finally { otherStorage.close(); }
  });
  it("commits competing writes from independent SQLite worker connections", async () => {
    const source = `
      const { parentPort, workerData } = require("node:worker_threads");
      const { DatabaseSync } = require("node:sqlite");
      (async () => {
        const { createSqliteAssistantMemoryStorage } = await import(workerData.adapter);
        const database = new DatabaseSync(workerData.path);
        const owner = createSqliteAssistantMemoryStorage(database);
        parentPort.once("message", () => {
          let confirmed = 0, rejected = 0;
          for (let index = 0; index < 6; index++) {
            try {
              owner.mutate("actor-a", (previous) => {
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
                return { habits: [...(previous?.habits ?? []), workerData.label + index] };
              });
              confirmed++;
            } catch { rejected++; }
          }
          database.close();
          parentPort.postMessage({ confirmed, rejected });
          parentPort.close();
        });
        parentPort.postMessage("ready");
      })().catch((error) => { throw error; });
    `;
    const workers = ["A", "B"].map((label) => new Worker(source, { eval: true, workerData: {
      path: config.sqlitePath, label, adapter: new URL("../storage/assistantMemorySqlite.mjs", import.meta.url).href,
    } }));
    try {
      await Promise.all(workers.map((worker) => once(worker, "message")));
      const completed = Promise.all(workers.map((worker) => once(worker, "message")));
      workers.forEach((worker) => worker.postMessage("start"));
      expect(await completed).toEqual([[{ confirmed: 6, rejected: 0 }], [{ confirmed: 6, rejected: 0 }]]);
      const saved = await repository.findByUserId("actor-a");
      expect(saved.revision).toBe(12);
      expect(saved.habits).toHaveLength(12);
      expect(new Set(saved.habits).size).toBe(12);
    } finally { await Promise.all(workers.map((worker) => worker.terminate())); }
  }, 10_000);
  it("migrates legacy data once, preserves its source and never resurrects a forgotten record", async () => {
    const source = JSON.stringify({ "actor-a": { goals: ["legacy A"] }, "actor-b": { goals: ["legacy B"] }, "deleted-user": { goals: ["do not import"] } });
    await writeFile(join(directory, "assistant-memory.json"), source);
    repository = await createAssistantMemoryRepository({ storage, dataDir: directory, logger: {} });
    expect(repository.migration).toMatchObject({ imported: 2, skipped: 1 });
    const before = await repository.findByUserId("actor-a");
    const forgotten = await repository.forget("actor-a", before.revision);
    expect(forgotten.enabled).toBe(false);
    expect(forgotten.goals).toEqual([]);
    await repository.replace("actor-b", { goals: ["corrected"] }, 1);
    repository = await createAssistantMemoryRepository({ storage, dataDir: directory, logger: {} });
    expect((await repository.findByUserId("actor-a")).goals).toEqual([]);
    expect((await repository.findByUserId("actor-b")).goals).toEqual(["corrected"]);
    expect(await readFile(join(directory, "assistant-memory.json"), "utf8")).toBe(source);
    expect(await repository.upsert({ userId: "actor-a", goals: ["must not return"] })).toBeNull();
    expect(await repository.update("actor-a", () => ({ habits: ["must not return"] }))).toBeNull();
    expect((await repository.findByUserId("actor-a")).revision).toBe(forgotten.revision);
  });
  it("rejects a stale editor revision without replacing another device's changes", async () => {
    const saved = await repository.upsert({ userId: "actor-a", goals: ["old"] });
    await repository.replace("actor-a", { goals: ["corrected"] }, saved.revision);
    await expect(repository.replace("actor-a", { goals: ["stale"] }, saved.revision)).rejects.toMatchObject({ code: "ASSISTANT_MEMORY_CONFLICT" });
    expect((await repository.findByUserId("actor-a")).goals).toEqual(["corrected"]);
  });
  it("rolls back a rejected mutation and survives reopen and editable user identity", async () => {
    await repository.upsert({ userId: "actor-a", favoriteFoods: ["Apples"] });
    await expect(repository.update("actor-a", () => { throw new Error("storage rejected"); })).rejects.toThrow("storage rejected");
    storage.updateUser({ ...user("actor-a"), name: "Renamed" });
    storage.close(); storage = await createSqliteStorage(config);
    repository = await createAssistantMemoryRepository({ storage });
    expect((await repository.findByUserId("actor-a")).favoriteFoods).toEqual(["Apples"]);
    expect((await repository.findByUserId("actor-a")).revision).toBe(1);
  });
  it("physically removes memory with account deletion and rejects orphan writes", async () => {
    await repository.upsert({ userId: "actor-a", struggles: ["private fact"] });
    storage.deleteUser("actor-a");
    expect(await repository.findByUserId("actor-a")).toBeNull();
    await expect(repository.upsert({ userId: "actor-a", goals: ["orphan"] })).rejects.toThrow("ASSISTANT_MEMORY_OWNER_MISSING");
  });
  it("does not restore forgotten learned facts when an old profile snapshot is restored", async () => {
    const actor = user("actor-a");
    const stateService = createStateService({ stateRepository: createStateRepository(storage) });
    const snapshot = await stateService.getSnapshot(actor);
    snapshot.profile.assistant.assistantMemory = { goals: ["old duplicated goal"], preferences: ["old duplicated preference"], conversationHighlights: ["old duplicated problem"], lastSyncedAt: null };
    await repository.upsert({ userId: actor.id, goals: ["old learned goal"] });
    const forgotten = await repository.forget(actor.id, 1);
    await stateService.saveSnapshot(actor, snapshot);
    expect(await repository.findByUserId(actor.id)).toEqual(forgotten);
    const service = createAiService({ aiRepository: {}, stateService, assistantMemoryRepository: repository, config: { assistantRuntimeConfigured: false } });
    expect((await service.getMemory(actor)).memory.goals).toEqual([]);
    expect((await service.getMemory(actor)).profileContext.goals).not.toContain("old duplicated goal");
  });
  it("does not invent a fallback file database when the canonical owner is absent", async () => {
    await expect(createAssistantMemoryRepository({ dataDir: directory })).rejects.toThrow("CANONICAL_ASSISTANT_MEMORY_UNAVAILABLE");
  });
  it("keeps corrupt legacy data untouched and exposes no contents in migration failure", async () => {
    const source = "private invalid memory data";
    await writeFile(join(directory, "assistant-memory.json"), source);
    const degraded = await createAssistantMemoryRepository({ storage, dataDir: directory, logger: {} });
    expect(degraded.migration.needsReview).toBe(true);
    await expect(degraded.findByUserId("actor-a")).rejects.toThrow("ASSISTANT_MEMORY_MIGRATION_UNAVAILABLE");
    await expect(degraded.replace("actor-a", { goals: ["do not overwrite legacy"] }, 0)).rejects.toThrow("ASSISTANT_MEMORY_MIGRATION_UNAVAILABLE");
    expect(storage.findUserById("actor-a").id).toBe("actor-a");
    expect(await readFile(join(directory, "assistant-memory.json"), "utf8")).toBe(source);
    expect(await repository.findByUserId("actor-a")).toBeNull();
  });
  it("exposes own canonical memory, validates edits and keeps profile answers separate from forgetting", async () => {
    const service = createAiService({ aiRepository: {}, assistantMemoryRepository: repository,
      stateService: { getProfileState: async () => ({ goal: "maintain", assistant: { onboarding: { mainFriction: "emotional_eating", motivationStyle: "gentle", primaryGoalNote: "Saved profile goal" } } }) },
      config: { assistantRuntimeConfigured: false } });
    const a = user("actor-a"), b = user("actor-b");
    const initial = await service.getMemory(a);
    expect(initial.memory.revision).toBe(0);
    expect(initial.profileContext.goals).toContain("Saved profile goal");
    const saved = await service.replaceMemory(a, { userId: b.id, revision: 0, favoriteFoods: ["Apples"], goals: ["user goal"] });
    expect(saved.memory.userId).toBe(a.id);
    expect((await service.getMemory(b)).memory.favoriteFoods).toEqual([]);
    const account = createAuthService({ authRepository: createAuthRepository(storage), stateRepository: createStateRepository(storage), assistantMemoryRepository: repository, config: { jwtSecret: "memory-export-fixture" } });
    const exported = await account.exportAccountData(a);
    expect(exported.assistantMemory.favoriteFoods).toEqual(["Apples"]);
    expect(exported.user.passwordHash).toBeUndefined();
    await expect(service.replaceMemory(a, { revision: 0, goals: ["stale"] })).rejects.toMatchObject({ code: "ASSISTANT_MEMORY_CONFLICT" });
    await expect(service.replaceMemory(a, { revision: 1, goals: ["x".repeat(501)] })).rejects.toMatchObject({ code: "INVALID_ASSISTANT_MEMORY" });
    const forgotten = await service.forgetMemory(a, { revision: saved.memory.revision });
    expect(forgotten.memory.favoriteFoods).toEqual([]);
    expect(forgotten.memory.enabled).toBe(false);
    expect(forgotten.memory.historyCutoffAt).toBeTruthy();
    expect((await service.getMemory(a)).profileContext.goals).toContain("Saved profile goal");
  });
  it("protects actual memory HTTP routes with cookies, CSRF, revisions and account deletion", async () => {
    const secret = "memory-http-isolated-fixture-secret-".repeat(2);
    const authService = createAuthService({ authRepository: createAuthRepository(storage), config: { jwtSecret: secret, authAccessCookieName: "smart-nutrition-access" } });
    const aiService = createAiService({ aiRepository: {}, assistantMemoryRepository: repository,
      stateService: createStateService({ stateRepository: createStateRepository(storage) }), config: { assistantRuntimeConfigured: false } });
    const router = createApiRouter({ aiController: createAiController({ aiService, bodyLimitBytes: 1_000_000 }) });
    let origin;
    const server = createServer(async (request, response) => {
      try {
        if (isUnsafeCrossSiteMutation(request, [origin], [])) { sendError(response, 403, "CSRF_BLOCKED", "Blocked origin"); return; }
        const auth = await authService.authenticateRequest(request);
        if (!auth) { sendError(response, 401, "INVALID_CREDENTIALS", "Session expired"); return; }
        const url = new URL(request.url, origin);
        if (!await router({ request, response, auth, url, pathname: url.pathname })) sendError(response, 404, "NOT_FOUND", "Not found");
      } catch (error) { if (!handleRouteError(error, response)) sendError(response, 500, "TEST_FAILURE", "Unexpected failure"); }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (actorId, method = "GET", body, suppliedOrigin = origin) => {
      const token = actorId ? createSessionToken({ userId: actorId, expiresAt: Date.now() + 60_000, secret }) : null;
      const response = await fetch(`${origin}/api/assistant/memory`, { method, headers: { Origin: suppliedOrigin,
        ...(token ? { Cookie: `smart-nutrition-access=${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, cacheControl: response.headers.get("cache-control"), data: await response.json() };
    };
    try {
      expect((await request(null)).status).toBe(401);
      expect((await request("actor-a", "PATCH", { revision: 0, goals: ["not saved"] }, "https://untrusted.example")).status).toBe(403);
      const saved = await request("actor-a", "PATCH", { revision: 0, userId: "actor-b", favoriteFoods: ["Only A"] });
      expect(saved.status).toBe(200);
      expect(saved.cacheControl).toBe("private, no-store");
      expect(saved.data.memory.userId).toBe("actor-a");
      expect((await request("actor-b", "PATCH", { revision: 0, expectedUserId: "actor-a", goals: ["stale A tab"] })).status).toBe(409);
      expect((await request("actor-b", "DELETE", { revision: 0, expectedUserId: "actor-a" })).status).toBe(409);
      expect((await request("actor-b")).data.memory.favoriteFoods).toEqual([]);
      expect((await request("actor-a", "PATCH", { revision: 0, goals: ["stale editor"] })).status).toBe(409);
      expect((await request("actor-a", "PATCH", { revision: 1, goals: ["x".repeat(70_000)] })).status).toBe(413);
      const forgotten = await request("actor-a", "DELETE", { revision: 1 });
      expect(forgotten.status).toBe(200);
      expect(forgotten.cacheControl).toBe("private, no-store");
      expect(forgotten.data.memory.enabled).toBe(false);
      expect((await request("actor-a")).data.memory.favoriteFoods).toEqual([]);
      expect((await request("actor-a")).cacheControl).toBe("private, no-store");
      storage.deleteUser("actor-a");
      expect((await request("actor-a")).status).toBe(401);
      expect(await repository.findByUserId("actor-a")).toBeNull();
    } finally { await new Promise((resolve) => server.close(resolve)); }
  });
});
