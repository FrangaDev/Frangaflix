CREATE TABLE IF NOT EXISTS viewing_usage (
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 session_id TEXT NOT NULL,
 provider TEXT NOT NULL,
 seconds INTEGER NOT NULL DEFAULT 0,
 bytes INTEGER NOT NULL DEFAULT 0,
 genre TEXT,
 updated INTEGER NOT NULL,
 PRIMARY KEY(user_id,session_id,provider)
);
