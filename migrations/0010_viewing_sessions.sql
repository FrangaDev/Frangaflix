CREATE TABLE IF NOT EXISTS viewing_sessions (
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  media_type TEXT NOT NULL CHECK(media_type IN ('movie','tv')),
  media_id TEXT NOT NULL,
  title TEXT NOT NULL,
  season INTEGER,
  episode INTEGER,
  completed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, session_id)
);
CREATE INDEX IF NOT EXISTS viewing_sessions_recent
  ON viewing_sessions(user_id, started_at DESC, session_id DESC);
