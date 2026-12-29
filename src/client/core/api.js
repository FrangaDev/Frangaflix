// @ts-check
import { browserEnvironment } from './environment.js';
import {
  DISCOVERY_NETWORKS,
  discoveryPlatformUrl,
  discoveryPlatformData,
  readDiscoveryText,
  discoveryAnimeUrl,
  discoveryAnimeData,
} from '../../shared/discovery-catalog.js';

const API_TIMEOUT_MS = 18000;
const DISCOVERY_BROWSER_TIMEOUT_MS = 8000;

/**
 * @param {object} host Transporte y cancelación del navegador.
 * @returns {Function} Consulta JSON de catálogo con timeout y errores conservados.
 */
export function createApi(host = globalThis) {
  const environment = browserEnvironment(host);
  const API = '/api/frame';
  async function browserDiscovery(platform, serverError, anime = false) {
    try {
      const read = async (url) =>
        readDiscoveryText(
          await environment.fetch(url, {
            signal: environment.AbortSignal.timeout(DISCOVERY_BROWSER_TIMEOUT_MS),
            credentials: 'omit',
            mode: 'cors',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            headers: { Accept: 'application/json' },
          }),
        );
      if (anime) {
        const texts = await Promise.all(
          ['tv', 'movie'].map((type) => read(discoveryAnimeUrl(type))),
        );
        return discoveryAnimeData(...texts);
      }
      return discoveryPlatformData(await read(discoveryPlatformUrl(platform)), platform);
    } catch (error) {
      throw Object.assign(Error('No pudimos conectar con el catálogo de esta plataforma.'), {
        code: 'DISCOVERY_BROWSER_FAILED',
        status: serverError.status,
        serverCode: serverError.code,
        upstreamStatus: serverError.upstreamStatus || 0,
        browserCode: error.code || 'DISCOVERY_NETWORK',
        browserStatus: error.upstreamStatus || 0,
      });
    }
  }
  async function api(path) {
    const response = await environment.fetch(API + path, {
      signal: environment.AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!response.ok) {
      let payload = {};
      try {
        payload = (await response.json()) || {};
      } catch {
        // Conservar el código HTTP si Pages devuelve HTML en vez de JSON.
      }
      const error = Object.assign(Error('HTTP ' + response.status), {
        status: response.status,
        code: /^DISCOVERY_[A-Z_]+$/.test(payload.code || '')
          ? payload.code
          : 'HTTP_' + response.status,
        upstreamStatus: Number.isInteger(payload.upstreamStatus) ? payload.upstreamStatus : 0,
      });
      const platform = path.match(/^\/(?:api\/)?discovery\?platform=([a-z]+)$/)?.[1];
      // Solo metadatos públicos, tras una respuesta del servidor; nunca ante un rechazo de sesión.
      if (response.status === 502 && Object.hasOwn(DISCOVERY_NETWORKS, platform || ''))
        return browserDiscovery(platform, error);
      if (response.status === 502 && path === '/api/discovery?category=anime')
        return browserDiscovery('', error, true);
      throw error;
    }
    const data = await response.json();
    if (data.success === false) throw Error(data.error || 'Sin respuesta');
    return data;
  }
  const cache = new Map();
  return function cached(path) {
    if (
      !/^\/api\/(?:home|discovery(?:\?(?:platform|category|exclusive)=[a-z]+)?)$/.test(path) &&
      !/^\/catalog\?list=[a-z0-9_-]+$/i.test(path)
    )
      return api(path);
    const hit = cache.get(path);
    if (hit && hit.until > Date.now()) return hit.promise;
    const entry = { until: Date.now() + 180000, promise: api(path) };
    cache.set(path, entry);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    entry.promise.catch(() => {
      if (cache.get(path) === entry) cache.delete(path);
    });
    return entry.promise;
  };
}
