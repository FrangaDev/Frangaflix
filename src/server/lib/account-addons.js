// @ts-check
import { grantsFor, storageScope, missingShares } from './addon-shares.js';
import { isPersonalAddon } from '../../shared/personal-addons.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const encode = (bytes) => btoa(String.fromCharCode(...bytes));
const decode = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

export const addonsEnabled = (env) =>
  typeof env.ADDONS_ENCRYPTION_KEY === 'string' &&
  /^[a-f0-9]{64}$/i.test(env.ADDONS_ENCRYPTION_KEY);

const previewQueries = {
  list: `SELECT provider FROM account_addons WHERE user_id = ?
         UNION ALL SELECT 'lat_add' FROM account_lat_add WHERE user_id = ? AND storage_scope = 'preview'
         UNION ALL SELECT 'aiostreams' FROM account_aiostreams WHERE user_id = ? AND storage_scope = 'preview'
         UNION ALL SELECT 'latinobrid' FROM account_latinobrid WHERE user_id = ? AND storage_scope = 'preview'`,
  read: 'SELECT encrypted_config FROM account_addons WHERE user_id = ? AND provider = ?',
  remove: 'DELETE FROM account_addons WHERE user_id = ? AND provider = ?',
  save: `INSERT INTO account_addons (user_id, provider, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};

const productionQueries = {
  list: `SELECT provider FROM account_addons_production WHERE user_id = ?
         UNION ALL SELECT 'lat_add' FROM account_lat_add WHERE user_id = ? AND storage_scope = 'production'
         UNION ALL SELECT 'aiostreams' FROM account_aiostreams WHERE user_id = ? AND storage_scope = 'production'
         UNION ALL SELECT 'latinobrid' FROM account_latinobrid WHERE user_id = ? AND storage_scope = 'production'`,
  read: 'SELECT encrypted_config FROM account_addons_production WHERE user_id = ? AND provider = ?',
  remove: 'DELETE FROM account_addons_production WHERE user_id = ? AND provider = ?',
  save: `INSERT INTO account_addons_production (user_id, provider, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};

const latAddQueries = {
  read: 'SELECT encrypted_config FROM account_lat_add WHERE user_id = ? AND storage_scope = ?',
  remove: 'DELETE FROM account_lat_add WHERE user_id = ? AND storage_scope = ?',
  save: `INSERT INTO account_lat_add (user_id, storage_scope, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, storage_scope) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};
const aioStreamsQueries = {
  read: 'SELECT encrypted_config FROM account_aiostreams WHERE user_id = ? AND storage_scope = ?',
  remove: 'DELETE FROM account_aiostreams WHERE user_id = ? AND storage_scope = ?',
  save: `INSERT INTO account_aiostreams (user_id, storage_scope, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, storage_scope) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};

const latinoBridQueries = {
  read: 'SELECT encrypted_config FROM account_latinobrid WHERE user_id = ? AND storage_scope = ?',
  remove: 'DELETE FROM account_latinobrid WHERE user_id = ? AND storage_scope = ?',
  save: `INSERT INTO account_latinobrid (user_id, storage_scope, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, storage_scope) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};

function queries(env) {
  return env.ADDONS_STORAGE_SCOPE === 'production' ? productionQueries : previewQueries;
}

function addonStatement(env, operation, user, provider, ...values) {
  if (provider === 'lat_add' || provider === 'aiostreams' || provider === 'latinobrid') {
    const scope = env.ADDONS_STORAGE_SCOPE === 'production' ? 'production' : 'preview';
    const scoped =
      provider === 'lat_add'
        ? latAddQueries
        : provider === 'latinobrid'
          ? latinoBridQueries
          : aioStreamsQueries;
    return env.DB.prepare(scoped[operation]).bind(user.id, scope, ...values);
  }
  return env.DB.prepare(queries(env)[operation]).bind(user.id, provider, ...values);
}

function encryptionKey(env) {
  const value = Uint8Array.from(env.ADDONS_ENCRYPTION_KEY.match(/../g), (pair) =>
    parseInt(pair, 16),
  );
  return crypto.subtle.importKey('raw', value, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export function addonError(message, status, code = '') {
  return Object.assign(Error(message), { status, ...(code ? { code } : {}) });
}

export async function ownAddons(env, user) {
  if (!user || !addonsEnabled(env)) return [];
  const { results } = await env.DB.prepare(queries(env).list)
    .bind(user.id, user.id, user.id, user.id)
    .all();
  return results.map((row) => row.provider).filter(isPersonalAddon);
}

export async function addonStatus(env, user) {
  const own = await ownAddons(env, user);
  const shared = addonsEnabled(env)
    ? (await grantsFor(env, user)).map((row) => row.provider).filter((id) => !own.includes(id))
    : [];
  return { connected: [...own, ...shared], ...(shared.length ? { shared } : {}) };
}
export async function listAddons(env, user) {
  return (await addonStatus(env, user)).connected;
}
export async function playbackAddon(env, user, provider) {
  const own = await readAddon(env, user, provider);
  if (own) return { config: own };
  const grant = (await grantsFor(env, user)).find((row) => row.provider === provider);
  if (!grant) return null;
  const config = await readAddon(env, { id: grant.owner_id }, provider);
  return config ? { config, grantId: grant.grant_id } : null;
}

export async function saveAddon(env, user, provider, config) {
  if (config === null) {
    await env.DB.batch([
      addonStatement(env, 'remove', user, provider),
      env.DB.prepare(
        'DELETE FROM account_addon_shares WHERE owner_id=? AND provider=? AND storage_scope=?',
      ).bind(user.id, provider, storageScope(env)),
    ]).catch((error) => {
      if (!missingShares(error)) throw error;
      return addonStatement(env, 'remove', user, provider).run();
    });
    return;
  }
  const key = await encryptionKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(user.id + ':' + provider) },
    key,
    encoder.encode(JSON.stringify(config)),
  );
  await addonStatement(
    env,
    'save',
    user,
    provider,
    encode(iv) + '.' + encode(new Uint8Array(cipher)),
  ).run();
}

export async function readAddon(env, user, provider) {
  if (!addonsEnabled(env) || !user) return null;
  const row = await addonStatement(env, 'read', user, provider).first();
  if (!row) return null;
  try {
    const [iv, cipher] = row.encrypted_config.split('.');
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decode(iv), additionalData: encoder.encode(user.id + ':' + provider) },
      await encryptionKey(env),
      decode(cipher),
    );
    return JSON.parse(decoder.decode(clear));
  } catch {
    throw addonError(
      'No se pudo abrir el enlace guardado. Volvé a conectar el complemento.',
      503,
      'ADDON_RECONNECT',
    );
  }
}
