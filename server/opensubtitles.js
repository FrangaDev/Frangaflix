const ROOT = 'https://opensubtitles-v3.strem.io';
function downloadURL(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'https:' ||
    !/^subs\d*\.strem\.io$/.test(u.hostname) ||
    u.port ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !/^\/en\/download\/subencoding-stremio-utf8\/src-api\/file\/\d+$/.test(u.pathname)
  )
    throw Error('Descarga de OpenSubtitles no válida.');
  return u;
}
async function read(address, limit, signal, download = false) {
  let url = new URL(address);
  for (let redirect = 0; redirect < 4; redirect++) {
    if (download) downloadURL(url);
    const response = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        Accept: download ? 'text/plain,application/x-subrip,*/*;q=0.5' : 'application/json',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!download || !location) throw Error('Redirección no válida.');
      url = new URL(location, url);
      continue;
    }
    if (!response.ok)
      throw Object.assign(Error('OpenSubtitles no respondió'), { upstreamStatus: response.status });
    const reader = response.body.getReader(),
      chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) throw Error('Respuesta de subtítulos demasiado grande.');
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }
  throw Error('Demasiadas redirecciones.');
}
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (data, status = 200) => Response.json(data, { status, headers });
export async function openSubtitlesRoute(request) {
  const url = new URL(request.url),
    origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return reply({ error: 'Origen no permitido.' }, 403);
  if (request.method !== 'GET') return reply({ error: 'Método no permitido.' }, 405);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20000)]);
  try {
    // Fixed Cinemeta routes keep title identification on the site's origin too.
    if (
      url.pathname.startsWith('/api/opensubtitles/catalog/') ||
      url.pathname.startsWith('/api/opensubtitles/meta/')
    ) {
      const catalog = url.pathname.match(
          /^\/api\/opensubtitles\/catalog\/(movie|series)\/top\/search=([^/]{1,900})\.json$/,
        ),
        meta = url.pathname.match(
          /^\/api\/opensubtitles\/meta\/(movie|series)\/(tt\d{5,12})\.json$/,
        );
      let path;
      if (catalog) {
        let q;
        try {
          q = decodeURIComponent(catalog[2]);
        } catch {
          return reply({ error: 'Consulta no válida.' }, 400);
        }
        if (!q.trim() || q.length > 200) return reply({ error: 'Consulta no válida.' }, 400);
        path = '/catalog/' + catalog[1] + '/top/search=' + encodeURIComponent(q) + '.json';
      } else if (meta) path = '/meta/' + meta[1] + '/' + meta[2] + '.json';
      else return reply({ error: 'Consulta no válida.' }, 400);
      const data = JSON.parse(
        new TextDecoder().decode(
          await read('https://v3-cinemeta.strem.io' + path, 2000000, signal),
        ),
      );
      return reply(data);
    }
    if (url.pathname === '/api/opensubtitles/search') {
      const type = url.searchParams.get('type'),
        id = url.searchParams.get('id') || '';
      if (
        !['movie', 'series'].includes(type) ||
        !(type === 'series' ? /^tt\d{5,12}:[1-9]\d{0,3}:[1-9]\d{0,4}$/ : /^tt\d{5,12}$/).test(id)
      )
        return reply({ error: 'Título o episodio no válido.' }, 400);
      const data = JSON.parse(
        new TextDecoder().decode(
          await read(
            ROOT + '/subtitles/' + type + '/' + encodeURIComponent(id) + '.json',
            2000000,
            signal,
          ),
        ),
      );
      if (!Array.isArray(data.subtitles))
        throw Error('OpenSubtitles devolvió una respuesta no válida.');
      const subtitles = data.subtitles.slice(0, 500).flatMap((sub) => {
        try {
          const address = downloadURL(sub.url);
          return [
            {
              ...sub,
              url: '/api/opensubtitles/load?' + new URLSearchParams({ url: address.href }),
            },
          ];
        } catch {
          return [];
        }
      });
      return reply({ subtitles });
    }
    if (url.pathname === '/api/opensubtitles/load') {
      let address;
      try {
        address = downloadURL(url.searchParams.get('url') || '');
      } catch {
        return reply({ error: 'Descarga no válida.' }, 400);
      }
      const bytes = await read(address, 3000000, signal, true);
      return new Response(bytes, {
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      });
    }
    return reply({ error: 'No encontrado.' }, 404);
  } catch (error) {
    const code = error.upstreamStatus
      ? 'UPSTREAM_HTTP_' + error.upstreamStatus
      : error.name === 'TimeoutError'
        ? 'UPSTREAM_TIMEOUT'
        : 'UPSTREAM_UNAVAILABLE';
    return reply(
      {
        error:
          'OpenSubtitles no pudo completar la consulta o descarga. Reintentá o elegí otra versión.',
        code,
      },
      502,
    );
  }
}
