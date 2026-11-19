// @ts-check
import { isPersonalAddon } from '../../shared/personal-addons.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const encode = (bytes) => btoa(String.fromCharCode(...bytes));
const decode = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

export const addonsEnabled = (env) =>
  typeof env.ADDONS_ENCRYPTION_KEY === 'string' &&
  /^[a-f0-9]{64}$/i.test(env.ADDONS_ENCRYPTION_KEY);

const previewQueries = {
  list: 'SELECT provider FROM account_addons WHERE user_id = ?',
  read: 'SELECT encrypted_config FROM account_addons WHERE user_id = ? AND provider = ?',
  remove: 'DELETE FROM account_addons WHERE user_id = ? AND provider = ?',
  save: `INSERT INTO account_addons (user_id, provider, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};

const productionQueries = {
  list: 'SELECT provider FROM account_addons_production WHERE user_id = ?',
  read: 'SELECT encrypted_config FROM account_addons_production WHERE user_id = ? AND provider = ?',
  remove: 'DELETE FROM account_addons_production WHERE user_id = ? AND provider = ?',
  save: `INSERT INTO account_addons_production (user_id, provider, encrypted_config) VALUES (?, ?, ?)
         ON CONFLICT(user_id, provider) DO UPDATE SET encrypted_config = excluded.encrypted_config`,
};

function queries(env) {
  return env.ADDONS_STORAGE_SCOPE === 'production' ? productionQueries : previewQueries;
}

function encryptionKey(env) {
  const value = Uint8Array.from(env.ADDONS_ENCRYPTION_KEY.match(/../g), (pair) =>
    parseInt(pair, 16),
  );
  return crypto.subtle.importKey('raw', value, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export function addonError(message, status) {
  return Object.assign(Error(message), { status });
}

export async function listAddons(env, user) {
  if (!user || !addonsEnabled(env)) return [];
  const { results } = await env.DB.prepare(queries(env).list).bind(user.id).all();
  return results.map((row) => row.provider).filter(isPersonalAddon);
}

export async function saveAddon(env, user, provider, config) {
  if (config === null) {
    await env.DB.prepare(queries(env).remove).bind(user.id, provider).run();
    return;
  }
  const key = await encryptionKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(user.id + ':' + provider) },
    key,
    encoder.encode(JSON.stringify(config)),
  );
  await env.DB.prepare(queries(env).save)
    .bind(user.id, provider, encode(iv) + '.' + encode(new Uint8Array(cipher)))
    .run();
}

export async function readAddon(env, user, provider) {
  if (!addonsEnabled(env) || !user) return null;
  const row = await env.DB.prepare(queries(env).read).bind(user.id, provider).first();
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
    throw addonError('No se pudo abrir el enlace guardado. Volvé a conectar el complemento.', 503);
  }
}
