import { aioStreamsMediaErrors } from '../../shared/personal-addons.js';
const key = 'torbox_size_limit';
export const MAX_FILE_BYTES = 15_000_000_000;
const cached = new WeakMap();

// Evitar una consulta adicional a D1 por cada bloque de video.
export async function limitEnabled(env, fresh = false) {
  const db = env?.DB;
  if (!db) return true;
  const entry = cached.get(db);
  if (!fresh && entry?.until > Date.now()) return entry.enabled;
  try {
    const row = await db
      .prepare('SELECT setting_value FROM app_settings WHERE setting_key = ?')
      .bind(key)
      .first();
    const enabled = row?.setting_value !== 'off';
    cached.set(db, { enabled, until: Date.now() + 30000 });
    return enabled;
  } catch (error) {
    if (fresh) throw error;
    return true;
  }
}

export async function saveLimit(env, enabled, user) {
  await env.DB.prepare(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at, updated_by) VALUES (?, ?, ?, ?)
 ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
  )
    .bind(key, enabled ? 'on' : 'off', Date.now(), user.username)
    .run();
  cached.set(env.DB, { enabled, until: Date.now() + 30000 });
}

export function fileSizeError(total) {
  const code = total > MAX_FILE_BYTES ? 'TORBOX_SIZE_LIMIT' : 'TORBOX_SIZE_UNKNOWN';
  return { success: false, code, error: aioStreamsMediaErrors[code] };
}

export function verifySize(response) {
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
    total > MAX_FILE_BYTES ||
    (raw && (Number(raw[1]) > Number(raw[2]) || Number(raw[2]) >= total))
  )
    return fileSizeError(total);
  return null;
}
