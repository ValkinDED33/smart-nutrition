import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteStorage } from "./sqlite.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createStateService } from "../services/stateService.mjs";

const PREFIX = "smart-nutrition-daily-state-";
const user = { id: "daily-owner", email: "daily@example.test", name: "Daily QA", role: "USER", emailVerified: true,
  age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate",
  passwordHash: "synthetic", passwordSalt: "synthetic", passwordVersion: 1, createdAt: "2026-12-11T12:00:00Z" };
const water = { dailyWaterGoal: 2300, consumedMl: 750, glassSizeMl: 250, targetMode: "manual", lastLoggedOn: "2026-12-11",
  reminders: { enabled: false, intervalMinutes: 120, startTime: "09:00", endTime: "21:00", lastReminderAt: null },
  history: [{ date: "2026-12-10", consumedMl: 1800, targetMl: 2300, updatedAt: "2026-12-10T20:00:00Z" },
    { date: "2026-12-11", consumedMl: 750, targetMl: 2300, updatedAt: "2026-12-11T12:00:00Z" }] };
const entry = { id: "daily-food", quantity: 150, mealType: "lunch", eatenAt: "2026-12-11T12:00:00Z", origin: "manual",
  product: { id: "daily-product", name: "QA meal", unit: "g", source: "Manual", nutrients: { calories: 120, protein: 4, fat: 2, carbs: 20 } } };
let directory, config, storage, otherStorage, service;
const stateService = (adapter) => createStateService({ stateRepository: createStateRepository(adapter) });
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), PREFIX));
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config); otherStorage = null;
  storage.insertUser(user); service = stateService(storage);
});
afterEach(async () => {
  vi.useRealTimers(); vi.restoreAllMocks();
  otherStorage?.close(); storage?.close();
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe daily-state cleanup");
  await rm(target, { recursive: true, force: true });
});

describe("canonical daily food and water restore on isolated SQLite", () => {
  it("keeps versions increasing across same-millisecond writes, rewards and a backward clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2030-01-01T12:00:00Z"));
    await service.addMealEntries(user, { entries: [entry] });
    let previous = storage.getSnapshotMetaByUserId(user.id).updatedAt;
    vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
    const snapshot = storage.getSnapshotByUserId(user.id);
    const operations = [
      () => storage.addMealEntries(user.id, [{ ...entry, id: "second-entry" }]),
      () => storage.upsertWaterState(user.id, water),
      () => storage.upsertProfileState(user.id, snapshot.profile),
      () => storage.upsertFridgeState(user.id, snapshot.fridge),
      () => storage.upsertMealState(user.id, storage.getMealStateByUserId(user.id)),
      () => storage.upsertSnapshot(user.id, { ...storage.getSnapshotByUserId(user.id), updatedAt: "2000-01-01T00:00:00Z" }),
      () => service.getCompanionState(user),
    ];
    for (const operation of operations) {
      await operation();
      const current = storage.getSnapshotMetaByUserId(user.id).updatedAt;
      expect(Date.parse(current)).toBeGreaterThan(Date.parse(previous));
      previous = current;
    }
    expect(storage.getMealStateByUserId(user.id).items).toHaveLength(2);
  });

  it.each([true, false])("serializes independent SQLite workers (expected version: %s)", async (versioned) => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2030-01-01T12:00:00Z"));
    storage.addMealEntries(user.id, [entry]);
    const baseVersion = storage.getSnapshotMetaByUserId(user.id).updatedAt;
    const source = `
      const { parentPort, workerData } = require("node:worker_threads");
      (async () => {
        const { createSqliteStorage } = await import(workerData.adapter);
        const storage = await createSqliteStorage(workerData.config);
        Date.now = () => Date.parse("2026-12-12T12:00:00Z");
        parentPort.once("message", () => {
          try {
            storage.addMealEntries(workerData.userId, [workerData.entry], workerData.context);
            parentPort.postMessage({ ok: true });
          } catch (error) { parentPort.postMessage({ ok: false, code: error.code }); }
          finally { storage.close(); parentPort.close(); }
        });
        parentPort.postMessage("ready");
      })().catch((error) => { throw error; });
    `;
    const workers = ["worker-a", "worker-b"].map((id) => new Worker(source, { eval: true, workerData: {
      adapter: new URL("./sqlite.mjs", import.meta.url).href, config, userId: user.id,
      entry: { ...entry, id }, context: versioned ? { baseVersion } : undefined,
    } }));
    try {
      await Promise.all(workers.map((worker) => once(worker, "message")));
      const pending = Promise.all(workers.map((worker) => once(worker, "message")));
      workers.forEach((worker) => worker.postMessage("go"));
      const results = (await pending).map(([result]) => result);
      expect(results.filter((result) => result.ok)).toHaveLength(versioned ? 1 : 2);
      if (versioned) expect(results.find((result) => !result.ok).code).toBe("STATE_CONFLICT");
      expect(storage.getMealStateByUserId(user.id).items).toHaveLength(versioned ? 2 : 3);
      expect(Date.parse(storage.getSnapshotMetaByUserId(user.id).updatedAt) - Date.parse(baseVersion)).toBe(versioned ? 1 : 2);
    } finally { await Promise.all(workers.map((worker) => worker.terminate())); }
  }, 15_000);

  it("rolls a failed meal transaction back and releases its write lock", () => {
    storage.addMealEntries(user.id, [entry]);
    const before = storage.getMealStateReceiptByUserId(user.id);
    const invalid = { ...entry, id: "broken-entry", product: { ...entry.product, get name() { throw new Error("Synthetic normalization failure"); } } };
    expect(() => storage.addMealEntries(user.id, [invalid])).toThrow("Synthetic normalization failure");
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
    storage.addMealEntries(user.id, [{ ...entry, id: "retry-entry" }]);
    expect(storage.getMealStateByUserId(user.id).items).toHaveLength(2);
  });

  it("returns food and metadata from the same SQLite read transaction and survives reopen", async () => {
    await service.addMealEntries(user, { entries: [entry] });
    const receipt = await service.getMealStateReceipt(user);
    expect(receipt.meal.items).toMatchObject([{ id: entry.id, quantity: entry.quantity }]);
    expect(receipt.meta).toEqual(storage.getSnapshotMetaByUserId(user.id));
    storage.close(); storage = await createSqliteStorage(config); service = stateService(storage);
    expect(await service.getMealStateReceipt(user)).toEqual(receipt);
    otherStorage = await createSqliteStorage(config);
    otherStorage.addMealEntries(user.id, [{ ...entry, id: "second-food" }]);
    const updated = await service.getMealStateReceipt(user);
    expect(updated.meal.items).toHaveLength(2);
    expect(updated.meta).toEqual(otherStorage.getSnapshotMetaByUserId(user.id));
  });

  it("preserves meals, water settings and history after reopening storage and retrying an entry", async () => {
    await service.saveWaterState(user, water);
    await service.addMealEntries(user, { entries: [entry] });
    const saved = await service.getSnapshot(user);
    storage.close(); storage = await createSqliteStorage(config); service = stateService(storage);
    const restored = await service.getSnapshot(user);
    expect(restored.water).toEqual(saved.water);
    expect(restored.water).toMatchObject({ consumedMl: 750, dailyWaterGoal: 2300, glassSizeMl: 250, targetMode: "manual" });
    expect(restored.water.history).toEqual(expect.arrayContaining(water.history));
    expect(restored.meal.items).toEqual(saved.meal.items);
    await service.addMealEntries(user, { entries: [entry] });
    expect((await service.getMealState(user)).items).toHaveLength(1);
    expect((await service.getWaterState(user)).consumedMl).toBe(750);
  });
  it("reads another connection's confirmed water while keeping account state isolated", async () => {
    await service.saveWaterState(user, water);
    await service.addMealEntries(user, { entries: [entry] });
    otherStorage = await createSqliteStorage(config);
    const otherService = stateService(otherStorage);
    const updated = { ...water, consumedMl: 1250 };
    await otherService.saveWaterState(user, updated);
    expect((await service.getSnapshot(user)).water.consumedMl).toBe(1250);
    const secondUser = { ...user, id: "daily-second-owner", email: "second-daily@example.test", name: "Second Daily QA" };
    otherStorage.insertUser(secondUser);
    await otherService.saveWaterState(secondUser, { ...water, consumedMl: 500 });
    expect((await service.getWaterState(secondUser)).consumedMl).toBe(500);
    expect((await service.getWaterState(user)).consumedMl).toBe(1250);
    expect((await service.getMealState(user)).items).toHaveLength(1);
    expect((await service.getMealState(secondUser)).items).toHaveLength(0);
  });
});
