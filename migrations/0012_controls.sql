CREATE TABLE IF NOT EXISTS user_limits (
 user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 simultaneous INTEGER NOT NULL DEFAULT 0,
 monthly INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS session_devices (
 token_hash TEXT PRIMARY KEY REFERENCES account_sessions(token_hash) ON DELETE CASCADE,
 device_id TEXT UNIQUE NOT NULL,
 label TEXT NOT NULL,
 seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS active_players (
 token_hash TEXT NOT NULL REFERENCES account_sessions(token_hash) ON DELETE CASCADE,
 player TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL,
 PRIMARY KEY(token_hash,player)
);
