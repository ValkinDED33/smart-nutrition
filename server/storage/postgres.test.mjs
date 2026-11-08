import { describe, expect, it, vi } from "vitest";
import {
  POSTGRES_SCHEMA_MIGRATIONS,
  POSTGRES_SCHEMA_VERSION,
  runPostgresMigrations,
} from "./postgres.mjs";

const createMigrationPool = (existingChecksums = new Map()) => {
  const appliedMigrations = new Map(existingChecksums);
  const calls = [];

  const client = {
    release: vi.fn(),
    query: vi.fn(async (sql, params = []) => {
      calls.push({ sql, params });

      if (sql.includes("SELECT checksum FROM schema_migrations")) {
        const checksum = appliedMigrations.get(params[0]);
        return { rows: checksum ? [{ checksum }] : [] };
      }

      if (sql.includes("INSERT INTO schema_migrations")) {
        appliedMigrations.set(params[0], params[2]);
      }

      return { rows: [] };
    }),
  };
  return { appliedMigrations, calls, client, connect: vi.fn(async () => client),
    query: vi.fn(async () => { throw new Error("Unpinned migration query"); }) };
};

describe("PostgreSQL schema migrations", () => {
  it("applies tracked migrations under an advisory lock and stores the schema version", async () => {
    const pool = createMigrationPool();

    await runPostgresMigrations(pool);

    expect([...pool.appliedMigrations.keys()]).toEqual(
      POSTGRES_SCHEMA_MIGRATIONS.map((migration) => migration.id)
    );
    expect(
      pool.calls.some((call) => call.sql.includes("CREATE TABLE IF NOT EXISTS schema_migrations"))
    ).toBe(true);
    expect(pool.calls.some((call) => call.sql.includes("SELECT pg_advisory_lock"))).toBe(true);
    expect(pool.calls.some((call) => call.sql.includes("SELECT pg_advisory_unlock"))).toBe(true);
    expect(pool.connect).toHaveBeenCalledOnce();
    expect(pool.query).not.toHaveBeenCalled();
    expect(pool.client.release).toHaveBeenCalledWith(undefined);
    expect(pool.calls.findIndex((call) => call.sql.includes("pg_advisory_lock"))).toBeLessThan(
      pool.calls.findIndex((call) => call.sql.includes("CREATE TABLE")));
    expect(pool.calls.filter((call) => call.sql === "BEGIN")).toHaveLength(
      POSTGRES_SCHEMA_MIGRATIONS.length
    );
    expect(
      pool.calls.some(
        (call) =>
          call.sql.includes("INSERT INTO smart_nutrition_meta") &&
          call.params[0] === "schema_version" &&
          call.params[1] === POSTGRES_SCHEMA_VERSION
      )
    ).toBe(true);
  });

  it("refuses to continue when an applied migration checksum changes", async () => {
    const pool = createMigrationPool(new Map([[POSTGRES_SCHEMA_MIGRATIONS[0].id, "tampered"]]));

    await expect(runPostgresMigrations(pool)).rejects.toThrow("checksum mismatch");

    expect(pool.calls.some((call) => call.sql.includes("SELECT pg_advisory_lock"))).toBe(true);
    expect(pool.calls.some((call) => call.sql.includes("SELECT pg_advisory_unlock"))).toBe(true);
    expect(pool.calls.some((call) => call.sql === "BEGIN")).toBe(false);
    expect(pool.client.release).toHaveBeenCalledWith(expect.any(Error));
  });

  it("rolls back a failed migration on its locked connection and always releases it", async () => {
    const pool = createMigrationPool();
    const run = pool.client.query.getMockImplementation();
    pool.client.query.mockImplementation(async (sql, params) => {
      if (sql === POSTGRES_SCHEMA_MIGRATIONS[0].sql) throw new Error("DDL failure");
      return run(sql, params);
    });
    await expect(runPostgresMigrations(pool)).rejects.toThrow("DDL failure");
    expect(pool.client.query).toHaveBeenCalledWith("ROLLBACK");
    expect(pool.client.query).not.toHaveBeenCalledWith("COMMIT");
    expect(pool.appliedMigrations.size).toBe(0);
    expect(pool.calls.at(-1).sql).toContain("pg_advisory_unlock");
    expect(pool.client.release).toHaveBeenCalledWith(expect.any(Error));
  });

  it("discards a connection whose session advisory lock cannot be released", async () => {
    const pool = createMigrationPool();
    const run = pool.client.query.getMockImplementation();
    pool.client.query.mockImplementation(async (sql, params) => {
      if (sql.includes("pg_advisory_unlock")) throw new Error("Unlock failed");
      return run(sql, params);
    });
    await expect(runPostgresMigrations(pool)).rejects.toThrow("Unlock failed");
    expect(pool.client.release).toHaveBeenCalledWith(expect.any(Error));
  });
});
