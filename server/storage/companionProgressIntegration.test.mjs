import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve, basename } from "node:path";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteStorage } from "./sqlite.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createStateService } from "../services/stateService.mjs";
import { companionCatalog } from "../services/companionProgressPolicy.mjs";
import { assistantCompanionKinds } from "../../contracts/assistantCompanionKinds.mjs";
import { createInitialProfileState } from "../lib/domain.mjs";

const user = { id: "reward-A", name: "QA", email: "reward-a@example.test", age: 30, height: 175, weight: 70, gender: "male", goal: "maintain", activity: "moderate", role: "USER", emailVerified: true, passwordHash: "synthetic", passwordSalt: "synthetic", passwordVersion: 1, createdAt: new Date().toISOString() };
let directory, config, storage, service;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-reward-test-"));
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "legacy.json"), backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config);
  storage.insertUser(user);
  service = createStateService({ stateRepository: createStateRepository(storage) });
});
afterEach(async () => {
  storage?.close(); vi.restoreAllMocks();
  if (dirname(resolve(directory)) !== resolve(tmpdir()) || !basename(directory).startsWith("smart-nutrition-reward-test-")) throw new Error("Unsafe test cleanup");
  await rm(directory, { recursive: true, force: true });
});
const intake = { source: "manual", idempotencyKey: "qa-stable", quantity: 100, mealType: "snack",
  eatenAt: new Date().toISOString(), product: { id: "qa-product", name: "QA oats", nutrients: { calories: 100, protein: 10 } } };

describe("canonical rewards through actual SQLite storage and service", () => {
  it.each(assistantCompanionKinds)("restores existing appearance %s and balance through SQLite restart", async (kind) => {
    const database = new DatabaseSync(config.sqlitePath);
    const assistant = { ...createInitialProfileState(user).assistant, companionKind: kind, assistantAvatar: kind };
    const now = new Date().toISOString();
    try {
      database.prepare("INSERT INTO profile_states(user_id,daily_calories,goal,maintenance_calories,assistant_json,updated_at) VALUES (?,?,?,?,?,?)")
        .run(user.id, 2300, "maintain", 2300, JSON.stringify(assistant), now);
      database.prepare("INSERT INTO snapshots(user_id,companion_json,updated_at) VALUES (?,?,?)")
        .run(user.id, JSON.stringify({ coins: 9 }), now);
    } finally { database.close(); }
    expect((await service.getCompanionState(user)).coins).toBe(9);
    expect((await service.getProfileState(user)).assistant).toMatchObject({ companionKind: kind, assistantAvatar: kind });
    storage.close(); storage = await createSqliteStorage(config);
    service = createStateService({ stateRepository: createStateRepository(storage) });
    expect((await service.getProfileState(user)).assistant).toMatchObject({ companionKind: kind, assistantAvatar: kind });
    expect((await service.getCompanionState(user)).coins).toBe(9);
  });

  it("automatically awards confirmed food, rejects balance injection and preserves progress through restore/restart", async () => {
    const before = await service.getCompanionState(user);
    const result = await service.addProductIntake(user, intake);
    expect(result.outcomes.mealAdded).toBe(true);
    const earned = await service.getCompanionState(user);
    expect(earned.coins).toBe(before.coins + 2);
    await service.addProductIntake(user, intake);
    expect((await service.getCompanionState(user)).coins).toBe(earned.coins);
    const snapshot = await service.getSnapshot(user);
    const paid = companionCatalog.find((item) => item.available && item.price > 0 && item.companionKind);
    await service.saveSnapshot(user, { ...snapshot, companion: { ...earned, xp: 999999, coins: 999999, ownedItemIds: [paid.id] },
      profile: { ...snapshot.profile, assistant: { ...snapshot.profile.assistant, companionKind: paid.companionKind } } });
    expect((await service.getCompanionState(user)).coins).toBe(earned.coins);
    expect((await service.getProfileState(user)).assistant.companionKind).not.toBe(paid.companionKind);
    await expect(service.saveCompanionState(user, { coins: 999999 })).rejects.toMatchObject({ code: "COMPANION_UPGRADE_REQUIRED" });
    storage.close(); storage = await createSqliteStorage(config);
    service = createStateService({ stateRepository: createStateRepository(storage) });
    expect((await service.getCompanionState(user)).coins).toBe(earned.coins);
    expect((await service.getMealState(user)).items).toHaveLength(1);
    storage.deleteUser(user.id);
    expect(storage.companionProgress.exportForUser(user.id)).toEqual({ progress: null, receipts: [] });
  });

  it("keeps a confirmed meal when rewards fail and reconciles it exactly once after recovery", async () => {
    const before = await service.getCompanionState(user);
    const database = new DatabaseSync(config.sqlitePath);
    try {
      database.exec("CREATE TRIGGER qa_fail_reward BEFORE INSERT ON companion_reward_receipts BEGIN SELECT RAISE(ABORT, 'synthetic outage'); END");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      expect((await service.addProductIntake(user, intake)).outcomes.mealAdded).toBe(true);
      expect(storage.companionProgress.find(user.id).state.coins).toBe(before.coins);
      await expect(service.getCompanionState(user)).rejects.toMatchObject({ code: "COMPANION_PROGRESS_UNAVAILABLE" });
      database.exec("DROP TRIGGER qa_fail_reward");
      expect((await service.getCompanionState(user)).coins).toBe(before.coins + 2);
      expect((await service.getCompanionState(user)).coins).toBe(before.coins + 2);
    } finally { database.close(); }
  });

  it("serializes simultaneous rewards and the same purchase using independent worker connections", async () => {
    const database = new DatabaseSync(config.sqlitePath);
    const item = companionCatalog.find((entry) => entry.available && entry.price > 0);
    try {
      database.prepare("INSERT INTO snapshots(user_id,companion_json,updated_at) VALUES (?,?,?)").run(user.id, JSON.stringify({ coins: item.price + 7 }), new Date().toISOString());
      storage.companionProgress.initialize(user.id);
    } finally { database.close(); }
    storage.addMealEntries(user.id, [{ id: "worker-meal", quantity: 100, eatenAt: intake.eatenAt, product: intake.product, mealType: "snack" }]);
    const source = `
      const { parentPort, workerData } = require("node:worker_threads");
      (async () => {
        const { createSqliteStorage } = await import(workerData.adapter);
        const storage = await createSqliteStorage(workerData.config);
        parentPort.once("message", () => {
          try {
            const reward = storage.companionProgress.reconcile(workerData.userId);
            const bought = storage.companionProgress.select(workerData.userId, workerData.itemId);
            parentPort.postMessage({ awarded: reward.awardedEvents, coins: bought.state.coins });
          } finally { storage.close(); parentPort.close(); }
        });
        parentPort.postMessage("ready");
      })().catch((error) => { throw error; });
    `;
    const workers = [0, 1].map(() => new Worker(source, { eval: true, workerData: {
      adapter: new URL("./sqlite.mjs", import.meta.url).href, config, userId: user.id, itemId: item.id,
    } }));
    try {
      await Promise.all(workers.map((worker) => once(worker, "message")));
      const results = Promise.all(workers.map((worker) => once(worker, "message")));
      workers.forEach((worker) => worker.postMessage("go"));
      const outcomes = (await results).map(([value]) => value);
      expect(outcomes.flatMap((value) => value.awarded).filter((event) => event === "meal_added")).toHaveLength(1);
      expect(outcomes.map((value) => value.coins)).toEqual([9, 9]);
      expect(storage.companionProgress.find(user.id).state.ownedItemIds).toContain(item.id);
    } finally { await Promise.all(workers.map((worker) => worker.terminate())); }
  }, 15_000);
});
