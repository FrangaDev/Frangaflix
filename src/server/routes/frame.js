import { recoverProvider } from '../lib/provider-recovery.js';
const UPSTREAM = 'https://api.framextv.tech';
const routes = new Set(['home', 'search', 'providers', 'stream', 'details', 'season']);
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
export async function frameRoute(request) {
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
  if (request.method !== 'GET') return json({ success: false, error: 'Método no permitido' }, 405);
  if (request.headers.get('Origin') && request.headers.get('Origin') !== incoming.origin)
    return json({ success: false, error: 'Origen no permitido' }, 403);
  try {
    let target;
    if (route === 'media') {
      try {
        target = mediaPath(incoming.searchParams.get('path') || '');
      } catch {
        return json({ success: false, error: 'Ruta multimedia no permitida' }, 400);
      }
    } else {
      if (!routes.has(route)) return json({ success: false, error: 'Ruta no encontrada' }, 404);
      target = new URL('/api/' + route, UPSTREAM);
      const allowed = {
        season: ['id', 'season'],
        details: ['id', 'type'],
        home: [],
        providers: [],
        search: ['q', 'type', 'page'],
        stream: ['id', 'type', 'season', 'episode', 'provider', 'title', 'year'],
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
    const headers = { Accept: route === 'media' ? '*/*' : 'application/json' };
    if (route === 'media' && request.headers.has('Range')) {
      const range = request.headers.get('Range');
      if (!/^bytes=\d+-\d*$/.test(range))
        return json({ success: false, error: 'Rango no válido' }, 400);
      headers.Range = range;
    }
    const recovery = async () => {
      if (route !== 'stream') return null;
      try {
        const data = await recoverProvider(target.searchParams, request.signal);
        return data?.sources?.length ? json(rewrite(data, incoming.origin)) : null;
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
          AbortSignal.timeout(route === 'media' ? 50000 : 22000),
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

    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      return json(
        { success: false, error: 'El proveedor redirigió la consulta; probá otra fuente' },
        502,
      );
    }
    if (!response.ok) {
      await response.body?.cancel();
      return json(
        { success: false, error: 'Proveedor HTTP ' + response.status },
        response.status === 404 ? 404 : 502,
      );
    }
    if (route !== 'media') {
      const text = await response.text();
      if (text.length > 5000000)
        return json({ success: false, error: 'Respuesta demasiado grande' }, 502);
      const data = JSON.parse(text);
      if (
        route === 'stream' &&
        (data.success === false || (data.success === true && !data.sources?.length))
      ) {
        const recovered = await recovery();
        if (recovered) return recovered;
      }
      return json(rewrite(data, incoming.origin));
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
    if (/mpegurl/i.test(type) || /\.m3u8(?:[?&]|$)/i.test(embeddedPath)) {
      const text = await response.text();
      if (!text.trimStart().startsWith('#EXTM3U') || text.length > 2000000)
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
      const rewritten = text
        .split(/\r?\n/)
        .map((line) =>
          line.startsWith('#')
            ? line.replace(/URI="([^"]+)"/g, (_, uri) => 'URI="' + link(uri) + '"')
            : line.trim()
              ? link(line.trim())
              : line,
        )
        .join('\n');
      outHeaders.set('Content-Type', 'application/vnd.apple.mpegurl');
      return new Response(rewritten, { status: 200, headers: outHeaders });
    }
    return new Response(response.body, { status: response.status, headers: outHeaders });
  } catch (error) {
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
