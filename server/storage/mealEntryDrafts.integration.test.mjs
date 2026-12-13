import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSqliteStorage } from "./sqlite.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createStateService } from "../services/stateService.mjs";
import { requireMealEntryCommand } from "../lib/mealEntryDrafts.mjs";

const PREFIX = "smart-nutrition-entry-draft-";
const user = { id: "draft-owner", email: "draft@example.test", name: "Draft QA", role: "USER", emailVerified: true,
  age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate",
  passwordHash: "synthetic", passwordSalt: "synthetic", passwordVersion: 1, createdAt: "2026-12-13T10:00:00Z" };
const entry = { id: "draft-food", quantity: 150, mealType: "lunch", eatenAt: "2026-12-13T10:00:00Z", origin: "manual",
  product: { id: "draft-product", name: "QA oats", source: "Manual", unit: "g", nutrients: { calories: 100, protein: 4 },
    imageUrl: "data:image/png;base64,private", facts: { ingredientsText: "oats, milk", allergens: ["milk"] } } };
const input = { product: entry.product, quantityInput: "", mealType: "dinner", searchQuery: "QA" };
let directory, config, storage, service;
const context = () => ({ baseVersion: storage.getSnapshotMetaByUserId(user.id).updatedAt, deviceId: "draft-qa" });
const body = (changes = {}) => ({ requestId: "save", expectedRevision: null, originalEntry: entry, input, ...changes });
const savedDraft = () => storage.getMealStateByUserId(user.id).entryDrafts[0];
const save = (changes = {}, sync = context()) => service.saveMealEntryDraft(user, entry.id, body(changes), sync);
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), PREFIX));
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config);
  storage.insertUser(user);
  storage.addMealEntries(user.id, [entry]);
  service = createStateService({ stateRepository: createStateRepository(storage) });
});
afterEach(async () => {
  vi.useRealTimers(); vi.restoreAllMocks(); storage?.close();
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe draft test cleanup");
  await rm(target, { recursive: true, force: true });
});

describe("meal entry drafts on isolated SQLite", () => {
  it("restores a confirmed unfinished edit after closing/reopening storage without changing intake", async () => {
    const before = storage.getMealStateByUserId(user.id);
    const previousMeta = storage.getSnapshotMetaByUserId(user.id);
    const reconcile = vi.spyOn(storage.companionProgress, "reconcile");
    const initialize = vi.spyOn(storage.companionProgress, "initialize");
    await save();
    expect(reconcile).not.toHaveBeenCalled(); expect(initialize).not.toHaveBeenCalled();
    const meta = storage.getSnapshotMetaByUserId(user.id);
    expect(meta.mealUpdatedAt).toBe(previousMeta.mealUpdatedAt);
    expect(Date.parse(meta.updatedAt)).toBeGreaterThan(Date.parse(previousMeta.updatedAt));
    storage.close(); storage = await createSqliteStorage(config);
    const restored = storage.getMealStateReceiptByUserId(user.id);
    expect(restored.meal.items).toEqual(before.items);
    expect(restored.meal.totalNutrients).toEqual(before.totalNutrients);
    expect(restored.meal.entryDrafts[0]).toMatchObject({ entryId: entry.id, ownerUserId: user.id, quantityInput: "", searchQuery: "QA", mealType: "dinner" });
    expect(JSON.stringify(restored.meal.entryDrafts)).not.toContain("private");
    expect(restored.meal.entryDrafts[0].product.facts).toEqual(entry.product.facts);
    expect(restored.meta).toEqual(meta);
  });
  it("does not rewrite normalized food rows or their internal timestamps for draft-only commands", async () => {
    const database = new DatabaseSync(config.sqlitePath);
    try {
      const before = database.prepare("SELECT * FROM meal_entries WHERE user_id = ?").all(user.id);
      await save();
      expect(savedDraft().revision).toBe(storage.getSnapshotMetaByUserId(user.id).updatedAt);
      expect(database.prepare("SELECT * FROM meal_entries WHERE user_id = ?").all(user.id)).toEqual(before);
      await service.discardMealEntryDraft(user, entry.id, { requestId: "discard", expectedRevision: savedDraft().revision }, context());
      expect(database.prepare("SELECT * FROM meal_entries WHERE user_id = ?").all(user.id)).toEqual(before);
    } finally { database.close(); }
  });
  it("uses a server fingerprint despite client normalization and retains complete original allergen/ingredient facts", async () => {
    const facts = { ...entry.product.facts, ingredientsText: "oats, milk ".repeat(150), allergens: Array.from({ length: 20 }, (_, index) => `allergen-${index}`) };
    storage.upsertMealState(user.id, { items: [{ ...entry, draftFingerprint: "forged", product: { ...entry.product, facts } }] });
    const canonical = storage.getMealStateByUserId(user.id).items[0];
    expect(canonical.draftFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(canonical.draftFingerprint).not.toBe("forged");
    const lossyClientProduct = { ...entry.product, facts: { ingredientsText: facts.ingredientsText.slice(0, 1200), allergens: facts.allergens.slice(0, 16), carbohydrateTypes: [] } };
    await save({ originalEntry: undefined, originalFingerprint: canonical.draftFingerprint,
      input: { ...input, product: lossyClientProduct } });
    expect(savedDraft().product.facts).toEqual(facts);
    const previousFingerprint = canonical.draftFingerprint;
    storage.upsertMealState(user.id, { items: [{ ...canonical, quantity: 180 }] });
    expect(storage.getMealStateByUserId(user.id).items[0].draftFingerprint).not.toBe(previousFingerprint);
    await expect(save({ requestId: "stale-original", expectedRevision: savedDraft().revision,
      originalEntry: undefined, originalFingerprint: previousFingerprint })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(savedDraft().product.facts).toEqual(facts);
  });
  it.each(["meal", "snapshot", "profile", "water", "fridge", "add", "delete", "template", "product"])("preserves authoritative drafts/receipts through ordinary %s writes", async (kind) => {
    await save();
    const drafts = structuredClone(storage.getMealStateByUserId(user.id));
    const snapshot = storage.getSnapshotByUserId(user.id);
    const meal = { ...drafts, entryDrafts: [], entryDraftReceipts: [] };
    const operations = {
      meal: () => storage.upsertMealState(user.id, meal),
      snapshot: () => storage.upsertSnapshot(user.id, { ...snapshot, meal }),
      profile: () => storage.upsertProfileState(user.id, snapshot.profile),
      water: () => storage.upsertWaterState(user.id, snapshot.water),
      fridge: () => storage.upsertFridgeState(user.id, snapshot.fridge),
      add: () => storage.addMealEntries(user.id, [{ ...entry, id: "another" }]),
      delete: () => storage.removeMealEntry(user.id, entry.id),
      template: () => storage.addMealTemplate(user.id, { id: "template", name: "QA", mealType: "lunch", items: [] }),
      product: () => storage.upsertMealProduct(user.id, "saved", entry.product),
    };
    await operations[kind]();
    expect(storage.getMealStateByUserId(user.id).entryDrafts).toEqual(drafts.entryDrafts);
    expect(storage.getMealStateByUserId(user.id).entryDraftReceipts).toEqual(drafts.entryDraftReceipts);
  });
  it("ignores forged drafts from a whole-snapshot writer even when there were no saved drafts", async () => {
    const snapshot = storage.getSnapshotByUserId(user.id);
    await save(); const forged = savedDraft();
    storage.insertUser({ ...user, id: "another-owner", email: "another@example.test" });
    storage.upsertSnapshot("another-owner", { ...snapshot, meal: { ...snapshot.meal, items: [], entryDrafts: [{ ...forged, ownerUserId: "another-owner" }] } });
    expect(storage.getMealStateByUserId("another-owner").entryDrafts).toEqual([]);
  });
  it("retries confirmed save/discard commands with the original frozen version without another write", async () => {
    const original = context(); await save({}, original);
    const afterSave = storage.getSnapshotMetaByUserId(user.id);
    await save({}, original);
    expect(storage.getSnapshotMetaByUserId(user.id)).toEqual(afterSave);
    const discardContext = context();
    const discard = { requestId: "discard", expectedRevision: savedDraft().revision };
    await service.discardMealEntryDraft(user, entry.id, discard, discardContext);
    const afterDiscard = storage.getSnapshotMetaByUserId(user.id);
    await service.discardMealEntryDraft(user, entry.id, discard, discardContext);
    expect(storage.getSnapshotMetaByUserId(user.id)).toEqual(afterDiscard);
    expect(storage.getMealStateByUserId(user.id).entryDrafts).toEqual([]);
    expect(afterDiscard.mealUpdatedAt).toBe(afterSave.mealUpdatedAt);
  });
  it("atomically applies only the expected draft to the same entry and replays finish safely", async () => {
    await save();
    const sync = context(); const request = body({ requestId: "apply", expectedRevision: savedDraft().revision, input: { ...input, quantityInput: "42" } });
    const command = requireMealEntryCommand("apply", entry.id, request, sync);
    storage.mutateMealEntry(user.id, command, sync);
    const after = storage.getMealStateReceiptByUserId(user.id);
    expect(after.meal.items).toHaveLength(1);
    expect(after.meal.items[0]).toMatchObject({ id: entry.id, quantity: 42, mealType: "dinner", eatenAt: entry.eatenAt, product: { imageUrl: entry.product.imageUrl } });
    expect(after.meal.entryDrafts).toEqual([]);
    expect(after.meal.totalNutrients.calories).toBe(42);
    storage.mutateMealEntry(user.id, command, sync);
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(after);
  });
  it("rolls back both food edit and draft removal if the snapshot write fails", async () => {
    await save(); const before = storage.getMealStateReceiptByUserId(user.id);
    const database = new DatabaseSync(config.sqlitePath);
    try {
      database.exec("CREATE TRIGGER reject_draft_finish BEFORE INSERT ON snapshots BEGIN SELECT RAISE(ABORT, 'QA rollback'); END");
      await expect(service.updateMealEntry(user, entry.id, body({ requestId: "apply", expectedRevision: savedDraft().revision,
        input: { ...input, quantityInput: "42" } }), context())).rejects.toThrow("QA rollback");
      expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
    } finally { database.close(); }
  });
  it.each(["stale-version", "changed-entry", "changed-draft", "deleted-entry", "reused-request"])("fails closed and retains saved work: %s", async (kind) => {
    await save();
    const originalContext = context(); const originalDraft = savedDraft();
    if (kind === "stale-version") storage.upsertFridgeState(user.id, {});
    if (kind === "changed-entry") storage.upsertMealState(user.id, { ...storage.getMealStateByUserId(user.id), items: [{ ...entry, quantity: 180 }] });
    if (kind === "changed-draft") await save({ requestId: "newer", expectedRevision: originalDraft.revision, input: { ...input, quantityInput: "99" } });
    if (kind === "deleted-entry") storage.removeMealEntry(user.id, entry.id);
    const before = storage.getMealStateReceiptByUserId(user.id);
    const request = body({ requestId: kind === "reused-request" ? "save" : "apply", expectedRevision: originalDraft.revision,
      input: { ...input, quantityInput: "42" } });
    await expect(service.updateMealEntry(user, entry.id, request, kind === "stale-version" ? originalContext : context())).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(storage.getMealStateReceiptByUserId(user.id)).toEqual(before);
  });
  it("keeps an orphan for viewing/discard and refuses to recreate it as food", async () => {
    await save(); const revision = savedDraft().revision;
    storage.removeMealEntry(user.id, entry.id);
    await expect(save({ requestId: "overwrite", expectedRevision: revision })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(savedDraft().revision).toBe(revision);
    await service.discardMealEntryDraft(user, entry.id, { requestId: "discard", expectedRevision: revision }, context());
    expect(storage.getMealStateByUserId(user.id).items).toEqual([]);
    expect(storage.getMealStateByUserId(user.id).entryDrafts).toEqual([]);
  });
  it("serializes two independent workers without losing a confirmed draft", async () => {
    const sync = context();
    const source = `
      const { parentPort, workerData } = require("node:worker_threads");
      (async () => {
        const { createSqliteStorage } = await import(workerData.adapter);
        const storage = await createSqliteStorage(workerData.config);
        parentPort.once("message", () => {
          try { storage.mutateMealEntry(workerData.userId, workerData.command, workerData.sync); parentPort.postMessage({ ok: true }); }
          catch (error) { parentPort.postMessage({ ok: false, code: error.code }); }
          finally { storage.close(); parentPort.close(); }
        });
        parentPort.postMessage("ready");
      })().catch((error) => { throw error; });
    `;
    const workers = ["worker-a", "worker-b"].map((requestId) => new Worker(source, { eval: true, workerData: {
      adapter: new URL("./sqlite.mjs", import.meta.url).href, config, userId: user.id, sync,
      command: requireMealEntryCommand("save", entry.id, body({ requestId }), sync),
    } }));
    try {
      await Promise.all(workers.map((worker) => once(worker, "message")));
      const pending = Promise.all(workers.map((worker) => once(worker, "message")));
      workers.forEach((worker) => worker.postMessage("go"));
      const results = (await pending).map(([result]) => result);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok).code).toBe("STATE_CONFLICT");
      expect(["worker-a", "worker-b"]).toContain(savedDraft().requestId);
      expect(storage.getMealStateByUserId(user.id).entryDrafts).toHaveLength(1);
    } finally { await Promise.all(workers.map((worker) => worker.terminate())); }
  });
});
