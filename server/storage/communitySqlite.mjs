import {
  COMMUNITY_SQL_SCHEMA_V1, COMMUNITY_SQLITE_DELETE_TRIGGER,
  buildCommunityMutationContext, createCommunitySqlQueries,
} from "./communitySql.mjs";

export const createSqliteCommunityRepository = (database, { archiveLegacy = true } = {}) => {
  const transaction = (work) => {
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      if (result instanceof Promise) throw new Error("SQLite community transactions must be synchronous.");
      database.exec("COMMIT");
      return result;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  };
  transaction(() => {
    for (const sql of COMMUNITY_SQL_SCHEMA_V1) database.exec(sql);
    database.exec("CREATE INDEX IF NOT EXISTS community_reports_status ON community_reports(json_extract(data_json, '$.status'), id)");
    database.exec(COMMUNITY_SQLITE_DELETE_TRIGGER);
    if (archiveLegacy) database.prepare(`INSERT INTO community_archives (user_id, data_json, archived_at)
      SELECT user_id, community_json, ? FROM snapshots WHERE community_json IS NOT NULL
      ON CONFLICT(user_id) DO NOTHING`).run(new Date().toISOString());
  });
  const queries = createCommunitySqlQueries((sql, params) => database.prepare(sql).all(...params));
  return {
    user: queries.user, profile: queries.profile, people: queries.people,
    pair: queries.pair, pairByRequest: queries.pairByRequest, pairs: queries.pairs,
    messages: queries.messages, unread: queries.unread, archive: queries.archive,
    reports: queries.reports,
    exportForUser: (id) => transaction(() => queries.user(id) ? {
      profile: queries.profile(id), connections: queries.exportPairs(id),
      messages: queries.exportMessages(id), reports: queries.exportReports(id), legacyArchive: queries.archive(id),
    } : null),
    moderateReport: (id, actorId, mutate) => transaction(() => {
      const report = queries.reportById(id);
      const change = mutate({ actor: queries.user(actorId), report,
        message: report?.messageId ? queries.message(report.messageId) : null,
        profile: report ? queries.profile(report.targetUserId) : null });
      if (change.report) queries.saveReport(change.report);
      queries.audit(change.audit);
      return change.result;
    }),
    changeProfile: (actorId, mutate) => transaction(() => {
      const profile = mutate(queries.user(actorId), queries.profile(actorId));
      return queries.saveProfile(profile, profile.displayName.normalize("NFKC").toLowerCase());
    }),
    changePair: (input, mutate) => transaction(() => {
      const ids = [input.actorId, input.peerId].sort();
      const context = buildCommunityMutationContext(
        input, ids.map(queries.user), ids.map(queries.profile), queries.pair(input.pairId),
        input.clientMessageId ? queries.duplicate(input.pairId, input.actorId, input.clientMessageId) : null,
        input.messageId ? queries.message(input.messageId) : null,
        input.reportClientId ? queries.report(input.actorId, input.reportClientId) : null
      );
      const change = mutate(context);
      if (change.pair) queries.savePair(change.pair);
      if (change.message) queries.insertMessage(change.message);
      if (change.report) queries.insertReport(change.report);
      return change.result;
    }),
  };
};
