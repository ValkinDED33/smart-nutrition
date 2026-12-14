import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSqliteStorage } from "./sqlite.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createPlatformService } from "../services/platformService.mjs";
import { createPasswordRecord } from "../lib/domain.mjs";
import { normalizeCatalogRecipeContent } from "../../contracts/catalogRecipe.mjs";
import { catalogRecipeId } from "../lib/catalogRecipes.mjs";
import { createStateController } from "../controllers/state.controller.mjs";
import { createAdminController } from "../controllers/admin.controller.mjs";
import { createApiRouter } from "../routes/index.mjs";
import { handleRouteError } from "../runtime/errorHandler.mjs";

const PREFIX = "smart-nutrition-recipe-publication-";
const VERSION = "2026-12-14T10:00:00.000Z";
const base = { name: "Recipe QA", emailVerified: true, createdAt: VERSION, age: 30, weight: 70, height: 175,
  gender: "male", goal: "maintain", activity: "moderate", ...createPasswordRecord("Synthetic-Recipe-QA-1234", 1000) };
const author = { ...base, id: "recipe-author", email: "recipe-author@example.test", role: "USER" };
const reader = { ...base, id: "recipe-reader", email: "recipe-reader@example.test", role: "USER" };
const moderator = { ...base, id: "recipe-moderator", email: "recipe-mod@example.test", role: "MODERATOR" };
const product = { id: "recipe-oats", name: "Oats", source: "Manual", unit: "g", nutrients: { calories: 100, protein: 4, fat: 2, carbs: 16.5 }, imageUrl: "data:image/png;base64,private" };
const template = { id: "own-dish", name: "My dish", mealType: "lunch", items: [{ product, quantity: 137 }], createdAt: VERSION };
const content = () => normalizeCatalogRecipeContent({ title: "Shared oats", description: "Oats with water", steps: ["Cook the oats."], mealType: template.mealType, items: template.items });
const id = catalogRecipeId(author.id, template.id);
let directory, config, storage, service, sequence;
const connect = async () => { storage = await createSqliteStorage(config); service = createPlatformService({ platformRepository: createPlatformRepository(storage), config: { productSubmissionDailyLimit: 100 } }); };
const submit = (changes = {}, actor = author) => service.submitRecipePublication(actor, { expectedUserId: actor.id, requestId: `submit-${++sequence}`,
  expectedVersion: null, sourceTemplateId: template.id, content: content(), ...changes });
const list = (actor = reader, mode = "public", changes = {}) => service.listRecipePublications(actor, mode, { expectedUserId: actor.id, ...changes });
const review = (version = 1, decision = "approve", changes = {}, actor = moderator) => service.reviewRecipePublication(actor, id, {
  expectedUserId: actor.id, requestId: `review-${++sequence}`, expectedVersion: version, decision, reason: "Please add clear steps.", ...changes });
const withdraw = (version, actor = author) => service.withdrawRecipePublication(actor, id, { expectedUserId: actor.id,
  requestId: `withdraw-${++sequence}`, expectedVersion: version });
const http = async (path, actor, method = "GET", body = {}) => {
  const router = createApiRouter({ stateController: createStateController({ platformService: service, bodyLimitBytes: 65536 }),
    adminController: createAdminController({ platformService: service, bodyLimitBytes: 65536 }) });
  const request = Readable.from([Buffer.from(JSON.stringify(body))]); request.method = method; request.headers = { "content-type": "application/json" };
  const response = { statusCode: 0, headers: {}, body: "", setHeader(key, value) { this.headers[key] = value; },
    writeHead(status, headers) { this.statusCode = status; Object.assign(this.headers, headers); }, end(value) { this.body = value; } };
  const url = new URL(path, "http://local");
  try { await router({ request, response, auth: { user: actor }, url, pathname: url.pathname }); }
  catch (error) { if (!handleRouteError(error, response)) throw error; }
  return { status: response.statusCode, data: JSON.parse(response.body), headers: response.headers };
};
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), PREFIX)); sequence = 0;
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "unused.json"),
    backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 };
  await connect(); for (const actor of [author, reader, moderator]) storage.insertUser(actor);
  storage.upsertMealState(author.id, { templates: [template] });
});
afterEach(async () => {
  storage?.close(); const target = resolve(directory);
  if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(PREFIX)) throw new Error("Unsafe recipe QA cleanup");
  await rm(target, { recursive: true, force: true });
});

describe("recipe publications extend the shared catalog, not private community snapshots", () => {
  it("serves actual HTTP routes with bound owners, no-store and public-only projections", async () => {
    const saved = await http(`/api/foods/recipes/submissions?expectedUserId=${author.id}`, author, "POST", {
      expectedUserId: author.id, expectedVersion: null, requestId: "http-submit", sourceTemplateId: template.id, content: content() });
    expect(saved.status).toBe(200); expect(saved.headers["Cache-Control"]).toBe("no-store");
    expect(saved.data.acknowledgedRequestId).toBe("http-submit");
    expect((await http(`/api/foods/recipes?expectedUserId=${reader.id}`, reader)).data.items).toEqual([]);
    const reviewed = await http(`/api/admin/foods/recipes/${id}?expectedUserId=${moderator.id}`, moderator, "PATCH", {
      expectedUserId: moderator.id, expectedVersion: 1, requestId: "http-approve", decision: "approve" });
    expect(reviewed.status).toBe(200);
    const publicPage = await http(`/api/foods/recipes?expectedUserId=${reader.id}`, reader);
    expect(publicPage.status).toBe(200); expect(publicPage.data.items).toHaveLength(1);
    expect(JSON.stringify(publicPage.data)).not.toContain("catalogRecipe"); expect(JSON.stringify(publicPage.data)).not.toContain("sourceTemplateId");
    expect((await http(`/api/foods/recipes?expectedUserId=${author.id}`, reader)).status).toBe(403);
    expect((await http("/api/foods/recipes", reader)).status).toBe(403);
    expect((await http(`/api/admin/foods/recipes?expectedUserId=${reader.id}`, reader)).status).toBe(403);
  });
  it("keeps personal dishes private until an explicit reviewed submission and restores readers' copies", async () => {
    expect((await list()).items).toEqual([]);
    const saved = await submit(); expect(saved.item.status).toBe("pending");
    expect((await list()).items).toEqual([]); expect((await list(author, "own")).items).toHaveLength(1);
    expect((await list(moderator, "moderation")).items).toHaveLength(1);
    await review(); const shared = (await list()).items[0];
    expect(shared.content.title).toBe("Shared oats"); expect(shared.sourceTemplateId).toBeUndefined();
    expect(shared.reason).toBeUndefined(); expect(JSON.stringify(shared)).not.toContain("data:image");
    const copy = { id: `recipe-copy:${reader.id}:${shared.id}:${shared.version}`, name: shared.content.title, mealType: shared.content.mealType,
      items: shared.content.items, createdAt: shared.publishedAt };
    storage.addMealTemplate(reader.id, copy);
    const secondCopy = { ...copy, id: `recipe-copy:${moderator.id}:${shared.id}:${shared.version}` };
    storage.addMealTemplate(moderator.id, secondCopy);
    expect(storage.getMealStateByUserId(reader.id).items).toEqual([]);
    expect(storage.listCatalogProducts({ viewerUserId: reader.id, search: "Shared" })).toEqual([]);
    storage.close(); await connect();
    expect((await list()).items[0]).toEqual(shared);
    expect(storage.getMealStateByUserId(reader.id).templates[0]).toMatchObject({ id: copy.id, name: copy.name });
    await withdraw(2); expect((await list()).items).toEqual([]);
    expect(storage.getMealStateByUserId(reader.id).templates[0].id).toBe(copy.id);
    expect(storage.getMealStateByUserId(moderator.id).templates[0].id).toBe(secondCopy.id);
    expect(storage.getMealStateByUserId(author.id).templates[0].id).toBe(template.id);
  });
  it("keeps the approved snapshot public while an edit is pending or rejected", async () => {
    await submit(); await review(); const previous = (await list()).items[0];
    await submit({ expectedVersion: 2, content: { ...content(), title: "Private revision" } });
    expect((await list()).items[0]).toEqual(previous);
    expect(JSON.stringify(await list())).not.toContain("Private revision");
    expect((await list(reader, "public", { search: "Private revision" })).items).toEqual([]);
    expect((await list(moderator, "moderation")).items[0].content.title).toBe("Private revision");
    await review(3, "reject"); expect((await list()).items[0]).toEqual(previous);
    expect((await list(author, "own")).items[0]).toMatchObject({ status: "rejected", reason: "Please add clear steps.", hasPublishedVersion: true });
    await submit({ expectedVersion: 4, content: { ...content(), title: "Reviewed revision" } }); await review(5);
    expect((await list()).items[0].content.title).toBe("Reviewed revision");
  });
  it.each([["Вівсянка з молоком", "ВІВСЯНКА"], ["Łosoś z ryżem", "ŁOSOŚ"]])("finds Unicode recipe titles without ASCII-only database case folding: %s", async (title, search) => {
    await submit({ content: { ...content(), title } }); await review();
    expect((await list(reader, "public", { search })).items[0]?.content.title).toBe(title);
  });
  it("replays the same command without new catalog versions, audit rows or food", async () => {
    const body = { requestId: "stable-command" }; const first = await submit(body); const again = await submit(body);
    expect(again).toEqual(first); expect(storage.listAuditLogs()).toHaveLength(1);
    expect(storage.getMealStateByUserId(author.id).items).toEqual([]);
    await expect(submit({ ...body, content: { ...content(), title: "Changed request" } })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
  });
  it("serializes competing moderator decisions", async () => {
    await submit();
    const results = await Promise.allSettled([review(1, "approve"), review(1, "reject")]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")[0].reason.code).toBe("STATE_CONFLICT");
    expect((await list(author, "own")).items[0].version).toBe(2); expect(storage.listAuditLogs()).toHaveLength(2);
  });
  it("acknowledges identical concurrent moderator retries once", async () => {
    await submit();
    const [first, second] = await Promise.all([review(1, "approve", { requestId: "same-review" }), review(1, "approve", { requestId: "same-review" })]);
    expect(second).toEqual(first); expect(first.item.version).toBe(2); expect(storage.listAuditLogs()).toHaveLength(2);
  });
  it("reports a failed source read as unavailable, not an empty new publication", async () => {
    const unavailable = createPlatformService({ platformRepository: { ...createPlatformRepository(storage),
      findCatalogProductById: async () => { throw new Error("Synthetic storage failure"); } }, config: {} });
    await expect(unavailable.getOwnRecipePublication(author, template.id, author.id)).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
  });
  it("keeps pagination complete beyond the first reviewed recipe page", async () => {
    const templates = Array.from({ length: 21 }, (_, index) => ({ ...template, id: `paged-dish-${index}` }));
    storage.upsertMealState(author.id, { templates });
    for (const source of templates) {
      const saved = await submit({ sourceTemplateId: source.id });
      await service.reviewRecipePublication(moderator, saved.item.id, { expectedUserId: moderator.id, expectedVersion: 1, requestId: `page-review-${source.id}`, decision: "approve" });
    }
    const first = await list(); expect(first.items).toHaveLength(20); expect(first.nextCursor).not.toBeNull();
    const second = await list(reader, "public", { afterId: first.nextCursor }); expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull(); expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(21);
  });
  it.each([author, reader])("refuses ordinary user review even for the author's own publication: $id", async (actor) => {
    await submit(); await expect(review(1, "approve", {}, actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await list()).items).toEqual([]);
  });
  it("uses fresh database roles rather than the submitted moderator snapshot", async () => {
    await submit(); storage.updateUserRole({ userId: moderator.id, role: "USER" });
    await expect(review()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("refuses another owner's template, withdrawal and identity", async () => {
    await expect(submit({}, reader)).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    await submit(); await expect(withdraw(1, reader)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(list(reader, "own", { expectedUserId: author.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("refuses stale versions, reused decisions and unreviewed content substitution", async () => {
    await submit(); await review();
    await expect(review(1)).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    await expect(review(2)).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    await expect(submit({ expectedVersion: 2, content: { ...content(), items: [{ product, quantity: 999 }] } })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    await expect(service.reviewCatalogProduct(moderator, id, { decision: "approve" })).rejects.toMatchObject({ code: "INVALID_FOOD_SUBMISSION" });
  });
  it("rolls back publication and version writes when the audit insert fails", async () => {
    await submit(); const database = new DatabaseSync(config.sqlitePath);
    database.exec("CREATE TRIGGER reject_recipe_audit BEFORE INSERT ON audit_logs WHEN NEW.action = 'catalog.recipe_approve' BEGIN SELECT RAISE(ABORT, 'QA audit unavailable'); END"); database.close();
    await expect(review()).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
    expect((await list()).items).toEqual([]); expect((await list(author, "own")).items[0].version).toBe(1);
    expect(storage.listAuditLogs()).toHaveLength(1);
  });
  it.each([{}, { decision: "anything" }, { decision: "reject", reason: "" }])("never defaults an invalid review to approval: %j", async (changes) => {
    await submit(); await expect(service.reviewRecipePublication(moderator, id, { expectedUserId: moderator.id, requestId: "invalid", expectedVersion: 1, ...changes }))
      .rejects.toMatchObject({ code: "INVALID_FOOD_SUBMISSION" });
  });
});
