// @ts-check

const MIB = 1024 * 1024;
const FIRST_BLOCK = MIB / 4;
const BLOCK_SIZE = 2 * MIB;
const MAX_BLOCKS = 12;
const RETRYABLE_STATUS = [408, 500, 502, 503, 504];

class RangeErrorHTTP extends Error {
  constructor(status) {
    super('No se pudo leer el rango de Nuve+');
    this.status = status;
  }
}

class IncompleteRange extends Error {}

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
export function createNuveRanges(address, signal) {
  const url = new URL(address, location.href);
  if (
    url.origin !== location.origin ||
    url.pathname !== '/api/frame/direct' ||
    !url.searchParams.has('n')
  )
    throw Error('Conexión de Nuve+ no válida');
  const fallback = new URL(url);
  fallback.searchParams.set('inspect', 'chunk');
  const blocks = new Map();
  const stats = {
    binario: { solicitudes: 0, bytes: 0, ms: 0, fallos: 0, ultimoFallo: null },
    bloques: { solicitudes: 0, bytes: 0, ms: 0, fallos: 0, ultimoFallo: null, reintentos: 0 },
    limiteBloqueBytes: BLOCK_SIZE,
    anticipados: 0,
    aprovechados: 0,
  };
  let total,
    useBlocks = false,
    overlappingChunks = false,
    prefetching = false,
    lastDemand = null;

  async function fetchRange(start, end, block) {
    const response = await fetch(block ? fallback : url, {
      headers: { Range: `bytes=${start}-${end - 1}` },
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    const range = response.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (!response.ok || (!block && (response.status !== 206 || !range))) {
      const status = response.status;
      if (block && status === 502) {
        const data = await response.json().catch(() => null);
        const upstream = data?.upstreamStatus;
        throw new RangeErrorHTTP(
          Number.isInteger(upstream) && upstream >= 300 && upstream <= 599 ? upstream : status,
        );
      }
      await response.body?.cancel().catch(() => {});
      throw new RangeErrorHTTP(status);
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
      bytes = Uint8Array.from(atob(payload.bytes), (char) => char.charCodeAt(0));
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
      if (length !== expected) throw new IncompleteRange('El rango de Nuve+ llegó incompleto');
    }
    if (bytes.byteLength !== expected)
      throw new IncompleteRange('El bloque de Nuve+ llegó incompleto');
    total = size;
    return bytes;
  }

  async function request(start, end, block) {
    const counters = block ? stats.bloques : stats.binario;
    const started = performance.now();
    counters.solicitudes++;
    try {
      const bytes = await fetchRange(start, end, block);
      counters.bytes += bytes.length;
      return bytes;
    } catch (error) {
      if (!signal.aborted) {
        counters.fallos++;
        counters.ultimoFallo = transportFailure(error);
      }
      throw error;
    } finally {
      counters.ms += Math.round(performance.now() - started);
    }
  }

  async function requestSmallChunk(start, end) {
    try {
      return await request(start, end, true);
    } catch (error) {
      signal.throwIfAborted();
      if (!canRetry(error)) throw error;
      stats.bloques.reintentos++;
      return request(start, end, true);
    }
  }

  async function fetchBlock(start, end) {
    if (!useBlocks) {
      try {
        return await request(start, end, false);
      } catch (error) {
        signal.throwIfAborted();
        if ([400, 401, 403, 404, 416].includes(error.status)) throw error;
        useBlocks = true;
      }
    }
    if (end - start <= MIB) return requestSmallChunk(start, end);
    if (stats.limiteBloqueBytes === BLOCK_SIZE) {
      try {
        return await request(start, end, true);
      } catch (error) {
        signal.throwIfAborted();
        if (!canRetry(error)) throw error;
        // Conserva la alineación del caché y limita las siguientes solicitudes al origen.
        stats.limiteBloqueBytes = MIB;
      }
    }
    const middle = start + MIB;
    let head, tail;
    if (total === undefined || overlappingChunks) {
      head = await requestSmallChunk(start, middle);
      if (total <= middle) return head;
      tail = await requestSmallChunk(middle, Math.min(end, total));
    } else {
      overlappingChunks = true;
      try {
        // Solo un bloque por fuente puede solapar sus tramos, incluso durante la precarga.
        const [left, right] = await Promise.allSettled([
          requestSmallChunk(start, middle),
          requestSmallChunk(middle, Math.min(end, total)),
        ]);
        if (left.status === 'rejected') throw left.reason;
        if (right.status === 'rejected') throw right.reason;
        head = left.value;
        tail = right.value;
      } finally {
        overlappingChunks = false;
      }
    }
    const bytes = new Uint8Array(head.length + tail.length);
    bytes.set(head);
    bytes.set(tail, head.length);
    return bytes;
  }

  const blockSize = (first) => (first === 0 ? FIRST_BLOCK : BLOCK_SIZE);
  function blockAt(first, anticipated = false) {
    const cached = blocks.get(first);
    blocks.delete(first);
    const entry = cached || {
      pending: fetchBlock(first, Math.min(total ?? Infinity, first + blockSize(first))),
      anticipated,
    };
    blocks.set(first, entry);
    if (!cached)
      entry.pending.catch(() => {
        if (blocks.get(first) === entry) blocks.delete(first);
      });
    if (blocks.size > MAX_BLOCKS) blocks.delete(blocks.keys().next().value);
    if (!anticipated && entry.anticipated) {
      entry.anticipated = false;
      stats.aprovechados++;
    }
    return entry.pending;
  }

  function anticipate(next) {
    if (prefetching || total === undefined || next >= total || blocks.has(next)) return;
    prefetching = true;
    stats.anticipados++;
    // Un solo rango por delante y el mismo caché que usa la lectura bajo demanda.
    const finished = () => {
      prefetching = false;
    };
    void blockAt(next, true).then(finished, finished);
  }

  return {
    async size() {
      if (total === undefined) await blockAt(0);
      return total;
    },
    async read(start, end, active = null) {
      if (start < 0 || end < start || end - start > 32 * MIB)
        throw Error('Rango de lectura de Nuve+ fuera de límite');
      const result = new Uint8Array(end - start);
      for (let at = start; at < end; ) {
        signal.throwIfAborted();
        active?.throwIfAborted();
        const first =
          at < FIRST_BLOCK
            ? 0
            : FIRST_BLOCK + Math.floor((at - FIRST_BLOCK) / BLOCK_SIZE) * BLOCK_SIZE;
        const next = first + blockSize(first);
        const pending = blockAt(first);
        const consecutive = lastDemand !== null && first === lastDemand + blockSize(lastDemand);
        if (consecutive || Math.min(end, next) - first >= blockSize(first) / 2) anticipate(next);
        lastDemand = first;
        const block = await waitForBlock(pending, active);
        const bytes = block.subarray(at - first, end - first);
        if (!bytes.length) throw Error('Rango de Nuve+ incompleto');
        result.set(bytes, at - start);
        at += bytes.length;
      }
      return result;
    },
    stats: () => ({ ...stats, binario: { ...stats.binario }, bloques: { ...stats.bloques } }),
  };
}
