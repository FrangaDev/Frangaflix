// @ts-check

const FRAME_PROXY_KEY = 'frame_proxy';
// Cada segmento de video consulta este ajuste: la caché evita sumar una lectura de D1 por
// segmento. Un cambio tarda como máximo este tiempo en llegar a los demás isolates.
const SETTINGS_CACHE_MS = 30000;
const caches = new WeakMap();

/**
 * @typedef {{frameProxy: boolean, updatedAt: number, updatedBy: string}} AppSettings
 */

/** @type {AppSettings} */
const DEFAULTS = { frameProxy: true, updatedAt: 0, updatedBy: '' };

/**
 * Lee los ajustes globales, con caché por base de datos.
 * @param {any} env Bindings de Pages.
 * @param {{now?: number}} [options]
 * @returns {Promise<AppSettings>}
 */
export async function readSettings(env, { now = Date.now() } = {}) {
  if (!env?.DB) return { ...DEFAULTS };
  const cached = caches.get(env.DB);
  if (cached && cached.until > now) return { ...cached.value };
  let value = { ...DEFAULTS };
  try {
    const row = await env.DB.prepare(
      'SELECT setting_value AS value, updated_at AS updatedAt, updated_by AS updatedBy FROM app_settings WHERE setting_key = ?',
    )
      .bind(FRAME_PROXY_KEY)
      .first();
    if (row)
      value = {
        frameProxy: row.value !== 'off',
        updatedAt: Number(row.updatedAt) || 0,
        updatedBy: String(row.updatedBy || ''),
      };
  } catch (error) {
    // Sin la migración 0003 se conservan los valores por defecto para no cortar la reproducción.
    console.warn('[settings] no se pudieron leer los ajustes globales', error?.name || 'Error');
  }
  caches.set(env.DB, { value, until: now + SETTINGS_CACHE_MS });
  return { ...value };
}

/**
 * Guarda si el video puede usar el proxy de FrameXTV como respaldo.
 * @param {any} env Bindings de Pages.
 * @param {boolean} enabled Nuevo estado.
 * @param {{username: string}} user Administrador verificado.
 * @param {{now?: number}} [options]
 * @returns {Promise<AppSettings>}
 */
export async function saveFrameProxy(env, enabled, user, { now = Date.now() } = {}) {
  await env.DB.prepare(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at, updated_by) VALUES (?, ?, ?, ?)
    ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value,
      updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
  )
    .bind(FRAME_PROXY_KEY, enabled ? 'on' : 'off', now, user.username)
    .run();
  const value = { frameProxy: enabled, updatedAt: now, updatedBy: user.username };
  caches.set(env.DB, { value, until: now + SETTINGS_CACHE_MS });
  return { ...value };
}
