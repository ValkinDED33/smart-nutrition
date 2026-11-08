import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const readStorageSource = (fileName) =>
  readFileSync(path.join(__dirname, fileName), "utf8");

describe("user deletion storage contract", () => {
  it("keeps registration rollback clean across relational storage adapters", () => {
    const sqliteSource = readStorageSource("sqlite.mjs");
    const postgresSource = readStorageSource("postgres.mjs");

    expect(sqliteSource).toContain("PRAGMA foreign_keys = ON;");
    [
      "sessions",
      "password_reset_tokens",
      "registration_verification_tokens",
      "snapshots",
      "profile_states",
      "profile_weight_history",
      "meal_entries",
      "meal_templates",
      "meal_product_collections",
      "catalog_products",
      "assistant_messages",
      "ai_usage_events",
    ].forEach((tableName) => {
      expect(sqliteSource).toContain(`CREATE TABLE IF NOT EXISTS ${tableName}`);
      expect(sqliteSource).toContain("ON DELETE CASCADE");
    });

    [
      "sessions",
      "password_reset_tokens",
      "registration_verification_tokens",
      "snapshots",
      "catalog_products",
      "assistant_messages",
      "ai_usage_events",
    ].forEach((tableName) => {
      expect(postgresSource).toContain(`CREATE TABLE IF NOT EXISTS ${tableName}`);
      expect(postgresSource).toContain("ON DELETE CASCADE");
    });
  });

  it("cleans Mongo user-owned documents explicitly when registration rollback deletes a user", () => {
    const mongoSource = readStorageSource("mongo.mjs");

    [
      "communityModeration.eraseUserData(userId, async (session) =>",
      "const options = { session }",
      "collections.users.deleteOne({ id: userId }, options)",
      "collections.sessions.deleteMany({ userId }, options)",
      'database.collection("assistant_memory").deleteOne({ userId }, options)',
      "collections.passwordResetTokens.deleteMany({ userId }, options)",
      "collections.registrationVerificationTokens.deleteMany({ userId }, options)",
      "collections.states.deleteOne({ userId }, options)",
      "collections.profiles.deleteOne({ userId }, options)",
      "collections.meals.deleteOne({ userId }, options)",
      "collections.assistantMessages.deleteMany({ userId }, options)",
      "collections.aiRequests.deleteMany({ userId }, options)",
      "collections.catalogProducts.deleteMany({ ownerUserId: userId }, options)",
      "collections.catalogProductVersions.deleteMany(",
    ].forEach((requiredCleanup) => {
      expect(mongoSource).toContain(requiredCleanup);
    });
  });
});
