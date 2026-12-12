import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
  otherStorage?.close(); storage?.close();
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe daily-state cleanup");
  await rm(target, { recursive: true, force: true });
});

describe("canonical daily food and water restore on isolated SQLite", () => {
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
