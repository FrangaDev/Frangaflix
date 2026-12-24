CREATE TABLE IF NOT EXISTS account_addon_shares (
  grant_id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  storage_scope TEXT NOT NULL CHECK(storage_scope IN ('preview', 'production')),
  provider TEXT NOT NULL CHECK(provider IN ('aiostreams', 'latinobrid')),
  CHECK(owner_id <> recipient_id),
  UNIQUE(recipient_id, storage_scope, provider)
);
