import { createEmptyCompanionProgress, createLegacyCompanionProgress, evolveCompanionProgress } from "../services/companionProgressPolicy.mjs";

export const createMongoCompanionProgress = async ({ client, database, readSource, onChanged = async () => {} }) => {
  const progress = database.collection("companion_progress");
  const receipts = database.collection("companion_reward_receipts");
  const users = database.collection("users");
  await progress.createIndex({ userId: 1 }, { unique: true });
  await receipts.createIndex({ userId: 1, eventKey: 1 }, { unique: true });
  const find = async (userId, session = undefined) => {
    const doc = await progress.findOne({ userId }, session ? { session } : {});
    return doc ? { state: doc.state, appearanceKind: doc.appearanceKind ?? null, importedAt: doc.importedAt ?? null, revision: doc.revision } : null;
  };
  const persist = async (userId, record, now, granted, session) => {
    await progress.updateOne({ userId }, { $set: { userId, state: record.state, appearanceKind: record.appearanceKind,
      importedAt: record.importedAt, revision: record.revision } }, { upsert: true, session });
    const rows = [...record.claims.map((claim) => ({ ...claim, granted })),
      ...(record.sourceReceipts ?? []).map((source) => ({ ...source, granted: false }))];
    for (let offset = 0; offset < rows.length; offset += 250) await receipts.bulkWrite(rows.slice(offset, offset + 250).map((row) => ({
      updateOne: { filter: { userId, eventKey: row.key }, update: { $setOnInsert: {
        userId, eventKey: row.key, eventType: row.event, sourceId: row.sourceId, recordedAt: now, granted: row.granted,
      } }, upsert: true },
    })), { session, ordered: true });
  };
  const change = async (userId, itemId = null, initializeOnly = false) => {
    const session = client.startSession();
    try {
      return await session.withTransaction(async () => {
        const lock = await users.updateOne({ id: userId }, { $inc: { companionProgressVersion: 1 } }, { session });
        if (!lock.matchedCount) return null;
        const source = await readSource(userId, session);
        if (!source?.user) return null;
        const now = new Date().toISOString();
        let previous = await find(userId, session);
        if (!previous) {
          previous = source.legacyCompanion ? createLegacyCompanionProgress(source, now) : createEmptyCompanionProgress(source, now);
          await persist(userId, previous, now, false, session);
        }
        if (initializeOnly) return previous;
        const known = await receipts.find({ userId }, { session, projection: { eventKey: 1 } }).toArray();
        const result = evolveCompanionProgress(previous, source, new Set(known.map((row) => row.eventKey)), now, itemId);
        if (result.changed) { await persist(userId, result, now, true, session); await onChanged(userId, now, session); }
        return result;
      }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } finally { await session.endSession(); }
  };
  const exportForUser = async (userId) => {
    const session = client.startSession();
    try {
      return await session.withTransaction(async () => ({ progress: await find(userId, session), receipts: (await receipts.find({ userId }, {
        session, projection: { _id: 0, eventKey: 1, eventType: 1, sourceId: 1, recordedAt: 1, granted: 1 },
      }).toArray()).map((row) => ({ event_key: row.eventKey, event_type: row.eventType, source_id: row.sourceId,
        recorded_at: row.recordedAt, granted: row.granted ? 1 : 0 })) }),
      { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } finally { await session.endSession(); }
  };
  return { find, initialize: (userId) => change(userId, null, true), reconcile: (userId) => change(userId), select: (userId, itemId) => change(userId, itemId), exportForUser };
};
