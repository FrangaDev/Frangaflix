import { aioStreamsMediaErrors } from '../../shared/personal-addons.js';
const key = (env) =>
  env.ADDONS_STORAGE_SCOPE === 'production' ? 'torbox_size_limit' : 'preview_torbox_size_limit';
export const MAX_FILE_BYTES = 15_000_000_000;
const cached = new WeakMap();

// Evitar una consulta adicional a D1 por cada bloque de video.
export async function limitConfig(env, fresh = false) {
  const db = env?.DB;
  const defaults = { torboxLimit: true, limitGB: 15 };
  if (!db) return defaults;
  const entry = cached.get(db);
  if (!fresh && entry?.until > Date.now()) return entry.config;
  try {
    const row = await db
      .prepare('SELECT setting_value FROM app_settings WHERE setting_key = ?')
      .bind(key(env))
      .first();
    const [flag, num] = String(row?.setting_value).split(':');
    const config = {
      torboxLimit: flag !== 'off',
      limitGB: /^[1-9]\d{0,2}$/.test(num) ? Number(num) : 15,
    };
    cached.set(db, { config, until: Date.now() + 30000 });
    return config;
  } catch (error) {
    if (fresh) throw error;
    return defaults;
  }
}

export async function saveLimit(env, enabled, user, limitGB) {
  const config = {
    torboxLimit: enabled,
    limitGB: limitGB ?? (await limitConfig(env, true)).limitGB,
  };
  await env.DB.prepare(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at, updated_by) VALUES (?, ?, ?, ?)
 ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
  )
    .bind(key(env), (enabled ? 'on' : 'off') + ':' + config.limitGB, Date.now(), user.username)
    .run();
  cached.set(env.DB, { config, until: Date.now() + 30000 });
  return config;
}

export async function limitBytes(env) {
  const config = await limitConfig(env);
  return config.torboxLimit ? config.limitGB * 1e9 : 0;
}
export function fileSizeError(total, max = MAX_FILE_BYTES) {
  const code = total > max ? 'TORBOX_SIZE_LIMIT' : 'TORBOX_SIZE_UNKNOWN';
  return { success: false, code, error: aioStreamsMediaErrors[code] };
}

export function verifySize(response, max = MAX_FILE_BYTES) {
  const raw =
    response.status === 206
      ? /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.headers.get('Content-Range') || '')
      : null;
  const length = response.headers.get('Content-Length') || '';
  const total = raw
    ? Number(raw[3])
    : response.status === 200 && /^\d+$/.test(length) && !response.headers.has('Content-Range')
      ? Number(length)
      : 0;
  if (
    !Number.isSafeInteger(total) ||
    total <= 0 ||
    total > max ||
    (raw && (Number(raw[1]) > Number(raw[2]) || Number(raw[2]) >= total))
  )
    return fileSizeError(total, max);
  return null;
}
