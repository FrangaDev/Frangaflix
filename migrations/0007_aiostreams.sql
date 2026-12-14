CREATE TABLE IF NOT EXISTS account_aiostreams (
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  storage_scope TEXT NOT NULL CHECK (storage_scope IN ('preview', 'production')),
  encrypted_config TEXT NOT NULL,
  PRIMARY KEY (user_id, storage_scope)
);
