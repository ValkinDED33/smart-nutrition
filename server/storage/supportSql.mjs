// Frozen v1 migration shared by the SQL engines. Messages are never embedded in a ticket.
export const SUPPORT_SQL_V1 = `
CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL, user_name TEXT NOT NULL, language TEXT NOT NULL CHECK(language IN ('uk','pl')),
  category TEXT NOT NULL CHECK(category IN ('bug','account','ai','nutrition','payment','suggestion','other')),
  subject TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('new','in_progress','waiting_for_user','resolved','closed')),
  source_path TEXT, client_context_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  last_user_message_at TEXT NOT NULL, last_support_message_at TEXT,
  message_sequence INTEGER NOT NULL, last_user_message_sequence INTEGER NOT NULL,
  last_support_message_sequence INTEGER NOT NULL, last_user_read_sequence INTEGER NOT NULL,
  last_support_read_sequence INTEGER NOT NULL, client_request_id TEXT,
  UNIQUE(user_id, client_request_id)
);
CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_type TEXT NOT NULL CHECK(author_type IN ('user','support')), author_user_id TEXT NOT NULL,
  body TEXT NOT NULL, created_at TEXT NOT NULL, sequence INTEGER NOT NULL, client_request_id TEXT,
  UNIQUE(ticket_id, sequence), UNIQUE(ticket_id, author_user_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS support_ticket_user_updated ON support_tickets(user_id, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS support_ticket_status_updated ON support_tickets(status, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS support_ticket_category_updated ON support_tickets(category, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS support_message_created ON support_messages(ticket_id, created_at, id);
CREATE INDEX IF NOT EXISTS support_message_author ON support_messages(author_user_id);
`;
export const SUPPORT_SQLITE_DELETE_TRIGGER = `CREATE TRIGGER IF NOT EXISTS support_author_deleted_v1 AFTER DELETE ON users BEGIN
  UPDATE support_messages SET author_user_id = 'deleted-user', client_request_id = NULL WHERE author_user_id = OLD.id;
END`;
export const SUPPORT_POSTGRES_DELETE_TRIGGER = `
CREATE OR REPLACE FUNCTION support_author_deleted_v1() RETURNS trigger AS $$ BEGIN
  UPDATE support_messages SET author_user_id = 'deleted-user', client_request_id = NULL WHERE author_user_id = OLD.id;
  RETURN OLD;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS support_author_deleted_v1 ON users;
CREATE TRIGGER support_author_deleted_v1 AFTER DELETE ON users FOR EACH ROW EXECUTE FUNCTION support_author_deleted_v1();`;

export const readSupportTicket = (row) => row ? {
  id: row.id, userId: row.user_id, userEmail: row.user_email, userName: row.user_name,
  language: row.language, category: row.category, subject: row.subject, status: row.status,
  sourcePath: row.source_path, clientContext: row.client_context_json ? JSON.parse(row.client_context_json) : null,
  createdAt: row.created_at, updatedAt: row.updated_at, lastUserMessageAt: row.last_user_message_at,
  lastSupportMessageAt: row.last_support_message_at, messageSequence: Number(row.message_sequence),
  lastUserMessageSequence: Number(row.last_user_message_sequence), lastSupportMessageSequence: Number(row.last_support_message_sequence),
  lastUserReadSequence: Number(row.last_user_read_sequence), lastSupportReadSequence: Number(row.last_support_read_sequence),
  clientRequestId: row.client_request_id,
} : null;
const readMessage = (row) => row ? { id: row.id, ticketId: row.ticket_id, authorType: row.author_type,
  authorUserId: row.author_user_id, text: row.body, createdAt: row.created_at,
  sequence: Number(row.sequence), clientRequestId: row.client_request_id } : null;
const mapResult = (value, map) => value instanceof Promise ? value.then(map) : map(value);

export const createSupportSqlQueries = (query, lock = "", lower = "LOWER") => {
  const one = (sql, params, map = readSupportTicket) => mapResult(query(sql, params), (rows) => map(rows[0]));
  const many = (sql, params, map) => mapResult(query(sql, params), (rows) => rows.map(map));
  return {
    actor: (id) => one(`SELECT * FROM users WHERE id = ?${lock}`, [id], (row) => row ? {
      id: row.id, email: row.email, name: row.name, role: row.role, bannedAt: row.banned_at,
      emailVerified: row.email_verified === true || row.email_verified === 1,
    } : null),
    ticket: (id) => one(`SELECT * FROM support_tickets WHERE id = ?${lock}`, [id]),
    byRequest: (userId, requestId) => one("SELECT * FROM support_tickets WHERE user_id = ? AND client_request_id = ?", [userId, requestId]),
    duplicate: (ticketId, actorId, requestId) => one("SELECT * FROM support_messages WHERE ticket_id = ? AND author_user_id = ? AND client_request_id = ?",
      [ticketId, actorId, requestId], readMessage),
    insertTicket: (t) => one(`INSERT INTO support_tickets (id,user_id,user_email,user_name,language,category,subject,status,
      source_path,client_context_json,created_at,updated_at,last_user_message_at,last_support_message_at,message_sequence,
      last_user_message_sequence,last_support_message_sequence,last_user_read_sequence,last_support_read_sequence,client_request_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
      [t.id,t.userId,t.userEmail,t.userName,t.language,t.category,t.subject,t.status,t.sourcePath,
        t.clientContext ? JSON.stringify(t.clientContext) : null,t.createdAt,t.updatedAt,t.lastUserMessageAt,t.lastSupportMessageAt,
        t.messageSequence,t.lastUserMessageSequence,t.lastSupportMessageSequence,t.lastUserReadSequence,t.lastSupportReadSequence,t.clientRequestId]),
    saveTicket: (t) => one(`UPDATE support_tickets SET status=?,updated_at=?,last_user_message_at=?,last_support_message_at=?,
      message_sequence=?,last_user_message_sequence=?,last_support_message_sequence=?,last_user_read_sequence=?,last_support_read_sequence=?
      WHERE id=? RETURNING *`, [t.status,t.updatedAt,t.lastUserMessageAt,t.lastSupportMessageAt,t.messageSequence,
      t.lastUserMessageSequence,t.lastSupportMessageSequence,t.lastUserReadSequence,t.lastSupportReadSequence,t.id]),
    insertMessage: (m) => one(`INSERT INTO support_messages (id,ticket_id,author_type,author_user_id,body,created_at,sequence,client_request_id)
      VALUES (?,?,?,?,?,?,?,?) RETURNING *`, [m.id,m.ticketId,m.authorType,m.authorUserId,m.text,m.createdAt,m.sequence,m.clientRequestId], readMessage),
    messages: (ticketId, before, limit) => many("SELECT * FROM support_messages WHERE ticket_id=? AND sequence<? ORDER BY sequence DESC LIMIT ?",
      [ticketId,before,limit], readMessage),
    list: ({ userId, status, category, search, cursor, limit }) => {
      const filters = [], params = [];
      for (const [column, value] of [["user_id",userId],["status",status],["category",category]]) {
        if (value) { filters.push(`${column}=?`); params.push(value); }
      }
      if (search) {
        filters.push(`(${lower}(subject) LIKE ? ESCAPE '!' OR ${lower}(id) LIKE ? ESCAPE '!' OR ${lower}(user_name) LIKE ? ESCAPE '!' OR ${lower}(user_email) LIKE ? ESCAPE '!')`);
        const pattern = `%${search.toLowerCase().replace(/[!%_]/g, (character) => `!${character}`)}%`;
        params.push(pattern,pattern,pattern,pattern);
      }
      if (cursor) { filters.push("(updated_at < ? OR (updated_at = ? AND id < ?))"); params.push(cursor.updatedAt,cursor.updatedAt,cursor.id); }
      params.push(limit);
      return many(`SELECT * FROM support_tickets ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""} ORDER BY updated_at DESC,id DESC LIMIT ?`, params, readSupportTicket);
    },
    counters: () => many("SELECT status,COUNT(*) AS count FROM support_tickets GROUP BY status", [], (row) => ({ status: row.status, count: Number(row.count) })),
    audit: (a) => query(`INSERT INTO audit_logs (id,actor_user_id,actor_role,action,target_type,target_id,details_json,created_at)
      VALUES (?,?,?,?,?,?,?,?)`, [a.id,a.actorUserId,a.actorRole,a.action,"support_ticket",a.targetId,JSON.stringify(a.details),a.createdAt]),
    exportTickets: (id) => many("SELECT * FROM support_tickets WHERE user_id=? ORDER BY id LIMIT 10001", [id], readSupportTicket),
    exportMessages: (id) => many(`SELECT m.* FROM support_messages m JOIN support_tickets t ON t.id=m.ticket_id
      WHERE t.user_id=? ORDER BY m.ticket_id,m.sequence LIMIT 10001`, [id], readMessage),
  };
};
