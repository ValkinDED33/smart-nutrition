import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createAdminController } from "../controllers/admin.controller.mjs";
import { createMongoAdminRepository } from "./mongoAdminRepository.mjs";

let storage, directory;
afterEach(async () => {
  storage?.close(); storage = undefined;
  if (directory) {
    if (dirname(resolve(directory)) !== resolve(tmpdir()) || !basename(directory).startsWith("smart-nutrition-admin-stats-test-")) throw new Error("Unsafe test cleanup");
    await rm(directory, { recursive: true, force: true }); directory = undefined;
  }
});
const response = () => ({ statusCode: null, body: "", writeHead(code) { this.statusCode = code; }, end(body) { this.body = body; } });

describe("admin photo statistics truth", () => {
  it("returns explicit null through real SQLite storage, repository and admin JSON, not a fabricated zero", async () => {
    directory = await mkdtemp(join(tmpdir(), "smart-nutrition-admin-stats-test-"));
    storage = await createSqliteStorage({ dataDir: directory, sqlitePath: join(directory, "qa.sqlite"),
      legacyJsonPath: join(directory, "legacy.json"), backupDir: join(directory, "backups"), backupIntervalMs: 60_000, maxBackupFilesPerUser: 2 });
    const stats = storage.getAdminStats();
    expect(stats.photoAnalysesTotal).toBeNull();
    expect(stats.usersTotal).toBe(0); expect(stats.aiRequestsTotal).toBe(0);
    const adminRepository = createMongoAdminRepository(storage), res = response();
    await createAdminController({ platformService: {}, adminRepository, bodyLimitBytes: 1024 }).getStats({ response: res, auth: { user: { id: "qa-admin", role: "ADMIN" } } });
    expect(res.statusCode).toBe(200); expect(JSON.parse(res.body)).toEqual(stats);
  });
  it("does not invent a photo count in the legacy repository fallback", async () => {
    const repository = createMongoAdminRepository({ listUsers: async () => [], listCatalogProducts: async () => [] });
    expect((await repository.getStats()).photoAnalysesTotal).toBeNull();
  });
  it.each([0, 7])("passes an authoritative future count %s through unchanged", async (photoAnalysesTotal) => {
    const getAdminStats = vi.fn(async () => ({ photoAnalysesTotal }));
    expect(await createMongoAdminRepository({ getAdminStats }).getStats()).toEqual({ photoAnalysesTotal });
    expect(getAdminStats).toHaveBeenCalledOnce();
  });
  it("keeps statistics inaccessible to normal users", async () => {
    const getStats = vi.fn(), res = response();
    await expect(createAdminController({ platformService: {}, adminRepository: { getStats }, bodyLimitBytes: 1024 })
      .getStats({ response: res, auth: { user: { id: "qa-user", role: "USER" } } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getStats).not.toHaveBeenCalled();
  });
  it.each(["sqlite", "mongo", "postgres"])("keeps the %s adapter explicitly unavailable until real counting exists (source contract, not live DB)", async (adapter) => {
    const source = await readFile(`server/storage/${adapter}.mjs`, "utf8");
    expect(source).toContain("photoAnalysesTotal: null");
    expect(source).not.toContain("photoAnalysesTotal: 0");
  });
});
