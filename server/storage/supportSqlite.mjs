import { SUPPORT_SQL_V1, SUPPORT_SQLITE_DELETE_TRIGGER, createSupportSqlQueries } from "./supportSql.mjs";

export const createSqliteSupportRepository = (database) => {
  // SQLite LOWER covers ASCII only; keep Unicode search scoped to Support.
  database.function("support_lower", { deterministic: true }, (value) => typeof value === "string" ? value.toLowerCase() : value);
  const transaction = (work) => {
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      if (result instanceof Promise) throw new Error("SQLite support transactions must be synchronous.");
      database.exec("COMMIT");
      return result;
    } catch (error) { database.exec("ROLLBACK"); throw error; }
  };
  transaction(() => { database.exec(SUPPORT_SQL_V1); database.exec(SUPPORT_SQLITE_DELETE_TRIGGER); });
  const q = createSupportSqlQueries((sql, params) => database.prepare(sql).all(...params), "", "support_lower");
  const commit = (change) => {
    if (change.insert) q.insertTicket(change.ticket);
    else if (change.ticket) q.saveTicket(change.ticket);
    if (change.message) q.insertMessage(change.message);
    if (change.audit) q.audit(change.audit);
    return change.result;
  };
  return {
    actor: q.actor, ticket: q.ticket, list: q.list, messages: q.messages, counters: q.counters,
    create: (actorId, requestId, build) => transaction(() => {
      const actor = q.actor(actorId);
      const existing = requestId ? q.byRequest(actorId, requestId) : null;
      return commit(build({ actor, existing, firstMessage: existing ? q.messages(existing.id, 2, 1)[0] : null }));
    }),
    mutate: (id, actorId, requestId, build) => transaction(() => commit(build({
      actor: q.actor(actorId), ticket: q.ticket(id),
      duplicate: requestId ? q.duplicate(id, actorId, requestId) : null,
    }))),
    exportForUser: (id) => transaction(() => ({ tickets: q.exportTickets(id), messages: q.exportMessages(id) })),
  };
};
