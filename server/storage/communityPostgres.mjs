import {
  buildCommunityMutationContext, createCommunitySqlQueries,
} from "./communitySql.mjs";

const queryRunner = (client) => (sql, params) => {
  let position = 0;
  const statement = sql.replace(/\?/g, () => `$${++position}`);
  return client.query(statement, params).then((result) => result.rows);
};
const queriesFor = (client, lock = "") => createCommunitySqlQueries(queryRunner(client), lock, "data_json::jsonb->>'status'");

export const createPostgresCommunityRepository = async (pool, { archiveLegacy = true } = {}) => {
  const transaction = async (work) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };
  if (archiveLegacy) await transaction(async (client) => {
    await client.query(`INSERT INTO community_archives (user_id, data_json, archived_at)
      SELECT user_id, community_json::text, $1 FROM snapshots ON CONFLICT(user_id) DO NOTHING`, [new Date().toISOString()]);
  });
  const reads = queriesFor(pool);
  return {
    user: reads.user, profile: reads.profile, people: reads.people,
    pair: reads.pair, pairByRequest: reads.pairByRequest, pairs: reads.pairs,
    messages: reads.messages, unread: reads.unread, archive: reads.archive,
    reports: reads.reports,
    exportForUser: (id) => transaction(async (client) => {
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const queries = queriesFor(client);
      if (!await queries.user(id)) return null;
      return { profile: await queries.profile(id), connections: await queries.exportPairs(id),
        messages: await queries.exportMessages(id), reports: await queries.exportReports(id), legacyArchive: await queries.archive(id) };
    }),
    moderateReport: (id, actorId, mutate) => transaction(async (client) => {
      const queries = queriesFor(client, " FOR UPDATE");
      const actor = await queries.user(actorId);
      const report = await queries.reportById(id);
      const change = mutate({ actor, report,
        message: report?.messageId ? await queries.message(report.messageId) : null,
        profile: report ? await queries.profile(report.targetUserId) : null });
      if (change.report) await queries.saveReport(change.report);
      await queries.audit(change.audit);
      return change.result;
    }),
    changeProfile: (actorId, mutate) => transaction(async (client) => {
      const queries = queriesFor(client, " FOR UPDATE");
      const user = await queries.user(actorId);
      const profile = mutate(user, await queries.profile(actorId));
      return queries.saveProfile(profile, profile.displayName.normalize("NFKC").toLowerCase());
    }),
    changePair: (input, mutate) => transaction(async (client) => {
      const queries = queriesFor(client, " FOR UPDATE");
      const users = [], profiles = [];
      for (const id of [input.actorId, input.peerId].sort()) {
        users.push(await queries.user(id));
        profiles.push(await queries.profile(id));
      }
      const context = buildCommunityMutationContext(
        input, users, profiles, await queries.pair(input.pairId),
        input.clientMessageId ? await queries.duplicate(input.pairId, input.actorId, input.clientMessageId) : null,
        input.messageId ? await queries.message(input.messageId) : null,
        input.reportClientId ? await queries.report(input.actorId, input.reportClientId) : null
      );
      const change = mutate(context);
      if (change.pair) await queries.savePair(change.pair);
      if (change.message) await queries.insertMessage(change.message);
      if (change.report) await queries.insertReport(change.report);
      return change.result;
    }),
  };
};
