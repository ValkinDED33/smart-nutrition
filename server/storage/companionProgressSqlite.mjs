import { createEmptyCompanionProgress, createLegacyCompanionProgress, evolveCompanionProgress } from "../services/companionProgressPolicy.mjs";
import { COMPANION_PROGRESS_SQL_V1, readCompanionProgressRow } from "./companionProgressSql.mjs";

export const createSqliteCompanionProgress = (database, { readSource, onChanged = () => {} }) => {
  database.exec("PRAGMA busy_timeout = 5000");
  database.exec(COMPANION_PROGRESS_SQL_V1);
  const find = (userId) => readCompanionProgressRow(database.prepare("SELECT * FROM companion_progress WHERE user_id = ?").get(userId));
  const save = database.prepare(`INSERT INTO companion_progress(user_id, state_json, appearance_kind, imported_at, revision)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET state_json=excluded.state_json,
    appearance_kind=excluded.appearance_kind, imported_at=excluded.imported_at, revision=excluded.revision`);
  const receipt = database.prepare(`INSERT INTO companion_reward_receipts(user_id,event_key,event_type,source_id,recorded_at,granted)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id,event_key) DO NOTHING`);
  const persist = (userId, record, now, granted) => {
    save.run(userId, JSON.stringify(record.state), record.appearanceKind, record.importedAt, record.revision);
    for (const claim of record.claims) receipt.run(userId, claim.key, claim.event, claim.sourceId, now, granted);
    for (const source of record.sourceReceipts ?? []) receipt.run(userId, source.key, source.event, source.sourceId, now, 0);
  };
  const transaction = (userId, operation) => {
    database.exec("BEGIN IMMEDIATE");
    try {
      const source = readSource(userId);
      if (!source?.user) { database.exec("COMMIT"); return null; }
      const result = operation(source);
      if (result instanceof Promise) throw new Error("Companion progress transaction must be synchronous.");
      database.exec("COMMIT");
      return result;
    } catch (error) { database.exec("ROLLBACK"); throw error; }
  };
  const change = (userId, itemId = null, initializeOnly = false) => transaction(userId, (source) => {
    const now = new Date().toISOString();
    let previous = find(userId);
    if (!previous) {
      previous = source.legacyCompanion ? createLegacyCompanionProgress(source, now) : createEmptyCompanionProgress(source, now);
      persist(userId, previous, now, 0);
    }
    if (initializeOnly) return previous;
    const receipts = new Set(database.prepare("SELECT event_key FROM companion_reward_receipts WHERE user_id = ?").all(userId).map((row) => row.event_key));
    const result = evolveCompanionProgress(previous, source, receipts, now, itemId);
    if (result.changed) { persist(userId, result, now, 1); onChanged(userId, now); }
    return result;
  });
  return { find, initialize: (userId) => change(userId, null, true), reconcile: (userId) => change(userId), select: (userId, itemId) => change(userId, itemId),
    exportForUser: (userId) => transaction(userId, () => ({ progress: find(userId), receipts: database.prepare(
      "SELECT event_key, event_type, source_id, recorded_at, granted FROM companion_reward_receipts WHERE user_id = ? ORDER BY recorded_at, event_key"
    ).all(userId) })) ?? { progress: null, receipts: [] } };
};
