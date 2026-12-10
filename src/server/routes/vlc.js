// @ts-check
import { authenticate, authenticateSessionHash } from '../lib/auth.js';
import { extractionText } from '../lib/extracted-sources.js';
import { nuveMediaBody } from '../lib/nuve-media-body.js';
import { issueVlcTicket, readVlcTicket } from '../lib/nuve-private-media.js';
import { fetchSignedMedia } from '../lib/signed-media.js';

const privateHeaders = {
  'Cache-Control': 'private, no-store, no-transform',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "sandbox; default-src 'none'",
};
const failure = (error, status) => Response.json({ error }, { status, headers: privateHeaders });
const adminOnly = () => failure('Iniciá sesión con una cuenta administradora.', 403);

async function prepare(request, env, origin) {
  if (request.method !== 'POST') return failure('Método no permitido.', 405);
  if (request.headers.get('Origin') !== origin) return failure('Origen no permitido.', 403);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
    return failure('Formato de solicitud no válido.', 415);
  try {
    if (!(await authenticate(request, env)).isAdmin) return adminOnly();
  } catch (error) {
    return failure('No se pudo verificar tu sesión.', error.status || 503);
  }
  try {
    const { ticket } = JSON.parse(await extractionText(request, 14500));
    const pass = await issueVlcTicket(request, ticket, env.ADDONS_ENCRYPTION_KEY, origin);
    const media = new URL('/api/vlc/media', origin);
    media.searchParams.set('ticket', pass);
    return new Response(`#EXTM3U\n#EXTINF:-1,Frangaflix\n${media.href}\n`, {
      headers: {
        ...privateHeaders,
        'Content-Type': 'audio/x-mpegurl; charset=utf-8',
        'Content-Disposition': 'attachment; filename="frangaflix-vlc.m3u"',
      },
    });
  } catch {
    return failure('Volvé a consultar la fuente y generá otra lista para VLC.', 422);
  }
}

function mediaHeaders(response) {
  const headers = new Headers({ ...privateHeaders });
  const type = response.headers.get('Content-Type') || '';
  headers.set('Content-Type', /^(?:video|audio)\//i.test(type) ? type : 'application/octet-stream');
  for (const name of ['Content-Length', 'Content-Range', 'Accept-Ranges']) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

async function media(request, env, url) {
  if (!['GET', 'HEAD'].includes(request.method)) return failure('Método no permitido.', 405);
  let access;
  try {
    if ([...url.searchParams].length !== 1) throw Error('Pase no válido');
    access = await readVlcTicket(
      url.searchParams.get('ticket'),
      env.ADDONS_ENCRYPTION_KEY,
      url.origin,
    );
    if (!(await authenticateSessionHash(access.sessionHash, env)).isAdmin) return adminOnly();
  } catch {
    return failure('El pase de VLC venció. Descargá otra lista desde Frangaflix.', 401);
  }
  const head = request.method === 'HEAD';
  const range = head ? 'bytes=0-0' : request.headers.get('Range');
  if (range !== null && !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range))
    return failure('Rango de video no válido.', 400);
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), 20000);
  try {
    const { response, target } = await fetchSignedMedia(access.target, {
      headers: {
        Accept: '*/*',
        ...access.headers,
        'Accept-Encoding': 'identity',
        ...(range && { Range: range }),
      },
      signal: AbortSignal.any([request.signal, deadline.signal]),
      pass: { redirects: 3 },
    });
    const headers = mediaHeaders(response);
    if (response.status === 416) {
      await response.body?.cancel();
      headers.delete('Content-Length');
      return new Response(null, { status: 416, headers });
    }
    if (
      ![200, 206].includes(response.status) ||
      /mpegurl|text\/html/i.test(response.headers.get('Content-Type') || '') ||
      /\.(?:m3u8?|html?)$/i.test(target.pathname) ||
      !/^(?:identity)?$/i.test(response.headers.get('Content-Encoding') || '')
    ) {
      await response.body?.cancel();
      return failure('El proveedor no entregó un archivo de video para VLC.', 502);
    }
    if (head) {
      await response.body?.cancel();
      if (response.status === 206) {
        const length = /^bytes 0-0\/(\d{1,15})$/.exec(headers.get('Content-Range') || '')?.[1];
        if (!length || Number(length) < 1) return failure('Tamaño de video desconocido.', 502);
        headers.delete('Content-Range');
        headers.set('Content-Length', length);
        headers.set('Accept-Ranges', 'bytes');
      }
      return new Response(null, { headers });
    }
    // El límite de espera se aplica al arranque, ya que VLC puede leer hasta el final del archivo.
    return await nuveMediaBody(response, headers);
  } catch {
    return failure('No se pudo leer el archivo para VLC.', deadline.signal.aborted ? 504 : 502);
  } finally {
    clearTimeout(timer);
  }
}

export function vlcRoute(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/vlc/prepare') return prepare(request, env, url.origin);
  if (url.pathname === '/api/vlc/media') return media(request, env, url);
  return failure('No encontrado.', 404);
}
