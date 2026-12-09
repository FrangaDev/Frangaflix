// @ts-check

const MIB = 1024 * 1024;
const BLOCK_SIZE = 2 * MIB;
const MAX_BLOCKS = 12;

class RangeErrorHTTP extends Error {
  constructor(status) {
    super('No se pudo leer el rango de Nuve+');
    this.status = status;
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
  let total,
    useBlocks = false;

  async function request(start, end, block) {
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
        throw new RangeErrorHTTP(data?.upstreamStatus || status);
      }
      await response.body?.cancel();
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
      if (length !== expected) throw Error('El rango de Nuve+ llegó incompleto');
    }
    if (bytes.byteLength !== expected) throw Error('El bloque de Nuve+ llegó incompleto');
    total = size;
    return bytes;
  }

  async function fetchBlock(start, end) {
    if (!useBlocks) {
      try {
        return await request(start, end, false);
      } catch (error) {
        signal.throwIfAborted();
        if ([401, 403].includes(error.status)) throw error;
        useBlocks = true;
      }
    }
    try {
      return await request(start, end, true);
    } catch (error) {
      signal.throwIfAborted();
      if (![502, 503, 504].includes(error.status)) throw error;
      if (end - start <= MIB) return request(start, end, true);
      const bytes = new Uint8Array(end - start);
      bytes.set(await request(start, start + MIB, true));
      const tail = await request(start + MIB, end, true);
      bytes.set(tail, MIB);
      return bytes.subarray(0, MIB + tail.length);
    }
  }

  function blockAt(position) {
    const first = position < MIB ? 0 : MIB + Math.floor((position - MIB) / BLOCK_SIZE) * BLOCK_SIZE;
    const cached = blocks.get(first);
    blocks.delete(first);
    const pending =
      cached || fetchBlock(first, Math.min(total ?? Infinity, first + (first ? BLOCK_SIZE : MIB)));
    blocks.set(first, pending);
    if (!cached)
      pending.catch(() => {
        if (blocks.get(first) === pending) blocks.delete(first);
      });
    if (blocks.size > MAX_BLOCKS) blocks.delete(blocks.keys().next().value);
    return { first, pending };
  }

  return {
    async size() {
      if (total === undefined) await blockAt(0).pending;
      return total;
    },
    async read(start, end) {
      if (start < 0 || end < start || end - start > 32 * MIB)
        throw Error('Rango de lectura de Nuve+ fuera de límite');
      const result = new Uint8Array(end - start);
      for (let at = start; at < end; ) {
        signal.throwIfAborted();
        const { first, pending } = blockAt(at);
        const block = await pending;
        const bytes = block.subarray(at - first, end - first);
        if (!bytes.length) throw Error('Rango de Nuve+ incompleto');
        result.set(bytes, at - start);
        at += bytes.length;
      }
      return result;
    },
  };
}
