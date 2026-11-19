// @ts-check
import { personalAddons } from '../../shared/personal-addons.js';
import { addonError } from './account-addons.js';
import { extractionText } from './extracted-sources.js';
import { mediaTarget } from './media-pass.js';

function manifestUrl(provider, value) {
  try {
    if (typeof value !== 'string' || value.length > 3000) throw Error();
    const url = new URL(value.trim().replace(/^stremio:\/\//i, 'https://'));
    const host = url.hostname;
    const allowed =
      provider === 'nuve'
        ? host === 'nuvehub.app' || host.endsWith('.nuvehub.app')
        : [
            'addonlatam.duckdns.org',
            'addonlatampagina.duckdns.org',
            'ed57798eb793-latam-addon.baby-beamup.club',
          ].includes(host);
    if (
      !allowed ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      !url.pathname.endsWith('/manifest.json')
    )
      throw Error();
    return url;
  } catch {
    throw addonError('Pegá un enlace de instalación válido para este complemento.', 400);
  }
}

async function fetchAddon(url, parent, limit, timeout = 10000) {
  parent.throwIfAborted();
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.any([parent, AbortSignal.timeout(timeout)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403, 404, 410].includes(response.status))
        throw addonError('El complemento rechazó el enlace. Revisalo o generá uno nuevo.', 422);
      throw addonError('El complemento no respondió. Reintentá en unos minutos.', 502);
    }
    return JSON.parse(await extractionText(response, limit));
  } catch (error) {
    parent.throwIfAborted();
    if (error.status) throw error;
    throw addonError('No se pudo consultar el complemento.', 502);
  }
}

export async function validateAddon(provider, value, signal) {
  const url = manifestUrl(provider, value);
  const info = await fetchAddon(url, signal, 96_000);
  const streams = Array.isArray(info?.resources)
    ? info.resources.find((resource) => resource === 'stream' || resource?.name === 'stream')
    : null;
  const identity = String(info?.name || '') + ' ' + String(info?.id || '');
  const matches =
    provider === 'nuve'
      ? /nuve\s*(?:\+|[. _-]*plus)/i.test(identity)
      : /addon[. _-]*latam|latam[. _-]*addon/i.test(identity);
  if (!streams || !matches)
    throw addonError('Ese manifiesto no corresponde al complemento elegido.', 422);
  const prefixes = streams?.idPrefixes || info.idPrefixes;
  const imdb = !Array.isArray(prefixes) || !prefixes.length || prefixes.includes('tt');
  const tmdb = Array.isArray(prefixes) && prefixes.includes('tmdb:');
  if (!imdb && !tmdb) throw addonError('El complemento usa identificadores incompatibles.', 422);
  return { url: url.href, idType: imdb ? 'imdb' : 'tmdb' };
}

function publicMedia(value, manifest) {
  try {
    const url = mediaTarget(value);
    if (url.port || url.hash || /\.(?:local|internal|localhost)$/.test(url.hostname)) return '';
    const secretParts = [
      ...manifest.pathname.split('/').slice(0, -1).map(decodeURIComponent),
      ...manifest.searchParams.values(),
    ].filter((part) => part.length >= 8);
    const address = decodeURIComponent(url.href);
    return secretParts.some((part) => address.includes(part)) ? '' : url.href;
  } catch {
    return '';
  }
}

function streamHeaders(raw, manifest) {
  const request = raw?.behaviorHints?.proxyHeaders?.request;
  if (!request || typeof request !== 'object') return {};
  const headers = {};
  for (const [key, value] of Object.entries(request)) {
    const name = key.toLowerCase();
    if (name !== 'referer' && name !== 'origin') return null;
    if (typeof value !== 'string' || !publicMedia(value, manifest)) return null;
    const url = new URL(value);
    headers[name] = name === 'origin' ? url.origin : url.href;
  }
  return headers;
}

export async function lookupAddon(provider, config, params, signal) {
  const manifest = manifestUrl(provider, config.url);
  const imdb = params.get('imdb') || '',
    tv = params.get('type') === 'tv';
  const season = params.get('season') || '1',
    episode = params.get('episode') || '1';
  if (tv && ![season, episode].every((value) => /^[1-9]\d{0,3}$/.test(value)))
    throw addonError('Episodio no válido.', 400);
  if (config.idType === 'imdb' && !/^tt\d{1,12}$/.test(imdb))
    throw Object.assign(
      addonError('No se pudo identificar el título en IMDb para el complemento.', 422),
      { code: 'ADDON_NEEDS_IMDB' },
    );
  const id = config.idType === 'tmdb' ? 'tmdb:' + params.get('id') : imdb;
  const videoId = tv ? [id, season, episode].join(':') : id;
  const query = new URL(manifest);
  query.pathname = manifest.pathname.replace(
    /manifest\.json$/,
    'stream/' + (tv ? 'series' : 'movie') + '/' + videoId + '.json',
  );
  const data = await fetchAddon(query, signal, 512_000, 14000);
  const sources = [],
    seen = new Set();
  for (const raw of (Array.isArray(data?.streams) ? data.streams : []).slice(0, 48)) {
    const url = publicMedia(raw?.url, manifest);
    if (!url || seen.has(url)) continue;
    const headers = streamHeaders(raw, manifest);
    if (!headers) continue;
    const presentation = [raw.name, raw.title, raw.description, raw.behaviorHints?.filename]
      .filter((value) => typeof value === 'string')
      .join(' ')
      .slice(0, 700);
    const path = new URL(url).pathname;
    if (/\.(?:mkv|avi|torrent|html?)$/i.test(path) || raw.externalUrl) continue;
    const type = /\.m3u8(?:\b|$)|\bhls\b/i.test(path + ' ' + presentation) ? 'hls' : 'mp4';
    const quality =
      presentation.match(/\b(?:2160|1440|1080|720|480|360)p\b|\b(?:4K|UHD|2K|QHD)\b/i)?.[0] ||
      'Auto';
    const language = /\b(?:latino|latam|español|castellano)\b/i.test(presentation)
      ? 'es'
      : /\b(?:english|ingl[eé]s)\b/i.test(presentation)
        ? 'en'
        : '';
    seen.add(url);
    sources.push({
      url,
      type,
      quality,
      language,
      headers,
      provider,
      server: personalAddons[provider].name,
    });
  }
  return { success: sources.length > 0, provider, sources };
}
