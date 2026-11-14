import { createSupportSqlQueries } from "./supportSql.mjs";

const queriesFor = (connection, lock = "") => createSupportSqlQueries((sql, params) => {
  let position = 0;
  return connection.query(sql.replace(/\?/g, () => `$${++position}`), params).then((result) => result.rows);
}, lock);

export const createPostgresSupportRepository = (pool) => {
  const transaction = async (work, readOnly = false) => {
    const connection = await pool.connect();
    try {
      await connection.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      const result = await work(queriesFor(connection, readOnly ? "" : " FOR UPDATE"));
      await connection.query("COMMIT");
      return result;
    } catch (error) { await connection.query("ROLLBACK"); throw error; }
    finally { connection.release(); }
  };
  const commit = async (q, change) => {
    if (change.insert) await q.insertTicket(change.ticket);
    else if (change.ticket) await q.saveTicket(change.ticket);
    if (change.message) await q.insertMessage(change.message);
    if (change.audit) await q.audit(change.audit);
    return change.result;
  };
  const reads = queriesFor(pool);
  return {
    actor: reads.actor, ticket: reads.ticket, list: reads.list, messages: reads.messages, counters: reads.counters,
    create: (actorId, requestId, build) => transaction(async (q) => {
      const actor = await q.actor(actorId);
      const existing = requestId ? await q.byRequest(actorId, requestId) : null;
      const firstMessage = existing ? (await q.messages(existing.id, 2, 1))[0] : null;
      return commit(q, build({ actor, existing, firstMessage }));
    }),
    mutate: (id, actorId, requestId, build) => transaction(async (q) => {
      const actor = await q.actor(actorId);
      const ticket = await q.ticket(id);
      const duplicate = requestId ? await q.duplicate(id, actorId, requestId) : null;
      return commit(q, build({ actor, ticket, duplicate }));
    }),
    exportForUser: (id) => transaction(async (q) => ({ tickets: await q.exportTickets(id), messages: await q.exportMessages(id) }), true),
  };
};
