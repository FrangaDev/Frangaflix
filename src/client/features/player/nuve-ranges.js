// @ts-check
import { retryAfterMs } from '../../../shared/seed-request.js';

const MIB = 1024 * 1024;
const FIRST_BLOCK = MIB / 4;
const BLOCK_SIZE = 2 * MIB;
const MAX_CACHE_BYTES = 12 * BLOCK_SIZE;
const RETRYABLE_STATUS = [408, 500, 502, 503, 504];
const MAX_SERVER_WAIT_MS = 12000;
const PAGES_RETRY_DELAY_MS = 4000;
const PAGES_RETRY_MARGIN_MS = 2000;
const PAGES_RETRY_BUFFER_SECONDS = (PAGES_RETRY_DELAY_MS + PAGES_RETRY_MARGIN_MS) / 1000;
const AIOSTREAMS_HOPS = ['latinobrid', 'aiostreams', 'torrentio', 'torbox_api', 'torbox_cdn'];

class RangeErrorHTTP extends Error {
  constructor(status, retryAfter, http) {
    super('No se pudo leer el rango de Nuve+');
    this.status = status;
    this.retryAfter = retryAfter;
    this.http = http;
  }
}

class IncompleteRange extends Error {
  constructor(message, expected, received) {
    super(message);
    this.expected = expected;
    this.received = received;
  }
}

function transportFailure(error) {
  if (error instanceof RangeErrorHTTP) return `http_${error.status}`;
  if (error instanceof IncompleteRange) return 'incompleto';
  if (error?.name === 'TimeoutError') return 'tiempo_agotado';
  if (error instanceof TypeError) return 'red';
  return 'respuesta_invalida';
}

function canRetry(error) {
  return error instanceof RangeErrorHTTP
    ? RETRYABLE_STATUS.includes(error.status)
    : ['incompleto', 'tiempo_agotado', 'red'].includes(transportFailure(error));
}

async function waitForBlock(pending, signal) {
  if (!signal) return pending;
  signal.throwIfAborted();
  let canceled;
  const abort = new Promise((_, reject) => {
    canceled = () => reject(signal.reason);
    signal.addEventListener('abort', canceled, { once: true });
  });
  try {
    return await Promise.race([pending, abort]);
  } finally {
    signal.removeEventListener('abort', canceled);
  }
}

/** Lector acotado que comparte los rangos entre audio, video y subtítulos. */
export function createNuveRanges(
  address,
  signal,
  onRateLimit = null,
  { sequential = false, stream = false, bufferedSeconds = () => 0 } = {},
) {
  const url = new URL(address, location.href);
  if (
    url.origin !== location.origin ||
    url.pathname !== '/api/frame/direct' ||
    !url.searchParams.has('n')
  )
    throw Error('Conexión de Nuve+ no válida');
  const binary = new URL(url);
  binary.searchParams.set('inspect', 'binary');
  const fallback = new URL(url);
  fallback.searchParams.set('inspect', 'chunk');
  const blocks = new Map();
  const prefetches = new Set();
  let throughput = 0;
  const stats = {
    binario: { solicitudes: 0, bytes: 0, ms: 0, fallos: 0, ultimoFallo: null, incompleto: null },
    bloques: { solicitudes: 0, bytes: 0, ms: 0, fallos: 0, ultimoFallo: null, reintentos: 0 },
    limiteBloqueBytes: BLOCK_SIZE,
    reduccionesPor503: 0,
    reintentosConBufer503: 0,
    ultimo503: null,
    anticipados: 0,
    aprovechados: 0,
    anticipadosCancelados: 0,
  };
  const cloudflare = sequential && stream;
  // Los tres modos usan el mismo pase de sesión. Una falla aislada de transporte
  // no debe obligar a recodificar el resto del archivo en base64.
  let partial = sequential && !cloudflare;
  let nextStreamProbe = 0;
  const cacheLimit = cloudflare ? 40 * MIB : MAX_CACHE_BYTES;
  let total,
    useBlocks = false,
    cachedBytes = 0,
    nextDemand = null;
  let retryAt = 0;
  let retryStatus = 0;
  let serverWaitFailure = null;
  let retrySmallerBlock = false;
  let limitedQueue = Promise.resolve();
  let gate, release;
  function setPaused(value) {
    if (!sequential) return;
    if (value && !gate)
      gate = new Promise((resolve) => {
        release = resolve;
      });
    else if (!value && gate) {
      gate = null;
      release();
      release = null;
    }
  }
  const waitsOnServer = (status) => status === 429 || (sequential && status === 503);

  async function fetchRange(start, end, block, active) {
    const standardRange = block || partial;
    const response = await fetch(block ? fallback : binary, {
      headers: { [standardRange ? 'Range' : 'X-Nuve-Range']: `bytes=${start}-${end - 1}` },
      cache: 'no-store',
      signal: AbortSignal.any([active, AbortSignal.timeout(15000)]),
    });
    const range = response.headers
      .get(standardRange ? 'Content-Range' : 'X-Nuve-Range')
      ?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (!response.ok || (!block && (response.status !== (partial ? 206 : 200) || !range))) {
      const status = response.status;
      const retryAfter = retryAfterMs(response.headers.get('Retry-After'), Date.now());
      const http = { httpFrangaflix: status };
      const ray = response.headers.get('CF-Ray');
      if (status === 503 && /^[0-9a-f]{12,24}-[A-Z]{3}$/i.test(ray || '')) http.ray = ray;
      if (status === 502) {
        const data = await response.json().catch(() => null);
        const upstream = data?.upstreamStatus;
        if (Number.isInteger(upstream) && upstream >= 300 && upstream <= 599)
          http.httpOrigen = upstream;
        if (AIOSTREAMS_HOPS.includes(data?.upstreamHop)) http.tramoOrigen = data.upstreamHop;
        throw new RangeErrorHTTP(http.httpOrigen ?? status, retryAfter, http);
      }
      if (sequential && status === 503 && response.headers.get('Content-Type')?.includes('json')) {
        const data = await response.json().catch(() => null);
        if (data?.code === 'MEDIA_SESSION_UNAVAILABLE') http.falloFrangaflix = 'sesion';
      } else await response.body?.cancel().catch(() => {});
      throw new RangeErrorHTTP(status, retryAfter, http);
    }
    const payload = block ? await response.json() : null;
    const [first, last, size] = block
      ? [payload?.start, payload?.end, payload?.total]
      : range.slice(1).map(Number);
    if (
      first !== start ||
      !Number.isSafeInteger(size) ||
      (total !== undefined && total !== size) ||
      size <= start ||
      last !== Math.min(end, size) - 1
    ) {
      if (!block) await response.body?.cancel();
      throw Error('El servidor devolvió otro rango de Nuve+');
    }
    const expected = last - first + 1;
    let bytes;
    if (block) {
      if (typeof payload.bytes !== 'string' || payload.bytes.length > 4 * Math.ceil(expected / 3))
        throw Error('Bloque de Nuve+ no válido');
      bytes =
        typeof Uint8Array.fromBase64 === 'function'
          ? Uint8Array.fromBase64(payload.bytes)
          : Uint8Array.from(atob(payload.bytes), (char) => char.charCodeAt(0));
    } else {
      bytes = new Uint8Array(expected);
      const reader = response.body?.getReader();
      let length = 0;
      try {
        while (reader) {
          const { value, done } = await reader.read();
          if (done) break;
          if (length + value.byteLength > expected) throw Error('Rango de Nuve+ demasiado largo');
          bytes.set(value, length);
          length += value.byteLength;
        }
      } finally {
        if (length !== expected) await reader?.cancel().catch(() => {});
        reader?.releaseLock();
      }
      if (length !== expected)
        throw new IncompleteRange('El rango de Nuve+ llegó incompleto', expected, length);
    }
    if (bytes.byteLength !== expected)
      throw new IncompleteRange('El bloque de Nuve+ llegó incompleto', expected, bytes.byteLength);
    total = size;
    if (cloudflare && !block) {
      stats.binario.modo = partial ? 'range_206' : 'rango_200';
      const delivery = response.headers.get('X-FGX-Media');
      if (delivery === 'stream' || delivery === 'buffer')
        stats.binario[delivery] = (stats.binario[delivery] || 0) + 1;
    }
    return bytes;
  }

  async function download(start, end, block, entry, retry) {
    const { active } = entry;
    const counters = block ? stats.bloques : stats.binario;
    const started = performance.now();
    counters.solicitudes++;
    if (retry > 1) stats.reintentosConBufer503++;
    try {
      const bytes = await fetchRange(start, end, block, active);
      if (sequential && !entry.subtitles && bytes.length >= MIB) {
        const speed = (bytes.length * 1000) / Math.max(1, performance.now() - started);
        throughput = throughput ? throughput * 0.7 + speed * 0.3 : speed;
      }
      counters.bytes += bytes.length;
      return bytes;
    } catch (error) {
      if (!active.aborted) {
        counters.fallos++;
        counters.ultimoFallo = transportFailure(error);
        if (sequential && !block && error instanceof IncompleteRange)
          stats.binario.incompleto = { esperados: error.expected, recibidos: error.received };
        if (waitsOnServer(error.status)) {
          const now = Date.now();
          retryStatus = error.status;
          const pagesPlayback = error.http.httpFrangaflix === 503 && !entry.subtitles;
          const playback503 = retryStatus === 503 && !entry.subtitles;
          const reserve = (cloudflare ? playback503 : pagesPlayback) ? bufferedSeconds() : 0;
          let delay = error.retryAfter ?? (retryStatus === 429 ? 3000 : 1000);
          if (reserve >= PAGES_RETRY_BUFFER_SECONDS && (error.retryAfter === null || retry > 0))
            delay = Math.max(delay, PAGES_RETRY_DELAY_MS);
          retryAt = Math.max(retryAt, now + Math.max(1000, delay));
          const wait = retryAt - now;
          const canRetryWithBuffer =
            retry < (cloudflare ? 3 : 2) &&
            reserve >= PAGES_RETRY_BUFFER_SECONDS &&
            wait + PAGES_RETRY_MARGIN_MS <= reserve * 1000;
          if (retryStatus === 503) {
            stats.ultimo503 = {
              inicio: start,
              bytes: end - start,
              archivoBytes: total ?? null,
              lectura: entry.subtitles ? 'subtitulos' : 'audio_video',
              transporte: block ? 'bloques' : 'binario',
              reintento: Boolean(retry),
              esperaMs: wait,
              ...error.http,
            };
          }
          if ((retry && !canRetryWithBuffer) || wait > MAX_SERVER_WAIT_MS)
            serverWaitFailure = error;
          cancelPrefetches();
          if (!serverWaitFailure) {
            onRateLimit?.(retryAt);
            if (
              sequential &&
              (error.http.httpOrigen === 503 ||
                (cloudflare && pagesPlayback && !error.http.falloFrangaflix && !retry)) &&
              !entry.subtitles &&
              end - start > MIB
            ) {
              stats.limiteBloqueBytes = MIB;
              stats.reduccionesPor503++;
              retrySmallerBlock = true;
              // La lectura vuelve a ubicar los bytes pedidos en un bloque más chico.
              return null;
            }
          }
        }
      }
      throw error;
    } finally {
      counters.ms += Math.round(performance.now() - started);
    }
  }

  function scheduledDownload(start, end, block, entry) {
    const { active } = entry;
    if (!retryAt && !sequential) return download(start, end, block, entry, 0);
    const next = limitedQueue.then(async () => {
      while (!serverWaitFailure && Date.now() < retryAt) {
        let timer;
        try {
          await waitForBlock(
            new Promise((resolve) => {
              timer = setTimeout(resolve, retryAt - Date.now());
            }),
            active,
          );
        } finally {
          clearTimeout(timer);
        }
      }
      while (gate) await waitForBlock(gate, active);
      active.throwIfAborted();
      if (entry.consumers && !entry.consumers.some((s) => !s?.aborted))
        throw new DOMException('Salto reemplazado', 'AbortError');
      if (serverWaitFailure) throw serverWaitFailure;
      if (sequential && end - start > stats.limiteBloqueBytes) return null;
      // La próxima lectura de audio o video cuenta como el reintento del 503.
      if (!entry.subtitles && retrySmallerBlock) {
        entry.retries = 1;
        retrySmallerBlock = false;
      }
      return download(start, end, block, entry, entry.retries);
    });
    limitedQueue = next.catch(() => {});
    return next;
  }

  async function request(start, end, block, entry) {
    for (;;) {
      try {
        return await scheduledDownload(start, end, block, entry);
      } catch (error) {
        if (!waitsOnServer(error.status) || serverWaitFailure) throw error;
        if (sequential && entry.subtitles && error.status === 503) throw error;
        entry.active.throwIfAborted();
        entry.retries++;
      }
    }
  }

  async function requestSmallChunk(start, end, entry) {
    try {
      return await request(start, end, true, entry);
    } catch (error) {
      entry.active.throwIfAborted();
      if (error.name === 'AbortError') throw error;
      if (waitsOnServer(error.status) || !canRetry(error)) throw error;
      stats.bloques.reintentos++;
      return request(start, end, true, entry);
    }
  }

  async function fetchBlock(start, end, entry) {
    if (cloudflare && nextStreamProbe && Date.now() >= nextStreamProbe) {
      nextStreamProbe = 0;
      useBlocks = false;
      partial = false;
    }
    while (!useBlocks) {
      try {
        return await request(start, end, false, entry);
      } catch (error) {
        entry.active.throwIfAborted();
        if (error.name === 'AbortError') throw error;
        if (
          waitsOnServer(error.status) ||
          [401, 403, 404, 416].includes(error.status) ||
          (!sequential && error.status === 400)
        )
          throw error;
        if (error.status === 504 && end - start > MIB) {
          stats.limiteBloqueBytes = MIB;
          return null;
        }
        if (cloudflare && !partial) {
          nextStreamProbe = Date.now() + 60000;
          partial = true;
          continue;
        }
        useBlocks = true;
        if (cloudflare) stats.limiteBloqueBytes = MIB;
      }
    }
    if (end - start <= MIB) return requestSmallChunk(start, end, entry);
    if (stats.limiteBloqueBytes === MIB) return null;
    try {
      return await request(start, end, true, entry);
    } catch (error) {
      entry.active.throwIfAborted();
      if (error.name === 'AbortError') throw error;
      if (waitsOnServer(error.status) || !canRetry(error)) throw error;
      // Cada lector vuelve a ubicar los bytes en la cuadrícula de 1 MiB.
      stats.limiteBloqueBytes = MIB;
      return null;
    }
  }

  const keyOf = (first, size) => `${first}:${size}`;
  const aligned = (at, size) => FIRST_BLOCK + Math.floor((at - FIRST_BLOCK) / size) * size;
  function forget(key, entry) {
    if (blocks.get(key) !== entry) return;
    blocks.delete(key);
    cachedBytes -= entry.size;
  }

  function blockAt(first, size, anticipated = false, subtitles = false, consumer = null) {
    const key = keyOf(first, size);
    let entry = blocks.get(key);
    if (entry) {
      blocks.delete(key);
      if (!subtitles) entry.subtitles = false;
    } else {
      const controller = anticipated ? new AbortController() : null;
      const active = controller ? AbortSignal.any([signal, controller.signal]) : signal;
      entry = {
        key,
        size,
        anticipated,
        controller,
        active,
        subtitles,
        retries: 0,
        bytes: null,
        pending: null,
      };
      if (anticipated) prefetches.add(entry);
      cachedBytes += size;
      entry.pending = fetchBlock(first, Math.min(total ?? Infinity, first + size), entry).then(
        (bytes) => {
          prefetches.delete(entry);
          entry.bytes = bytes;
          entry.consumers = null;
          if (!bytes) forget(key, entry);
          return bytes;
        },
        (error) => {
          prefetches.delete(entry);
          forget(key, entry);
          throw error;
        },
      );
      entry.pending.catch(() => {});
    }
    if (sequential && !entry.bytes) {
      entry.consumers ??= [];
      if (!entry.consumers.includes(consumer)) entry.consumers.push(consumer);
    }
    blocks.set(key, entry);
    while (cachedBytes > cacheLimit) {
      const entries = blocks.entries();
      let [oldest, oldestEntry] = entries.next().value;
      // Los saltos vuelven a leer la cabecera. Reservarla dentro del mismo presupuesto.
      if (sequential && oldest === keyOf(0, FIRST_BLOCK) && blocks.size > 1)
        [oldest, oldestEntry] = entries.next().value;
      forget(oldest, oldestEntry);
    }
    if (!anticipated && entry.anticipated) {
      entry.anticipated = false;
      stats.aprovechados++;
    }
    return entry.pending;
  }

  function anticipate(first, streaming) {
    if (total === undefined || retryAt || sequential) return;
    const size = stats.limiteBloqueBytes;
    // Tras un timeout los rangos se reducen a 1 MiB. Mantener hasta 4 MiB en
    // curso evita perder capacidad por las esperas entre rangos más chicos.
    const limit = streaming && !useBlocks ? (2 * BLOCK_SIZE) / size : 1;
    const last = Math.min(first + limit * size, total);
    for (let next = first; next < last && prefetches.size < limit; next += size) {
      const larger = blocks.get(keyOf(aligned(next, BLOCK_SIZE), BLOCK_SIZE));
      if (blocks.has(keyOf(next, size)) || larger?.bytes) continue;
      stats.anticipados++;
      void blockAt(next, size, true);
    }
  }

  function cancelPrefetches() {
    nextDemand = null;
    for (const entry of prefetches) {
      if (!entry.anticipated) continue;
      prefetches.delete(entry);
      forget(entry.key, entry);
      entry.controller.abort();
      stats.anticipadosCancelados++;
    }
  }

  async function size() {
    if (total === undefined) await blockAt(0, FIRST_BLOCK);
    return total;
  }

  async function read(start, end, active = null, streaming = false, subtitles = false) {
    if (start < 0 || end < start || end - start > 32 * MIB)
      throw Error('Rango de lectura de Nuve+ fuera de límite');
    const result = new Uint8Array(end - start);
    for (let at = start; at < end; ) {
      signal.throwIfAborted();
      active?.throwIfAborted();
      const large = blocks.get(keyOf(aligned(at, BLOCK_SIZE), BLOCK_SIZE));
      const size =
        at < FIRST_BLOCK ? FIRST_BLOCK : large?.bytes ? BLOCK_SIZE : stats.limiteBloqueBytes;
      const first = at < FIRST_BLOCK ? 0 : aligned(at, size);
      const next = first + size;
      const pending = blockAt(first, size, false, subtitles, active);
      if (first === nextDemand || Math.min(end, next) - first >= size / 2)
        anticipate(next, streaming);
      nextDemand = next;
      const block = await waitForBlock(pending, active);
      if (!block) continue;
      const bytes = block.subarray(at - first, end - first);
      if (!bytes.length) throw Error('Rango de Nuve+ incompleto');
      result.set(bytes, at - start);
      at += bytes.length;
    }
    return result;
  }

  return {
    cancelPrefetches,
    setPaused,
    bytesPerSecond: () => throughput,
    size,
    read,
    subtitles: { size, read: (start, end, signal) => read(start, end, signal, false, sequential) },
    stats: () => ({
      ...stats,
      binario: { ...stats.binario },
      bloques: { ...stats.bloques },
      ultimo503: stats.ultimo503 && { ...stats.ultimo503 },
      ...(retryStatus === 429
        ? { limiteSolicitudes: { hasta: retryAt, agotado: Boolean(serverWaitFailure) } }
        : {}),
      ...(retryStatus === 503
        ? { esperaServicio: { hasta: retryAt, agotado: Boolean(serverWaitFailure) } }
        : {}),
    }),
  };
}
