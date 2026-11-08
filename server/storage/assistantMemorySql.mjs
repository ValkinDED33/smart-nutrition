// Frozen migration input; future schema changes require another migration.
export const ASSISTANT_MEMORY_SQL_V1 = `CREATE TABLE IF NOT EXISTS assistant_memory (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1, data_json TEXT NOT NULL
)`;

export const readSqlAssistantMemory = (row) => row
  ? { ...JSON.parse(row.data_json), userId: row.user_id, revision: Number(row.revision) } : null;

export const ASSISTANT_MEMORY_UPSERT = `INSERT INTO assistant_memory (user_id, data_json, revision)
  VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET
  data_json = excluded.data_json, revision = assistant_memory.revision + 1
  RETURNING user_id, data_json, revision`;
