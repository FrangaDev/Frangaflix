CREATE TABLE IF NOT EXISTS personal_lists (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 titles TEXT NOT NULL,
 readers TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS personal_lists_owner ON personal_lists(owner,updated);
