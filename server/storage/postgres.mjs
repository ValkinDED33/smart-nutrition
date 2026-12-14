import crypto from "node:crypto";
import { normalizeOnboardingDraft } from "../../contracts/onboardingDraft.mjs";
import { normalizeMealDraftState } from "../../contracts/mealEntryDraft.mjs";
import { isCatalogRecipeRecord } from "../../contracts/catalogRecipe.mjs";
import { transitionCatalogRecipe } from "../lib/catalogRecipes.mjs";
import { transitionCatalogSubmission } from "../lib/catalogSubmissions.mjs";
import { createCatalogDuplicateMatcher } from "../lib/catalogProductDuplicates.mjs";
import { applyMealEntryCommand, preserveMealDraftState, stampMealEntryFingerprints } from "../lib/mealEntryDrafts.mjs";
import { createPostgresSupportRepository } from "./supportPostgres.mjs";
import { SUPPORT_SQL_V1, SUPPORT_POSTGRES_DELETE_TRIGGER } from "./supportSql.mjs";
import { createPostgresCommunityRepository } from "./communityPostgres.mjs";
import { createPostgresAssistantMemoryStorage } from "./assistantMemoryPostgres.mjs";
import { ASSISTANT_MEMORY_SQL_V1 } from "./assistantMemorySql.mjs";
import { COMPANION_PROGRESS_SQL_V1 } from "./companionProgressSql.mjs";
import { createPostgresCompanionProgress } from "./companionProgressPostgres.mjs";
import { projectCompanionAppearance, publicCompanionState } from "../services/companionProgressPolicy.mjs";
import { COMMUNITY_SQL_SCHEMA_V1, COMMUNITY_POSTGRES_DELETE_TRIGGER } from "./communitySql.mjs";
import { promises as fs } from "node:fs";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import {
  calculateMealTotalNutrients,
  createInitialCommunityState,
  createInitialFridgeState,
  createInitialMealState,
  createInitialProfileState,
  createInitialWaterState,
  isUserRole,
  normalizeBloodPressureHistory,
  normalizeCompanionState,
  normalizeWomenHealthState,
  StateApiError,
  CommunityApiError,
} from "../lib/domain.mjs";

const parseJsonValue = (value, fallback) => {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value !== "string") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const toJsonParam = (value) => JSON.stringify(value ?? null);

const toNumber = (value, fallback = 0) => {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
};

const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const toBoolean = (value, fallback = false) =>
  typeof value === "boolean" ? value : value === 1 || value === "1" ? true : fallback;

const isVerificationChannel = (value) => value === "email";
const isProductModerationStatus = (value) =>
  value === "pending" || value === "approved" || value === "rejected";
const isAssistantMessageRole = (value) => value === "user" || value === "assistant";
const isAiUsageEventType = (value) =>
  value === "completed" || value === "blocked" || value === "failed";
const isUnit = (value) => value === "g" || value === "ml" || value === "piece";
const isSource = (value) =>
  value === "USDA" || value === "OpenFoodFacts" || value === "Manual" || value === "Recipe";

const normalizeProduct = (value, fallbackIdPrefix = "product") => {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value : {};

  return {
    id:
      typeof record.id === "string" && record.id.trim().length > 0
        ? record.id
        : `${fallbackIdPrefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name:
      typeof record.name === "string" && record.name.trim().length > 0
        ? record.name
        : "Unknown product",
    unit: isUnit(record.unit) ? record.unit : "g",
    source: isSource(record.source) ? record.source : "Manual",
    nutrients:
      record.nutrients && typeof record.nutrients === "object" && !Array.isArray(record.nutrients)
        ? record.nutrients
        : {},
    brand:
      typeof record.brand === "string" && record.brand.trim().length > 0
        ? record.brand
        : undefined,
    barcode:
      typeof record.barcode === "string" && record.barcode.trim().length > 0
        ? record.barcode
        : undefined,
    category:
      typeof record.category === "string" && record.category.trim().length > 0
        ? record.category
        : undefined,
    imageUrl:
      typeof record.imageUrl === "string" && record.imageUrl.trim().length > 0
        ? record.imageUrl
        : undefined,
    facts:
      record.facts && typeof record.facts === "object" && !Array.isArray(record.facts)
        ? record.facts
        : undefined,
  };
};

const createProductKey = (product) =>
  product?.barcode?.replace(/\D/g, "") ||
  product?.id ||
  `${product?.name ?? "product"}:${product?.brand ?? ""}`.toLowerCase();

const normalizeMealEntries = (value) =>
  Array.isArray(value)
    ? value
        .map((item, index) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            return null;
          }

          return {
            id:
              typeof item.id === "string" && item.id.trim().length > 0
                ? item.id
                : `meal-${index}-${Date.now()}`,
            product: normalizeProduct(item.product, "meal-product"),
            quantity: toNumber(item.quantity, 100),
            mealType: ["breakfast", "lunch", "dinner", "snack"].includes(item.mealType)
              ? item.mealType
              : "snack",
            eatenAt:
              typeof item.eatenAt === "string" && item.eatenAt.trim().length > 0
                ? item.eatenAt
                : new Date().toISOString(),
            origin: ["manual", "barcode", "recipe"].includes(item.origin) ? item.origin : "manual",
          };
        })
        .filter(Boolean)
    : [];

const normalizeMealTemplates = (value) =>
  Array.isArray(value)
    ? value
        .map((template, index) => {
          if (!template || typeof template !== "object" || Array.isArray(template)) {
            return null;
          }

          return {
            id:
              typeof template.id === "string" && template.id.trim().length > 0
                ? template.id
                : `template-${index}-${Date.now()}`,
            name:
              typeof template.name === "string" && template.name.trim().length > 0
                ? template.name
                : "Meal template",
            mealType: ["breakfast", "lunch", "dinner", "snack"].includes(template.mealType)
              ? template.mealType
              : "snack",
            createdAt:
              typeof template.createdAt === "string" && template.createdAt.trim().length > 0
                ? template.createdAt
                : new Date().toISOString(),
            items: Array.isArray(template.items)
              ? template.items
                  .map((item) =>
                    item && typeof item === "object" && !Array.isArray(item)
                      ? {
                          product: normalizeProduct(item.product, "template-product"),
                          quantity: toNumber(item.quantity, 100),
                        }
                      : null
                  )
                  .filter(Boolean)
              : [],
          };
        })
        .filter(Boolean)
    : [];

const normalizeProductCollection = (value, prefix) =>
  Array.isArray(value)
    ? value.map((item, index) => normalizeProduct(item, `${prefix}-${index}`))
    : [];

const normalizeMealState = (value, ownerUserId) => {
  const fallback = createInitialMealState();
  const record = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const items = normalizeMealEntries(record.items);

  return stampMealEntryFingerprints({
    ...fallback,
    ...record,
    items,
    templates: normalizeMealTemplates(record.templates),
    totalNutrients: calculateMealTotalNutrients(items),
    savedProducts: normalizeProductCollection(record.savedProducts, "saved"),
    recentProducts: normalizeProductCollection(record.recentProducts, "recent"),
    personalBarcodeProducts: normalizeProductCollection(record.personalBarcodeProducts, "barcode"),
    ...normalizeMealDraftState(record, ownerUserId),
  });
};

const normalizeProfileState = (value, user) => {
  const fallback = createInitialProfileState(user);
  const record = isRecord(value) ? value : {};
  const assistant = isRecord(record.assistant) ? record.assistant : {};
  const onboarding = isRecord(assistant.onboarding) ? assistant.onboarding : {};
  const assistantMemory = isRecord(assistant.assistantMemory)
    ? assistant.assistantMemory
    : {};

  return {
    ...fallback,
    ...record,
    onboardingDraft: assistant.onboarding?.completedAt ? null : normalizeOnboardingDraft(record.onboardingDraft, user.id),
    assistant: {
      ...fallback.assistant,
      ...assistant,
      onboarding: {
        ...fallback.assistant.onboarding,
        ...onboarding,
      },
      assistantMemory: {
        ...fallback.assistant.assistantMemory,
        ...assistantMemory,
      },
    },
    bloodPressureHistory: normalizeBloodPressureHistory(record.bloodPressureHistory),
    womenHealth: normalizeWomenHealthState(record.womenHealth),
  };
};

const normalizeWaterState = (value) => ({
  ...createInitialWaterState(),
  ...(value && typeof value === "object" && !Array.isArray(value) ? value : {}),
});

const normalizeFridgeState = (value) => ({
  ...createInitialFridgeState(),
  ...(value && typeof value === "object" && !Array.isArray(value) ? value : {}),
});

const normalizeCommunityState = (value) => ({
  ...createInitialCommunityState(),
  ...(value && typeof value === "object" && !Array.isArray(value) ? value : {}),
});

const normalizeSnapshotForUser = (snapshot, user) => ({
  profile: normalizeProfileState(snapshot?.profile, user),
  meal: normalizeMealState(snapshot?.meal, user.id),
  water: normalizeWaterState(snapshot?.water),
  fridge: normalizeFridgeState(snapshot?.fridge),
  community: normalizeCommunityState(snapshot?.community),
  companion: normalizeCompanionState(snapshot?.companion),
});

const mapUserRow = (row) => {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    emailVerified: toBoolean(row.email_verified, true),
    verificationChannel: isVerificationChannel(row.verification_channel)
      ? row.verification_channel
      : "email",
    avatar: row.avatar ?? undefined,
    age: Number(row.age),
    weight: Number(row.weight),
    height: Number(row.height),
    gender: row.gender,
    activity: row.activity,
    goal: row.goal,
    measurements: parseJsonValue(row.measurements_json, undefined),
    createdAt: row.created_at,
    lastSessionAt: row.last_session_at ?? null,
    hasActiveSession: toBoolean(row.has_active_session, false),
    role: isUserRole(row.role) ? row.role : "USER",
    bannedAt: row.banned_at ?? null,
    bannedReason: row.banned_reason ?? null,
    twoFactorEnabled: toBoolean(row.two_factor_enabled, false),
    twoFactorRequired: toBoolean(row.two_factor_required, false),
    telegramChatId: row.telegram_chat_id ?? null,
    telegramConnectedAt: row.telegram_connected_at ?? null,
    medicationReminders: Array.isArray(row.medication_reminders_json)
      ? row.medication_reminders_json
      : [],
    tokenVersion: Math.max(toNumber(row.token_version, 0), 0),
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    passwordVersion: row.password_version,
  };
};

const mapSessionRow = (row) =>
  row
    ? {
        token: row.token,
        userId: row.user_id,
        expiresAt: Number(row.expires_at),
      }
    : null;

const mapPasswordResetTokenRow = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        tokenHash: row.token_hash,
        expiresAt: Number(row.expires_at),
        consumedAt: row.consumed_at ?? null,
        createdAt: row.created_at,
      }
    : null;

const mapRegistrationVerificationTokenRow = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        channel: isVerificationChannel(row.channel) ? row.channel : "email",
        target: row.target,
        codeHash: row.code_hash,
        expiresAt: Number(row.expires_at),
        consumedAt: row.consumed_at ?? null,
        createdAt: row.created_at,
      }
    : null;

const mapLoginAttemptRow = (row) =>
  row
    ? {
        email: row.email,
        count: Number(row.count),
        lockUntil: row.lock_until === null ? null : Number(row.lock_until),
      }
    : null;

const mapAuditLogRow = (row) =>
  row
    ? {
        id: row.id,
        actorUserId: row.actor_user_id ?? null,
        actorRole: isUserRole(row.actor_role) ? row.actor_role : "USER",
        action: row.action,
        targetType: row.target_type ?? null,
        targetId: row.target_id ?? null,
        details: parseJsonValue(row.details_json, null),
        createdAt: row.created_at,
      }
    : null;

const mapCatalogProductRow = (row) =>
  row
    ? {
        id: row.id,
        ownerUserId: row.owner_user_id,
        name: row.name,
        brand: row.brand ?? undefined,
        barcode: row.barcode ?? undefined,
        category: row.category ?? undefined,
        imageUrl: row.image_url ?? undefined,
        unit: isUnit(row.unit) ? row.unit : "g",
        source: isSource(row.source) ? row.source : "Manual",
        nutrients: parseJsonValue(row.nutrients_json, {}),
        facts: parseJsonValue(row.facts_json, undefined),
        status: isProductModerationStatus(row.status) ? row.status : "pending",
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        approvedAt: row.approved_at ?? null,
        approvedByUserId: row.approved_by_user_id ?? null,
        rejectionReason: row.rejection_reason ?? null,
        version: Math.max(Number(row.version ?? 1), 1),
      }
    : null;

const mapAssistantMessageRow = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        role: isAssistantMessageRole(row.role) ? row.role : "assistant",
        text: row.text,
        createdAt: row.created_at,
      }
    : null;

const mapAiUsageEventRow = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        route: row.route,
        eventType: isAiUsageEventType(row.event_type) ? row.event_type : "completed",
        promptTokens: Math.max(Number(row.prompt_tokens ?? 0), 0),
        completionTokens: Math.max(Number(row.completion_tokens ?? 0), 0),
        totalTokens: Math.max(Number(row.total_tokens ?? 0), 0),
        estimatedCostUsd: Math.max(Number(row.estimated_cost_usd ?? 0), 0),
        providerId: row.provider_id ?? null,
        blockedReason: row.blocked_reason ?? null,
        createdAt: row.created_at,
      }
    : null;

const mapAiUsageSummaryRow = (row) => ({
  requestCount: Math.max(Number(row?.request_count ?? 0), 0),
  promptTokens: Math.max(Number(row?.prompt_tokens ?? 0), 0),
  completionTokens: Math.max(Number(row?.completion_tokens ?? 0), 0),
  totalTokens: Math.max(Number(row?.total_tokens ?? 0), 0),
  estimatedCostUsd: Math.max(Number(row?.estimated_cost_usd ?? 0), 0),
});

const POSTGRES_MIGRATION_LOCK_NAMESPACE = 2026;
const POSTGRES_MIGRATION_LOCK_ID = 515;

export const POSTGRES_SCHEMA_MIGRATIONS = [
  {
    id: "202605150001",
    name: "initial_postgres_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS smart_nutrition_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        email_verified BOOLEAN NOT NULL DEFAULT FALSE,
        verification_channel TEXT NOT NULL DEFAULT 'email',
        avatar TEXT,
        age DOUBLE PRECISION NOT NULL,
        weight DOUBLE PRECISION NOT NULL,
        height DOUBLE PRECISION NOT NULL,
        gender TEXT NOT NULL,
        activity TEXT NOT NULL,
        goal TEXT NOT NULL,
        measurements_json JSONB,
        created_at TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'USER',
        banned_at TEXT,
        banned_reason TEXT,
        two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        two_factor_required BOOLEAN NOT NULL DEFAULT FALSE,
        token_version INTEGER NOT NULL DEFAULT 0,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        password_version TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at BIGINT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS registration_verification_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        channel TEXT NOT NULL DEFAULT 'email',
        target TEXT NOT NULL,
        code_hash TEXT NOT NULL UNIQUE,
        expires_at BIGINT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS snapshots (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        profile_json JSONB NOT NULL,
        meal_json JSONB NOT NULL,
        water_json JSONB NOT NULL,
        fridge_json JSONB NOT NULL,
        community_json JSONB NOT NULL,
        updated_at TEXT NOT NULL,
        profile_updated_at TEXT,
        meal_updated_at TEXT,
        water_updated_at TEXT,
        backup_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        last_writer_device_id TEXT
      );

      CREATE TABLE IF NOT EXISTS login_attempts (
        email TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        lock_until BIGINT
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_role TEXT NOT NULL DEFAULT 'USER',
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        details_json JSONB,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS catalog_products (
        id TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        brand TEXT,
        barcode TEXT,
        category TEXT,
        image_url TEXT,
        unit TEXT NOT NULL DEFAULT 'g',
        source TEXT NOT NULL DEFAULT 'Manual',
        nutrients_json JSONB NOT NULL,
        facts_json JSONB,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        approved_at TEXT,
        approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        rejection_reason TEXT,
        version INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS catalog_product_versions (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES catalog_products(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        editor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        note TEXT,
        snapshot_json JSONB NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS assistant_messages (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_usage_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        route TEXT NOT NULL,
        event_type TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
        provider_id TEXT,
        blocked_reason TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id, expires_at);
      CREATE INDEX IF NOT EXISTS idx_registration_verification_tokens_user ON registration_verification_tokens(user_id, expires_at);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_catalog_products_status ON catalog_products(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_catalog_products_owner ON catalog_products(owner_user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_catalog_products_barcode ON catalog_products(barcode);
      CREATE INDEX IF NOT EXISTS idx_assistant_messages_user ON assistant_messages(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_events_user_created ON ai_usage_events(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_events_route_created ON ai_usage_events(route, created_at DESC);
    `,
  },
  {
    id: "202605150002",
    name: "production_read_indexes",
    sql: `
      CREATE INDEX IF NOT EXISTS idx_users_banned_at ON users(banned_at);
      CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);
      CREATE INDEX IF NOT EXISTS idx_registration_verification_tokens_expires ON registration_verification_tokens(expires_at);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_catalog_product_versions_product ON catalog_product_versions(product_id, version DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_events_user_route_created ON ai_usage_events(user_id, route, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_events_user_event_created ON ai_usage_events(user_id, event_type, created_at DESC);
    `,
  },
  {
    id: "202606160001",
    name: "companion_state_snapshot_column",
    sql: `
      ALTER TABLE snapshots
        ADD COLUMN IF NOT EXISTS companion_json JSONB;
    `,
  },
  {
    id: "202606200001",
    name: "telegram_account_connection",
    sql: `
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT,
        ADD COLUMN IF NOT EXISTS telegram_connected_at TEXT;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_telegram_chat_id
        ON users(telegram_chat_id)
      WHERE telegram_chat_id IS NOT NULL;
    `,
  },
  {
    id: "202606200002",
    name: "medication_reminders_user_state",
    sql: `
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS medication_reminders_json JSONB NOT NULL DEFAULT '[]'::jsonb;
    `,
  },
  {
    id: "202610270001",
    name: "single_use_telegram_connection",
    sql: `
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS telegram_connect_token_hash TEXT;
    `,
  },
  {
    id: "202610310001",
    name: "shared_community_direct_messages",
    sql: `${COMMUNITY_SQL_SCHEMA_V1.join(";\n")};\n${COMMUNITY_POSTGRES_DELETE_TRIGGER}`,
  },
  { id: "202611050001", name: "canonical_assistant_memory", sql: ASSISTANT_MEMORY_SQL_V1 },
  { id: "202611060001", name: "community_report_moderation_index",
    sql: "CREATE INDEX IF NOT EXISTS community_reports_status ON community_reports((data_json::jsonb->>'status'), id);" },
  { id: "202611080001", name: "canonical_companion_progress", sql: COMPANION_PROGRESS_SQL_V1 },
  { id: "202611140001", name: "technical_support_tickets", sql: `${SUPPORT_SQL_V1}\n${SUPPORT_POSTGRES_DELETE_TRIGGER}` },
];

export const POSTGRES_SCHEMA_VERSION =
  POSTGRES_SCHEMA_MIGRATIONS[POSTGRES_SCHEMA_MIGRATIONS.length - 1]?.id ?? "unknown";

const normalizeMigrationSql = (sql) => sql.replace(/\r\n/g, "\n").trim();

const calculateMigrationChecksum = (sql) =>
  crypto.createHash("sha256").update(normalizeMigrationSql(sql)).digest("hex");

const bootstrapPostgresMigrationTables = async (pool) => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS smart_nutrition_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
};

const setPostgresMetaValue = async (pool, key, value) => {
  await pool.query(
    `
      INSERT INTO smart_nutrition_meta (key, value)
      VALUES ($1, $2)
      ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value
    `,
    [key, value]
  );
};

const applyPostgresMigration = async (pool, migration) => {
  const checksum = calculateMigrationChecksum(migration.sql);
  const existing = await pool.query("SELECT checksum FROM schema_migrations WHERE id = $1", [
    migration.id,
  ]);
  const existingChecksum = existing.rows[0]?.checksum ?? null;

  if (existingChecksum) {
    if (existingChecksum !== checksum) {
      throw new Error(
        `PostgreSQL migration ${migration.id} checksum mismatch. Refusing to continue.`
      );
    }

    return;
  }

  await pool.query("BEGIN");

  try {
    await pool.query(migration.sql);
    await pool.query(
      `
        INSERT INTO schema_migrations (id, name, checksum, applied_at)
        VALUES ($1, $2, $3, $4)
      `,
      [migration.id, migration.name, checksum, new Date().toISOString()]
    );
    await setPostgresMetaValue(pool, "schema_version", migration.id);
    await pool.query("COMMIT");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  }
};

const withPostgresMigrationLock = async (pool, task) => {
  await pool.query("SELECT pg_advisory_lock($1, $2)", [
    POSTGRES_MIGRATION_LOCK_NAMESPACE,
    POSTGRES_MIGRATION_LOCK_ID,
  ]);

  try {
    return await task();
  } finally {
    await pool.query("SELECT pg_advisory_unlock($1, $2)", [
      POSTGRES_MIGRATION_LOCK_NAMESPACE,
      POSTGRES_MIGRATION_LOCK_ID,
    ]);
  }
};

export const runPostgresMigrations = async (pool) => {
  const client = await pool.connect();
  let failure;
  try {
    await withPostgresMigrationLock(client, async () => {
      await bootstrapPostgresMigrationTables(client);
      for (const migration of POSTGRES_SCHEMA_MIGRATIONS) {
        await applyPostgresMigration(client, migration);
      }
      await setPostgresMetaValue(client, "storage_engine", "postgres");
      await setPostgresMetaValue(client, "schema_version", POSTGRES_SCHEMA_VERSION);
    });
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    client.release(failure);
  }
};

const getPublicPostgresInfo = (databaseUrl) => {
  try {
    const url = new URL(databaseUrl);

    return {
      host: url.hostname,
      port: url.port || null,
      database: url.pathname.replace(/^\/+/, "") || null,
    };
  } catch {
    return {
      host: null,
      port: null,
      database: null,
    };
  }
};

export const createPostgresStorage = async ({
  postgresUrl,
  postgresSsl = false,
  backupDir,
  backupIntervalMs,
  maxBackupFilesPerUser,
  communityV2Enabled = false,
}) => {
  if (!postgresUrl) {
    throw new Error("SMART_NUTRITION_DATABASE_URL is required for PostgreSQL storage.");
  }

  await fs.mkdir(backupDir, { recursive: true });

  const pool = new Pool({
    connectionString: postgresUrl,
    ssl: postgresSsl ? { rejectUnauthorized: false } : undefined,
  });

  let communityModeration;
  try {
    await runPostgresMigrations(pool);
    communityModeration = await createPostgresCommunityRepository(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }
  const community = communityV2Enabled ? communityModeration : undefined;
  const support = createPostgresSupportRepository(pool);
  const assistantMemory = createPostgresAssistantMemoryStorage(pool);
  const companionProgress = createPostgresCompanionProgress(pool, { readSource: async (connection, userId, row) => {
    const user = mapUserRow(row);
    const snapshotRow = (await connection.query("SELECT * FROM snapshots WHERE user_id = $1", [userId])).rows[0];
    const legacyCompanion = parseJsonValue(snapshotRow?.companion_json, null);
    return { user, legacyCompanion, snapshot: normalizeSnapshotForUser(snapshotRow ? {
      profile: snapshotRow.profile_json, meal: snapshotRow.meal_json, water: snapshotRow.water_json,
      companion: legacyCompanion,
    } : null, user), sessions: (await connection.query("SELECT created_at AS \"createdAt\" FROM sessions WHERE user_id = $1", [userId])).rows };
  }, onChanged: async (connection, userId) => {
    const row = (await connection.query("SELECT updated_at FROM snapshots WHERE user_id = $1 FOR UPDATE", [userId])).rows[0];
    await connection.query("UPDATE snapshots SET updated_at = $2 WHERE user_id = $1", [userId, nextSnapshotVersion(row?.updated_at)]);
  } });

  const backupWriteTracker = new Map();

  const queryOne = async (sql, params = [], connection = pool) => {
    const result = await connection.query(sql, params);
    return result.rows[0] ?? null;
  };

  const queryMany = async (sql, params = []) => {
    const result = await pool.query(sql, params);
    return result.rows;
  };

  const getResolvedUser = async (userId, connection = pool) =>
    mapUserRow(await queryOne("SELECT * FROM users WHERE id = $1 LIMIT 1", [userId], connection));

  const pruneUserBackups = (userId) => {
    const userBackupDir = path.join(backupDir, userId);

    try {
      const backupFiles = readdirSync(userBackupDir, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => ({
          name: entry.name,
          fullPath: path.join(userBackupDir, entry.name),
          mtimeMs: statSync(path.join(userBackupDir, entry.name)).mtimeMs,
        }))
        .sort((left, right) => right.mtimeMs - left.mtimeMs);

      backupFiles.slice(maxBackupFilesPerUser).forEach((file) => {
        rmSync(file.fullPath, { force: true });
      });
    } catch {
      // Backup pruning must never block the primary database write.
    }
  };

  const writeBackupSnapshot = (userId, snapshot, reason, updatedAt = new Date().toISOString()) => {
    const now = Date.now();
    const lastBackupAt = backupWriteTracker.get(userId) ?? 0;

    if (reason !== "account-created" && now - lastBackupAt < backupIntervalMs) {
      return;
    }

    backupWriteTracker.set(userId, now);
    const userBackupDir = path.join(backupDir, userId);
    mkdirSync(userBackupDir, { recursive: true });

    writeFileSync(
      path.join(userBackupDir, `${updatedAt.replace(/[:.]/g, "-")}-${reason}.json`),
      JSON.stringify({ userId, reason, updatedAt, snapshot }, null, 2),
      "utf8"
    );

    pruneUserBackups(userId);
  };

  const removeUserBackups = (userId) => {
    backupWriteTracker.delete(userId);
    rmSync(path.join(backupDir, userId), { recursive: true, force: true });
  };

  const getUserBackupEntries = (userId) => {
    const userBackupDir = path.join(backupDir, userId);

    try {
      return readdirSync(userBackupDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map((entry) => {
          const fullPath = path.join(userBackupDir, entry.name);
          const fileStats = statSync(fullPath);
          const parsed = parseJsonValue(readFileSync(fullPath, "utf8"), null);

          return {
            id: entry.name,
            name: entry.name,
            reason:
              typeof parsed?.reason === "string" && parsed.reason.trim().length > 0
                ? parsed.reason
                : "snapshot",
            updatedAt:
              typeof parsed?.updatedAt === "string" && parsed.updatedAt.trim().length > 0
                ? parsed.updatedAt
                : new Date(fileStats.mtimeMs).toISOString(),
            sizeBytes: fileStats.size,
            fullPath,
          };
        })
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    } catch {
      return [];
    }
  };

  const readUserBackupPayload = (userId, backupId = undefined) => {
    const backups = getUserBackupEntries(userId);
    const selectedBackup =
      typeof backupId === "string" && backupId.trim().length > 0
        ? backups.find((backup) => backup.id === backupId.trim())
        : backups[0];

    if (!selectedBackup) {
      return null;
    }

    return {
      ...selectedBackup,
      payload: parseJsonValue(readFileSync(selectedBackup.fullPath, "utf8"), null),
    };
  };

  const normalizeSyncContext = (syncContext = undefined) => ({
    baseVersion:
      typeof syncContext?.baseVersion === "string" && syncContext.baseVersion.trim().length > 0
        ? syncContext.baseVersion.trim()
        : null,
    deviceId:
      typeof syncContext?.deviceId === "string" && syncContext.deviceId.trim().length > 0
        ? syncContext.deviceId.trim().slice(0, 96)
        : null,
  });

  const snapshotMetaFromRow = (row) => ({
    updatedAt: row?.updated_at ?? null,
    profileUpdatedAt: row?.profile_updated_at ?? row?.updated_at ?? null,
    mealUpdatedAt: row?.meal_updated_at ?? row?.updated_at ?? null,
    waterUpdatedAt: row?.water_updated_at ?? row?.updated_at ?? null,
    backupEnabled: row?.backup_enabled ?? true,
    lastWriterDeviceId: row?.last_writer_device_id ?? null,
  });
  const getSnapshotMeta = async (userId) => {
    const row = await queryOne(
      `
        SELECT updated_at, profile_updated_at, meal_updated_at, water_updated_at,
               backup_enabled, last_writer_device_id
        FROM snapshots
        WHERE user_id = $1
        LIMIT 1
      `,
      [userId]
    );

    return snapshotMetaFromRow(row);
  };

  const assertNoStateConflict = async (userId, syncContext = undefined) => {
    const normalizedSyncContext = normalizeSyncContext(syncContext);
    const meta = await getSnapshotMeta(userId);

    if (normalizedSyncContext.baseVersion && meta.updatedAt !== normalizedSyncContext.baseVersion) {
      throw new StateApiError(
        "STATE_CONFLICT",
        "Cloud data changed on another device. Pull the latest cloud state before retrying.",
        { meta }
      );
    }

    return { ...normalizedSyncContext, baseVersion: meta.updatedAt ?? null };
  };

  const nextSnapshotVersion = (baseVersion) => {
    const previous = Date.parse(baseVersion ?? "");
    return new Date(Math.max(Date.now(), (Number.isFinite(previous) ? previous : 0) + 1)).toISOString();
  };

  const upsertSnapshotRow = async (
    userId,
    snapshot,
    {
      updatedAt = new Date().toISOString(),
      profileUpdatedAt = undefined,
      mealUpdatedAt = undefined,
      waterUpdatedAt = undefined,
      deviceId = undefined,
      baseVersion = null,
    } = {}
  ) => {
    const existingMeta = await getSnapshotMeta(userId);

    const result = await pool.query(
      `
        INSERT INTO snapshots (
          user_id,
          profile_json,
          meal_json,
          water_json,
          fridge_json,
          community_json,
          companion_json,
          updated_at,
          profile_updated_at,
          meal_updated_at,
          water_updated_at,
          backup_enabled,
          last_writer_device_id
        ) VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11, TRUE, $12)
        ON CONFLICT(user_id) DO UPDATE SET
          profile_json = EXCLUDED.profile_json,
          meal_json = EXCLUDED.meal_json,
          water_json = EXCLUDED.water_json,
          fridge_json = EXCLUDED.fridge_json,
          community_json = snapshots.community_json,
          companion_json = snapshots.companion_json,
          updated_at = EXCLUDED.updated_at,
          profile_updated_at = COALESCE(EXCLUDED.profile_updated_at, snapshots.profile_updated_at, EXCLUDED.updated_at),
          meal_updated_at = COALESCE(EXCLUDED.meal_updated_at, snapshots.meal_updated_at, EXCLUDED.updated_at),
          water_updated_at = COALESCE(EXCLUDED.water_updated_at, snapshots.water_updated_at, EXCLUDED.updated_at),
          last_writer_device_id = COALESCE(EXCLUDED.last_writer_device_id, snapshots.last_writer_device_id)
        WHERE snapshots.updated_at IS NOT DISTINCT FROM $13
        RETURNING user_id
      `,
      [
        userId,
        toJsonParam(snapshot.profile),
        toJsonParam(snapshot.meal),
        toJsonParam(snapshot.water),
        toJsonParam(snapshot.fridge),
        toJsonParam(snapshot.community),
        toJsonParam(null),
        updatedAt,
        profileUpdatedAt ?? existingMeta.profileUpdatedAt ?? updatedAt,
        mealUpdatedAt ?? existingMeta.mealUpdatedAt ?? updatedAt,
        waterUpdatedAt ?? existingMeta.waterUpdatedAt ?? updatedAt,
        deviceId ?? existingMeta.lastWriterDeviceId ?? null,
        baseVersion,
      ]
    );
    if (result.rowCount !== 1) {
      throw new StateApiError("STATE_CONFLICT", "Cloud data changed before the write was committed.",
        { meta: await getSnapshotMeta(userId) });
    }
  };

  const getSnapshotRow = async (userId, connection = pool) =>
    queryOne(
      `
        SELECT profile_json, meal_json, water_json, fridge_json, community_json, companion_json,
               updated_at, profile_updated_at, meal_updated_at, water_updated_at,
               backup_enabled, last_writer_device_id
        FROM snapshots
        WHERE user_id = $1
        LIMIT 1
      `,
      [userId],
      connection
    );

  const buildSnapshot = async (userId, user = null, connection = pool) => {
    const resolvedUser = user ?? (await getResolvedUser(userId, connection));

    if (!resolvedUser) {
      return null;
    }

    const row = await getSnapshotRow(userId, connection);
    const meta = snapshotMetaFromRow(row);
    const baseSnapshot = normalizeSnapshotForUser(
      row
        ? {
            profile: row.profile_json,
            meal: row.meal_json,
            water: row.water_json,
            fridge: row.fridge_json,
            community: row.community_json,
            companion: row.companion_json,
          }
        : null,
      resolvedUser
    );
    const progress = await companionProgress.find(userId, connection);

    return {
      ...baseSnapshot,
      profile: projectCompanionAppearance(baseSnapshot.profile, progress),
      companion: publicCompanionState(progress, userId, baseSnapshot.profile) ?? baseSnapshot.companion,
      updatedAt: meta.updatedAt,
      profileUpdatedAt: meta.profileUpdatedAt,
      mealUpdatedAt: meta.mealUpdatedAt,
      waterUpdatedAt: meta.waterUpdatedAt,
      backupEnabled: meta.backupEnabled,
      lastWriterDeviceId: meta.lastWriterDeviceId,
    };
  };

  const withCurrentSnapshot = async (userId, syncContext, mutator, metaPatch, reason, command = null) => {
    const resolvedUser = await getResolvedUser(userId);

    if (!resolvedUser) {
      return null;
    }

    if (command) {
      const currentMeal = normalizeMealState((await getSnapshotRow(userId))?.meal_json, userId);
      if (applyMealEntryCommand(currentMeal, command, userId, new Date().toISOString()) === currentMeal) return { meal: currentMeal };
    }
    const normalizedSyncContext = await assertNoStateConflict(userId, syncContext);
    const currentSnapshot = await buildSnapshot(userId, resolvedUser);
    const updatedAt = nextSnapshotVersion(normalizedSyncContext.baseVersion);
    const nextSnapshot = normalizeSnapshotForUser(command
      ? { ...currentSnapshot, meal: applyMealEntryCommand(currentSnapshot.meal, command, userId, updatedAt) }
      : mutator(currentSnapshot, resolvedUser), resolvedUser);

    await upsertSnapshotRow(userId, nextSnapshot, {
      updatedAt,
      deviceId: normalizedSyncContext.deviceId,
      baseVersion: normalizedSyncContext.baseVersion,
      ...metaPatch(updatedAt),
    });
    writeBackupSnapshot(userId, nextSnapshot, reason, updatedAt);
    return buildSnapshot(userId, resolvedUser);
  };

  const matchesCatalogSearch = (product, search) => {
    const normalizedSearch = String(search ?? "").trim().toLowerCase();

    if (!normalizedSearch) {
      return true;
    }

    return normalizedSearch
      .split(/\s+/)
      .every((token) =>
        `${product.name} ${product.brand ?? ""} ${product.barcode ?? ""} ${product.category ?? ""}`
          .toLowerCase()
          .includes(token)
      );
  };

  const listCatalogProductsInternal = async ({
    viewerUserId = null,
    includeUnapproved = false,
    ownerUserId = null,
    statuses = [],
    search = "",
    limit = 60,
  } = {}, matchesProduct = null) => {
    const normalizedStatuses = Array.isArray(statuses)
      ? statuses.filter(isProductModerationStatus)
      : [];
    const rows = await queryMany(
      "SELECT * FROM catalog_products ORDER BY updated_at DESC, created_at DESC"
    );

    return rows
      .map(mapCatalogProductRow)
      .filter(Boolean)
      .filter((product) => !isCatalogRecipeRecord(product))
      .filter((product) => {
        if (ownerUserId && product.ownerUserId !== ownerUserId) {
          return false;
        }

        if (
          !includeUnapproved &&
          product.status !== "approved" &&
          product.ownerUserId !== viewerUserId
        ) {
          return false;
        }

        if (normalizedStatuses.length > 0 && !normalizedStatuses.includes(product.status)) {
          return false;
        }

        return matchesCatalogSearch(product, search) && (!matchesProduct || matchesProduct(product));
      })
      .slice(0, Math.max(Number(limit) || 0, 1));
  };

  const findCatalogDuplicateCandidatesInternal = async ({
    name,
    barcode = "",
    excludeProductId = null,
    limit = 5,
    viewerUserId = null,
  }) => {
    const matchesProduct = createCatalogDuplicateMatcher({ name, barcode, excludeProductId });
    if (!matchesProduct) return [];
    return listCatalogProductsInternal({
      viewerUserId,
      includeUnapproved: false,
      statuses: viewerUserId ? [] : ["approved"],
      limit,
    }, matchesProduct);
  };

  const publicPostgresInfo = getPublicPostgresInfo(postgresUrl);

  return {
    getEngineInfo: () => ({
      engine: "postgres",
      schemaVersion: POSTGRES_SCHEMA_VERSION,
      ...publicPostgresInfo,
      ssl: Boolean(postgresSsl),
      backupDir,
    }),

    community,
    communityModeration,
    support,
    assistantMemory,
    companionProgress,

    close: () => pool.end(),

    cleanupExpiredSessions: async (now = Date.now()) => {
      await pool.query("DELETE FROM sessions WHERE expires_at <= $1", [now]);
    },

    cleanupExpiredPasswordResetTokens: async (now = Date.now()) => {
      await pool.query(
        "DELETE FROM password_reset_tokens WHERE expires_at <= $1 OR consumed_at IS NOT NULL",
        [now]
      );
    },

    cleanupExpiredRegistrationVerificationTokens: async (now = Date.now()) => {
      await pool.query("DELETE FROM registration_verification_tokens WHERE expires_at <= $1", [
        now,
      ]);
    },

    findUserByEmail: async (email) =>
      mapUserRow(await queryOne("SELECT * FROM users WHERE email = $1 LIMIT 1", [email])),

    findUserById: async (userId) => getResolvedUser(userId),

    findUserByTelegramChatId: async (telegramChatId) =>
      mapUserRow(
        await queryOne("SELECT * FROM users WHERE telegram_chat_id = $1 LIMIT 1", [
          String(telegramChatId),
        ])
      ),

    hasUserWithRole: async (role) => {
      if (!isUserRole(role)) {
        return false;
      }

      const row = await queryOne("SELECT COUNT(*) AS count FROM users WHERE role = $1", [role]);
      return Number(row?.count ?? 0) > 0;
    },

    insertUser: async (user) => {
      await pool.query(
        `
          INSERT INTO users (
            id, email, name, email_verified, verification_channel,
            avatar, age, weight, height, gender, activity, goal, measurements_json,
            created_at, role, banned_at, banned_reason, two_factor_enabled,
            two_factor_required, token_version, password_hash, password_salt, password_version,
            medication_reminders_json
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            $13::jsonb, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23,
            $24::jsonb
          )
        `,
        [
          user.id,
          user.email,
          user.name,
          toBoolean(user.emailVerified, false),
          isVerificationChannel(user.verificationChannel) ? user.verificationChannel : "email",
          user.avatar ?? null,
          user.age,
          user.weight,
          user.height,
          user.gender,
          user.activity,
          user.goal,
          user.measurements ? toJsonParam(user.measurements) : null,
          user.createdAt,
          isUserRole(user.role) ? user.role : "USER",
          user.bannedAt ?? null,
          user.bannedReason ?? null,
          toBoolean(user.twoFactorEnabled, false),
          toBoolean(user.twoFactorRequired, false),
          Math.max(Number(user.tokenVersion ?? 0) || 0, 0),
          user.passwordHash,
          user.passwordSalt,
          user.passwordVersion,
          toJsonParam(Array.isArray(user.medicationReminders) ? user.medicationReminders : []),
        ]
      );

      return user;
    },

    listUsers: async () =>
      (
        await queryMany(
          `
            SELECT
              users.*,
              MAX(sessions.created_at) AS last_session_at,
              COALESCE(BOOL_OR(sessions.expires_at > $1), false) AS has_active_session
            FROM users
            LEFT JOIN sessions ON sessions.user_id = users.id
            GROUP BY users.id
            ORDER BY users.created_at ASC
          `,
          [Date.now()]
        )
      )
        .map(mapUserRow)
        .filter(Boolean),

    getAdminStats: async () => {
      const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const [
        usersTotal,
        usersActive,
        usersOnline,
        usersNewThisWeek,
        usersBanned,
        aiRequestsTotal,
        productsTotal,
        productsPending,
        suspiciousAccounts,
      ] = await Promise.all([
        queryOne("SELECT COUNT(*) AS count FROM users"),
        queryOne("SELECT COUNT(*) AS count FROM users WHERE banned_at IS NULL"),
        queryOne(
          "SELECT COUNT(DISTINCT user_id) AS count FROM sessions WHERE expires_at > $1",
          [Date.now()]
        ),
        queryOne("SELECT COUNT(*) AS count FROM users WHERE created_at >= $1", [weekAgoIso]),
        queryOne("SELECT COUNT(*) AS count FROM users WHERE banned_at IS NOT NULL"),
        queryOne("SELECT COUNT(*) AS count FROM ai_usage_events"),
        queryOne("SELECT COUNT(*) AS count FROM catalog_products"),
        queryOne("SELECT COUNT(*) AS count FROM catalog_products WHERE status = $1", ["pending"]),
        queryOne("SELECT COUNT(*) AS count FROM login_attempts WHERE lock_until > $1", [
          Date.now(),
        ]),
      ]);

      return {
        usersTotal: toNumber(usersTotal?.count, 0),
        usersActive: toNumber(usersActive?.count, 0),
        usersOnline: toNumber(usersOnline?.count, 0),
        usersNewThisWeek: toNumber(usersNewThisWeek?.count, 0),
        usersBanned: toNumber(usersBanned?.count, 0),
        aiRequestsTotal: toNumber(aiRequestsTotal?.count, 0),
        productsTotal: toNumber(productsTotal?.count, 0),
        productsPending: toNumber(productsPending?.count, 0),
        reportsOpen: toNumber((await queryOne(`SELECT COUNT(*) AS count FROM community_reports WHERE data_json::jsonb->>'status' = 'open'`))?.count, 0) +
          toNumber((await queryOne("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'content.report_created'"))?.count, 0),
        suspiciousAccounts: toNumber(suspiciousAccounts?.count, 0),
        photoAnalysesTotal: null,
      };
    },

    updateUser: async (user) => {
      await pool.query(
        `
          UPDATE users
          SET name = $1,
              avatar = $2,
              age = $3,
              weight = $4,
              height = $5,
              gender = $6,
              activity = $7,
              goal = $8,
              measurements_json = $9::jsonb
          WHERE id = $10
        `,
        [
          user.name,
          user.avatar ?? null,
          user.age,
          user.weight,
          user.height,
          user.gender,
          user.activity,
          user.goal,
          user.measurements ? toJsonParam(user.measurements) : null,
          user.id,
        ]
      );

      return getResolvedUser(user.id);
    },

    upsertUserProfileAndState: async (userId, profileState, user, syncContext = undefined) => {
      const client = await pool.connect();
      let updatedAt;
      let savedUser = null;
      let savedProfile = null;
      let savedSnapshot = null;

      try {
        await client.query("BEGIN");

        const existingUser = mapUserRow(
          (
            await client.query("SELECT * FROM users WHERE id = $1 LIMIT 1", [userId])
          ).rows[0] ?? null
        );

        if (!existingUser) {
          await client.query("ROLLBACK");
          return null;
        }

        const normalizedSyncContext = normalizeSyncContext(syncContext);
        const snapshotMetaRow =
          (
            await client.query(
              `
                SELECT updated_at, profile_updated_at, meal_updated_at, water_updated_at,
                       backup_enabled, last_writer_device_id
                FROM snapshots
                WHERE user_id = $1
                LIMIT 1
              `,
              [userId]
            )
          ).rows[0] ?? null;

        if (
          normalizedSyncContext.baseVersion &&
          snapshotMetaRow?.updated_at !== normalizedSyncContext.baseVersion
        ) {
          throw new StateApiError(
            "STATE_CONFLICT",
            "Cloud data changed on another device. Pull the latest cloud state before retrying.",
            {
              meta: {
                ...snapshotMetaFromRow(snapshotMetaRow),
              },
            }
          );
        }
        updatedAt = nextSnapshotVersion(snapshotMetaRow?.updated_at);

        const nextUser = {
          ...existingUser,
          ...user,
          id: userId,
        };
        savedProfile = normalizeProfileState(profileState, nextUser);

        const snapshotRow =
          (
            await client.query(
              `
                SELECT profile_json, meal_json, water_json, fridge_json, community_json, companion_json
                FROM snapshots
                WHERE user_id = $1
                LIMIT 1
              `,
              [userId]
            )
          ).rows[0] ?? null;
        const currentSnapshot = normalizeSnapshotForUser(
          snapshotRow
            ? {
                profile: snapshotRow.profile_json,
                meal: snapshotRow.meal_json,
                water: snapshotRow.water_json,
                fridge: snapshotRow.fridge_json,
                community: snapshotRow.community_json,
                companion: snapshotRow.companion_json,
              }
            : null,
          nextUser
        );
        savedSnapshot = {
          ...currentSnapshot,
          profile: savedProfile,
        };

        const updateUserResult = await client.query(
          `
            UPDATE users
            SET name = $1,
                avatar = $2,
                age = $3,
                weight = $4,
                height = $5,
                gender = $6,
                activity = $7,
                goal = $8,
                measurements_json = $9::jsonb
            WHERE id = $10
            RETURNING *
          `,
          [
            nextUser.name,
            nextUser.avatar ?? null,
            nextUser.age,
            nextUser.weight,
            nextUser.height,
            nextUser.gender,
            nextUser.activity,
            nextUser.goal,
            nextUser.measurements ? toJsonParam(nextUser.measurements) : null,
            userId,
          ]
        );

        savedUser = mapUserRow(updateUserResult.rows[0] ?? null);

        if (!savedUser) {
          throw new StateApiError("PROFILE_NOT_FOUND", "Cloud user profile is unavailable.");
        }

        const snapshotWrite = await client.query(
          `
            INSERT INTO snapshots (
              user_id,
              profile_json,
              meal_json,
              water_json,
              fridge_json,
              community_json,
              companion_json,
              updated_at,
              profile_updated_at,
              meal_updated_at,
              water_updated_at,
              backup_enabled,
              last_writer_device_id
            ) VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10, $11, TRUE, $12)
            ON CONFLICT(user_id) DO UPDATE SET
              profile_json = EXCLUDED.profile_json,
              meal_json = EXCLUDED.meal_json,
              water_json = EXCLUDED.water_json,
              fridge_json = EXCLUDED.fridge_json,
              community_json = snapshots.community_json,
              companion_json = snapshots.companion_json,
              updated_at = EXCLUDED.updated_at,
              profile_updated_at = EXCLUDED.profile_updated_at,
              meal_updated_at = COALESCE(snapshots.meal_updated_at, EXCLUDED.meal_updated_at),
              water_updated_at = COALESCE(snapshots.water_updated_at, EXCLUDED.water_updated_at),
              last_writer_device_id = COALESCE(EXCLUDED.last_writer_device_id, snapshots.last_writer_device_id)
            WHERE snapshots.updated_at IS NOT DISTINCT FROM $13
            RETURNING user_id
          `,
          [
            userId,
            toJsonParam(savedSnapshot.profile),
            toJsonParam(savedSnapshot.meal),
            toJsonParam(savedSnapshot.water),
            toJsonParam(savedSnapshot.fridge),
            toJsonParam(savedSnapshot.community),
            toJsonParam(null),
            updatedAt,
            updatedAt,
            snapshotMetaRow?.meal_updated_at ?? updatedAt,
            snapshotMetaRow?.water_updated_at ?? updatedAt,
            normalizedSyncContext.deviceId ?? snapshotMetaRow?.last_writer_device_id ?? null,
            snapshotMetaRow?.updated_at ?? null,
          ]
        );
        if (snapshotWrite.rowCount !== 1) {
          throw new StateApiError("STATE_CONFLICT", "Cloud data changed before the profile write was committed.");
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }

      writeBackupSnapshot(userId, savedSnapshot, "profile-state", updatedAt);
      return {
        user: savedUser,
        profile: projectCompanionAppearance(savedProfile, await companionProgress.find(userId)),
      };
    },

    updateUserPassword: async ({ userId, passwordHash, passwordSalt, passwordVersion }) => {
      await pool.query(
        `
          UPDATE users
          SET password_hash = $1,
              password_salt = $2,
              password_version = $3
          WHERE id = $4
        `,
        [passwordHash, passwordSalt, passwordVersion, userId]
      );

      return getResolvedUser(userId);
    },

    setUserTelegramConnectTokenHash: async ({ userId, tokenHash }) => {
      if (!/^[a-f0-9]{64}$/.test(tokenHash ?? "")) return false;
      const result = await pool.query(
        "UPDATE users SET telegram_connect_token_hash = $1 WHERE id = $2",
        [tokenHash, userId]
      );
      return result.rowCount === 1;
    },

    updateUserTelegramConnection: async ({
      userId,
      telegramChatId,
      telegramConnectedAt = new Date().toISOString(),
      connectTokenHash,
    }) => {
      const normalizedChatId = String(telegramChatId ?? "").trim();

      if (!normalizedChatId || !/^[a-f0-9]{64}$/.test(connectTokenHash ?? "")) {
        return null;
      }

      const result = await pool.query(
        `
          UPDATE users
          SET telegram_chat_id = $1,
              telegram_connected_at = $2,
              telegram_connect_token_hash = NULL
          WHERE id = $3
            AND telegram_connect_token_hash = $4
            AND (telegram_chat_id IS NULL OR telegram_chat_id = $1)
        `,
        [normalizedChatId, telegramConnectedAt, userId, connectTokenHash]
      );
      return result.rowCount === 1 ? getResolvedUser(userId) : null;
    },

    updateUserReminders: async (userId, reminders, { expectedReminders } = {}) => {
      const guarded = Array.isArray(expectedReminders);
      const result = await pool.query(
        `
          UPDATE users
          SET medication_reminders_json = $1::jsonb
          WHERE id = $2
            ${guarded ? "AND medication_reminders_json = $3::jsonb" : ""}
        `,
        [toJsonParam(Array.isArray(reminders) ? reminders : []), userId,
          ...(guarded ? [toJsonParam(expectedReminders)] : [])]
      );
      if (guarded && result.rowCount !== 1) {
        throw new StateApiError("STATE_CONFLICT", "Reminder list changed. Reload and retry.");
      }
      return getResolvedUser(userId);
    },

    async updateUserMedicationReminders(userId, reminders, options) {
      return this.updateUserReminders(userId, reminders, options);
    },

    disconnectUserTelegram: async (userId) => {
      await pool.query(
        `
          UPDATE users
          SET telegram_chat_id = NULL,
              telegram_connected_at = NULL,
              telegram_connect_token_hash = NULL
          WHERE id = $1
        `,
        [userId]
      );

      return getResolvedUser(userId);
    },

    disconnectTelegramChat: async (telegramChatId) => {
      const normalizedChatId = String(telegramChatId ?? "").trim();

      if (!normalizedChatId) {
        return null;
      }

      const user = mapUserRow(
        await queryOne("SELECT * FROM users WHERE telegram_chat_id = $1 LIMIT 1", [
          normalizedChatId,
        ])
      );

      await pool.query(
        `
          UPDATE users
          SET telegram_chat_id = NULL,
              telegram_connected_at = NULL,
              telegram_connect_token_hash = NULL
          WHERE telegram_chat_id = $1
        `,
        [normalizedChatId]
      );

      return user;
    },

    incrementUserTokenVersion: async (userId) => {
      await pool.query(
        "UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = $1",
        [userId]
      );

      return getResolvedUser(userId);
    },

    updateUserRole: async ({
      userId,
      role,
      twoFactorRequired = undefined,
      twoFactorEnabled = undefined,
    }) => {
      const existingUser = await getResolvedUser(userId);

      if (!existingUser) {
        return null;
      }

      await pool.query(
        `
          UPDATE users
          SET role = $1,
              two_factor_required = $2,
              two_factor_enabled = $3
          WHERE id = $4
        `,
        [
          isUserRole(role) ? role : existingUser.role,
          twoFactorRequired === undefined
            ? existingUser.twoFactorRequired
            : Boolean(twoFactorRequired),
          twoFactorEnabled === undefined ? existingUser.twoFactorEnabled : Boolean(twoFactorEnabled),
          userId,
        ]
      );

      return getResolvedUser(userId);
    },

    promoteUserByEmailToOwner: async (email) => {
      const normalizedEmail = String(email ?? "").trim().toLowerCase();

      if (!normalizedEmail) {
        return null;
      }

      const existingUser = mapUserRow(
        await queryOne("SELECT * FROM users WHERE email = $1 LIMIT 1", [normalizedEmail])
      );

      if (!existingUser || existingUser.role === "OWNER" || existingUser.role === "SUPER_ADMIN") {
        return existingUser;
      }

      await pool.query(
        `
          UPDATE users
          SET role = 'OWNER',
              two_factor_required = TRUE
          WHERE email = $1
        `,
        [normalizedEmail]
      );

      return mapUserRow(
        await queryOne("SELECT * FROM users WHERE email = $1 LIMIT 1", [normalizedEmail])
      );
    },

    async promoteUserByEmailToSuperAdmin(email) {
      return this.promoteUserByEmailToOwner(email);
    },

    deleteUser: async (userId) => {
      await pool.query(`WITH deleted AS (DELETE FROM users WHERE id = $1 RETURNING email)
        DELETE FROM login_attempts WHERE email IN (SELECT email FROM deleted)`, [userId]);
      removeUserBackups(userId);
    },

    listUserBackups: async (userId) =>
      getUserBackupEntries(userId).map((entry) => {
        const backup = { ...entry };
        delete backup.fullPath;
        return backup;
      }),

    readUserBackup: async (userId, backupId = undefined) => {
      const backup = readUserBackupPayload(userId, backupId);

      if (!backup) {
        return null;
      }

      const { fullPath, ...payload } = backup;
      void fullPath;
      return payload;
    },

    createAuditLog: async ({
      id,
      actorUserId = null,
      actorRole = "USER",
      action,
      targetType = null,
      targetId = null,
      details = null,
      createdAt,
    }) => {
      await pool.query(
        `
          INSERT INTO audit_logs (
            id, actor_user_id, actor_role, action, target_type, target_id, details_json, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
        `,
        [
          id,
          actorUserId,
          isUserRole(actorRole) ? actorRole : "USER",
          action,
          targetType,
          targetId,
          toJsonParam(details),
          createdAt,
        ]
      );
    },

    listAuditLogs: async (limit = 60) =>
      (
        await queryMany("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1", [
          Math.max(Number(limit) || 0, 1),
        ])
      )
        .map(mapAuditLogRow)
        .filter(Boolean),

    listContentReportLogs: async (limit = 200) => (await queryMany(
      "SELECT * FROM audit_logs WHERE action = 'content.report_created' ORDER BY created_at DESC LIMIT $1", [limit]
    )).map(mapAuditLogRow).filter(Boolean),

    countCatalogProductsByOwnerSince: async (userId, sinceIso) => {
      const row = await queryOne(
        `
          SELECT COUNT(*) AS count
          FROM catalog_products
          WHERE owner_user_id = $1 AND created_at >= $2
        `,
        [userId, sinceIso]
      );

      return Number(row?.count ?? 0);
    },

    findCatalogProductById: async (productId) =>
      mapCatalogProductRow(
        await queryOne("SELECT * FROM catalog_products WHERE id = $1 LIMIT 1", [productId])
      ),

    listCatalogProducts: (options = {}) => listCatalogProductsInternal(options),

    listCatalogRecipes: async ({ mode, ownerId, afterId = "", search = "", limit = 21 }) => {
      const where = ["id LIKE 'shared-recipe-%'", "id > $1"];
      const values = [afterId];
      if (mode === "own") { values.push(ownerId); where.push(`owner_user_id = $${values.length}`); }
      if (mode === "public") where.push("status = 'approved'");
      if (mode === "moderation") where.push("facts_json->'catalogRecipe'->>'status' = 'pending'");
      for (const token of search.toLowerCase().split(/\s+/).filter(Boolean)) {
        values.push(token); where.push(`strpos(facts_json->'catalogRecipe'->>'searchTitle', $${values.length}) > 0`);
      }
      values.push(limit);
      return (await queryMany(`SELECT * FROM catalog_products WHERE ${where.join(" AND ")} ORDER BY id LIMIT $${values.length}`, values)).map(mapCatalogProductRow);
    },

    createCatalogSubmission: async (actorId, command, dailyLimit) => {
      const connection = await pool.connect();
      try {
        await connection.query("BEGIN");
        // The account row serializes this owner's new intents, including the daily limit.
        const actor = mapUserRow(await queryOne("SELECT * FROM users WHERE id = $1 FOR UPDATE", [actorId], connection));
        const current = mapCatalogProductRow(await queryOne("SELECT * FROM catalog_products WHERE id = $1", [command.product.id], connection));
        const initial = await queryOne("SELECT snapshot_json FROM catalog_product_versions WHERE product_id = $1 AND version = 1", [command.product.id], connection);
        const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
        const count = current ? 0 : Number((await queryOne("SELECT COUNT(*) AS count FROM catalog_products WHERE owner_user_id = $1 AND created_at >= $2", [actorId, dayStart.toISOString()], connection)).count);
        const result = transitionCatalogSubmission({ actor, command, current, initialSnapshot: initial ? parseJsonValue(initial.snapshot_json, null) : null, count, dailyLimit });
        if (!result.replay) {
          const item = result.item, version = result.versionEntry, audit = result.audit;
          await connection.query(`INSERT INTO catalog_products (id, owner_user_id, name, brand, barcode, category, image_url, unit, source,
            nutrients_json, facts_json, status, created_at, updated_at, version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15)`,
          [item.id, item.ownerUserId, item.name, item.brand, item.barcode, item.category, item.imageUrl, item.unit, item.source,
            toJsonParam(item.nutrients), toJsonParam(item.facts ?? null), item.status, item.createdAt, item.updatedAt, item.version]);
          await connection.query(`INSERT INTO catalog_product_versions (id, product_id, version, editor_user_id, note, snapshot_json, created_at)
            VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`, [version.id, version.productId, version.version, version.editorUserId, version.note, toJsonParam(version.snapshot), version.createdAt]);
          await connection.query(`INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, details_json, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`, [audit.id, audit.actorUserId, audit.actorRole, audit.action, audit.targetType, audit.targetId, toJsonParam(audit.details), audit.createdAt]);
        }
        await connection.query("COMMIT");
        return { item: result.item, acknowledgedRequestId: result.acknowledgedRequestId };
      } catch (error) { await connection.query("ROLLBACK"); throw error; }
      finally { connection.release(); }
    },

    mutateCatalogRecipe: async (actorId, publicationId, command) => {
      const connection = await pool.connect();
      try {
        await connection.query("BEGIN");
        const current = mapCatalogProductRow(await queryOne("SELECT * FROM catalog_products WHERE id = $1 FOR UPDATE", [publicationId], connection));
        const actor = await getResolvedUser(actorId, connection);
        const source = command.operation === "submit" ? await queryOne("SELECT meal_json FROM snapshots WHERE user_id = $1", [actorId], connection) : null;
        const template = normalizeMealState(source?.meal_json, actorId).templates.find((item) => item.id === command.sourceTemplateId);
        const result = transitionCatalogRecipe(current, publicationId, command, actor, template, new Date().toISOString());
        if (!result.replay) {
          const item = result.record;
          if (current) {
            const updated = await connection.query(`UPDATE catalog_products SET name=$1, nutrients_json=$2::jsonb, facts_json=$3::jsonb,
              status=$4, updated_at=$5, approved_at=$6, approved_by_user_id=$7, rejection_reason=$8, version=$9
              WHERE id=$10 AND version=$11`, [item.name, toJsonParam(item.nutrients), toJsonParam(item.facts), item.status,
              item.updatedAt, item.approvedAt, item.approvedByUserId, item.rejectionReason, item.version, publicationId, current.version]);
            if (updated.rowCount !== 1) throw new StateApiError("STATE_CONFLICT", "Recipe changed.");
          } else {
            await connection.query(`INSERT INTO catalog_products (id, owner_user_id, name, category, unit, source, nutrients_json,
              facts_json, status, created_at, updated_at, version) VALUES ($1,$2,$3,'recipe','g','Recipe',$4::jsonb,$5::jsonb,$6,$7,$7,$8)`,
            [item.id, item.ownerUserId, item.name, toJsonParam(item.nutrients), toJsonParam(item.facts), item.status, item.createdAt, item.version]);
          }
          const version = result.versionEntry, audit = result.audit;
          await connection.query(`INSERT INTO catalog_product_versions (id, product_id, version, editor_user_id, note, snapshot_json, created_at)
            VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`, [version.id, version.productId, version.version, version.editorUserId, version.note, toJsonParam(version.snapshot), version.createdAt]);
          await connection.query(`INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, details_json, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`, [audit.id, audit.actorUserId, audit.actorRole, audit.action, audit.targetType, audit.targetId, toJsonParam(audit.details), audit.createdAt]);
        }
        await connection.query("COMMIT"); return result.record;
      } catch (error) {
        await connection.query("ROLLBACK");
        if (error?.code === "23505") throw new StateApiError("STATE_CONFLICT", "Recipe changed.");
        throw error;
      } finally { connection.release(); }
    },

    findCatalogDuplicateCandidates: (options = {}) =>
      findCatalogDuplicateCandidatesInternal(options),

    insertCatalogProduct: async (product) => {
      await pool.query(
        `
          INSERT INTO catalog_products (
            id, owner_user_id, name, brand, barcode, category, image_url, unit, source,
            nutrients_json, facts_json, status, created_at, updated_at, approved_at,
            approved_by_user_id, rejection_reason, version
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13,
            $14, $15, $16, $17, $18
          )
        `,
        [
          product.id,
          product.ownerUserId,
          product.name,
          product.brand ?? null,
          product.barcode ?? null,
          product.category ?? null,
          product.imageUrl ?? null,
          isUnit(product.unit) ? product.unit : "g",
          isSource(product.source) ? product.source : "Manual",
          toJsonParam(product.nutrients ?? {}),
          toJsonParam(product.facts ?? null),
          isProductModerationStatus(product.status) ? product.status : "pending",
          product.createdAt,
          product.updatedAt,
          product.approvedAt ?? null,
          product.approvedByUserId ?? null,
          product.rejectionReason ?? null,
          Math.max(Number(product.version ?? 1), 1),
        ]
      );

      return product;
    },

    updateCatalogProduct: async (product) => {
      await pool.query(
        `
          UPDATE catalog_products
          SET name = $1,
              brand = $2,
              barcode = $3,
              category = $4,
              image_url = $5,
              unit = $6,
              source = $7,
              nutrients_json = $8::jsonb,
              facts_json = $9::jsonb,
              status = $10,
              updated_at = $11,
              approved_at = $12,
              approved_by_user_id = $13,
              rejection_reason = $14,
              version = $15
          WHERE id = $16
        `,
        [
          product.name,
          product.brand ?? null,
          product.barcode ?? null,
          product.category ?? null,
          product.imageUrl ?? null,
          isUnit(product.unit) ? product.unit : "g",
          isSource(product.source) ? product.source : "Manual",
          toJsonParam(product.nutrients ?? {}),
          toJsonParam(product.facts ?? null),
          isProductModerationStatus(product.status) ? product.status : "pending",
          product.updatedAt,
          product.approvedAt ?? null,
          product.approvedByUserId ?? null,
          product.rejectionReason ?? null,
          Math.max(Number(product.version ?? 1), 1),
          product.id,
        ]
      );

      return mapCatalogProductRow(
        await queryOne("SELECT * FROM catalog_products WHERE id = $1 LIMIT 1", [product.id])
      );
    },

    createCatalogProductVersion: async ({
      id,
      productId,
      version,
      editorUserId = null,
      note = null,
      snapshot,
      createdAt,
    }) => {
      await pool.query(
        `
          INSERT INTO catalog_product_versions (
            id, product_id, version, editor_user_id, note, snapshot_json, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
        `,
        [id, productId, version, editorUserId, note, toJsonParam(snapshot), createdAt]
      );
    },

    createSession: async ({ token, userId, expiresAt }) => {
      await pool.query(
        "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES ($1, $2, $3, $4)",
        [token, userId, expiresAt, new Date().toISOString()]
      );

      return { token, userId, expiresAt };
    },

    findSessionByToken: async (token) =>
      mapSessionRow(await queryOne("SELECT * FROM sessions WHERE token = $1 LIMIT 1", [token])),

    deleteSessionByToken: async (token) => {
      await pool.query("DELETE FROM sessions WHERE token = $1", [token]);
    },

    deleteSessionsByUserId: async (userId) => {
      await pool.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    },

    createPasswordResetToken: async ({ id, userId, tokenHash, expiresAt, createdAt }) => {
      await pool.query(
        `
          INSERT INTO password_reset_tokens (
            id, user_id, token_hash, expires_at, consumed_at, created_at
          ) VALUES ($1, $2, $3, $4, NULL, $5)
        `,
        [id, userId, tokenHash, expiresAt, createdAt]
      );

      return { id, userId, tokenHash, expiresAt, consumedAt: null, createdAt };
    },

    findPasswordResetTokenByHash: async (tokenHash) =>
      mapPasswordResetTokenRow(
        await queryOne("SELECT * FROM password_reset_tokens WHERE token_hash = $1 LIMIT 1", [
          tokenHash,
        ])
      ),

    markPasswordResetTokenConsumed: async (tokenHash, consumedAt) => {
      await pool.query(
        `
          UPDATE password_reset_tokens
          SET consumed_at = $1
          WHERE token_hash = $2 AND consumed_at IS NULL
        `,
        [consumedAt, tokenHash]
      );

      return mapPasswordResetTokenRow(
        await queryOne("SELECT * FROM password_reset_tokens WHERE token_hash = $1 LIMIT 1", [
          tokenHash,
        ])
      );
    },

    deletePasswordResetTokensByUserId: async (userId) => {
      await pool.query("DELETE FROM password_reset_tokens WHERE user_id = $1", [userId]);
    },

    createRegistrationVerificationToken: async ({
      id,
      userId,
      channel,
      target,
      codeHash,
      expiresAt,
      createdAt,
    }) => {
      const normalizedChannel = isVerificationChannel(channel) ? channel : "email";

      await pool.query(
        `
          INSERT INTO registration_verification_tokens (
            id, user_id, channel, target, code_hash, expires_at, consumed_at, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)
        `,
        [id, userId, normalizedChannel, target, codeHash, expiresAt, createdAt]
      );

      return {
        id,
        userId,
        channel: normalizedChannel,
        target,
        codeHash,
        expiresAt,
        consumedAt: null,
        createdAt,
      };
    },

    findRegistrationVerificationTokenByHash: async (codeHash) =>
      mapRegistrationVerificationTokenRow(
        await queryOne(
          "SELECT * FROM registration_verification_tokens WHERE code_hash = $1 LIMIT 1",
          [codeHash]
        )
      ),

    markRegistrationVerificationTokenConsumed: async (codeHash, consumedAt) => {
      await pool.query(
        `
          UPDATE registration_verification_tokens
          SET consumed_at = $1
          WHERE code_hash = $2 AND consumed_at IS NULL
        `,
        [consumedAt, codeHash]
      );

      return mapRegistrationVerificationTokenRow(
        await queryOne(
          "SELECT * FROM registration_verification_tokens WHERE code_hash = $1 LIMIT 1",
          [codeHash]
        )
      );
    },

    deleteRegistrationVerificationTokensByUserId: async (userId) => {
      await pool.query("DELETE FROM registration_verification_tokens WHERE user_id = $1", [
        userId,
      ]);
    },

    markUserRegistrationVerified: async ({ userId, channel }) => {
      const existingUser = await getResolvedUser(userId);

      if (!existingUser) {
        return null;
      }

      await pool.query(
        `
          UPDATE users
          SET email_verified = $1,
              verification_channel = $2
          WHERE id = $3
        `,
        [
          channel === "email" ? true : existingUser.emailVerified,
          isVerificationChannel(channel) ? channel : existingUser.verificationChannel,
          userId,
        ]
      );

      return getResolvedUser(userId);
    },

    updateUserVerificationTarget: async ({ userId, channel }) => {
      await pool.query(
        `
          UPDATE users
          SET verification_channel = $1
          WHERE id = $2
        `,
        [isVerificationChannel(channel) ? channel : "email", userId]
      );

      return getResolvedUser(userId);
    },

    updateUserBan: async ({ userId, bannedAt = null, bannedReason = null }) => {
      await pool.query(
        `
          UPDATE users
          SET banned_at = $1,
              banned_reason = $2
          WHERE id = $3
        `,
        [bannedAt, bannedReason, userId]
      );

      return getResolvedUser(userId);
    },

    getSnapshotByUserId: async (userId, user = null) => {
      let connection, failure;
      try {
        connection = await pool.connect();
        await connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const snapshot = await buildSnapshot(userId, user, connection);
        await connection.query("COMMIT");
        return snapshot;
      } catch (error) {
        failure = error;
        await connection?.query("ROLLBACK").catch(() => {});
        if (error instanceof StateApiError) throw error;
        throw new StateApiError("STATE_SYNC_UNAVAILABLE", "Cloud data could not be read consistently. Try again.");
      } finally { connection?.release(failure); }
    },

    getSnapshotMetaByUserId: (userId) => getSnapshotMeta(userId),

    upsertSnapshot: async (userId, snapshot, syncContext = undefined) => {
      const resolvedUser = await getResolvedUser(userId);

      if (!resolvedUser) {
        return null;
      }

      const normalizedSyncContext = await assertNoStateConflict(userId, syncContext);
      const updatedAt = nextSnapshotVersion(normalizedSyncContext.baseVersion);
      const normalizedSnapshot = normalizeSnapshotForUser(snapshot, resolvedUser);

      const currentSnapshot = await buildSnapshot(userId, resolvedUser);
      normalizedSnapshot.community = currentSnapshot.community;
      normalizedSnapshot.meal = preserveMealDraftState(normalizedSnapshot.meal, currentSnapshot.meal, userId);

      await upsertSnapshotRow(userId, normalizedSnapshot, {
        updatedAt,
        profileUpdatedAt: updatedAt,
        mealUpdatedAt: updatedAt,
        waterUpdatedAt: updatedAt,
        deviceId: normalizedSyncContext.deviceId,
        baseVersion: normalizedSyncContext.baseVersion,
      });
      writeBackupSnapshot(userId, normalizedSnapshot, "snapshot", updatedAt);
      return buildSnapshot(userId, resolvedUser);
    },

    getProfileStateByUserId: async (userId, user = null) =>
      (await buildSnapshot(userId, user))?.profile ?? null,

    upsertProfileState: async (userId, profileState, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => ({
            ...snapshot,
            profile: profileState,
          }),
          (updatedAt) => ({ profileUpdatedAt: updatedAt }),
          "profile-state"
        )
      )?.profile ?? null,

    getMealStateByUserId: async (userId) => (await buildSnapshot(userId))?.meal ?? null,

    getMealStateReceiptByUserId: async (userId) => {
      const row = await getSnapshotRow(userId);
      return { meal: normalizeMealState(row?.meal_json, userId), meta: snapshotMetaFromRow(row) };
    },

    upsertMealState: async (userId, mealState, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => ({
            ...snapshot,
            meal: preserveMealDraftState(mealState, snapshot.meal, userId),
          }),
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    getWaterStateByUserId: async (userId) => (await buildSnapshot(userId))?.water ?? null,

    mutateMealEntry: async (userId, command, syncContext) =>
      (await withCurrentSnapshot(userId, syncContext, null,
        (updatedAt) => command.operation === "apply" ? { mealUpdatedAt: updatedAt } : {},
        "meal-entry", command))?.meal ?? null,

    mutateMealIntakeDraft: async (userId, command, syncContext) =>
      (await withCurrentSnapshot(userId, syncContext, null,
        (updatedAt) => command.operation === "apply" ? { mealUpdatedAt: updatedAt } : {},
        "meal-state", command))?.meal ?? null,

    upsertWaterState: async (userId, waterState, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => ({
            ...snapshot,
            water: waterState,
          }),
          (updatedAt) => ({ waterUpdatedAt: updatedAt }),
          "water-state"
        )
      )?.water ?? null,

    getFridgeStateByUserId: async (userId) => (await buildSnapshot(userId))?.fridge ?? null,

    upsertFridgeState: async (userId, fridgeState, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => ({
            ...snapshot,
            fridge: fridgeState,
          }),
          () => ({}),
          "fridge-state"
        )
      )?.fridge ?? null,

    getCommunityStateByUserId: async (userId) => (await buildSnapshot(userId))?.community ?? null,

    upsertCommunityState: async () => {
      throw new CommunityApiError("COMMUNITY_UPGRADE_REQUIRED", 409);
    },

    getCompanionStateByUserId: async (userId) => (await buildSnapshot(userId))?.companion ?? null,

    upsertCompanionState: async () => {
      throw new StateApiError("COMPANION_UPGRADE_REQUIRED", "Refresh the application to update your companion.");
    },

    addMealEntries: async (userId, entries, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => {
            const normalizedEntries = normalizeMealEntries(entries);
            const existingEntryIds = new Set(snapshot.meal.items.map((item) => item.id));
            const entriesToAdd = normalizedEntries.filter(
              (entry) => !existingEntryIds.has(entry.id)
            );
            const nextMealState = {
              ...snapshot.meal,
              items: [...entriesToAdd, ...snapshot.meal.items],
            };

            entriesToAdd.forEach((entry) => {
              nextMealState.recentProducts = [
                entry.product,
                ...snapshot.meal.recentProducts.filter(
                  (item) => createProductKey(item) !== createProductKey(entry.product)
                ),
              ].slice(0, 16);

              if (entry.product.barcode?.replace(/\D/g, "")) {
                nextMealState.personalBarcodeProducts = [
                  entry.product,
                  ...snapshot.meal.personalBarcodeProducts.filter(
                    (item) =>
                      item.barcode?.replace(/\D/g, "") !==
                      entry.product.barcode?.replace(/\D/g, "")
                  ),
                ].slice(0, 240);
              }
            });

            nextMealState.totalNutrients = calculateMealTotalNutrients(nextMealState.items);
            return { ...snapshot, meal: nextMealState };
          },
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    removeMealEntry: async (userId, entryId, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => {
            const nextMealState = {
              ...snapshot.meal,
              items: snapshot.meal.items.filter((item) => item.id !== entryId),
            };
            nextMealState.totalNutrients = calculateMealTotalNutrients(nextMealState.items);
            return { ...snapshot, meal: nextMealState };
          },
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    addMealTemplate: async (userId, template, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => ({
            ...snapshot,
            meal: {
              ...snapshot.meal,
              templates: [
                ...normalizeMealTemplates([template]),
                ...snapshot.meal.templates.filter((item) => item.id !== template.id),
              ],
            },
          }),
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    deleteMealTemplate: async (userId, templateId, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => ({
            ...snapshot,
            meal: {
              ...snapshot.meal,
              templates: snapshot.meal.templates.filter((item) => item.id !== templateId),
            },
          }),
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    upsertMealProduct: async (userId, bucketType, product, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => {
            const normalizedProduct = normalizeProduct(product, `bucket-${bucketType}`);
            const nextMealState = { ...snapshot.meal };

            if (bucketType === "saved") {
              nextMealState.savedProducts = [
                normalizedProduct,
                ...snapshot.meal.savedProducts.filter(
                  (item) => createProductKey(item) !== createProductKey(normalizedProduct)
                ),
              ].slice(0, 24);
            } else {
              nextMealState.recentProducts = [
                normalizedProduct,
                ...snapshot.meal.recentProducts.filter(
                  (item) => createProductKey(item) !== createProductKey(normalizedProduct)
                ),
              ].slice(0, 16);
            }

            if (normalizedProduct.barcode?.replace(/\D/g, "")) {
              nextMealState.personalBarcodeProducts = [
                normalizedProduct,
                ...snapshot.meal.personalBarcodeProducts.filter(
                  (item) =>
                    item.barcode?.replace(/\D/g, "") !== normalizedProduct.barcode?.replace(/\D/g, "")
                ),
              ].slice(0, 240);
            }

            return { ...snapshot, meal: nextMealState };
          },
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    removeMealProduct: async (userId, bucketType, productKey, syncContext = undefined) =>
      (
        await withCurrentSnapshot(
          userId,
          syncContext,
          (snapshot) => {
            const nextMealState = { ...snapshot.meal };

            if (bucketType === "saved") {
              nextMealState.savedProducts = snapshot.meal.savedProducts.filter(
                (item) => createProductKey(item) !== productKey
              );
            } else {
              nextMealState.recentProducts = snapshot.meal.recentProducts.filter(
                (item) => createProductKey(item) !== productKey
              );
            }

            return { ...snapshot, meal: nextMealState };
          },
          (updatedAt) => ({ mealUpdatedAt: updatedAt }),
          "meal-state"
        )
      )?.meal ?? null,

    listAssistantMessagesByUserId: async (userId, limit = 16) =>
      (
        await queryMany(
          `
            SELECT *
            FROM assistant_messages
            WHERE user_id = $1
            ORDER BY created_at DESC
            LIMIT $2
          `,
          [userId, Math.max(Number(limit) || 0, 1)]
        )
      )
        .map(mapAssistantMessageRow)
        .filter(Boolean)
        .reverse(),

    insertAssistantMessage: async ({ id, userId, role, text, createdAt }) => {
      await pool.query(
        `
          INSERT INTO assistant_messages (id, user_id, role, text, created_at)
          VALUES ($1, $2, $3, $4, $5)
        `,
        [id, userId, isAssistantMessageRole(role) ? role : "assistant", String(text ?? ""), createdAt]
      );
    },

    deleteAssistantMessagesByUserId: async (userId) => {
      await pool.query("DELETE FROM assistant_messages WHERE user_id = $1", [userId]);
    },

    pruneAssistantMessagesByUserId: async (userId, keepLast = 16) => {
      await pool.query(
        `
          DELETE FROM assistant_messages
          WHERE user_id = $1
            AND id NOT IN (
              SELECT id
              FROM assistant_messages
              WHERE user_id = $1
              ORDER BY created_at DESC
              LIMIT $2
            )
        `,
        [userId, Math.max(Number(keepLast) || 0, 1)]
      );
    },

    insertAiUsageEvent: async ({
      id,
      userId,
      route,
      eventType,
      promptTokens = 0,
      completionTokens = 0,
      totalTokens = 0,
      estimatedCostUsd = 0,
      providerId = null,
      blockedReason = null,
      createdAt,
    }) => {
      const normalizedPromptTokens = Math.max(Math.round(Number(promptTokens) || 0), 0);
      const normalizedCompletionTokens = Math.max(Math.round(Number(completionTokens) || 0), 0);
      const normalizedTotalTokens = Math.max(
        Math.round(Number(totalTokens) || normalizedPromptTokens + normalizedCompletionTokens),
        0
      );

      await pool.query(
        `
          INSERT INTO ai_usage_events (
            id, user_id, route, event_type, prompt_tokens, completion_tokens, total_tokens,
            estimated_cost_usd, provider_id, blocked_reason, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        `,
        [
          id,
          userId,
          String(route ?? "ai"),
          isAiUsageEventType(eventType) ? eventType : "completed",
          normalizedPromptTokens,
          normalizedCompletionTokens,
          normalizedTotalTokens,
          Math.max(Number(estimatedCostUsd) || 0, 0),
          providerId,
          blockedReason,
          createdAt,
        ]
      );
    },

    getAiUsageSummary: async ({ userId, sinceIso, route = null }) => {
      const routeFilter = typeof route === "string" && route.trim() ? route.trim() : null;

      return mapAiUsageSummaryRow(
        await queryOne(
          `
            SELECT
              COUNT(*) AS request_count,
              COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd
            FROM ai_usage_events
            WHERE user_id = $1
              AND created_at >= $2
              AND ($3::text IS NULL OR route = $3)
          `,
          [userId, sinceIso, routeFilter]
        )
      );
    },

    findLatestAiUsageEvent: async ({ userId, route = null, eventType = null }) => {
      const routeFilter = typeof route === "string" && route.trim() ? route.trim() : null;
      const eventTypeFilter =
        typeof eventType === "string" && eventType.trim() ? eventType.trim() : null;

      return mapAiUsageEventRow(
        await queryOne(
          `
            SELECT *
            FROM ai_usage_events
            WHERE user_id = $1
              AND ($2::text IS NULL OR route = $2)
              AND ($3::text IS NULL OR event_type = $3)
            ORDER BY created_at DESC
            LIMIT 1
          `,
          [userId, routeFilter, eventTypeFilter]
        )
      );
    },

    getLoginAttempt: async (email) =>
      mapLoginAttemptRow(
        await queryOne("SELECT * FROM login_attempts WHERE email = $1 LIMIT 1", [email])
      ),

    upsertLoginAttempt: async ({ email, count, lockUntil }) => {
      await pool.query(
        `
          INSERT INTO login_attempts (email, count, lock_until)
          VALUES ($1, $2, $3)
          ON CONFLICT(email) DO UPDATE SET
            count = EXCLUDED.count,
            lock_until = EXCLUDED.lock_until
        `,
        [email, count, lockUntil]
      );
    },

    clearLoginAttempt: async (email) => {
      await pool.query("DELETE FROM login_attempts WHERE email = $1", [email]);
    },
  };
};
