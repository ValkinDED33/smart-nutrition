import { createEmptyCompanionProgress, createLegacyCompanionProgress, evolveCompanionProgress } from "../services/companionProgressPolicy.mjs";
import { readCompanionProgressRow } from "./companionProgressSql.mjs";
import { normalizeCompanionState, StateApiError } from "../lib/domain.mjs";

export const createPostgresCompanionProgress = (pool, { readSource, onChanged = async () => {} }) => {
  const read = async (connection, userId) => readCompanionProgressRow((await connection.query(
    "SELECT * FROM companion_progress WHERE user_id = $1", [userId],
  )).rows[0]);
  const persist = async (connection, userId, record, now, granted) => {
    await connection.query(`INSERT INTO companion_progress(user_id,state_json,appearance_kind,imported_at,revision)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT(user_id) DO UPDATE SET state_json=EXCLUDED.state_json,
      appearance_kind=EXCLUDED.appearance_kind,imported_at=EXCLUDED.imported_at,revision=EXCLUDED.revision`,
    [userId, JSON.stringify(record.state), record.appearanceKind, record.importedAt, record.revision]);
    const rows = [...record.claims.map((claim) => [userId, claim.key, claim.event, claim.sourceId, now, granted]),
      ...(record.sourceReceipts ?? []).map((source) => [userId, source.key, source.event, source.sourceId, now, 0])];
    for (let offset = 0; offset < rows.length; offset += 250) {
      const batch = rows.slice(offset, offset + 250);
      const placeholders = batch.map((_, index) => `(${Array.from({ length: 6 }, (_value, column) => `$${index * 6 + column + 1}`).join(",")})`).join(",");
      await connection.query(`INSERT INTO companion_reward_receipts(user_id,event_key,event_type,source_id,recorded_at,granted)
        VALUES ${placeholders} ON CONFLICT(user_id,event_key) DO NOTHING`, batch.flat());
    }
  };
  const change = async (userId, itemId = null, initializeOnly = false) => {
    const connection = await pool.connect();
    let failure;
    try {
      await connection.query("BEGIN");
      const user = (await connection.query("SELECT * FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0];
      if (!user) { await connection.query("COMMIT"); return null; }
      const source = await readSource(connection, userId, user);
      const now = new Date().toISOString();
      let previous = await read(connection, userId);
      if (!previous) {
        previous = source.legacyCompanion ? createLegacyCompanionProgress(source, now) : createEmptyCompanionProgress(source, now);
        await persist(connection, userId, previous, now, 0);
      }
      if (initializeOnly) { await connection.query("COMMIT"); return previous; }
      const receipts = new Set((await connection.query("SELECT event_key FROM companion_reward_receipts WHERE user_id = $1", [userId])).rows.map((row) => row.event_key));
      const result = evolveCompanionProgress(previous, source, receipts, now, itemId);
      if (result.changed) { await persist(connection, userId, result, now, 1); await onChanged(connection, userId, now); }
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      failure = error;
      try { await connection.query("ROLLBACK"); } catch (rollbackError) { failure = rollbackError; }
      throw error;
    } finally { connection.release(failure); }
  };
  const importForUser = async (userId, bundle) => {
    const record = bundle?.progress;
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 1 ||
        ![record.state?.xp, record.state?.coins].every((value) => Number.isSafeInteger(value) && value >= 0) ||
        !Array.isArray(bundle.receipts) || bundle.receipts.some((row) =>
          ![row.event_key, row.event_type, row.source_id, row.recorded_at].every((value) => typeof value === "string" && value.length > 0) || ![0, 1].includes(row.granted)) ||
        new Set(bundle.receipts.map((row) => row.event_key)).size !== bundle.receipts.length) {
      throw new StateApiError("INVALID_COMPANION_MIGRATION", "Invalid companion migration data.");
    }
    const connection = await pool.connect();
    let failure;
    try {
      await connection.query("BEGIN");
      if (!(await connection.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0]) throw new Error("Migration user is missing.");
      const previous = await read(connection, userId);
      const next = { state: normalizeCompanionState(record.state), appearanceKind: record.appearanceKind ?? null,
        importedAt: record.importedAt ?? null, revision: record.revision };
      const rows = (await connection.query("SELECT event_key,event_type,source_id,recorded_at,granted FROM companion_reward_receipts WHERE user_id = $1 ORDER BY recorded_at,event_key", [userId])).rows;
      const ordered = (items) => items.map((row) => [row.event_key, row.event_type, row.source_id, row.recorded_at, row.granted]).sort((a, b) => a[0].localeCompare(b[0]));
      if (previous) {
        if (JSON.stringify(previous) !== JSON.stringify(next) || JSON.stringify(ordered(rows)) !== JSON.stringify(ordered(bundle.receipts))) {
          throw new StateApiError("COMPANION_MIGRATION_CONFLICT", "Target progress already exists. Review it before migrating.");
        }
      } else {
        await persist(connection, userId, { ...next, claims: [], sourceReceipts: [] }, new Date().toISOString(), 0);
        for (let offset = 0; offset < bundle.receipts.length; offset += 250) {
          const batch = bundle.receipts.slice(offset, offset + 250);
          const placeholders = batch.map((_, index) => `(${Array.from({ length: 6 }, (_value, column) => `$${index * 6 + column + 1}`).join(",")})`).join(",");
          await connection.query(`INSERT INTO companion_reward_receipts(user_id,event_key,event_type,source_id,recorded_at,granted) VALUES ${placeholders}`,
            batch.flatMap((row) => [userId, row.event_key, row.event_type, row.source_id, row.recorded_at, row.granted]));
        }
      }
      await connection.query("COMMIT");
      return { imported: !previous };
    } catch (error) { failure = error; try { await connection.query("ROLLBACK"); } catch (rollbackError) { failure = rollbackError; } throw error; }
    finally { connection.release(failure); }
  };
  const exportForUser = async (userId) => {
    const connection = await pool.connect();
    let failure;
    try {
      await connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const result = { progress: await read(connection, userId), receipts: (await connection.query(
      "SELECT event_key,event_type,source_id,recorded_at,granted FROM companion_reward_receipts WHERE user_id = $1 ORDER BY recorded_at,event_key", [userId],
      )).rows };
      await connection.query("COMMIT");
      return result;
    } catch (error) { failure = error; try { await connection.query("ROLLBACK"); } catch (rollbackError) { failure = rollbackError; } throw error; }
    finally { connection.release(failure); }
  };
  return { find: (userId, connection = pool) => read(connection, userId), initialize: (userId) => change(userId, null, true), reconcile: (userId) => change(userId), select: (userId, itemId) => change(userId, itemId), importForUser, exportForUser };
};
