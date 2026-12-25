CREATE TABLE IF NOT EXISTS admin_events (
 id INTEGER PRIMARY KEY,
 actor TEXT NOT NULL,
 action TEXT NOT NULL,
 target TEXT,
 created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_titles (
 token_hash TEXT NOT NULL,
 player TEXT NOT NULL,
 title TEXT NOT NULL,
 provider TEXT NOT NULL,
 PRIMARY KEY(token_hash,player),
 FOREIGN KEY(token_hash,player) REFERENCES active_players(token_hash,player) ON DELETE CASCADE
);
