const { randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const APP_ORIGIN = 'https://75d6ea17.frangaflix.pages.dev';
const BLOCK = 1024 * 1024;

function signedMedia(value) {
  const url = new URL(value, APP_ORIGIN);
  const ticket = url.searchParams.get('n');
  if (
    url.origin !== APP_ORIGIN ||
    url.pathname !== '/api/frame/direct' ||
    url.username ||
    url.password ||
    url.hash ||
    [...url.searchParams].length !== 1 ||
    !/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,13983}$/.test(ticket || '')
  )
    throw Error('Pase de reproducción inválido');
  return url;
}

function torboxMedia(value) {
  const url = URL.parse(value);
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    url.hostname === 'api.torbox.app' ||
    !/\.(?:tb-cdn\.(?:cx|earth|io|pw|sh|st|to)|torbox\.app)$/.test(url.hostname)
  )
    throw Error('Link directo de TorBox inválido');
  return url;
}

function interval(value) {
  const parts = /^bytes (\d{1,15})-(\d{1,15})\/(\d{1,15})$/.exec(value || '');
  if (!parts) return null;
  const [start, end, total] = parts.slice(1).map(Number);
  return start <= end && end < total ? { start, end, total } : null;
}

async function firstBytes(response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const first = await reader.read().catch(() => ({ done: true }));
  if (first.done || !first.value.byteLength) {
    await reader.cancel().catch(() => {});
    return null;
  }
  return { reader, bytes: first.value };
}

function rangeHeaders(start, end, total, partial) {
  return {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/octet-stream',
    'Content-Length': end - start + 1,
    ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
  };
}

async function openRange(fetchMedia, offset, last, signal) {
  const range = `bytes=${offset}-${last ?? ''}`;
  const response = await fetchMedia(null, range, signal);
  const bounds = response.status === 206 && interval(response.headers.get('Content-Range'));
  if (
    bounds &&
    bounds.start === offset &&
    bounds.end === Math.min(last ?? Infinity, bounds.total - 1)
  ) {
    const first = await firstBytes(response);
    if (first) return { ...bounds, ...first };
  } else {
    await response.body?.cancel().catch(() => {});
  }
  return null;
}

async function blockRange(fetchMedia, start, end, signal, allowJson) {
  const range = `bytes=${start}-${end}`;
  const response = await fetchMedia('binary', range, signal);
  const bounds = response.status === 200 && interval(response.headers.get('X-Nuve-Range'));
  if (!bounds || bounds.start !== start || bounds.end !== Math.min(end, bounds.total - 1)) {
    await response.body?.cancel().catch(() => {});
    if (allowJson) return jsonRange(fetchMedia, start, end, signal);
    throw Error('El origen no devolvió el rango solicitado');
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== bounds.end - start + 1) {
    if (allowJson) return jsonRange(fetchMedia, start, end, signal);
    throw Error('El rango llegó incompleto');
  }
  return { ...bounds, bytes };
}

async function jsonRange(fetchMedia, start, end, signal) {
  const response = await fetchMedia('chunk', `bytes=${start}-${end}`, signal);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Error('El origen no devolvió el rango solicitado');
  }
  const data = await response.json();
  const bounds = interval(`bytes ${data.start}-${data.end}/${data.total}`);
  if (
    !bounds ||
    bounds.start !== start ||
    bounds.end !== Math.min(end, bounds.total - 1) ||
    typeof data.bytes !== 'string' ||
    data.bytes.length > 4 * Math.ceil((end - start + 1) / 3)
  )
    throw Error('El origen no devolvió el rango solicitado');
  const bytes = Buffer.from(data.bytes, 'base64');
  if (bytes.length !== bounds.end - start + 1) throw Error('El rango llegó incompleto');
  return { ...bounds, bytes };
}

async function serve(request, response, fetchMedia, signal, { directOnly, allowJson }) {
  const range = request.headers.range;
  const parts = /^bytes=(\d{1,15})-(\d{0,15})$/.exec(range || 'bytes=0-');
  const start = Number(parts?.[1]);
  const requestedEnd = parts?.[2] ? Number(parts[2]) : undefined;
  if (!parts || (requestedEnd !== undefined && requestedEnd < start)) {
    response.writeHead(416).end();
    return;
  }
  const direct = await openRange(fetchMedia, start, requestedEnd, signal).catch(() => null);
  if (direct) {
    const { reader, bytes, total, end } = direct;
    response.writeHead(range ? 206 : 200, rangeHeaders(start, end, total, range));
    try {
      if (request.method === 'HEAD') response.end();
      else
        await pipeline(
          Readable.from(
            (async function* () {
              yield bytes;
              for (;;) {
                const part = await reader.read();
                if (part.done) return;
                yield part.value;
              }
            })(),
          ),
          response,
          { signal },
        );
    } finally {
      await reader.cancel().catch(() => {});
    }
    return;
  }

  if (directOnly) {
    response.writeHead(502).end();
    return;
  }
  signal.throwIfAborted();
  const first = await blockRange(
    fetchMedia,
    start,
    Math.min(requestedEnd ?? Infinity, start + BLOCK - 1),
    signal,
    allowJson,
  );
  const end = Math.min(requestedEnd ?? Infinity, first.total - 1);
  response.writeHead(range ? 206 : 200, rangeHeaders(start, end, first.total, range));
  if (request.method === 'HEAD') response.end();
  else
    await pipeline(
      Readable.from(
        (async function* () {
          yield first.bytes;
          for (let offset = first.end + 1; offset <= end; ) {
            const part = await blockRange(
              fetchMedia,
              offset,
              Math.min(end, offset + BLOCK - 1),
              signal,
              allowJson,
            );
            if (part.total !== first.total) throw Error('Cambió el tamaño del archivo');
            yield part.bytes;
            offset = part.end + 1;
          }
        })(),
      ),
      response,
      { signal },
    );
}

async function createMediaRelay(fetchMedia, options = {}) {
  const lifetime = new AbortController();
  const path = '/' + randomUUID();
  const server = createServer((request, response) => {
    if (request.url !== path || !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    const download = new AbortController();
    response.once('close', () => download.abort());
    void serve(
      request,
      response,
      fetchMedia,
      AbortSignal.any([lifetime.signal, download.signal]),
      options,
    ).catch(() => {
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    address: `http://127.0.0.1:${server.address().port}${path}`,
    close() {
      lifetime.abort();
      server.close();
      server.closeAllConnections();
    },
  };
}

module.exports = { APP_ORIGIN, createMediaRelay, signedMedia, torboxMedia };
