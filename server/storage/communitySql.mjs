const mapResult = (value, map) => value instanceof Promise ? value.then(map) : map(value);
const parseData = (row) => row ? (typeof row.data_json === "string" ? JSON.parse(row.data_json) : row.data_json) : null;
const parsePair = (row) => row ? { ...parseData(row), closed: Boolean(row.closed) } : null;
const parseMessage = (row) => row ? {
  id: row.id, conversationId: row.pair_id, sequence: Number(row.sequence),
  senderId: row.sender_id, clientMessageId: row.client_id, text: row.body,
  createdAt: row.created_at, deleted: Boolean(row.deleted),
} : null;

// Frozen migration input; future schema changes require a new migration.
export const COMMUNITY_SQL_SCHEMA_V1 = [
  `CREATE TABLE IF NOT EXISTS community_profiles (
    user_id TEXT PRIMARY KEY, handle_key TEXT NOT NULL UNIQUE,
    name_key TEXT NOT NULL, discoverable INTEGER NOT NULL, data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS community_profile_names ON community_profiles(name_key)`,
  `CREATE TABLE IF NOT EXISTS community_pairs (
    id TEXT PRIMARY KEY, member_a TEXT NOT NULL, member_b TEXT NOT NULL,
    request_id TEXT UNIQUE, closed INTEGER NOT NULL DEFAULT 0,
    blocked_count INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL,
    UNIQUE(member_a, member_b)
  )`,
  `CREATE INDEX IF NOT EXISTS community_pairs_a ON community_pairs(member_a, id)`,
  `CREATE INDEX IF NOT EXISTS community_pairs_b ON community_pairs(member_b, id)`,
  `CREATE TABLE IF NOT EXISTS community_messages (
    id TEXT PRIMARY KEY, pair_id TEXT NOT NULL, sequence INTEGER NOT NULL,
    sender_id TEXT NOT NULL, client_id TEXT NOT NULL, body TEXT NOT NULL,
    created_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
    UNIQUE(pair_id, sequence), UNIQUE(pair_id, sender_id, client_id)
  )`,
  `CREATE INDEX IF NOT EXISTS community_message_senders ON community_messages(sender_id)`,
  `CREATE TABLE IF NOT EXISTS community_reports (
    id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL, client_id TEXT NOT NULL,
    data_json TEXT NOT NULL, UNIQUE(reporter_id, client_id)
  )`,
  `CREATE TABLE IF NOT EXISTS community_archives (
    user_id TEXT PRIMARY KEY, data_json TEXT NOT NULL, archived_at TEXT NOT NULL
  )`,
];

export const createCommunitySqlQueries = (run, lockSuffix = "", reportStatus = "json_extract(data_json, '$.status')") => {
  const one = (sql, params, map = (row) => row) => mapResult(run(sql, params), (rows) => map(rows[0] ?? null));
  const many = (sql, params, map = (row) => row) => mapResult(run(sql, params), (rows) => rows.map(map));
  return {
    user: (id) => one(`SELECT id, role, banned_at, email_verified FROM users WHERE id = ?${lockSuffix}`, [id],
      (row) => row ? { id: row.id, role: row.role, bannedAt: row.banned_at, emailVerified: Boolean(row.email_verified) } : null),
    profile: (id) => one("SELECT data_json FROM community_profiles WHERE user_id = ?", [id], parseData),
    saveProfile: (profile, nameKey) => one(`INSERT INTO community_profiles
      (user_id, handle_key, name_key, discoverable, data_json) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET handle_key = excluded.handle_key,
        name_key = excluded.name_key, discoverable = excluded.discoverable, data_json = excluded.data_json
      RETURNING data_json`, [profile.userId, profile.handle, nameKey, Number(profile.discoverable), JSON.stringify(profile)], parseData),
    people: (actorId, prefix, after, limit) => many(`SELECT p.data_json FROM community_profiles p
      JOIN users u ON u.id = p.user_id
      WHERE p.discoverable = 1 AND p.user_id > ? AND p.user_id <> ?
        AND u.banned_at IS NULL AND u.email_verified = TRUE
        AND (p.handle_key LIKE ? ESCAPE '!' OR p.name_key LIKE ? ESCAPE '!')
        AND NOT EXISTS (SELECT 1 FROM community_pairs c WHERE c.blocked_count > 0
          AND ((c.member_a = ? AND c.member_b = p.user_id) OR (c.member_b = ? AND c.member_a = p.user_id)))
      ORDER BY p.user_id LIMIT ?`, [after, actorId, prefix, prefix, actorId, actorId, limit], parseData),
    pair: (id) => one(`SELECT data_json, closed FROM community_pairs WHERE id = ?${lockSuffix}`, [id], parsePair),
    pairByRequest: (id) => one("SELECT data_json, closed FROM community_pairs WHERE request_id = ?", [id], parsePair),
    pairs: (id, after, limit) => many(`SELECT data_json, closed FROM community_pairs
      WHERE (member_a = ? OR member_b = ?) AND id > ? ORDER BY id LIMIT ?`, [id, id, after, limit], parsePair),
    savePair: (pair) => one(`INSERT INTO community_pairs
      (id, member_a, member_b, request_id, closed, blocked_count, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET request_id = excluded.request_id,
        closed = excluded.closed, blocked_count = excluded.blocked_count,
        data_json = excluded.data_json RETURNING data_json, closed`,
      [pair.id, pair.members[0], pair.members[1], pair.requestId, Number(Boolean(pair.closed)), pair.blockedBy.length, JSON.stringify(pair)], parsePair),
    message: (id) => one("SELECT * FROM community_messages WHERE id = ?", [id], parseMessage),
    duplicate: (pairId, senderId, clientId) => one(`SELECT * FROM community_messages
      WHERE pair_id = ? AND sender_id = ? AND client_id = ?`, [pairId, senderId, clientId], parseMessage),
    insertMessage: (message) => one(`INSERT INTO community_messages
      (id, pair_id, sequence, sender_id, client_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      [message.id, message.conversationId, message.sequence, message.senderId, message.clientMessageId, message.text, message.createdAt], parseMessage),
    messages: (id, before, limit) => many(`SELECT * FROM community_messages
      WHERE pair_id = ? AND sequence < ? ORDER BY sequence DESC LIMIT ?`, [id, before, limit], parseMessage),
    unread: (id, actorId, sequence) => one(`SELECT COUNT(*) AS count FROM community_messages
      WHERE pair_id = ? AND sequence > ? AND sender_id <> ? AND deleted = 0`, [id, sequence, actorId], (row) => Number(row.count)),
    report: (actorId, clientId) => one("SELECT data_json FROM community_reports WHERE reporter_id = ? AND client_id = ?", [actorId, clientId], parseData),
    insertReport: (report) => one(`INSERT INTO community_reports (id, reporter_id, client_id, data_json)
      VALUES (?, ?, ?, ?) RETURNING data_json`, [report.id, report.reporterId, report.clientMessageId, JSON.stringify(report)], parseData),
    reports: (after, limit, status = "open") => many(`SELECT data_json FROM community_reports
      WHERE id > ? ${status === "all" ? "" : `AND ${reportStatus} = ?`} ORDER BY id LIMIT ?`,
      status === "all" ? [after, limit] : [after, status, limit], parseData),
    reportById: (id) => one(`SELECT data_json FROM community_reports WHERE id = ?${lockSuffix}`, [id], parseData),
    saveReport: (report) => one("UPDATE community_reports SET data_json = ? WHERE id = ? RETURNING data_json", [JSON.stringify(report), report.id], parseData),
    exportPairs: (id) => many("SELECT data_json, closed FROM community_pairs WHERE member_a = ? OR member_b = ? ORDER BY id LIMIT 10001", [id, id], parsePair),
    exportMessages: (id) => many(`SELECT m.* FROM community_messages m JOIN community_pairs p ON p.id = m.pair_id
      WHERE p.member_a = ? OR p.member_b = ? ORDER BY m.pair_id, m.sequence LIMIT 10001`, [id, id], parseMessage),
    exportReports: (id) => many("SELECT data_json FROM community_reports WHERE reporter_id = ? ORDER BY id LIMIT 10001", [id], parseData),
    audit: (entry) => run(`INSERT INTO audit_logs
      (id, actor_user_id, actor_role, action, target_type, target_id, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [entry.id, entry.actorUserId, entry.actorRole, entry.action,
      entry.targetType, entry.targetId, JSON.stringify(entry.details), entry.createdAt]),
    archive: (id) => one("SELECT data_json, archived_at FROM community_archives WHERE user_id = ?", [id],
      (row) => row ? { data: parseData(row), archivedAt: row.archived_at, readOnly: true } : null),
  };
};

export const buildCommunityMutationContext = (input, users, profiles, pair, duplicateMessage, referenceMessage, duplicateReport) => ({
  input, users, profiles, pair, duplicateMessage, referenceMessage, duplicateReport,
});

export const COMMUNITY_SQLITE_DELETE_TRIGGER = `CREATE TRIGGER IF NOT EXISTS community_user_deleted_v1
  AFTER DELETE ON users BEGIN
    DELETE FROM community_profiles WHERE user_id = OLD.id;
    DELETE FROM community_archives WHERE user_id = OLD.id;
    DELETE FROM community_reports WHERE reporter_id = OLD.id;
    UPDATE community_pairs SET closed = 1 WHERE member_a = OLD.id OR member_b = OLD.id;
    UPDATE community_messages SET body = '', deleted = 1 WHERE sender_id = OLD.id;
  END`;

export const COMMUNITY_POSTGRES_DELETE_TRIGGER = `
  CREATE OR REPLACE FUNCTION community_user_deleted_v1() RETURNS trigger AS $$
  BEGIN
    DELETE FROM community_profiles WHERE user_id = OLD.id;
    DELETE FROM community_archives WHERE user_id = OLD.id;
    DELETE FROM community_reports WHERE reporter_id = OLD.id;
    UPDATE community_pairs SET closed = 1 WHERE member_a = OLD.id OR member_b = OLD.id;
    UPDATE community_messages SET body = '', deleted = 1 WHERE sender_id = OLD.id;
    RETURN OLD;
  END;
  $$ LANGUAGE plpgsql;
  DROP TRIGGER IF EXISTS community_user_deleted_v1 ON users;
  CREATE TRIGGER community_user_deleted_v1 AFTER DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION community_user_deleted_v1();
`;
