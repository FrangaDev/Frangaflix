import { MAX_FILE_BYTES } from './torbox-limit.js';
import { addonDetails, unknownQuality, sourceTier } from '../../shared/source-details.js';
// @ts-check
import {
  personalAddons,
  personalAddonErrors,
  usesTorBoxTransport,
  usesAddonRanges,
} from '../../shared/personal-addons.js';
import { addonError } from './account-addons.js';
import { extractionText, ExtractionResponseTooLarge } from './extracted-sources.js';
import { redirectMediaTarget } from './media-pass.js';
import {
  rejectedLatinoTarget,
  aioStreamsMediaTarget,
  allowsAioStreamsHost,
} from './aiostreams-media.js';

const MANIFEST_PATH = /\/manifest\.json\/?$/;
const AIOSTREAMS_STREAM_LIMIT = 4 * 1024 * 1024;
const MAX_PLAYBACK_SOURCES = 48;
const NUVE_UHD = /(?:^|[^a-z0-9])(?:4k|uhd|2160p|(?:3840|4096)\s*[x×]\s*\d{3,4})(?![a-z0-9])/i;

const addonRules = {
  nuve: {
    allowsHost: (host) => host === 'nuvehub.app' || host.endsWith('.nuvehub.app'),
    identity: /nuve\s*(?:\+|[. _-]*plus)/i,
  },
  addon_latam: {
    allowsHost: (host) =>
      [
        'addonlatam.duckdns.org',
        'addonlatampagina.duckdns.org',
        'ed57798eb793-latam-addon.baby-beamup.club',
      ].includes(host),
    identity: /addon[. _-]*latam|latam[. _-]*addon/i,
  },
  lat_add: {
    allowsHost: (host) => host === 'lat-add.lzid.me',
    identity: /\blat[. _-]*add\b/i,
  },
  latinobrid: {
    allowsHost: (host) => host === 'latinobrid.stremx.net',
    identity: /latino[. _-]*brid/i,
  },
  aiostreams: {
    allowsHost: allowsAioStreamsHost,
    identity: /aiostreams/i,
  },
};

function allowedEndpoint(provider, url, path, hosts) {
  return (
    addonRules[provider]?.allowsHost(url.hostname, hosts) &&
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.hash &&
    url.href.length <= 4096 &&
    (provider !== 'latinobrid' ||
      (!url.search && /^\/[\w=-]+\/(?:manifest\.json\/?|stream\/)/.test(url.pathname))) &&
    (provider !== 'aiostreams' || /^\/stremio\/[^/]+\/[^/]+\//.test(url.pathname)) &&
    url.pathname.endsWith(path)
  );
}

function manifestUrl(provider, value, hosts) {
  let url;
  try {
    if (typeof value !== 'string' || value.length > 3000) throw Error();
    url = new URL(value.trim().replace(/^stremio:\/\//i, 'https://'));
  } catch {
    throw addonError('Pegá un enlace de instalación válido para este complemento.', 400);
  }
  if (provider === 'aiostreams' && !allowsAioStreamsHost(url.hostname, hosts))
    throw diagnosis('AIOSTREAMS_INSTANCE', undefined, 422);
  const suffix = url.pathname.match(MANIFEST_PATH)?.[0];
  if (!suffix || !allowedEndpoint(provider, url, suffix, hosts))
    throw addonError('Pegá un enlace de instalación válido para este complemento.', 400);
  return url;
}

function diagnosis(code, message = personalAddonErrors[code], status = 502) {
  return addonError(message, status, code);
}

async function waitForRetry(signal) {
  signal.throwIfAborted();
  let timer;
  let cancel;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(resolve, 1000);
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

async function fetchAddon(provider, target, parent, limit, timeout = 10000, hosts) {
  parent.throwIfAborted();
  const deadline = AbortSignal.timeout(timeout);
  const signal = AbortSignal.any([parent, deadline]);
  const stream = target.pathname.match(/\/stream\/(?:movie|series)\/[\w:.]+\.json$/)?.[0];
  const aioStream = usesTorBoxTransport(provider) && Boolean(stream);
  let retryStream = (provider === 'lat_add' && Boolean(stream)) || aioStream;
  let url = new URL(target);
  try {
    for (let redirects = 0; redirects <= 3; redirects++) {
      const request = () =>
        fetch(url, { headers: { Accept: 'application/json' }, redirect: 'manual', signal });
      let response = await request();
      if (
        retryStream &&
        [502, 503, 504].includes(response.status) &&
        !response.headers.has('Retry-After')
      ) {
        retryStream = false;
        await response.body?.cancel();
        if (aioStream) await waitForRetry(signal);
        response = await request();
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('Location');
        await response.body?.cancel();
        let next;
        try {
          if (location) next = new URL(location, url);
        } catch {
          // Una respuesta inválida nunca se sigue.
        }
        const suffix = stream
          ? stream + (next?.pathname.endsWith('/') ? '/' : '')
          : next?.pathname.match(MANIFEST_PATH)?.[0];
        if (
          !next ||
          !suffix ||
          !allowedEndpoint(provider, next, suffix, hosts) ||
          redirects === 3 ||
          (usesTorBoxTransport(provider) && next.origin !== target.origin)
        )
          throw diagnosis(
            'ADDON_REDIRECT',
            'El enlace salió del proveedor o no pudo abrirse. Copiá de nuevo el enlace de instalación.',
            422,
          );
        url = next;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        const status = response.status;
        const error = [401, 403, 404, 410].includes(status)
          ? diagnosis('ADDON_LINK_REJECTED', undefined, 422)
          : diagnosis(status === 429 ? 'ADDON_RATE_LIMITED' : 'ADDON_UPSTREAM_HTTP');
        throw Object.assign(error, { upstreamStatus: status });
      }
      let data, body;
      try {
        body = await extractionText(response, limit);
        data = JSON.parse(body);
      } catch (error) {
        signal.throwIfAborted();
        if (aioStream) {
          let code = 'ADDON_NETWORK';
          if (error instanceof ExtractionResponseTooLarge) code = 'AIOSTREAMS_RESPONSE_TOO_LARGE';
          else if (body?.trimStart().startsWith('<')) code = 'AIOSTREAMS_RESPONSE_HTML';
          else if (error instanceof SyntaxError) code = 'AIOSTREAMS_RESPONSE_JSON';
          throw Object.assign(diagnosis(code), { upstreamStatus: response.status });
        }
        throw diagnosis(
          'ADDON_RESPONSE_FORMAT',
          stream
            ? 'El complemento no devolvió una lista de fuentes válida.'
            : 'El proveedor respondió con una página en lugar del manifiesto. Copiá el enlace de instalación desde tu cuenta.',
          stream ? 502 : 422,
        );
      }
      if (aioStream && !Array.isArray(data?.streams))
        throw Object.assign(diagnosis('AIOSTREAMS_RESPONSE_SCHEMA'), {
          upstreamStatus: response.status,
        });
      return { data, url, status: response.status };
    }
  } catch (error) {
    parent.throwIfAborted();
    if (error.status) throw error;
    if (deadline.aborted)
      throw diagnosis(
        'ADDON_TIMEOUT',
        'El servidor del complemento tardó demasiado. Reintentá en unos minutos.',
      );
    throw diagnosis(
      'ADDON_NETWORK',
      'Frangaflix no pudo conectarse con el servidor del complemento. Reintentá en unos minutos.',
    );
  }
}

export async function validateAddon(provider, value, signal, hosts) {
  const url = manifestUrl(provider, value, hosts);
  const { data: info, url: canonical } = await fetchAddon(
    provider,
    url,
    signal,
    96_000,
    10000,
    hosts,
  );
  const streams = Array.isArray(info?.resources)
    ? info.resources.find((resource) => resource === 'stream' || resource?.name === 'stream')
    : null;
  const identity = String(info?.name || '') + ' ' + String(info?.id || '');
  if (!streams || !addonRules[provider]?.identity.test(identity))
    throw addonError('Ese manifiesto no corresponde al complemento elegido.', 422);
  const prefixes = streams?.idPrefixes || info.idPrefixes;
  const imdb = !Array.isArray(prefixes) || !prefixes.length || prefixes.includes('tt');
  const tmdb = Array.isArray(prefixes) && prefixes.includes('tmdb:');
  if (!imdb && !tmdb) throw addonError('El complemento usa identificadores incompatibles.', 422);
  return {
    url: canonical.href,
    idType: imdb ? 'imdb' : 'tmdb',
    ...(canonical.href === url.href ? {} : { originalUrl: url.href }),
  };
}

function exposesSecret(value, secrets) {
  const decoded = decodeURIComponent(value);
  return secrets.some((part) => decoded.includes(part));
}

function mediaAddress(value) {
  try {
    const url = redirectMediaTarget(value);
    decodeURIComponent(url.href);
    return url.href;
  } catch {
    return '';
  }
}

export function addonResolution(raw, path) {
  let file = path.split('/').at(-1);
  try {
    file = decodeURIComponent(file);
  } catch {
    // Una ruta mal codificada no debe interrumpir las demás fuentes.
    file = '';
  }
  for (const value of [
    raw.streamData?.parsedFile?.resolution,
    raw.resolution,
    raw.quality,
    raw.name,
    raw.behaviorHints?.filename,
    raw.streamData?.filename,
    raw.title,
    raw.description,
    /\.(mkv|mp4|webm|m3u8)$/i.test(file) ? file : '',
  ]) {
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const label = String(value)
      .slice(0, 700)
      .replaceAll('_', ' ')
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:[kmgt]i?b|mbps|kbps)\b/gi, ' ')
      .trim();
    if (
      /^(?:4320|2160|1440|576|480|360|240)$/.test(label) ||
      /\b(?:8k|4k|uhd|qhd|2k|1080i|720i|(?:4320|2160|1440|576|480|360|240)[pi])\b/i.test(label)
    )
      return null;
    if (/\b(?:1920\s*[x×]\s*1080p?|fhd|full[ .-]?hd|1080p?)\b/i.test(label)) return '1080p';
    if (/\b(?:1280\s*[x×]\s*720p?|720p?)\b/i.test(label)) return '720p';
    if (/\b\d{3,5}\s*[x×]\s*\d{3,5}\b/i.test(label)) return null;
  }
  return unknownQuality;
}

const personalMediaHeaders = {
  accept: 'Accept',
  'accept-language': 'Accept-Language',
  'user-agent': 'User-Agent',
};

function streamHeaders(raw, secrets, usePrivateMedia) {
  const request = raw?.behaviorHints?.proxyHeaders?.request;
  if (request == null) return {};
  if (typeof request !== 'object' || Array.isArray(request)) return null;
  const headers = {};
  for (const [key, value] of Object.entries(request)) {
    const name = key.toLowerCase();
    if (name === 'referer' || name === 'origin') {
      if (
        typeof value !== 'string' ||
        !mediaAddress(value) ||
        (!usePrivateMedia && exposesSecret(value, secrets))
      )
        return null;
      const url = new URL(value);
      headers[name] = name === 'origin' ? url.origin : url.href;
    } else if (
      usePrivateMedia &&
      Object.hasOwn(personalMediaHeaders, name) &&
      typeof value === 'string' &&
      /^[\x20-\x7e]{1,512}$/.test(value)
    ) {
      headers[personalMediaHeaders[name]] = value;
    } else return null;
  }
  return headers;
}

export async function lookupAddon(
  provider,
  config,
  params,
  signal,
  hosts,
  restrictSize = MAX_FILE_BYTES,
) {
  const manifest = manifestUrl(provider, config.url, hosts);
  const accepted = config.originalUrl
    ? [manifest, manifestUrl(provider, config.originalUrl, hosts)]
    : [manifest];
  const secrets = accepted
    .flatMap((url) => [
      ...url.pathname
        .split('/')
        .slice(0, url.pathname.endsWith('/') ? -2 : -1)
        .map(decodeURIComponent),
      ...url.searchParams.values(),
    ])
    .filter((part) => part.length >= 8);
  const imdb = params.get('imdb') || '',
    tv = params.get('type') === 'tv';
  const season = params.get('season') || '1',
    episode = params.get('episode') || '1';
  if (tv && ![season, episode].every((value) => /^[1-9]\d{0,3}$/.test(value)))
    throw diagnosis('ADDON_INVALID_EPISODE', undefined, 400);
  if (config.idType === 'imdb' && !/^tt\d{1,12}$/.test(imdb))
    throw Object.assign(
      addonError('No se pudo identificar el título en IMDb para el complemento.', 422),
      { code: 'ADDON_NEEDS_IMDB' },
    );
  const id = config.idType === 'tmdb' ? 'tmdb:' + params.get('id') : imdb;
  const videoId = tv ? [id, season, episode].join(':') : id;
  const query = new URL(manifest);
  query.pathname = manifest.pathname.replace(
    MANIFEST_PATH,
    '/stream/' + (tv ? 'series' : 'movie') + '/' + videoId + '.json',
  );
  const aioOrigin = usesTorBoxTransport(provider) ? manifest.origin : '';
  const { data, status } = await fetchAddon(
    provider,
    query,
    signal,
    aioOrigin ? AIOSTREAMS_STREAM_LIMIT : 512_000,
    aioOrigin ? 40000 : 14000,
    hosts,
  );
  const nuve = provider === 'nuve';
  const latAdd = provider === 'lat_add';
  const usePrivateMedia = usesAddonRanges(provider);
  if (latAdd && !Array.isArray(data?.streams))
    throw diagnosis('ADDON_RESPONSE_FORMAT', personalAddonErrors.ADDON_RESPONSE_FORMAT);
  const sources = [],
    seen = new Set();
  let excludedUhd = false;
  let sizeFailure = '';
  const entries = Array.isArray(data?.streams) ? data.streams : [];
  const stats = aioOrigin
    ? {
        total: entries.length,
        revisadas: 0,
        avisos: 0,
        p2p: 0,
        externas: 0,
        sinEnlace: 0,
        destino: 0,
        formato: 0,
        encabezados: 0,
        calidad: 0,
        disponibles1080: 0,
        disponibles720: 0,
        sinResolucion: 0,
        tamano: 0,
        duplicadas: 0,
        limiteLista: 0,
      }
    : null;
  for (const raw of stats ? entries : entries.slice(0, MAX_PLAYBACK_SOURCES)) {
    if (stats) {
      stats.revisadas++;
      if (['error', 'statistic', 'info'].includes(raw?.streamData?.type)) {
        stats.avisos++;
        continue;
      }
      if (
        raw?.streamData?.type === 'p2p' ||
        /^\s*\[P2P\]/i.test(raw?.name || '') ||
        /^magnet:/i.test(raw?.url || '')
      ) {
        stats.p2p++;
        continue;
      }
      if (raw?.externalUrl) {
        stats.externas++;
        continue;
      }
      if (!raw?.url) {
        if (raw?.infoHash) stats.p2p++;
        else stats.sinEnlace++;
        continue;
      }
    }
    const url = mediaAddress(raw?.url);
    if (!url) {
      if (stats) stats.formato++;
      continue;
    }
    if (seen.has(url)) {
      if (stats) stats.duplicadas++;
      continue;
    }
    const path = new URL(url).pathname;
    const resolution = stats ? addonResolution(raw, path) : null;
    if (stats) {
      if (!resolution) {
        stats.calidad++;
        continue;
      }
      try {
        aioStreamsMediaTarget(url, aioOrigin);
      } catch {
        stats.destino++;
        if (provider === 'latinobrid') {
          const key = rejectedLatinoTarget(url);
          stats[key] = (stats[key] || 0) + 1;
        }
        continue;
      }
    }
    const presentation = [raw.name, raw.title, raw.description, raw.behaviorHints?.filename]
      .filter((value) => typeof value === 'string')
      .join(' ')
      .slice(0, 700);
    if (/\.(?:avi|torrent|html?)$/i.test(path) || (!nuve && raw.externalUrl)) {
      if (stats) stats.formato++;
      continue;
    }
    const urlHasSecret = exposesSecret(url, secrets);
    if (!usePrivateMedia && urlHasSecret) continue;
    const headers = streamHeaders(raw, secrets, usePrivateMedia);
    if (!headers) {
      if (stats) stats.encabezados++;
      continue;
    }
    if (nuve) {
      const declared = [raw.quality, raw.resolution]
        .filter((value) => typeof value === 'string' || typeof value === 'number')
        .map(String);
      const filename = /\.(?:mkv|mp4|m3u8|webm)$/i.test(path)
        ? decodeURIComponent(path.split('/').at(-1))
        : '';
      if (
        NUVE_UHD.test(presentation + ' ' + filename) ||
        declared.some((value) => value.trim() === '2160' || NUVE_UHD.test(value))
      ) {
        excludedUhd = true;
        continue;
      }
    }
    const webm =
      /\.webm$/i.test(path) ||
      raw.type === 'webm' ||
      /video\/webm/i.test(raw.mimeType || '') ||
      Boolean(aioOrigin && /\.webm$/i.test(raw.behaviorHints?.filename || ''));
    const mkv =
      /\.mkv$/i.test(path) ||
      (usePrivateMedia &&
        (webm ||
          raw.type === 'mkv' ||
          /\.mkv\b|\bmatroska\b/i.test(presentation + ' ' + (raw.mimeType || ''))));
    if (mkv && !usePrivateMedia) continue;
    const hls =
      /\.m3u8(?:\b|$)|\bhls\b/i.test(path + ' ' + presentation) ||
      (usePrivateMedia && (raw.type === 'hls' || /mpegurl/i.test(raw.mimeType || '')));
    const type = hls ? 'hls' : mkv ? 'mkv' : 'mp4';
    const quality = stats
      ? resolution
      : presentation.match(/\b(?:2160|1440|1080|720|480|360)p\b|\b(?:4K|UHD|2K|QHD)\b/i)?.[0] ||
        'Auto';
    const language = /\b(?:latino|latam|español|castellano)\b/i.test(presentation)
      ? 'es'
      : /\b(?:english|ingl[eé]s)\b/i.test(presentation)
        ? 'en'
        : '';
    const details = aioOrigin ? addonDetails(raw, presentation) : null;
    if (details && restrictSize && (hls || details.bytes > restrictSize)) {
      stats.tamano++;
      sizeFailure =
        details.bytes > restrictSize ? 'TORBOX_SIZE_LIMIT' : sizeFailure || 'TORBOX_SIZE_UNKNOWN';
      continue;
    }
    seen.add(url);
    sources.push({
      url,
      type,
      ...(type === 'mkv' ? { mime: webm ? 'video/webm' : 'video/x-matroska' } : {}),
      quality,
      language,
      ...(details ? { details } : {}),
      headers,
      ...(usePrivateMedia && (aioOrigin || urlHasSecret || Object.keys(headers).length)
        ? { privateMedia: true }
        : {}),
      provider,
      server: personalAddons[provider].name,
    });
    if (!stats && sources.length >= MAX_PLAYBACK_SOURCES) break;
  }
  if (stats) {
    sources.sort((a, b) => sourceTier(a.quality, a.details) - sourceTier(b.quality, b.details));
    stats.limiteLista = Math.max(0, sources.length - MAX_PLAYBACK_SOURCES);
    sources.length -= stats.limiteLista;
    for (const { quality } of sources)
      stats[
        quality === '1080p'
          ? 'disponibles1080'
          : quality === '720p'
            ? 'disponibles720'
            : 'sinResolucion'
      ]++;
  }
  if (nuve && !sources.length && excludedUhd)
    throw diagnosis('ADDON_UHD_ONLY', personalAddonErrors.ADDON_UHD_ONLY, 422);
  if (nuve && !sources.length)
    throw diagnosis(
      'ADDON_NO_STREAMS',
      data?.streams?.length
        ? 'Nuve+ no devolvió una fuente de video HTTPS admitida.'
        : 'Nuve+ no devolvió fuentes para este título.',
      422,
    );
  if (latAdd && !sources.length) {
    const code = data.streams.length ? 'LAT_ADD_UNSUPPORTED_STREAMS' : 'LAT_ADD_NO_STREAMS';
    throw diagnosis(code, personalAddonErrors[code], 422);
  }

  if (stats && !sources.length) {
    let code = 'AIOSTREAMS_UNSUPPORTED_STREAMS';
    if (sizeFailure) code = sizeFailure;
    else if (!stats.total) code = 'AIOSTREAMS_NO_STREAMS';
    else if (stats.avisos === stats.total) code = 'AIOSTREAMS_NOTICES';
    else if (stats.avisos + stats.p2p === stats.total) code = 'AIOSTREAMS_P2P_ONLY';
    else if (stats.calidad && !stats.destino && !stats.formato && !stats.encabezados)
      code = 'AIOSTREAMS_NO_HD';
    throw Object.assign(diagnosis(code, undefined, 422), {
      upstreamStatus: status,
      aioStreams: stats,
    });
  }
  return {
    success: sources.length > 0,
    provider,
    sources,
    ...(aioOrigin ? { aioOrigin, aioStreams: stats } : {}),
  };
}
