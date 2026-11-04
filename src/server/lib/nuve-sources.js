// @ts-check
import { extractionText } from './extracted-sources.js';
import { mediaTarget } from './media-pass.js';
import { NUVE_ERRORS } from '../../shared/nuve-status.js';

const REQUEST_TIMEOUT_MS = 20000;
const MANIFEST_LIMIT = 256000;
const STREAM_LIMIT = 2000000;
const MAX_SOURCES = 100;

function publicTarget(value) {
  const target = mediaTarget(value);
  if (
    target.port ||
    /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)\.?$/i.test(target.hostname)
  )
    throw Error('Destino no público');
  return target;
}

export class NuveSourceError extends Error {
  constructor(code, status = 502) {
    super(NUVE_ERRORS[code]);
    this.code = code;
    this.status = status;
  }
}

/**
 * El único origen del addon procede de la configuración privada del servidor.
 * @param {{NUVE_MANIFEST_URL?: string}} env Bindings de Pages.
 * @returns {URL | null} Manifest privado; null cuando falta configurar.
 */
export function nuveManifestUrl(env = {}) {
  if (!env.NUVE_MANIFEST_URL) return null;
  try {
    const value = env.NUVE_MANIFEST_URL.trim().replace(/^stremio:\/\//i, 'https://');
    const target = publicTarget(value);
    if (target.hash || !target.pathname.endsWith('/manifest.json'))
      throw Error('Configuración inválida');
    return target;
  } catch {
    throw new NuveSourceError('NUVE_INVALID_CONFIG', 503);
  }
}

/**
 * Publica sólo disponibilidad local; nunca el manifest ni su credencial.
 * @param {object} env Bindings de Pages.
 * @returns {object[]} Proveedor propio si la configuración es válida.
 */
export function nuveProviders(env = {}) {
  try {
    return nuveManifestUrl(env)
      ? [{ id: 'nuve', name: 'Nuve+', category: 'movie_tv', status: 'available' }]
      : [];
  } catch {
    // Una configuración inválida no interrumpe el catálogo de otros proveedores.
    return [];
  }
}

async function readJson(target, signal, maximum, code) {
  try {
    signal.throwIfAborted();
    const response = await fetch(target, {
      signal,
      redirect: 'manual',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new NuveSourceError(code);
    }
    const data = JSON.parse(await extractionText(response, maximum));
    signal.throwIfAborted();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new NuveSourceError(code);
    return data;
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw new NuveSourceError(code);
  }
}

function streamIdentity(manifest, params, type) {
  if (!Array.isArray(manifest.resources) || !Array.isArray(manifest.types))
    throw new NuveSourceError('NUVE_MANIFEST_FAILED');
  const resource = (Array.isArray(manifest.resources) ? manifest.resources : []).find(
    (item) =>
      (item === 'stream' || item?.name === 'stream') &&
      (Array.isArray(item?.types) ? item.types : manifest.types)?.includes(type),
  );
  if (!resource) throw new NuveSourceError('NUVE_UNSUPPORTED_TYPE', 422);
  // La notación completa del SDK no hereda idPrefixes del manifest.
  const prefixes = typeof resource === 'string' ? manifest.idPrefixes : resource.idPrefixes;
  if (prefixes !== undefined && !Array.isArray(prefixes))
    throw new NuveSourceError('NUVE_MANIFEST_FAILED');
  const supported = (id) =>
    !prefixes?.length || prefixes.some((p) => typeof p === 'string' && id.startsWith(p));
  const imdb = params.get('imdb') || '';
  if (imdb && supported(imdb)) return imdb;
  const tmdb = 'tmdb:' + params.get('id');
  // Usar TMDB sólo si el addon lo anuncia; no adivinar un protocolo no publicado.
  if (prefixes?.length && supported(tmdb)) return tmdb;
  if (supported('tt0000000')) throw new NuveSourceError('NUVE_ID_REQUIRED', 422);
  throw new NuveSourceError('NUVE_UNSUPPORTED_ID', 422);
}

function label(value) {
  return typeof value === 'string' && !/https?:\/\/|stremio:\/\/|token[=:]/i.test(value)
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .slice(0, 200)
        .trim()
    : '';
}

function streamSource(stream) {
  if (!stream || typeof stream !== 'object') return null;
  let target;
  try {
    target = publicTarget(stream.url);
  } catch {
    return null;
  }
  const requested = stream.behaviorHints?.proxyHeaders?.request;
  const headers = {};
  if (requested != null) {
    if (typeof requested !== 'object' || Array.isArray(requested)) return null;
    for (const [key, value] of Object.entries(requested)) {
      const name = key.toLowerCase();
      if (!['referer', 'origin'].includes(name)) return null;
      try {
        const header = mediaTarget(value);
        headers[name === 'referer' ? 'Referer' : 'Origin'] =
          name === 'origin' ? header.origin : header.href;
      } catch {
        return null;
      }
    }
  }
  const name = label(stream.name),
    description = label(stream.description || stream.title),
    filename = label(stream.behaviorHints?.filename),
    text = [name, description, filename].filter(Boolean).join(' '),
    height = text.match(/\b(2160|1440|1080|720|480|360)p?\b/i)?.[1],
    quality = height ? height + 'p' : text.match(/\b(4k|uhd|2k|qhd)\b/i)?.[0] || '';
  return {
    provider: 'nuve',
    url: target.href,
    type:
      /\.m3u8(?:$|\?)/i.test(target.href) ||
      /\bhls\b/i.test(name) ||
      stream.type === 'hls' ||
      /mpegurl/i.test(stream.mimeType || '')
        ? 'hls'
        : 'mp4',
    server: 'Nuve+' + (name ? ' · ' + name : ''),
    name: description || name || 'Nuve+',
    quality,
    language: label(stream.language || stream.lang),
    ...(Object.keys(headers).length ? { headers } : {}),
  };
}

/**
 * Consulta el protocolo Stremio sin aceptar destinos del navegador ni descargar videos.
 * @param {URLSearchParams} params ID TMDB, IMDb opcional y episodio concreto.
 * @param {AbortSignal} parent Señal de cancelación.
 * @param {object} env Bindings privados de Pages.
 * @returns {Promise<object>} Fuentes HTTPS normalizadas para el reproductor propio.
 */
export async function resolveNuveSources(params, parent, env = {}) {
  const id = params.get('id') || '',
    type = params.get('type'),
    imdb = params.get('imdb') || '',
    season = params.get('season') || '',
    episode = params.get('episode') || '';
  if (
    !/^\d{1,12}$/.test(id) ||
    !['movie', 'tv'].includes(type) ||
    (imdb && !/^tt\d{1,12}$/.test(imdb)) ||
    (type === 'tv' && ![season, episode].every((n) => /^[1-9]\d{0,3}$/.test(n)))
  )
    throw Object.assign(Error('Título o episodio no válido'), { status: 400 });
  const manifestUrl = nuveManifestUrl(env);
  if (!manifestUrl) throw new NuveSourceError('NUVE_NOT_CONFIGURED', 503);
  const signal = AbortSignal.any([parent, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    manifest = await readJson(manifestUrl, signal, MANIFEST_LIMIT, 'NUVE_MANIFEST_FAILED'),
    addonType = type === 'tv' ? 'series' : 'movie';
  let identity = streamIdentity(manifest, params, addonType);
  if (type === 'tv') identity += ':' + season + ':' + episode;
  const streamUrl = new URL(manifestUrl);
  streamUrl.pathname =
    streamUrl.pathname.slice(0, -'manifest.json'.length) +
    'stream/' +
    addonType +
    '/' +
    encodeURIComponent(identity) +
    '.json';
  const data = await readJson(streamUrl, signal, STREAM_LIMIT, 'NUVE_STREAM_FAILED');
  if (!Array.isArray(data.streams)) throw new NuveSourceError('NUVE_STREAM_FAILED');
  const seen = new Set();
  const sources = data.streams
    .slice(0, MAX_SOURCES)
    .map(streamSource)
    .filter((source) => source && !seen.has(source.url) && seen.add(source.url));
  if (!sources.length)
    throw new NuveSourceError(
      data.streams.length ? 'NUVE_UNSUPPORTED_STREAMS' : 'NUVE_NO_SOURCES',
      422,
    );
  return { success: true, provider: 'nuve', sources, subtitles: [] };
}
