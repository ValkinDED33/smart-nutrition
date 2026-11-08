export const COMPANION_PROGRESS_SQL_V1 = `
CREATE TABLE IF NOT EXISTS companion_progress (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  appearance_kind TEXT,
  imported_at TEXT,
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS companion_reward_receipts (
  user_id TEXT NOT NULL REFERENCES companion_progress(user_id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  granted INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, event_key)
);
`;

export const readCompanionProgressRow = (row) => row ? ({
  state: JSON.parse(row.state_json), appearanceKind: row.appearance_kind ?? null,
  importedAt: row.imported_at ?? null, revision: Number(row.revision),
}) : null;
