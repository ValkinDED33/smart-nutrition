import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { createPasswordRecord } from "../lib/domain.mjs";
import { createSqliteStorage } from "./sqlite.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createPlatformService } from "../services/platformService.mjs";
import { createStateService } from "../services/stateService.mjs";

const PREFIX = "smart-nutrition-catalog-visibility-";
const removeFixture = async (directory) => {
  const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe catalog test cleanup");
  await rm(target, { recursive: true, force: true });
};

it("keeps the approved catalog shared while isolating pending submissions and personal diaries", async () => {
  const directory = await mkdtemp(join(tmpdir(), PREFIX));
  const config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  let storage;
  try {
    storage = await createSqliteStorage(config);
    const base = { name: "Catalog QA", createdAt: "2026-12-14T10:00:00.000Z", emailVerified: true,
      age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate",
      ...createPasswordRecord("Synthetic-Catalog-QA-1234", 1000) };
    const author = { ...base, id: "catalog-author", email: "author@example.test", role: "USER" };
    const reader = { ...base, id: "catalog-reader", email: "reader@example.test", role: "USER" };
    const moderator = { ...base, id: "catalog-reviewer", email: "reviewer@example.test", role: "MODERATOR" };
    for (const actor of [author, reader, moderator]) storage.insertUser(actor);
    const createCatalog = () => createPlatformService({ platformRepository: createPlatformRepository(storage),
      config: { productSubmissionDailyLimit: 10, catalogCacheTtlSeconds: 0 } });
    let catalog = createCatalog();
    const submitted = await catalog.submitCatalogProduct(author, { requestId: "visibility-submit", name: "QA shared oats", unit: "g",
      calories: 100, protein: 4, fat: 2, carbs: 16.5 });
    const productId = submitted.item.id;
    const visible = (actor) => catalog.listVisibleCatalogProducts(actor, { search: "QA shared oats" });
    expect((await visible(author)).map((item) => item.id)).toContain(productId);
    expect((await visible(reader)).map((item) => item.id)).not.toContain(productId);
    expect((await catalog.listModerationQueue(moderator)).map((item) => item.id)).toContain(productId);
    await expect(catalog.reviewCatalogProduct(reader, productId, { decision: "approve" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const approved = await catalog.reviewCatalogProduct(moderator, productId, { decision: "approve" });
    expect(approved.status).toBe("approved");
    expect((await visible(author)).map((item) => item.id)).toContain(productId);
    expect((await visible(reader)).map((item) => item.id)).toContain(productId);
    const state = createStateService({ stateRepository: createStateRepository(storage) });
    const intake = await state.addProductIntake(reader, { product: approved, source: "search", quantity: 137,
      mealType: "lunch", idempotencyKey: "shared-product-intake" });
    expect(intake.outcomes.mealAdded).toBe(true);
    expect(storage.getMealStateByUserId(author.id).items).toHaveLength(0);
    expect(storage.getMealStateByUserId(reader.id).items).toHaveLength(1);
    storage.close(); storage = await createSqliteStorage(config); catalog = createCatalog();
    expect((await visible(reader)).map((item) => item.id)).toContain(productId);
    expect(storage.getMealStateByUserId(reader.id).items[0]).toMatchObject({ quantity: 137, product: { id: productId } });
    expect(storage.getMealStateByUserId(author.id).items).toHaveLength(0);
  } finally {
    storage?.close();
    await removeFixture(directory);
  }
});
