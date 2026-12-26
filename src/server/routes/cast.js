import { framePlaybackPaused } from '../../shared/frame-providers.js';
import { authenticate, sessionToken, hash, hex } from '../lib/auth.js';
import { frameRoute } from './frame.js';
import { subtitleCatRoute } from './subtitlecat.js';
import { openSubtitlesRoute } from './opensubtitles.js';
const encoder = new TextEncoder(),
  cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS',
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Expose-Headers': 'Content-Range,Accept-Ranges',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
const error = (message, status) => Response.json({ error: message }, { status, headers: cors });
const encode = (value) =>
  btoa(String.fromCharCode(...encoder.encode(JSON.stringify(value))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const decode = (value) =>
  JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
        char.charCodeAt(0),
      ),
    ),
  );
async function key(secret) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode('frangaflix-cast-v1:' + secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}
async function sign(data, secret) {
  const body = encode(data);
  return (
    body +
    '.' +
    hex(
      await crypto.subtle.sign(
        'HMAC',
        typeof secret === 'string' ? await key(secret) : secret,
        encoder.encode(body),
      ),
    )
  );
}
async function verify(token, env) {
  if (!env.DB || env.ACCOUNTS_ENABLED !== 'true') throw Error('Cuentas no configuradas');
  if (!token || token.length > 20000) throw Error('Pase no válido');
  const [body, signature, ...extra] = token.split('.');
  if (extra.length || !/^[a-f0-9]{64}$/.test(signature || '')) throw Error('Pase no válido');
  const data = decode(body);
  if (
    !Number.isFinite(data.expires) ||
    data.expires < Date.now() ||
    data.expires > Date.now() + 6 * 3600000 + 60000 ||
    typeof data.user !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.session)
  )
    throw Error('Pase vencido');
  const row = await env.DB.prepare(
    'SELECT accounts.password_hash FROM accounts JOIN account_sessions ON accounts.id = account_sessions.user_id WHERE accounts.id = ? AND account_sessions.token_hash = ? AND account_sessions.expires_at > ? AND accounts.active = 1',
  )
    .bind(data.user, data.session, Date.now())
    .first();
  if (!row) throw Error('Pase no válido');
  const signingKey = await key(row.password_hash);
  if (
    !(await crypto.subtle.verify(
      'HMAC',
      signingKey,
      Uint8Array.from(signature.match(/../g), (x) => parseInt(x, 16)),
      encoder.encode(body),
    ))
  )
    throw Error('Pase no válido');
  return { data, signingKey };
}
function mediaPath(value, origin) {
  const u = new URL(value, origin);
  if (u.origin !== origin || u.pathname !== '/api/frame/media') throw Error('Fuente no válida');
  const p = new URL(u.searchParams.get('path'), 'https://api.framextv.tech');
  if (
    p.origin !== 'https://api.framextv.tech' ||
    p.pathname !== '/api/proxy' ||
    p.username ||
    p.password
  )
    throw Error('Fuente no válida');
  return u.pathname + u.search;
}
const MEDIA_PROXY = 'https://api.framextv.tech/api/proxy';
const PROXIES = new Map([
  ['https://api.framextv.tech', '/api/proxy'],
  ['https://spatula.hybrows.workers.dev', '/'],
]);
function isExternalProxy(url) {
  return PROXIES.has(url.origin);
}
function externalProxy(value) {
  const u = new URL(value);
  if (framePlaybackPaused && u.origin === new URL(MEDIA_PROXY).origin)
    throw Error('Proxy retirado');
  if (PROXIES.get(u.origin) !== u.pathname || u.username || u.password)
    throw Error('Proxy no válido');
  const target = new URL(u.searchParams.get('url'));
  if (target.protocol !== 'https:' || target.username || target.password)
    throw Error('Medio no válido');
  return u;
}
async function externalMedia(value, request) {
  const url = externalProxy(value),
    headers = new Headers({ Accept: '*/*' });
  if (request.headers.has('Range')) {
    const range = request.headers.get('Range');
    if (!/^bytes=\d+-\d*$/.test(range)) throw Error('Rango no válido');
    headers.set('Range', range);
  }
  const result = await fetch(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
  });
  const out = new Headers();
  for (const name of ['Content-Type', 'Content-Range', 'Accept-Ranges'])
    if (result.headers.has(name)) out.set(name, result.headers.get(name));
  return new Response(result.body, { status: result.status, headers: out });
}
function providerCaption(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || value.length > 10000)
    throw Error('Subtítulo no válido');
  return url.href;
}
function vtt(text, offset, rate) {
  const clock = (value) => {
    const p = value.replace(',', '.').split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
  };
  const stamp = (value) => {
    const ms = Math.round(Math.max(0, value) * 1000);
    return (
      [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
        .map((x) => String(x).padStart(2, '0'))
        .join(':') +
      '.' +
      String(ms % 1000).padStart(3, '0')
    );
  };
  const blocks = [];
  for (const block of text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((line) => line.includes('-->'));
    if (i < 0) continue;
    const m = lines[i].match(
      /^\s*((?:\d+:)?\d{2}:\d{2}[,.]\d+)\s*-->\s*((?:\d+:)?\d{2}:\d{2}[,.]\d+)/,
    );
    if (!m) continue;
    const start = clock(m[1]) * rate + offset,
      end = clock(m[2]) * rate + offset;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= Math.max(0, start)) continue;
    const content = lines
      .slice(i + 1)
      .join('\n')
      .trim();
    if (content) blocks.push(stamp(start) + ' --> ' + stamp(end) + '\n' + content);
  }
  if (!blocks.length) throw Error('Subtítulos no válidos');
  return 'WEBVTT\n\n' + blocks.join('\n\n') + '\n';
}
export async function castRoute(request, env = {}) {
  const url = new URL(request.url),
    route = url.pathname.split('/').at(-1);
  if (request.method === 'OPTIONS' && ['media', 'subtitle'].includes(route))
    return new Response(null, { status: 204, headers: cors });
  if (route === 'prepare') {
    if (request.method !== 'POST') return error('Método no permitido', 405);
    if (request.headers.get('origin') && request.headers.get('origin') !== url.origin)
      return error('Origen no permitido', 403);
    try {
      const user = await authenticate(request, env);
      const { url: source, subtitle } = await request.json();
      if (typeof source !== 'string' || source.length > 10000)
        return error('Fuente no válida', 400);
      const sourceURL = new URL(source);
      if (sourceURL.protocol !== 'https:' || sourceURL.username || sourceURL.password)
        return error('Fuente no válida', 400);
      const row = await env.DB.prepare('SELECT password_hash FROM accounts WHERE id = ?')
        .bind(user.id)
        .first();
      const data = {
        user: user.id,
        session: await hash(sessionToken(request)),
        expires: Date.now() + 6 * 3600000,
        path: sourceURL.origin === url.origin ? mediaPath(source, url.origin) : null,
        external: isExternalProxy(sourceURL) ? externalProxy(source).href : null,
        caption: subtitle ? providerCaption(subtitle) : null,
      };
      if (source.length + (data.caption?.length || 0) > 11000)
        return error('Fuente demasiado larga', 400);
      const ticket = await sign(data, row.password_hash);
      return Response.json(
        {
          url:
            data.path || data.external
              ? url.origin + '/api/cast/media?' + new URLSearchParams({ ticket })
              : source,
          ticket,
          expires: data.expires,
          ...(data.external ? { fallbackUrl: source } : {}),
        },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    } catch (e) {
      return error(
        'No pudimos autorizar esta transmisión. Iniciá sesión y reintentá.',
        e.status || 400,
      );
    }
  }
  if (!['GET', 'HEAD'].includes(request.method)) return error('Método no permitido', 405);
  if (!['media', 'subtitle'].includes(route)) return error('No encontrado', 404);
  let verified;
  try {
    verified = await verify(url.searchParams.get('ticket'), env);
  } catch {
    return error('La autorización de TV venció. Volvé a transmitir desde Frangaflix.', 401);
  }
  try {
    if (route === 'subtitle') {
      const source = url.searchParams.get('source');
      let result;
      if (source === 'subtitlecat') {
        const response = await subtitleCatRoute(
          new Request(
            url.origin +
              '/api/subtitlecat/load?' +
              new URLSearchParams({ path: url.searchParams.get('path') || '' }),
          ),
        );
        if (!response.ok) throw Error('Subtitle Cat no respondió');
        result = (await response.json()).text;
      } else if (source === 'opensubtitles') {
        const response = await openSubtitlesRoute(
          new Request(
            url.origin +
              '/api/opensubtitles/load?' +
              new URLSearchParams({ url: url.searchParams.get('url') || '' }),
          ),
        );
        if (!response.ok) throw Error('OpenSubtitles no respondió');
        const bytes = await response.arrayBuffer();
        try {
          result = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          result = new TextDecoder('windows-1252').decode(bytes);
        }
      } else if (source === 'provider' && verified.data.caption) {
        const address = new URL(verified.data.caption);
        let response;
        if (address.origin === url.origin)
          response = await frameRoute(
            new Request(url.origin + mediaPath(address.href, url.origin), {
              signal: request.signal,
            }),
          );
        else {
          if (framePlaybackPaused && !isExternalProxy(address))
            return error('Subtítulo externo no compatible', 400);
          const proxy = isExternalProxy(address)
            ? externalProxy(address.href).href
            : MEDIA_PROXY + '?' + new URLSearchParams({ url: address.href });
          response = await externalMedia(proxy, request);
        }
        if (!response.ok) throw Error('El proveedor no entregó subtítulos');
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > 2000000) throw Error('Subtítulo demasiado grande');
        try {
          result = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          result = new TextDecoder('windows-1252').decode(bytes);
        }
      } else return error('Fuente de subtítulos no válida', 400);
      const offset = Number(url.searchParams.get('offset') || 0),
        rate = Number(url.searchParams.get('rate') || 1);
      if (
        !Number.isFinite(offset) ||
        Math.abs(offset) > 600 ||
        !Number.isFinite(rate) ||
        rate < 0.85 ||
        rate > 1.15
      )
        return error('Sincronización no válida', 400);
      return new Response(request.method === 'HEAD' ? null : vtt(result, offset, rate), {
        headers: { ...cors, 'Content-Type': 'text/vtt; charset=utf-8' },
      });
    }
    const external = verified.data.external ? externalProxy(verified.data.external) : null;
    if (url.searchParams.has('resource')) {
      if (!external || !verified.data.scope) return error('Recurso no autorizado', 403);
      const scope = new URL(external.searchParams.get('url')),
        resource = new URL(url.searchParams.get('resource'), scope);
      if (
        resource.origin !== scope.origin ||
        !resource.pathname.startsWith(scope.pathname) ||
        resource.username ||
        resource.password ||
        /%(?:25)*(?:2e|2f|5c)/i.test(resource.pathname)
      )
        return error('Recurso fuera de la lista autorizada', 403);
      external.searchParams.set('url', resource.href);
    }
    const path = external ? null : mediaPath(verified.data.path, url.origin),
      headers = new Headers();
    if (request.headers.has('Range')) headers.set('Range', request.headers.get('Range'));
    const response = external
      ? await externalMedia(external.href, request)
      : await frameRoute(new Request(url.origin + path, { headers, signal: request.signal }));
    const out = new Headers(response.headers);
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    if (!response.ok) return new Response(response.body, { status: response.status, headers: out });
    if (
      /mpegurl/i.test(out.get('Content-Type') || '') ||
      (external && /\.m3u8$/i.test(new URL(external.searchParams.get('url')).pathname))
    ) {
      out.set('Content-Type', 'application/vnd.apple.mpegurl');
      const text = await response.text(),
        parent =
          external ||
          new URL(new URL(path, url.origin).searchParams.get('path'), 'https://api.framextv.tech');
      if (text.length > 2000000 || !text.trimStart().startsWith('#EXTM3U'))
        throw Error('Lista no válida');
      const scopeTickets = new Map();
      const link = async (address) => {
        const child = new URL(address, external ? external.searchParams.get('url') : url.origin);
        if (external) {
          const proxy = new URL(external);
          if (isExternalProxy(child)) externalProxy(child.href);
          else {
            if (child.protocol !== 'https:' || child.username || child.password)
              throw Error('Segmento no válido');
            proxy.searchParams.set('url', child.href);
          }
          const transport = isExternalProxy(child) ? externalProxy(child.href) : proxy,
            resource = new URL(transport.searchParams.get('url')),
            scope = new URL('.', resource);
          transport.searchParams.set('url', scope.href);
          const group = transport.href;
          let ticket = scopeTickets.get(group);
          if (!ticket) {
            if (scopeTickets.size >= 32) throw Error('Demasiados orígenes multimedia');
            ticket = await sign(
              { ...verified.data, external: transport.href, scope: true, path: null },
              verified.signingKey,
            );
            scopeTickets.set(group, ticket);
          }
          return (
            url.origin +
            '/api/cast/media?' +
            new URLSearchParams({
              ticket,
              resource: resource.pathname.slice(scope.pathname.length) + resource.search,
            })
          );
        }
        let childPath;
        if (child.origin === url.origin) childPath = mediaPath(child.href, url.origin);
        else {
          if (child.protocol !== 'https:' || child.username || child.password)
            throw Error('Segmento no válido');
          const proxy = new URL(parent);
          proxy.searchParams.set('url', child.href);
          childPath =
            '/api/frame/media?' + new URLSearchParams({ path: proxy.pathname + proxy.search });
        }
        const ticket = await sign({ ...verified.data, path: childPath }, verified.signingKey);
        return url.origin + '/api/cast/media?' + new URLSearchParams({ ticket });
      };
      const lines = [];
      for (const line of text.split('\n')) {
        if (line.startsWith('#')) {
          let cursor = 0,
            outLine = '';
          for (const m of line.matchAll(/URI="([^"]+)"/g)) {
            outLine += line.slice(cursor, m.index) + 'URI="' + (await link(m[1])) + '"';
            cursor = m.index + m[0].length;
          }
          lines.push(outLine + line.slice(cursor));
        } else lines.push(line.trim() ? await link(line.trim()) : line);
      }
      return new Response(request.method === 'HEAD' ? null : lines.join('\n'), { headers: out });
    }
    if (request.method === 'HEAD') await response.body?.cancel();
    return new Response(request.method === 'HEAD' ? null : response.body, {
      status: response.status,
      headers: out,
    });
  } catch {
    return error('La TV no pudo obtener el video o los subtítulos de esta fuente.', 502);
  }
}
export { vtt };
