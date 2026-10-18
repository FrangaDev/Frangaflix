const CAT_ORIGIN = 'https://www.subtitlecat.com';
const catCache = new Map();
function entities(s) {
  return s.replace(/&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi, (m) => {
    const named = {
      '&amp;': '&',
      '&quot;': '"',
      '&apos;': "'",
      '&lt;': '<',
      '&gt;': '>',
      '&nbsp;': ' ',
    };
    if (named[m.toLowerCase()]) return named[m.toLowerCase()];
    const hex = /&#x/i.test(m),
      n = parseInt(m.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}
function plain(s) {
  return entities(s.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}
function subtitlePath(input, extension) {
  const u = new URL(input, CAT_ORIGIN);
  if (u.origin !== CAT_ORIGIN || u.username || u.password || u.search || u.hash)
    throw Error('El enlace debe ser de Subtitle Cat');
  const decoded = decodeURIComponent(u.pathname);
  if (
    !new RegExp('^/subs/[0-9]+/[^/]+\\.' + extension + '$', 'i').test(decoded) ||
    decoded.split('/').includes('..') ||
    decoded.includes('\\')
  )
    throw Error('Enlace de subtítulo no válido');
  return u.pathname;
}
function parseSearch(html) {
  const found = [],
    seen = new Set();
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    try {
      const path = subtitlePath(entities(href), 'html');
      if (seen.has(path)) continue;
      seen.add(path);
      const title = plain(match[2]);
      if (title) found.push({ path, title });
    } catch {
      // Omitir enlaces que no pasan la validación de rutas de subtítulos.
    }
  }
  return found.slice(0, 30);
}
function parseDownloads(html) {
  const found = [];
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const id = match[1].match(/\bid\s*=\s*["']download_([^"']+)["']/i)?.[1],
      href = match[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!id || !href || !['es-419', 'es', 'en'].includes(id.toLowerCase())) continue;
    try {
      found.push({ lang: id, path: subtitlePath(entities(href), 'srt') });
    } catch {
      // Omitir descargas con rutas inválidas y continuar con las demás.
    }
  }
  return found.sort(
    (a, b) => ['es-419', 'es', 'en'].indexOf(a.lang) - ['es-419', 'es', 'en'].indexOf(b.lang),
  );
}
async function catText(address, limit = 3000000, parent = AbortSignal.timeout(40000)) {
  let u = new URL(address, CAT_ORIGIN),
    response;
  for (let i = 0; i < 4; i++) {
    if (u.origin !== CAT_ORIGIN) throw Error('Redirección externa no permitida');
    response = await fetch(u, {
      redirect: 'manual',
      headers: { Accept: 'text/html,text/plain,application/x-subrip;q=0.9' },
      signal: AbortSignal.any([parent, AbortSignal.timeout(20000)]),
    });
    if (response.status >= 300 && response.status < 400) {
      u = new URL(response.headers.get('location'), u);
      continue;
    }
    break;
  }
  if (!response?.ok) throw Error('Subtitle Cat no respondió (' + (response?.status || 0) + ')');
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) throw Error('El archivo es demasiado grande');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
async function cached(key, callback) {
  const current = catCache.get(key);
  if (current && current.until > Date.now()) return current.value;
  const value = await callback();
  if (catCache.size > 16) catCache.delete(catCache.keys().next().value);
  catCache.set(key, { until: Date.now() + 300000, value });
  return value;
}
function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
async function subtitleCatRoute(request, { signal = AbortSignal.timeout(40000) } = {}) {
  const address = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== address.origin) return reply({ error: 'Origen no permitido' }, 403);
  if (request.method !== 'GET') return reply({ error: 'Método no permitido' }, 405);
  try {
    if (address.pathname === '/api/subtitlecat/search') {
      const q = (address.searchParams.get('q') || '').trim();
      if (q.length < 2 || q.length > 160) return reply({ error: 'Ingresá un título válido.' }, 400);
      const results = await cached('search:' + q, async () =>
        parseSearch(
          await catText(
            CAT_ORIGIN + '/index.php?' + new URLSearchParams({ search: q }),
            2000000,
            signal,
          ),
        ),
      );
      return reply({ results });
    }
    if (address.pathname === '/api/subtitlecat/load') {
      const path = subtitlePath(address.searchParams.get('path') || '', '(?:html|srt)');
      let downloads;
      if (path.toLowerCase().endsWith('.html'))
        downloads = await cached('detail:' + path, async () =>
          parseDownloads(await catText(CAT_ORIGIN + path, 2000000, signal)),
        );
      else
        downloads = [
          {
            path,
            lang: /(?:-es-419)\.srt$/i.test(path)
              ? 'es-419'
              : /-es\.srt$/i.test(path)
                ? 'es'
                : 'unknown',
          },
        ];
      const spanish = downloads.filter((s) => s.lang.startsWith('es') || s.lang === 'unknown');
      if (!spanish.length)
        return reply({ error: 'Esta versión no tiene una descarga en español disponible.' }, 404);
      for (const download of spanish) {
        try {
          const text = await cached('srt:' + download.path, () =>
            catText(CAT_ORIGIN + download.path, 3000000, signal),
          );
          if (!/\d{2}:\d{2}:\d{2}[,.]\d+\s*-->/.test(text) || /^\s*</.test(text)) continue;
          return reply({
            text,
            lang: download.lang,
            path: download.path,
            version: decodeURIComponent(download.path.split('/').pop()),
          });
        } catch {
          // Probar la siguiente descarga; el error final se devuelve si ninguna funciona.
        }
      }
      return reply({ error: 'No pudimos cargar el archivo de esta versión.' }, 502);
    }
    return reply({ error: 'No encontrado' }, 404);
  } catch (e) {
    return reply({ error: e.message || 'La consulta de Subtitle Cat falló.' }, 502);
  }
}

export { subtitleCatRoute };
