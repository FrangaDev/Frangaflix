import { attachSourceTransport } from '../lib/client-source-transport.js';
import { recoverProvider } from '../lib/provider-recovery.js';
import { mediaTarget, passSigner, verifyPass } from '../lib/media-pass.js';
import { readSettings } from '../lib/settings.js';
import { resolveServerStream } from '../lib/stream-recovery.js';
import { resolveMovySources, MovySourceError } from '../lib/movy-sources.js';
import { discoveryRoute } from '../lib/discovery.js';
import { resolveNuveSources, nuveProviders, NuveSourceError } from '../lib/nuve-sources.js';
import { fetchSignedMedia } from '../lib/signed-media.js';
import { inspectMediaResponse } from '../../shared/media-inspection.js';
import { nuveMediaBody } from '../lib/nuve-media-body.js';
const UPSTREAM = 'https://api.framextv.tech';
const API_TIMEOUT_MS = 22000;
const PROVIDERS_TIMEOUT_MS = 5000;
const MEDIA_TIMEOUT_MS = 50000;
const MAX_PLAYLIST_LENGTH = 2000000;
const routes = new Set(['home', 'search', 'providers', 'stream', 'details', 'season']);
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
function ownProviders(env) {
  return [
    { id: 'movy', name: 'Movy', category: 'movie_tv', status: 'available' },
    ...nuveProviders(env),
  ];
}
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
async function streamPayload(data, request, origin, env) {
  const out = rewrite(data, origin),
    { frameProxy } = await readSettings(env),
    signer = Array.isArray(data?.sources) ? await passSigner(request) : null;
  out.transport = { frameProxy };
  if (!Array.isArray(data?.sources)) return out;
  out.sources = await Promise.all(
    data.sources.map(async (source, index) => {
      const target = upstreamTarget(source);
      if (!target) return out.sources[index];
      return {
        ...out.sources[index],
        directUrl: target.url,
        ...(signer
          ? {
              signedUrl: await signer.sign(target.url, {
                ...target,
                ...(new URL(request.url).searchParams.get('provider') === 'nuve' &&
                source.provider === 'nuve'
                  ? { redirects: 3 }
                  : {}),
              }),
            }
          : {}),
      };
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
function mediaHeaders(response, preserveBinary = false) {
  const headers = new Headers({
    'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const name of ['Content-Range', 'Accept-Ranges'])
    if (response.headers.has(name)) headers.set(name, response.headers.get(name));
  if (preserveBinary) {
    const encoding = response.headers.get('Content-Encoding');
    const length = response.headers.get('Content-Length') || '';
    if (encoding) headers.set('Content-Encoding', encoding);
    if ((!encoding || encoding === 'identity') && /^\d{1,15}$/.test(length))
      headers.set('Content-Length', length);
  }
  return headers;
}
/**
 * Capa firmada: Pages pide el recurso al servidor del video, sin pasar por FrameXTV.
 * @param {Request} request Request autenticado.
 * @param {URL} incoming URL recibida.
 * @returns {Promise<Response>}
 */
async function directRoute(request, incoming) {
  let target, pass;
  try {
    target = mediaTarget(incoming.searchParams.get('u') || '');
    pass = await verifyPass(request, incoming.searchParams.get('t') || '', target);
  } catch {
    return json({ success: false, error: 'Enlace de video no válido o vencido' }, 403);
  }
  const inspection = incoming.searchParams.get('inspect');
  if (inspection !== null && (inspection !== 'format' || pass.redirects !== 3))
    return json({ success: false, error: 'Inspección no permitida' }, 400);
  const headers = { Accept: '*/*' };
  if (pass.redirects === 3) headers['Accept-Encoding'] = 'identity';
  if (pass.referer) headers.Referer = pass.referer;
  if (pass.requestOrigin) headers.Origin = pass.requestOrigin;
  if (!rangeHeader(request, headers))
    return json({ success: false, error: 'Rango no válido' }, 400);
  let inspectionMaximum = 65536;
  if (inspection) {
    const range = request.headers.get('Range');
    if (range && (!/^bytes=0-\d{1,5}$/.test(range) || Number(range.slice(8)) > 65535))
      return json({ success: false, error: 'Rango de inspección no válido' }, 400);
    headers.Range = range || 'bytes=0-65535';
    if (range) inspectionMaximum = Number(range.slice(8)) + 1;
  }
  const deadline = pass.redirects === 3 ? new AbortController() : null;
  const timer = deadline
    ? setTimeout(() => deadline.abort(new DOMException('', 'TimeoutError')), MEDIA_TIMEOUT_MS)
    : null;
  try {
    const result = await fetchSignedMedia(target, {
      headers,
      pass,
      signal: AbortSignal.any([
        request.signal,
        deadline?.signal || AbortSignal.timeout(MEDIA_TIMEOUT_MS),
      ]),
    });
    const { response } = result;
    target = result.target;
    if (inspection)
      return json({
        success: true,
        inspection: await inspectMediaResponse(response, inspectionMaximum),
      });
    if (!response.ok) {
      await response.body?.cancel();
      return upstreamFailure(response);
    }
    const outHeaders = mediaHeaders(response, pass.redirects === 3);
    if (!isPlaylist(outHeaders.get('Content-Type'), target.pathname))
      return pass.redirects === 3
        ? await nuveMediaBody(response, outHeaders)
        : new Response(response.body, { status: response.status, headers: outHeaders });
    const text = await response.text();
    if (!text.trimStart().startsWith('#EXTM3U') || text.length > MAX_PLAYLIST_LENGTH)
      return json({ success: false, error: 'Lista multimedia no válida' }, 502);
    const signer = await passSigner(request);
    const rewritten = await rewritePlaylist(text, (value) => {
      const child = new URL(value, target);
      // Una referencia al proxy de FrameXTV sigue su propio transporte y su interruptor.
      if (child.origin === UPSTREAM && child.pathname === '/api/proxy')
        return address(child.href, incoming.origin);
      return signer.sign(child.href, {
        referer: pass.referer,
        origin: pass.requestOrigin,
        redirects: pass.redirects,
      });
    });
    outHeaders.set('Content-Type', 'application/vnd.apple.mpegurl');
    outHeaders.delete('Content-Range');
    outHeaders.delete('Content-Length');
    outHeaders.delete('Content-Encoding');
    return new Response(rewritten, { status: 200, headers: outHeaders });
  } catch (error) {
    return json(
      {
        success: false,
        error:
          error.name === 'TimeoutError'
            ? 'El servidor del video tardó demasiado'
            : 'No se pudo consultar el servidor del video',
      },
      502,
    );
  } finally {
    // En archivos grandes el plazo sólo cubre la conexión y el primer bloque.
    if (timer !== null) clearTimeout(timer);
  }
}
export async function frameRoute(request, env = {}) {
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
  if (route === 'direct') return directRoute(request, incoming);
  if (route === 'discovery') return discoveryRoute(request);
  try {
    let target;
    if (route === 'media') {
      try {
        target = mediaPath(incoming.searchParams.get('path') || '');
      } catch {
        return json({ success: false, error: 'Ruta multimedia no permitida' }, 400);
      }
      if (!(await readSettings(env)).frameProxy)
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
        stream: [
          'id',
          'type',
          'season',
          'episode',
          'provider',
          'title',
          'year',
          ...(incoming.searchParams.get('provider') === 'nuve' ? ['imdb'] : []),
        ],
      }[route];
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
    if (route === 'stream' && target.searchParams.get('provider') === 'nuve') {
      if (
        [...incoming.searchParams.keys()].some(
          (key) => incoming.searchParams.getAll(key).length !== 1,
        ) ||
        (target.searchParams.has('imdb') &&
          !/^tt\d{1,12}$/.test(target.searchParams.get('imdb'))) ||
        (target.searchParams.get('type') === 'tv' &&
          ['season', 'episode'].some(
            (key) => !/^[1-9]\d{0,3}$/.test(target.searchParams.get(key) || ''),
          ))
      )
        return json({ success: false, error: 'Título o episodio no válido' }, 400);
      const data = await resolveNuveSources(target.searchParams, request.signal, env);
      return json(await streamPayload(data, request, incoming.origin, env));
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
    if (
      route === 'stream' &&
      ['miner', 'valkyrie', 'barbarian'].includes(target.searchParams.get('provider'))
    ) {
      const data = await resolveServerStream(target, request.signal);
      return json(await streamPayload(data, request, incoming.origin, env));
    }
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
          AbortSignal.timeout(
            route === 'media'
              ? MEDIA_TIMEOUT_MS
              : route === 'providers' && nuveProviders(env).length
                ? PROVIDERS_TIMEOUT_MS
                : API_TIMEOUT_MS,
          ),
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
      if (route === 'providers' && nuveProviders(env).length)
        return json({ success: true, providers: ownProviders(env) });
      return upstreamFailure(response);
    }
    if (route !== 'media') {
      const text = await response.text();
      if (text.length > 5000000)
        return json({ success: false, error: 'Respuesta demasiado grande' }, 502);
      const data = JSON.parse(text);
      if (route === 'providers') {
        data.providers = [
          ...(Array.isArray(data.providers) ? data.providers : []).filter(
            (p) => !['movy', 'nuve'].includes(p?.id),
          ),
          ...ownProviders(env),
        ];
        if (nuveProviders(env).length) data.success = true;
      }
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
    if (route === 'providers' && nuveProviders(env).length && !request.signal.aborted)
      return json({ success: true, providers: ownProviders(env) });
    if (error instanceof NuveSourceError)
      return json({ success: false, error: error.message, code: error.code }, error.status);
    if (error instanceof MovySourceError)
      return json(
        {
          success: false,
          error: error.message,
          code: error.code,
          upstreamStatus: error.upstreamStatus,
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
