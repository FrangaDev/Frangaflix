CREATE TABLE IF NOT EXISTS account_addons_production (
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('nuve', 'addon_latam')),
  encrypted_config TEXT NOT NULL,
  PRIMARY KEY (user_id, provider)
);
