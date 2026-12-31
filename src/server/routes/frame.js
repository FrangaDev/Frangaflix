import { collectionRoute } from '../lib/collection-updates.js';
import { verifyBrowserToken } from '../lib/movy-browser.js';
import { movyAttempt } from '../../shared/movy-status.js';
import { MOVY_SITE, vidyPage } from '../../shared/movy-site.js';
import { catalogMetadata } from '../lib/catalog-metadata.js';
import { playbackBlock } from '../lib/control.js';
import { framePlaybackPaused, pausedProvider } from '../../shared/frame-playback.js';
import { fallbackFrameProviders, isRetiredFrameProvider } from '../../shared/frame-providers.js';
import { catalogRoute } from '../lib/catalog-addons.js';
import { attachSourceTransport } from '../lib/client-source-transport.js';
import { recoverProvider } from '../lib/provider-recovery.js';
import { mediaTarget, passSigner, verifyPass } from '../lib/media-pass.js';
import { limitBytes, verifySize, fileSizeError } from '../lib/torbox-limit.js';
import { readSettings } from '../lib/settings.js';
import { resolveServerStream } from '../lib/stream-recovery.js';
import { resolveMovySources, MovySourceError } from '../lib/movy-sources.js';
import { discoveryRoute } from '../lib/discovery.js';
import { extractionText } from '../lib/extracted-sources.js';
import { grantsFor } from '../lib/addon-shares.js';
import { listAddons, playbackAddon } from '../lib/account-addons.js';
import { lookupAddon } from '../lib/addon-streams.js';
import { aioStreamsMediaHop } from '../lib/aiostreams-media.js';
import { fetchSignedMedia, SignedMediaRedirectError } from '../lib/signed-media.js';
import { nuveMediaBody } from '../lib/nuve-media-body.js';
import { inspectNuvePrefix, NUVE_PREFIX_BYTES } from '../lib/nuve-media-format.js';
import { nuveBinaryChunk, nuveChunk, nuveChunkRange } from '../lib/nuve-chunk.js';
import { nuveTicketSigner, readNuveTicket } from '../lib/nuve-private-media.js';
import {
  isPersonalAddon,
  personalAddons,
  usesAddonRanges,
  usesTorBoxTransport,
  visibleProvider,
} from '../../shared/personal-addons.js';
import { retryAfterMs } from '../../shared/seed-request.js';
const UPSTREAM = 'https://api.framextv.tech';
const API_TIMEOUT_MS = 22000;
const MEDIA_TIMEOUT_MS = 50000;
const MAX_PLAYLIST_LENGTH = 2000000;
const routes = new Set(['home', 'search', 'providers', 'stream', 'details', 'season']);
const recoverableProviders = [
  ['movy', 'Movy'],
  ['barbarian', 'Barbarian I'],
  ['super_barbarian', 'Super Barbarian XVI'],
];
// Formatos de fuentes directas que también entregan medios mediante el proxy de FrameXTV.
const frameMediaPaths = new Map([
  ['fuckme.dragonballzfans.xyz', /\.m3u8$/i],
  ['shrek.dragonballzfans.xyz', /^\/proxy$/],
  ['frappe.hybrows.workers.dev', /^\/$/],
  ['crap.hybrows.workers.dev', /^\/$/],
  ['img1.hscow.com', /\.m3u8$/i],
  ['img1.fcxmb.com', /\.m3u8$/i],
  ['fr-cdn-vs-0.firestream.to', /\.m3u8$/i],
  ['sad265724.sadrip.com', /\.m3u8$/i],
]);
const movyRelayHosts = new Set([
  'sun1.warmsquare.top',
  'white-tooth-87b1.wellsrobertsonkmlt.workers.dev',
]);
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
function address(value, origin) {
  try {
    const u = new URL(value);
    if (u.origin === UPSTREAM && u.pathname === '/api/proxy') {
      const local = new URL('/api/frame/media', origin);
      local.searchParams.set('path', u.pathname + u.search);
      return local.href;
    }
    return value;
  } catch {
    return value;
  }
}
function rewrite(data, origin) {
  if (typeof data === 'string') return address(data, origin);
  if (Array.isArray(data)) return data.map((v) => rewrite(v, origin));
  if (data && typeof data === 'object')
    return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, rewrite(v, origin)]));
  return data;
}
function catalogProviders(data, personal) {
  const providers = Array.isArray(data?.providers) ? data.providers : [];
  const byId = new Map(
    providers
      .filter(
        (provider) =>
          provider?.id &&
          visibleProvider(provider.id, provider.name) &&
          !isPersonalAddon(provider.id) &&
          !isRetiredFrameProvider(provider.id, provider.name),
      )
      .map((p) => [p.id, p]),
  );
  for (const [id, name] of recoverableProviders) {
    if (pausedProvider(id)) continue;
    const existing = byId.get(id);
    if (id !== 'movy' && existing?.status === 'available') continue;
    byId.set(id, {
      ...existing,
      id,
      name: id === 'movy' ? name : existing?.name || name,
      category: 'movie_tv',
      status: id === 'movy' ? 'available' : 'unknown',
    });
  }
  for (const id of personal.filter((id) => visibleProvider(id)))
    byId.set(id, { id, name: personalAddons[id].name, category: 'movie_tv', status: 'available' });
  return { ...data, providers: [...byId.values()] };
}
async function providerInventory(request, target, env, user) {
  const personal = listAddons(env, user).catch(() => []);
  if (framePlaybackPaused)
    return json(catalogProviders({ success: true, framePlaybackPaused }, await personal));
  let data;
  try {
    const response = await fetch(target, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(2000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error('Inventario no disponible');
    }
    data = JSON.parse(await extractionText(response, 5_000_000));
    if (data?.success === false || !Array.isArray(data?.providers))
      throw Error('Inventario inválido');
  } catch (error) {
    if (request.signal.aborted) throw error;
    data = {
      success: true,
      degraded: true,
      providers: Object.entries(fallbackFrameProviders).map(([id, name]) => ({
        id,
        name,
        category: 'movie_tv',
        status: 'unknown',
      })),
    };
  }
  return json(rewrite(catalogProviders(data, await personal), new URL(request.url).origin));
}

async function identifyPrivateSources(data, params, user, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const scope = [
    user.id,
    data.provider,
    ...['type', 'id', 'season', 'episode'].map((k) => params.get(k)),
  ];
  const paths = data.sources.map(({ url }) => {
    const u = new URL(url);
    return u.origin + u.pathname;
  });
  await Promise.all(
    data.sources.map(async (source, i) => {
      const path = paths[i];
      const identity = paths.indexOf(path) === paths.lastIndexOf(path) ? path : source.url;
      const signature = await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(JSON.stringify([...scope, identity])),
      );
      source.sourceId = Array.from(new Uint8Array(signature, 0, 16), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
    }),
  );
}

function mediaPath(path) {
  const target = new URL(path, UPSTREAM);
  if (
    target.origin !== UPSTREAM ||
    target.pathname !== '/api/proxy' ||
    target.username ||
    target.password
  )
    throw Error('Ruta multimedia no permitida');
  return target;
}
/**
 * Destino real de una fuente: desenvuelve el proxy de FrameXTV y conserva sus encabezados.
 * @param {any} source Fuente del proveedor.
 * @returns {{url: string, referer: string, origin: string} | null}
 */
function upstreamTarget(source) {
  if (!source || typeof source !== 'object' || typeof source.url !== 'string') return null;
  let referer = source.headers?.Referer || source.headers?.referer || '',
    origin = source.headers?.Origin || source.headers?.origin || '';
  try {
    let url = new URL(source.url);
    if (url.origin === UPSTREAM && url.pathname === '/api/proxy') {
      referer = url.searchParams.get('referer') || url.searchParams.get('ref') || referer;
      origin = url.searchParams.get('origin') || origin;
      url = new URL(url.searchParams.get('url') || '');
    }
    return { url: mediaTarget(url.href).href, referer, origin };
  } catch {
    // Una fuente sin destino válido conserva solo su transporte original.
    return null;
  }
}
/**
 * Agrega a cada fuente su URL directa y, con sesión, la capa firmada de Pages.
 * @returns {Promise<any>}
 */
async function streamPayload(
  data,
  request,
  origin,
  env,
  personalProvider = null,
  grantId = undefined,
) {
  const { aioOrigin, ...payload } = data;
  const out = rewrite(payload, origin),
    { frameProxy } = await readSettings(env),
    signer = Array.isArray(data?.sources) ? await passSigner(request) : null;
  out.transport = { frameProxy: !framePlaybackPaused && frameProxy };
  if (!Array.isArray(data?.sources)) return out;
  const issue = usesAddonRanges(personalProvider)
    ? await nuveTicketSigner(request, env.ADDONS_ENCRYPTION_KEY, grantId)
    : null;
  out.sources = await Promise.all(
    data.sources.map(async (source, index) => {
      if (issue) {
        const { headers, url, type, mime, quality, language, provider, server } = source;
        const { referer, origin: requestOrigin, ...extra } = headers;
        const signedUrl = await issue(
          url,
          {
            ...extra,
            ...(referer ? { Referer: referer } : {}),
            ...(requestOrigin ? { Origin: requestOrigin } : {}),
          },
          type !== 'hls',
          aioOrigin,
        );
        return {
          type,
          mime,
          quality,
          language,
          provider,
          server,
          ...(aioOrigin && source.details ? { details: source.details } : {}),
          ...(source.sourceId ? { sourceId: source.sourceId } : {}),
          url: source.privateMedia ? signedUrl : url,
          signedUrl,
        };
      }
      const normalized = out.sources[index];
      if (normalized && typeof normalized === 'object') delete normalized.frameUrl;
      const target = upstreamTarget(source);
      if (!target) return normalized;
      normalized.directUrl = target.url;
      const direct = new URL(target.url);
      const movy = data.provider === 'movy';
      const relayAllowed = movy
        ? movyRelayHosts.has(direct.hostname) && /\.m3u8$/i.test(direct.pathname)
        : frameMediaPaths.get(direct.hostname)?.test(direct.pathname);
      if (
        !framePlaybackPaused &&
        frameProxy &&
        relayAllowed &&
        new URL(source.url).href === target.url &&
        direct.origin !== UPSTREAM &&
        !direct.port
      ) {
        const proxy = new URL('/api/proxy', UPSTREAM);
        proxy.searchParams.set('url', target.url);
        if (movy) {
          proxy.searchParams.set('ref', MOVY_SITE + '/');
          proxy.searchParams.set('origin', MOVY_SITE);
        }
        normalized.frameUrl = address(proxy.href, origin);
      }
      if (signer) normalized.signedUrl = await signer.sign(target.url, target);
      return normalized;
    }),
  );
  return out;
}
/**
 * Reescribe las referencias de una lista HLS con la función de enlace de cada transporte.
 * @param {string} text Lista original.
 * @param {(value: string) => string | Promise<string>} link
 * @returns {Promise<string>}
 */
async function rewritePlaylist(text, link) {
  const lines = await Promise.all(
    text.split(/\r?\n/).map(async (line) => {
      if (!line.startsWith('#')) return line.trim() ? link(line.trim()) : line;
      let out = line;
      for (const [whole, uri] of line.matchAll(/URI="([^"]+)"/g))
        out = out.replace(whole, 'URI="' + (await link(uri)) + '"');
      return out;
    }),
  );
  return lines.join('\n');
}
const isPlaylist = (type, path) => /mpegurl/i.test(type) || /\.m3u8(?:[?&]|$)/i.test(path);
function rangeHeader(request, headers) {
  if (!request.headers.has('Range')) return true;
  const range = request.headers.get('Range');
  if (!/^bytes=\d+-\d*$/.test(range)) return false;
  headers.Range = range;
  return true;
}
function movyFailure(stage, status = 0) {
  const reply = json(
    { success: false, error: 'No se pudo cargar la lista de Movy' },
    stage === 'proveedor' && [403, 404, 410].includes(status) ? status : 502,
  );
  reply.headers.set('X-Movy-Stage', stage);
  if (status) reply.headers.set('X-Movy-Status', String(status));
  return reply;
}
function upstreamFailure(response) {
  if (response.status >= 300 && response.status < 400)
    return json(
      { success: false, error: 'El proveedor redirigió la consulta; probá otra fuente' },
      502,
    );
  return json(
    { success: false, error: 'Proveedor HTTP ' + response.status },
    response.status === 404 ? 404 : 502,
  );
}
function mediaHeaders(response) {
  const headers = new Headers({
    'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of ['Content-Range', 'Accept-Ranges'])
    if (response.headers.has(name)) headers.set(name, response.headers.get(name));
  return headers;
}
/**
 * Capa firmada: Pages pide el recurso al servidor del video, sin pasar por FrameXTV.
 * @param {Request} request Request autenticado.
 * @param {URL} incoming URL recibida.
 * @param {object} env Bindings de Pages.
 * @returns {Promise<Response>}
 */
async function directRoute(request, incoming, env, user) {
  let target, pass, opened;
  const ticket = incoming.searchParams.get('n');
  const inspection = incoming.searchParams.get('inspect');
  const chunkRequested = inspection === 'chunk';
  const binaryRequested = inspection === 'binary';
  const prefixRequested = inspection === 'prefix';
  try {
    if (ticket !== null) {
      if (
        (inspection !== null && !chunkRequested && !prefixRequested && !binaryRequested) ||
        [...incoming.searchParams].length !== (inspection === null ? 1 : 2)
      )
        throw Error('Pase no válido');
      opened = await readNuveTicket(request, ticket, env.ADDONS_ENCRYPTION_KEY);
      if (opened.grantId && !(await grantsFor(env, user, opened.grantId)).length)
        throw Error('Permiso revocado');
      target = opened.target;
      pass = { redirects: 3, aioOrigin: opened.aioOrigin };
    } else {
      if (incoming.searchParams.has('inspect')) throw Error('Pase no válido');
      target = mediaTarget(incoming.searchParams.get('u') || '');
      pass = await verifyPass(request, incoming.searchParams.get('t') || '', target);
    }
  } catch {
    return json({ success: false, error: 'Enlace de video no válido o vencido' }, 403);
  }
  const headers = { Accept: '*/*', ...opened?.headers };
  if (opened) headers['Accept-Encoding'] = 'identity';
  if (pass.referer) headers.Referer = pass.referer;
  if (pass.requestOrigin) headers.Origin = pass.requestOrigin;
  if (!rangeHeader(request, headers))
    return json({ success: false, error: 'Rango no válido' }, 400);
  if (inspection !== null && !opened?.ranges)
    return json({ success: false, error: 'Inspección no permitida' }, 403);
  if (prefixRequested) {
    if (headers.Range) return json({ success: false, error: 'Rango no válido' }, 400);
    headers.Range = `bytes=0-${NUVE_PREFIX_BYTES - 1}`;
  }
  const binaryRange = request.headers.get('X-Nuve-Range');
  const partialBinary = Boolean(binaryRequested && opened?.aioOrigin && !binaryRange);
  const chunk =
    chunkRequested || binaryRequested
      ? nuveChunkRange(binaryRequested && !partialBinary ? binaryRange : headers.Range)
      : null;
  if (
    (chunkRequested || binaryRequested) &&
    (!chunk || (binaryRequested && !partialBinary && headers.Range))
  )
    return json({ success: false, error: 'Bloque de video no válido' }, 400);
  if (binaryRequested && !partialBinary) headers.Range = binaryRange;
  const timeout = AbortSignal.timeout(
    prefixRequested ? (opened?.aioOrigin ? 20000 : 7000) : chunk ? 12000 : MEDIA_TIMEOUT_MS,
  );
  const movyList = !opened && pass.requestOrigin === MOVY_SITE && isPlaylist('', target.pathname);
  let stage = 'conexion';
  let receivedStatus = 0;
  try {
    let result = await fetchSignedMedia(target, {
      headers,
      pass,
      signal: AbortSignal.any([request.signal, timeout]),
    });
    if (movyList) {
      for (let hop = 0; [301, 302, 303, 307, 308].includes(result.response.status); hop++) {
        const redirect = result.response;
        await redirect.body?.cancel();
        const location = redirect.headers.get('Location');
        if (!location || hop >= 2) return movyFailure('redireccion', redirect.status);
        let next;
        try {
          next = mediaTarget(new URL(location, result.target).href);
          if (next.origin !== pass.origin || next.hash) throw Error();
        } catch {
          return movyFailure('redireccion', redirect.status);
        }
        result = await fetchSignedMedia(next, {
          headers,
          pass,
          signal: AbortSignal.any([request.signal, timeout]),
        });
      }
    }
    const { response } = result;
    receivedStatus = response.status;
    target = result.target;
    if (!response.ok) {
      await response.body?.cancel();
      if (chunk || prefixRequested) {
        const upstreamHop =
          chunk && opened?.aioOrigin && response.status === 503
            ? aioStreamsMediaHop(target, opened.aioOrigin)
            : null;
        const reply = json(
          {
            success: false,
            upstreamStatus: response.status,
            ...(upstreamHop ? { upstreamHop } : {}),
          },
          502,
        );
        if (
          (chunk && response.status === 429) ||
          (opened?.aioOrigin && [429, 503].includes(response.status))
        ) {
          const wait = retryAfterMs(response.headers.get('Retry-After'), Date.now());
          if (wait !== null) reply.headers.set('Retry-After', String(Math.ceil(wait / 1000)));
        }
        return reply;
      }
      return movyList ? movyFailure('proveedor', response.status) : upstreamFailure(response);
    }
    const max = opened?.aioOrigin ? await limitBytes(env) : 0;
    if (max) {
      const denial =
        !opened.ranges || isPlaylist(response.headers.get('Content-Type') || '', target.pathname)
          ? fileSizeError(0)
          : verifySize(response, max);
      if (denial) {
        await response.body?.cancel().catch(() => {});
        return json(denial, 403);
      }
    }
    if (prefixRequested) {
      const details = await inspectNuvePrefix(response);
      if (opened?.aioOrigin) details.rangeMode = 'stream';
      if (opened?.aioOrigin && target.href !== opened.target.href) {
        const issue = await nuveTicketSigner(request, env.ADDONS_ENCRYPTION_KEY, opened.grantId);
        const mediaRequest = { ...result.headers };
        delete mediaRequest.Range;
        delete mediaRequest['Accept-Encoding'];
        const signedUrl = await issue(target.href, mediaRequest, true, opened.aioOrigin);
        return json({ ...details, signedUrl });
      }
      return json(details);
    }
    const outHeaders = mediaHeaders(response);
    if (binaryRequested)
      return await nuveBinaryChunk(response, outHeaders, chunk, {
        partial: partialBinary,
        stream: Boolean(opened?.aioOrigin && !partialBinary),
      });
    if (chunk) return json(await nuveChunk(response, outHeaders, chunk));
    if (!movyList && !isPlaylist(outHeaders.get('Content-Type'), target.pathname)) {
      if (!opened)
        return new Response(response.body, { status: response.status, headers: outHeaders });
      outHeaders.set('Content-Security-Policy', "sandbox; default-src 'none'");
      for (const name of ['Content-Length', 'Content-Encoding'])
        if (response.headers.has(name)) outHeaders.set(name, response.headers.get(name));
      return await nuveMediaBody(response, outHeaders);
    }
    stage = 'lectura';
    const text =
      opened || movyList
        ? await extractionText(response, MAX_PLAYLIST_LENGTH)
        : await response.text();
    if (!text.trimStart().startsWith('#EXTM3U') || text.length > MAX_PLAYLIST_LENGTH)
      return movyList
        ? movyFailure('formato', receivedStatus)
        : json({ success: false, error: 'Lista multimedia no válida' }, 502);
    stage = 'referencias';
    const issue = opened
      ? await nuveTicketSigner(request, env.ADDONS_ENCRYPTION_KEY, opened.grantId)
      : null;
    const signer = issue ? null : await passSigner(request);
    const rewritten = await rewritePlaylist(text, (value) => {
      const child = new URL(value, target);
      if (issue) {
        const childHeaders = child.origin === target.origin ? { ...result.headers } : {};
        delete childHeaders.Range;
        delete childHeaders['Accept-Encoding'];
        return issue(child.href, childHeaders, false, opened.aioOrigin);
      }
      // Una referencia al proxy de FrameXTV sigue su propio transporte y su interruptor.
      if (child.origin === UPSTREAM && child.pathname === '/api/proxy')
        return address(child.href, incoming.origin);
      return signer.sign(child.href, { referer: pass.referer, origin: pass.requestOrigin });
    });
    outHeaders.set('Content-Type', 'application/vnd.apple.mpegurl');
    outHeaders.delete('Content-Range');
    return new Response(rewritten, { status: 200, headers: outHeaders });
  } catch (error) {
    const timedOut = timeout.aborted || error.name === 'TimeoutError';
    if (movyList) return movyFailure(timedOut ? 'tiempo' : stage, receivedStatus);
    if (opened?.aioOrigin) {
      const redirect = error instanceof SignedMediaRedirectError ? error : null;
      const upstreamStatus = redirect?.status || receivedStatus;
      const code =
        redirect?.code ||
        (timedOut
          ? 'AIOSTREAMS_MEDIA_TIMEOUT'
          : receivedStatus
            ? 'AIOSTREAMS_MEDIA_READ'
            : 'AIOSTREAMS_MEDIA_NETWORK');
      return json(
        { success: false, code, ...(upstreamStatus ? { upstreamStatus } : {}) },
        chunk && timedOut ? 504 : 502,
      );
    }
    return json(
      {
        success: false,
        error: timedOut
          ? 'El servidor del video tardó demasiado'
          : 'No se pudo consultar el servidor del video',
      },
      chunk && timedOut ? 504 : 502,
    );
  }
}
export async function frameRoute(request, env = {}, user = null) {
  const incoming = new URL(request.url),
    route = incoming.pathname.split('/').at(-1);
  const download = incoming.searchParams.get('download');
  if (
    download !== null &&
    (route !== 'media' ||
      download.length > 200 ||
      !download.endsWith('.mp4') ||
      /[\\/:*?"<>|\u0000-\u001f\u007f]/.test(download))
  )
    return json({ success: false, error: 'Nombre de descarga no válido' }, 400);
  if (route === 'attach') return attachSourceTransport(request);
  if (request.method !== 'GET') return json({ success: false, error: 'Método no permitido' }, 405);
  if (request.headers.get('Origin') && request.headers.get('Origin') !== incoming.origin)
    return json({ success: false, error: 'Origen no permitido' }, 403);
  if (route === 'direct') return directRoute(request, incoming, env, user);
  if (route === 'collections') return collectionRoute(request, env);
  if (route === 'catalog') return catalogRoute(request, env);
  if (route === 'discovery') return discoveryRoute(request);
  try {
    let target;
    if (route === 'media') {
      try {
        target = mediaPath(incoming.searchParams.get('path') || '');
      } catch {
        return json({ success: false, error: 'Ruta multimedia no permitida' }, 400);
      }
      if (framePlaybackPaused || !(await readSettings(env)).frameProxy)
        return json(
          {
            success: false,
            code: 'FRAME_PROXY_DISABLED',
            error: 'El respaldo de video por FrameXTV está desactivado.',
          },
          503,
        );
    } else {
      if (!routes.has(route)) return json({ success: false, error: 'Ruta no encontrada' }, 404);
      target = new URL('/api/' + route, UPSTREAM);
      const allowed = {
        season: ['id', 'season'],
        details: ['id', 'type'],
        home: [],
        providers: [],
        search: ['q', 'type', 'page'],
        stream: ['id', 'type', 'season', 'episode', 'provider', 'title', 'year', 'imdb'],
      }[route];
      if (
        route === 'stream' &&
        incoming.searchParams.get('provider') === 'movy' &&
        incoming.searchParams.get('mode') === 'vidy' &&
        incoming.searchParams.getAll('provider').length === 1 &&
        incoming.searchParams.getAll('mode').length === 1
      )
        allowed.push('mode');
      for (const [key, value] of incoming.searchParams) {
        if (!allowed.includes(key) || value.length > 300)
          return json({ success: false, error: 'Consulta no válida' }, 400);
        target.searchParams.set(key, value);
      }
      if (
        route === 'season' &&
        (!/^\d{1,12}$/.test(target.searchParams.get('id') || '') ||
          !/^([1-9]\d{0,2}|1000)$/.test(target.searchParams.get('season') || ''))
      )
        return json({ success: false, error: 'Temporada no válida' }, 400);
      if (
        route === 'details' &&
        (!/^\d{1,12}$/.test(target.searchParams.get('id') || '') ||
          !['movie', 'tv'].includes(target.searchParams.get('type')))
      )
        return json({ success: false, error: 'Título no válido' }, 400);
      if (
        route === 'stream' &&
        (!/^\d{1,12}$/.test(target.searchParams.get('id') || '') ||
          !['movie', 'tv'].includes(target.searchParams.get('type')) ||
          !/^[a-z0-9_]{1,50}$/.test(target.searchParams.get('provider') || ''))
      )
        return json({ success: false, error: 'Título o proveedor no válido' }, 400);
    }
    if (['home', 'search', 'details', 'season'].includes(route))
      return catalogMetadata(request, route, target.searchParams);
    if (route === 'stream') {
      const block = await playbackBlock(request, env, user, target.searchParams.get('provider'));
      if (block) return json({ success: false, code: 'ACCOUNT_PLAYBACK_LIMIT', error: block }, 403);
      const provider = target.searchParams.get('provider');
      if (isRetiredFrameProvider(provider))
        return json({ success: false, error: 'Este proveedor fue retirado.' }, 404);
      if (pausedProvider(provider))
        return json(
          {
            success: false,
            code: 'FRAME_PROVIDER_PAUSED',
            error: 'Fuente de FrameXTV desactivada temporalmente.',
          },
          404,
        );
      if (provider === 'movy' && target.searchParams.get('mode') === 'vidy') {
        const params = Object.fromEntries(target.searchParams);
        const embed = vidyPage(params, params);
        return embed
          ? json({ success: true, embed })
          : json({ success: false, error: 'Título o episodio no válido' }, 400);
      }
      if (isPersonalAddon(provider)) {
        try {
          const access = await playbackAddon(env, user, provider);
          if (!access)
            return json(
              {
                success: false,
                error: 'Conectá este complemento desde Tu cuenta.',
                code: 'ADDON_NOT_CONNECTED',
              },
              403,
            );
          const data = await lookupAddon(
            provider,
            access.config,
            target.searchParams,
            request.signal,
            env.AIOSTREAMS_HOSTS,
            usesTorBoxTransport(provider) && (await limitBytes(env)),
          );
          if (data.aioOrigin)
            await identifyPrivateSources(
              data,
              target.searchParams,
              user,
              env.ADDONS_ENCRYPTION_KEY,
            );
          return json(
            await streamPayload(data, request, incoming.origin, env, provider, access.grantId),
          );
        } catch (error) {
          if (error.status)
            return json(
              {
                success: false,
                error: error.message,
                ...(error.code ? { code: error.code } : {}),
                ...(error.upstreamStatus ? { upstreamStatus: error.upstreamStatus } : {}),
                ...(error.aioStreams ? { aioStreams: error.aioStreams } : {}),
              },
              error.status,
            );
          throw error;
        }
      }
      target.searchParams.delete('imdb');
    }
    if (route === 'stream' && target.searchParams.get('provider') === 'movy') {
      if (
        target.searchParams.get('type') === 'tv' &&
        ['season', 'episode'].some(
          (key) => !/^[1-9]\d{0,3}$/.test(target.searchParams.get(key) || '1'),
        )
      )
        return json({ success: false, error: 'Episodio no válido' }, 400);
      const data = await resolveMovySources(
        target.searchParams,
        request.signal,
        env,
        incoming.origin,
      );
      return json(await streamPayload(data, request, incoming.origin, env));
    }
    if (route === 'stream' && target.searchParams.get('provider') === 'barbarian') {
      const data = await resolveServerStream(target, request.signal);
      return json(await streamPayload(data, request, incoming.origin, env));
    }
    if (route === 'providers') return await providerInventory(request, target, env, user);
    const headers = { Accept: route === 'media' ? '*/*' : 'application/json' };
    if (route === 'media' && !rangeHeader(request, headers))
      return json({ success: false, error: 'Rango no válido' }, 400);
    const recovery = async () => {
      if (route !== 'stream') return null;
      try {
        const data = await recoverProvider(target.searchParams, request.signal);
        return data?.sources?.length
          ? json(await streamPayload(data, request, incoming.origin, env))
          : null;
      } catch (error) {
        if (request.signal.aborted) throw error;
        return null;
      }
    };
    let response;
    try {
      response = await fetch(target, {
        headers,
        redirect: 'manual',
        signal: AbortSignal.any([
          request.signal,
          AbortSignal.timeout(route === 'media' ? MEDIA_TIMEOUT_MS : API_TIMEOUT_MS),
        ]),
      });
    } catch (error) {
      const recovered = await recovery();
      if (recovered) return recovered;
      throw error;
    }
    if (route === 'stream' && !response.ok) {
      const recovered = await recovery();
      if (recovered) {
        await response.body?.cancel();
        return recovered;
      }
    }

    if (!response.ok) {
      await response.body?.cancel();
      return upstreamFailure(response);
    }
    if (route !== 'media') {
      const data = JSON.parse(await extractionText(response, 5_000_000));
      if (
        route === 'stream' &&
        (data.success === false || (data.success === true && !data.sources?.length))
      ) {
        const recovered = await recovery();
        if (recovered) return recovered;
      }
      return json(
        route === 'stream'
          ? await streamPayload(data, request, incoming.origin, env)
          : rewrite(data, incoming.origin),
      );
    }
    const type = response.headers.get('Content-Type') || 'application/octet-stream';
    const outHeaders = new Headers({
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (download !== null) {
      if (!/^(video\/mp4|application\/octet-stream)(?:;|$)/i.test(type)) {
        await response.body?.cancel();
        return json({ success: false, error: 'Esta fuente no ofrece una descarga MP4' }, 422);
      }
      outHeaders.set(
        'Content-Disposition',
        "attachment; filename=video.mp4; filename*=UTF-8''" + encodeURIComponent(download),
      );
    }
    for (const name of ['Content-Range', 'Accept-Ranges'])
      if (response.headers.has(name)) outHeaders.set(name, response.headers.get(name));
    const embeddedPath = target.searchParams.get('url') || '';
    if (isPlaylist(type, embeddedPath)) {
      const text = await response.text();
      if (!text.trimStart().startsWith('#EXTM3U') || text.length > MAX_PLAYLIST_LENGTH)
        return json({ success: false, error: 'Lista multimedia no válida' }, 502);
      const embedded = target.searchParams.get('url');
      let base = target;
      if (embedded) {
        const u = new URL(embedded);
        if (u.protocol !== 'https:' || u.username || u.password)
          throw Error('Origen multimedia no válido');
        base = u;
      }
      const link = (value) => {
        const child = new URL(value, base);
        if (child.protocol !== 'https:' || child.username || child.password)
          throw Error('Referencia multimedia no válida');
        if (child.origin === incoming.origin && child.pathname === '/api/frame/media')
          return child.href;
        if (child.origin === UPSTREAM && child.pathname === '/api/proxy')
          return address(child.href, incoming.origin);
        if (!embedded) return child.href;
        const proxy = new URL(target);
        proxy.searchParams.set('url', child.href);
        return address(proxy.href, incoming.origin);
      };
      const rewritten = await rewritePlaylist(text, link);
      outHeaders.set('Content-Type', 'application/vnd.apple.mpegurl');
      return new Response(rewritten, { status: 200, headers: outHeaders });
    }
    return new Response(response.body, { status: response.status, headers: outHeaders });
  } catch (error) {
    if (error instanceof MovySourceError)
      return json(
        {
          success: false,
          error: error.message,
          code: error.code,
          upstreamStatus: error.upstreamStatus,
          ...(error.code === 'MOVY_BROWSER_AUTH' &&
          user?.isAdmin === true &&
          env.ADDONS_STORAGE_SCOPE !== 'production'
            ? { credentialState: await verifyBrowserToken(env, request.signal) }
            : {}),
          ...(error.cloudflareCode ? { cloudflareCode: error.cloudflareCode } : {}),
          environment: env.ADDONS_STORAGE_SCOPE === 'production' ? 'production' : 'preview',
          ...(error.directFailure ? { direct: movyAttempt('directa', error.directFailure) } : {}),
        },
        502,
      );
    return json(
      {
        success: false,
        error:
          error.name === 'TimeoutError'
            ? 'El proveedor tardó demasiado'
            : 'No se pudo consultar el proveedor',
      },
      502,
    );
  }
}
