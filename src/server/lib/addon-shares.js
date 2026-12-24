import { adminUsernames } from './auth.js';
import { usesTorBoxTransport } from '../../shared/personal-addons.js';

export const storageScope = (env) =>
  env.ADDONS_STORAGE_SCOPE === 'production' ? 'production' : 'preview';

// Las vistas previas de Pages pueden desplegarse antes de la migración 0009.
const createShares = `CREATE TABLE IF NOT EXISTS account_addon_shares (
  grant_id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  storage_scope TEXT NOT NULL CHECK(storage_scope IN ('preview', 'production')),
  provider TEXT NOT NULL CHECK(provider IN ('aiostreams', 'latinobrid')),
  CHECK(owner_id <> recipient_id),
  UNIQUE(recipient_id, storage_scope, provider)
);`;
export function missingShares(error) {
  return /no such table: (?:main\.)?account_addon_shares\b/i.test(error?.message || '');
}

function emptyIfMissing(error) {
  if (!missingShares(error)) throw error;
  return { results: [] };
}

export async function grantsFor(env, user, grantId = null) {
  if (!user) return [];
  const { results } = await env.DB.prepare(
    `SELECT s.provider,s.owner_id,s.grant_id,a.username
    FROM account_addon_shares s JOIN accounts a ON a.id=s.owner_id AND a.active=1
    WHERE s.recipient_id=? AND s.storage_scope=? AND (? IS NULL OR s.grant_id=?)
    AND ((s.provider='aiostreams' AND EXISTS (SELECT 1 FROM account_aiostreams WHERE user_id=s.owner_id AND storage_scope=s.storage_scope))
    OR (s.provider='latinobrid' AND EXISTS (SELECT 1 FROM account_latinobrid WHERE user_id=s.owner_id AND storage_scope=s.storage_scope)))`,
  )
    .bind(user.id, storageScope(env), grantId, grantId)
    .all()
    .catch(emptyIfMissing);
  const admins = adminUsernames(env);
  return results.filter((row) => admins.has(row.username));
}

export async function ownedGrants(env, user) {
  const { results } = await env.DB.prepare(
    'SELECT recipient_id,provider FROM account_addon_shares WHERE owner_id=? AND storage_scope=?',
  )
    .bind(user.id, storageScope(env))
    .all()
    .catch(emptyIfMissing);
  return results;
}

export async function setGrant(env, user, body) {
  const { id, provider, enabled } = body;
  if (
    !user.isAdmin ||
    typeof id !== 'string' ||
    id === user.id ||
    typeof enabled !== 'boolean' ||
    !usesTorBoxTransport(provider) ||
    Object.keys(body).some((k) => !['action', 'provider', 'id', 'enabled'].includes(k))
  )
    return false;
  const scope = storageScope(env);
  if (!enabled) {
    await env.DB.prepare(
      'DELETE FROM account_addon_shares WHERE owner_id=? AND recipient_id=? AND storage_scope=? AND provider=?',
    )
      .bind(user.id, id, scope, provider)
      .run();
    return true;
  }
  const table = provider === 'aiostreams' ? 'account_aiostreams' : 'account_latinobrid';
  const insert = () =>
    env.DB.prepare(
      `INSERT INTO account_addon_shares(grant_id,owner_id,recipient_id,storage_scope,provider)
    SELECT ?,user_id,?,?,? FROM ${table} WHERE user_id=? AND storage_scope=? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND active=1)
    ON CONFLICT(recipient_id,storage_scope,provider) DO NOTHING`,
    )
      .bind(crypto.randomUUID(), id, scope, provider, user.id, scope, id)
      .run();
  const result = await insert().catch(async (error) => {
    if (!missingShares(error)) throw error;
    await env.DB.prepare(createShares).run();
    return insert();
  });
  return !!result.meta.changes;
}
