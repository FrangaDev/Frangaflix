-- Account identity comes exclusively from validated server-side sessions.
CREATE TABLE IF NOT EXISTS library_records (
  user_id TEXT NOT NULL,
  collection TEXT NOT NULL CHECK (collection IN ('favorites', 'history', 'watched')),
  record_key TEXT NOT NULL,
  value_json TEXT,
  version INTEGER NOT NULL CHECK (version > 0),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, collection, record_key)
);
