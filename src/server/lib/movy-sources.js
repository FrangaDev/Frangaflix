// @ts-check
import { resolveMovySources as resolveDirect } from '../../shared/movy-sources.js';
import { resolveMovyBrowser } from './movy-browser.js';
import { extractionText } from './extracted-sources.js';
export { MovySourceError } from '../../shared/movy-sources.js';

const BROWSER_CACHE_MS = 180000;
const DIRECT_BEFORE_BROWSER_MS = 8000;

/** Guarda sólo fuentes del proveedor; la firma de sesión se agrega después en frameRoute. */
export async function resolveMovySources(params, signal, env = {}, origin = '') {
  if (
    env.MOVY_BROWSER_ENABLED !== 'true' ||
    params.get('type') !== 'movie' ||
    (!env.MOVY_PREVIEW &&
      (!/^[a-f0-9]{32}$/.test(env.MOVY_BROWSER_ACCOUNT || '') || !env.MOVY_BROWSER_TOKEN))
  )
    return resolveDirect(params, signal);
  signal.throwIfAborted();
  const id = params.get('id') || '';
  let cache = null;
  try {
    cache = await globalThis.caches?.open('frangaflix-movy-sources-v1');
  } catch {
    // Una caché no disponible no impide recuperar fuentes.
  }
  const key =
    cache && /^\d{1,12}$/.test(id) && /^https:\/\//.test(origin)
      ? new Request(new URL('/api/frame/__movy-cache/movie/' + id, origin))
      : null;
  if (key) {
    try {
      const stored = await cache.match(key);
      if (stored) {
        const entry = JSON.parse(await extractionText(stored, 2_000_000));
        signal.throwIfAborted();
        if (
          entry.expiresAt > Date.now() &&
          entry.data?.success === true &&
          entry.data.provider === 'movy' &&
          Array.isArray(entry.data.sources) &&
          entry.data.sources.length
        )
          return { ...entry.data, movyVia: 'cache' };
      }
    } catch {
      // La caché es opcional: si falla o está dañada se consulta al proveedor.
      signal.throwIfAborted();
    }
  }
  let data;
  let movyVia = 'directa';
  try {
    data = await resolveDirect(params, signal, globalThis, undefined, DIRECT_BEFORE_BROWSER_MS);
  } catch (directError) {
    // La extracción directa puede estar limitada en Pages. Browser Run tiene su propio plazo.
    signal.throwIfAborted();
    try {
      movyVia = 'browser_run';
      data = await resolveMovyBrowser(params, signal, env);
    } catch (browserError) {
      signal.throwIfAborted();
      if (directError instanceof Error && browserError instanceof Error)
        browserError.directFailure = {
          code: directError.code,
          upstreamStatus: directError.upstreamStatus,
        };
      throw browserError;
    }
  }
  signal.throwIfAborted();
  if (key) {
    try {
      await cache.put(
        key,
        Response.json(
          { expiresAt: Date.now() + BROWSER_CACHE_MS, data },
          { headers: { 'Cache-Control': 'max-age=' + BROWSER_CACHE_MS / 1000 } },
        ),
      );
    } catch {
      // Una escritura de caché fallida no elimina las fuentes recién obtenidas.
    }
  }
  signal.throwIfAborted();
  return { ...data, movyVia };
}
