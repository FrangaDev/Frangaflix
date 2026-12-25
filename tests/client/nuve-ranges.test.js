// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNuveRanges } from '../../src/client/features/player/nuve-ranges.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('lectura de rangos de Nuve+', () => {
  it.each([false, true])(
    'recupera hasta tres 503 de Pages y acota la espera si persisten (%s)',
    async (persistent) => {
      vi.useFakeTimers();
      const mib = 1024 * 1024;
      const head = mib / 4;
      const total = head + 4 * mib;
      const attempts = [];
      vi.stubGlobal('fetch', async (url, { headers }) => {
        expect(url.searchParams.get('inspect')).toBe('binary');
        const [start, end] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
        if (start > 0) {
          attempts.push([start, end - start + 1]);
          if (persistent || attempts.length <= 3)
            return new Response(null, {
              status: 503,
              headers: { 'CF-Ray': 'abcdef0123456789-EZE' },
            });
        }
        return new Response(new Uint8Array(end - start + 1).fill(9), {
          headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}`, 'X-FGX-Media': 'stream' },
        });
      });
      const ranges = createNuveRanges(
        '/api/frame/direct?n=fixture',
        new AbortController().signal,
        null,
        {
          sequential: true,
          stream: true,
          bufferedSeconds: () => 20,
        },
      );
      await ranges.size();
      const read = ranges.read(head + mib, head + mib + 1);
      const result = persistent
        ? expect(read).rejects.toMatchObject({ status: 503 })
        : expect(read).resolves.toEqual(Uint8Array.of(9));
      await vi.advanceTimersByTimeAsync(11999);
      expect(attempts).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(1);
      await result;
      expect(attempts).toEqual([[head, 2 * mib], ...Array(3).fill([head + mib, mib])]);
      expect(ranges.stats()).toMatchObject({
        binario: { stream: persistent ? 1 : 2 },
        bloques: { solicitudes: 0 },
        ultimo503: { ray: 'abcdef0123456789-EZE' },
        esperaServicio: { agotado: persistent },
        reintentosConBufer503: 2,
      });
    },
  );

  it('recupera un bloque vacío con 206 antes de recurrir a JSON', async () => {
    const get = vi.fn(async (url, { headers }) => {
      expect(url.searchParams.get('inspect')).toBe('binary');
      if (headers['X-Nuve-Range'])
        return new Response(null, { headers: { 'X-Nuve-Range': 'bytes 0-3/4' } });
      return new Response(Uint8Array.of(1, 2, 3, 4), {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-3/4' },
      });
    });
    vi.stubGlobal('fetch', get);
    const ranges = createNuveRanges(
      '/api/frame/direct?n=fixture',
      new AbortController().signal,
      null,
      { sequential: true, stream: true },
    );
    expect(await ranges.size()).toBe(4);
    expect(await ranges.read(0, 4)).toEqual(Uint8Array.of(1, 2, 3, 4));
    expect(get).toHaveBeenCalledTimes(2);
    expect(ranges.stats().binario).toMatchObject({
      modo: 'range_206',
      incompleto: { esperados: 4, recibidos: 0 },
    });
  });

  it.each([
    { streaming: false, depth: 1 },
    { streaming: true, depth: 2 },
  ])('reutiliza las lecturas anticipadas con profundidad $depth', async ({ streaming, depth }) => {
    const first = 256 * 1024;
    const block = 2 * 1024 * 1024;
    const total = first + 4 * block;
    const pending = new Map();
    const fetch = vi.fn((_url, { headers }) => {
      const [start, end] = (headers.Range || headers['X-Nuve-Range'])
        .slice(6)
        .split('-')
        .map(Number);
      return new Promise((resolve) => {
        pending.set(start, () =>
          resolve(
            new Response(new Uint8Array(end - start + 1).fill(start ? 1 : 2), {
              status: 200,
              headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
            }),
          ),
        );
      });
    });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', signal);

    const size = ranges.size();
    expect([...pending.keys()]).toEqual([0]);
    pending.get(0)();
    expect(await size).toBe(total);

    const head = ranges.read(0, 1);
    expect(await head).toEqual(new Uint8Array([2]));
    const read = ranges.read(first, first + 1, signal, streaming);
    const offsets = Array.from({ length: depth }, (_, index) => first + (index + 1) * block);
    expect([...pending.keys()]).toEqual([0, first, ...offsets]);
    pending.get(first)();
    expect(await read).toEqual(new Uint8Array([1]));

    const prefetched = ranges.read(first + block, first + block + 1, signal, streaming);
    expect(fetch).toHaveBeenCalledTimes(2 + depth);
    pending.get(first + block)();
    expect(await prefetched).toEqual(new Uint8Array([1]));
    expect(ranges.stats()).toMatchObject({
      anticipados: depth,
      aprovechados: 1,
      binario: { solicitudes: 2 + depth, bytes: first + 2 * block, fallos: 0 },
    });
  });

  it('anticipa cuatro bloques binarios de 1 MiB al continuar después de un timeout', async () => {
    const mib = 1024 * 1024;
    const first = mib / 4;
    const total = first + 9 * mib;
    const attempted = [];
    const fetch = vi.fn(async (url, { headers }) => {
      expect(url.searchParams.get('inspect')).toBe('binary');
      const [start, end] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
      attempted.push(start);
      if (end - start >= mib) return new Response(null, { status: 504 });
      return new Response(new Uint8Array(end - start + 1).fill(7), {
        headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
      });
    });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', signal);
    await ranges.size();
    const at = first + 2 * mib;
    expect(await ranges.read(at, at + 1, signal, true)).toEqual(Uint8Array.of(7));
    expect(attempted).toEqual([0, at, at]);
    expect(await ranges.read(at + mib, at + mib + 1, signal, true)).toEqual(Uint8Array.of(7));
    expect(attempted.slice(3)).toEqual(Array.from({ length: 5 }, (_, i) => at + (i + 1) * mib));
    expect(ranges.stats()).toMatchObject({ anticipados: 4, limiteBloqueBytes: mib });
  });

  it('reduce el bloque y reintenta únicamente los tramos solicitados que fallan', async () => {
    const mib = 1024 * 1024;
    const first = mib / 4;
    const total = first + 3 * mib + 13;
    const chunks = [];
    const attempted = new Set();
    const fetch = vi.fn(async (url, { headers }) => {
      const [start, end] = (headers.Range || headers['X-Nuve-Range'])
        .slice(6)
        .split('-')
        .map(Number);
      if (url.searchParams.get('inspect') === 'binary')
        return new Response(null, {
          status: 200,
          headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
        });
      chunks.push([start, end]);
      if (end - start >= mib) return new Response(null, { status: 504 });
      const retry = attempted.has(start);
      attempted.add(start);
      if (start === first && !retry) throw new DOMException('Tiempo agotado', 'TimeoutError');
      const bytes = Buffer.alloc(
        start === first + mib && !retry ? 1 : end - start + 1,
        start ? 1 : 2,
      );
      return Response.json({ start, end, total, bytes: bytes.toString('base64') });
    });
    vi.stubGlobal('fetch', fetch);
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', new AbortController().signal);

    expect(await ranges.size()).toBe(total);
    expect(await ranges.read(first, first + 1)).toEqual(Uint8Array.of(1));
    expect(await ranges.read(first + mib - 1, first + mib + 1)).toEqual(Uint8Array.of(1, 1));
    expect(await ranges.read(first + 2 * mib, first + 2 * mib + 1)).toEqual(Uint8Array.of(1));
    expect(await ranges.read(total - 1, total)).toEqual(Uint8Array.of(1));
    expect(chunks).toEqual([
      [0, first - 1],
      [first, first + 2 * mib - 1],
      [first, first + mib - 1],
      [first, first + mib - 1],
      [first + mib, first + 2 * mib - 1],
      [first + mib, first + 2 * mib - 1],
      [first + 2 * mib, total - 14],
      [total - 13, total - 1],
    ]);
    expect(ranges.stats()).toMatchObject({
      limiteBloqueBytes: mib,
      binario: { solicitudes: 1, fallos: 1, ultimoFallo: 'incompleto' },
      bloques: {
        solicitudes: 8,
        bytes: total,
        fallos: 3,
        reintentos: 2,
        ultimoFallo: 'incompleto',
      },
    });
  });

  it('en un salto usa el tramo que contiene el dato sin pedir la mitad anterior', async () => {
    const mib = 1024 * 1024;
    const first = mib / 4;
    const total = first + 2 * mib;
    const starts = [];
    vi.stubGlobal('fetch', async (url, { headers }) => {
      const [start, end] = (headers.Range || headers['X-Nuve-Range'])
        .slice(6)
        .split('-')
        .map(Number);
      if (url.searchParams.get('inspect') === 'binary')
        return new Response(null, {
          status: 200,
          headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
        });
      starts.push(start);
      if (end - start >= mib) return new Response(null, { status: 504 });
      return Response.json({
        start,
        end,
        total,
        bytes: Buffer.alloc(end - start + 1, 7).toString('base64'),
      });
    });
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', new AbortController().signal);
    await ranges.size();

    const target = first + mib + 8;
    expect(await ranges.read(target, target + 1)).toEqual(Uint8Array.of(7));
    expect(starts).toEqual([0, first, first + mib]);
    expect(await ranges.read(target + 1, target + 2)).toEqual(Uint8Array.of(7));
    expect(starts).toHaveLength(3);
  });

  it('mantiene la entrega binaria con bloques de 1 MiB ante un tiempo agotado', async () => {
    const mib = 1024 * 1024;
    const total = 8 * mib;
    const calls = [];
    vi.stubGlobal('fetch', async (url, { headers }) => {
      expect(url.searchParams.get('inspect')).toBe('binary');
      expect(headers.Range).toBeUndefined();
      const [start, last] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
      const end = Math.min(last, total - 1);
      calls.push([start, end]);
      if (end - start >= mib) return new Response(null, { status: 504 });
      return new Response(new Uint8Array(end - start + 1).fill(7), {
        headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
      });
    });
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', new AbortController().signal);
    expect(await ranges.size()).toBe(total);
    const target = 2.25 * mib + 1;
    expect(await ranges.read(target, target + 1)).toEqual(Uint8Array.of(7));
    expect(await ranges.read(target + 1, target + 2)).toEqual(Uint8Array.of(7));
    expect(calls).toEqual([
      [0, mib / 4 - 1],
      [2.25 * mib, 4.25 * mib - 1],
      [2.25 * mib, 3.25 * mib - 1],
    ]);
    expect(ranges.stats()).toMatchObject({
      limiteBloqueBytes: mib,
      binario: { solicitudes: 3, fallos: 1, ultimoFallo: 'http_504' },
      bloques: { solicitudes: 0 },
    });
  });

  it('deja de pedir bloques si el origen rechaza el acceso', async () => {
    const fetch = vi.fn((url) =>
      Promise.resolve(
        url.searchParams.get('inspect') === 'chunk'
          ? Response.json({ upstreamStatus: 403 }, { status: 502 })
          : new Response(null, { status: 502 }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', new AbortController().signal);

    await expect(ranges.size()).rejects.toMatchObject({ status: 403 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(ranges.stats().bloques).toMatchObject({ ultimoFallo: 'http_403', reintentos: 0 });
  });

  it('espera Retry-After y reintenta el mismo rango antes de descargar otros bloques', async () => {
    vi.useFakeTimers();
    const first = 256 * 1024;
    const block = 2 * 1024 * 1024;
    const total = first + 5 * block;
    const requests = [];
    let rejectRange;
    let prefetchSignal;
    const notify = vi.fn();
    vi.stubGlobal('fetch', (url, { headers, signal }) => {
      expect(url.searchParams.get('inspect')).toBe('binary');
      const [start, end] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
      const repeated = requests.includes(start);
      requests.push(start);
      if (start === first && !repeated) {
        return new Promise((resolve) => {
          rejectRange = () =>
            resolve(
              Response.json(
                { upstreamStatus: 429 },
                {
                  status: 502,
                  headers: { 'Retry-After': '2' },
                },
              ),
            );
        });
      }
      if (start === first + block && !repeated) {
        prefetchSignal = signal;
        return new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      }
      return Promise.resolve(
        new Response(new Uint8Array(end - start + 1).fill(7), {
          headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
        }),
      );
    });
    const ranges = createNuveRanges(
      '/api/frame/direct?n=fixture',
      new AbortController().signal,
      notify,
    );

    await ranges.size();
    await ranges.read(0, 1);
    const duringPlayback = ranges.read(first, first + 1);
    rejectRange();
    await vi.advanceTimersByTimeAsync(0);
    expect(prefetchSignal.aborted).toBe(true);
    expect(notify).toHaveBeenCalledWith(Date.now() + 2000);

    const afterSeek = ranges.read(first + 3 * block, first + 3 * block + 1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(requests).toEqual([0, first, first + block]);
    await vi.advanceTimersByTimeAsync(1);
    await expect(duringPlayback).resolves.toEqual(Uint8Array.of(7));
    await expect(afterSeek).resolves.toEqual(Uint8Array.of(7));
    await expect(ranges.read(0, 1)).resolves.toEqual(Uint8Array.of(7));
    expect(requests).toEqual([0, first, first + block, first, first + 3 * block]);
    expect(ranges.stats()).toMatchObject({ anticipadosCancelados: 1, bloques: { solicitudes: 0 } });
  });

  it.each([
    { retryAfter: '60', wait: 0, calls: 1 },
    { retryAfter: null, wait: 3000, calls: 2 },
  ])(
    'detiene todas las descargas al agotarse el reintento por 429 ($retryAfter)',
    async ({ retryAfter, wait, calls }) => {
      vi.useFakeTimers();
      const fetch = vi.fn(() =>
        Promise.resolve(
          new Response(null, {
            status: 429,
            headers: retryAfter ? { 'Retry-After': retryAfter } : {},
          }),
        ),
      );
      vi.stubGlobal('fetch', fetch);
      const ranges = createNuveRanges('/api/frame/direct?n=fixture', new AbortController().signal);

      const failed = expect(ranges.size()).rejects.toMatchObject({ status: 429 });
      await vi.advanceTimersByTimeAsync(wait);
      await failed;
      await expect(ranges.size()).rejects.toMatchObject({ status: 429 });
      expect(fetch).toHaveBeenCalledTimes(calls);
      expect(ranges.stats()).toMatchObject({ limiteSolicitudes: { agotado: true } });
    },
  );

  it.each([false, true])(
    'reduce los rangos de AIOStreams ante un 503 (persiste: %s)',
    async (unavailable) => {
      vi.useFakeTimers();
      const mib = 1024 * 1024;
      const first = mib / 4;
      const total = first + 8 * mib;
      const requests = [];
      let rejectRange;
      const notify = vi.fn();
      vi.stubGlobal('fetch', (url, { headers }) => {
        expect(url.searchParams.get('inspect')).toBe('binary');
        const [start, end] = headers.Range.slice(6).split('-').map(Number);
        const length = end - start + 1;
        requests.push([start, length]);
        if (start === first && length === 2 * mib) {
          return new Promise((resolve) => {
            rejectRange = () =>
              resolve(
                Response.json(
                  { upstreamStatus: 503, upstreamHop: 'torbox_cdn' },
                  {
                    status: 502,
                    headers: { 'Retry-After': '2' },
                  },
                ),
              );
          });
        }
        if (unavailable && start) return Promise.resolve(new Response(null, { status: 503 }));
        return Promise.resolve(
          new Response(new Uint8Array(end - start + 1).fill(7), {
            status: 206,
            headers: { 'Content-Range': `bytes ${start}-${end}/${total}` },
          }),
        );
      });
      const ranges = createNuveRanges(
        '/api/frame/direct?n=fixture',
        new AbortController().signal,
        notify,
        { sequential: true },
      );

      await ranges.size();
      await ranges.read(0, 1);
      const video = ranges.read(first + mib, first + mib + 1, null, true);
      const captions = ranges.read(first + 2 * mib, first + 2 * mib + 1);
      const expected = unavailable
        ? Promise.all([
            expect(video).rejects.toMatchObject({ status: 503 }),
            expect(captions).rejects.toMatchObject({ status: 503 }),
          ])
        : Promise.all([
            expect(video).resolves.toEqual(Uint8Array.of(7)),
            expect(captions).resolves.toEqual(Uint8Array.of(7)),
          ]);
      const beforeRetry = [
        [0, first],
        [first, 2 * mib],
      ];
      await vi.advanceTimersByTimeAsync(0);
      expect(requests).toEqual(beforeRetry);
      rejectRange();
      await vi.advanceTimersByTimeAsync(0);
      expect(notify).toHaveBeenCalledWith(Date.now() + 2000);
      await vi.advanceTimersByTimeAsync(1999);
      expect(requests).toEqual(beforeRetry);
      await vi.advanceTimersByTimeAsync(1);
      await expected;
      const retried = requests.slice(beforeRetry.length);
      expect(retried).toHaveLength(unavailable ? 1 : 2);
      const smallBlocks = [
        [first + mib, mib],
        [first + 2 * mib, mib],
      ];
      if (unavailable) expect(smallBlocks).toContainEqual(retried[0]);
      else expect(retried).toEqual(expect.arrayContaining(smallBlocks));
      expect(ranges.stats()).toMatchObject({
        anticipados: 0,
        bloques: { solicitudes: 0 },
        limiteBloqueBytes: mib,
        reduccionesPor503: 1,
        esperaServicio: { agotado: unavailable },
      });
      if (!unavailable)
        expect(ranges.stats().ultimo503).toMatchObject({
          httpFrangaflix: 502,
          httpOrigen: 503,
          tramoOrigen: 'torbox_cdn',
        });
    },
  );

  it('usa el bloque JSON si AIOStreams recibe un rango binario incompleto', async () => {
    const requested = vi.fn((url, { headers }) => {
      expect(headers.Range).toBe('bytes=0-262143');
      return Promise.resolve(
        url.searchParams.get('inspect') === 'binary'
          ? new Response(Uint8Array.of(7), {
              status: 206,
              headers: { 'Content-Range': 'bytes 0-3/4' },
            })
          : Response.json({ start: 0, end: 3, total: 4, bytes: 'BwcHBw==' }),
      );
    });
    vi.stubGlobal('fetch', requested);
    const ranges = createNuveRanges(
      '/api/frame/direct?n=fixture',
      new AbortController().signal,
      null,
      { sequential: true },
    );
    expect(await ranges.size()).toBe(4);
    expect(await ranges.read(2, 4)).toEqual(Uint8Array.of(7, 7));
    expect(requested.mock.calls.map(([url]) => url.searchParams.get('inspect'))).toEqual([
      'binary',
      'chunk',
    ]);
    expect(ranges.stats().binario).toMatchObject({
      ultimoFallo: 'incompleto',
      incompleto: { esperados: 4, recibidos: 1 },
    });
  });

  it.each([
    { buffer: 14.8, retryAfter: null, delay: 4000 },
    { buffer: 2, retryAfter: null, delay: 1000 },
    { buffer: 14.8, retryAfter: '2', delay: 2000 },
  ])(
    'aprovecha la reserva ante un 503 de Pages con $buffer s y espera $delay ms',
    async ({ buffer, retryAfter, delay }) => {
      vi.useFakeTimers();
      const mib = 1024 * 1024;
      const head = mib / 4;
      const total = head + 4 * mib;
      const requests = [];
      vi.stubGlobal('fetch', (_url, { headers }) => {
        const [start, end] = headers.Range.slice(6).split('-').map(Number);
        requests.push(headers.Range);
        if (requests.length === 2)
          return Promise.resolve(
            Response.json(
              { code: 'MEDIA_SESSION_UNAVAILABLE' },
              { status: 503, headers: retryAfter ? { 'Retry-After': retryAfter } : {} },
            ),
          );
        return Promise.resolve(
          new Response(new Uint8Array(end - start + 1).fill(7), {
            status: 206,
            headers: { 'Content-Range': `bytes ${start}-${end}/${total}` },
          }),
        );
      });
      const ranges = createNuveRanges(
        '/api/frame/direct?n=fixture',
        new AbortController().signal,
        null,
        { sequential: true, bufferedSeconds: () => buffer },
      );
      await ranges.size();
      const read = ranges.read(head, head + 1);
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(requests).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      await expect(read).resolves.toEqual(Uint8Array.of(7));
      expect(requests.slice(1)).toEqual(Array(2).fill(`bytes=${head}-${head + 2 * mib - 1}`));
      expect(ranges.stats()).toMatchObject({
        reduccionesPor503: 0,
        ultimo503: { httpFrangaflix: 503, falloFrangaflix: 'sesion', esperaMs: delay },
        esperaServicio: { agotado: false },
      });
    },
  );

  it.each([
    { reserve: 10, response: 200, requests: 3 },
    { reserve: 10, response: 503, requests: 3 },
    { reserve: 5, response: 200, requests: 2 },
  ])(
    'limita la recuperación del 503 de Pages con $reserve s de reserva y respuesta $response',
    async ({ reserve, response, requests }) => {
      vi.useFakeTimers();
      const first = 256 * 1024;
      const total = first + 16;
      const attempts = [];
      let buffered = 15;
      vi.stubGlobal('fetch', async (url, { headers }) => {
        const [start, end] = headers.Range.slice(6).split('-').map(Number);
        if (url.searchParams.get('inspect') === 'binary') {
          return new Response(null, {
            status: 206,
            headers: { 'Content-Range': 'bytes 0-262143/' + total },
          });
        }
        if (start > 0) {
          attempts.push(headers.Range);
          if (attempts.length === 2) buffered = reserve;
          if (attempts.length <= 2 || response === 503)
            return new Response(null, { status: 503, headers: { 'Retry-After': '1' } });
        }
        const last = Math.min(end, total - 1);
        return Response.json({
          start,
          end: last,
          total,
          bytes: Buffer.alloc(last - start + 1, 7).toString('base64'),
        });
      });
      const ranges = createNuveRanges(
        '/api/frame/direct?n=fixture',
        new AbortController().signal,
        null,
        { sequential: true, bufferedSeconds: () => buffered },
      );
      await ranges.size();
      const result = ranges.read(first, first + 1);
      const failed = requests === 2 || response === 503;
      const assertion = failed
        ? expect(result).rejects.toMatchObject({ status: 503 })
        : expect(result).resolves.toEqual(Uint8Array.of(7));
      await vi.advanceTimersByTimeAsync(1000);
      expect(attempts).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(3999);
      expect(attempts).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      await assertion;
      expect(attempts).toEqual(Array(requests).fill(`bytes=${first}-${total - 1}`));
      expect(ranges.stats()).toMatchObject({
        reintentosConBufer503: requests - 2,
        esperaServicio: { agotado: failed },
      });
      if (failed)
        await expect(ranges.read(first, first + 1)).rejects.toMatchObject({ status: 503 });
      expect(attempts).toHaveLength(requests);
    },
  );

  it('detiene AIOStreams cuando persiste un 503 y conserva la espera del origen', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 503 })));
    vi.stubGlobal('fetch', fetch);
    const ranges = createNuveRanges(
      '/api/frame/direct?n=fixture',
      new AbortController().signal,
      null,
      { sequential: true },
    );

    const failed = expect(ranges.size()).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    await expect(ranges.size()).rejects.toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(ranges.stats()).toMatchObject({
      ultimo503: {
        inicio: 0,
        bytes: 256 * 1024,
        lectura: 'audio_video',
        reintento: true,
        httpFrangaflix: 503,
      },
      esperaServicio: { agotado: true, hasta: Date.now() + 1000 },
    });
  });

  it.each([false, true])(
    'respeta la espera del 503 de subtítulos de AIOStreams (rango compartido: %s)',
    async (shared) => {
      vi.useFakeTimers();
      const mib = 1024 * 1024;
      const first = mib / 4;
      const tail = first + 2 * mib;
      const total = tail + mib / 2;
      const requests = [];
      let failSubtitles;
      vi.stubGlobal('fetch', (_url, { headers }) => {
        const [start, end] = headers.Range.slice(6).split('-').map(Number);
        requests.push(start);
        if (start === tail && !failSubtitles) {
          return new Promise((resolve) => {
            failSubtitles = () =>
              resolve(new Response(null, { status: 503, headers: { 'Retry-After': '2' } }));
          });
        }
        return Promise.resolve(
          new Response(new Uint8Array(end - start + 1).fill(7), {
            status: 206,
            headers: { 'Content-Range': `bytes ${start}-${end}/${total}` },
          }),
        );
      });
      const ranges = createNuveRanges(
        '/api/frame/direct?n=fixture',
        new AbortController().signal,
        null,
        { sequential: true },
      );
      await ranges.size();
      const captions = ranges.subtitles.read(tail, tail + 1);
      const captionResult = shared
        ? expect(captions).resolves.toEqual(Uint8Array.of(7))
        : expect(captions).rejects.toMatchObject({ status: 503 });
      await vi.advanceTimersByTimeAsync(0);
      const at = shared ? tail : first;
      const video = ranges.read(at, at + 1);
      failSubtitles();
      await vi.advanceTimersByTimeAsync(1999);
      expect(requests).toEqual([0, tail]);
      await vi.advanceTimersByTimeAsync(1);
      await captionResult;
      await expect(video).resolves.toEqual(Uint8Array.of(7));
      expect(requests).toEqual([0, tail, at]);
      expect(ranges.stats()).toMatchObject({
        reduccionesPor503: 0,
        ultimo503: {
          inicio: tail,
          bytes: mib / 2,
          archivoBytes: total,
          lectura: shared ? 'audio_video' : 'subtitulos',
          transporte: 'binario',
          reintento: false,
          esperaMs: 2000,
        },
        esperaServicio: { agotado: false },
      });
    },
  );

  it('cancela la espera del 429 al cerrar la fuente', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 429 })));
    vi.stubGlobal('fetch', fetch);
    const life = new AbortController();
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', life.signal);
    const canceled = expect(ranges.size()).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(1);
    life.abort();
    await canceled;
    await vi.advanceTimersByTimeAsync(8000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('cancela la espera de un lector y comparte el bloque pendiente con el siguiente', async () => {
    const first = 256 * 1024;
    const total = first + 2 * 1024 * 1024;
    let release;
    let downloadSignal;
    const fetch = vi.fn((_url, { headers, signal }) => {
      const [start, end] = (headers.Range || headers['X-Nuve-Range'])
        .slice(6)
        .split('-')
        .map(Number);
      const response = () =>
        new Response(new Uint8Array(end - start + 1).fill(7), {
          status: 200,
          headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
        });
      if (!start) return Promise.resolve(response());
      downloadSignal = signal;
      return new Promise((resolve) => {
        release = () => resolve(response());
      });
    });
    vi.stubGlobal('fetch', fetch);
    const life = new AbortController();
    const old = new AbortController();
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', life.signal);
    await ranges.size();

    const obsolete = ranges.read(first, first + 1, old.signal);
    old.abort();
    await expect(obsolete).rejects.toBe(old.signal.reason);
    expect(downloadSignal.aborted).toBe(false);
    const current = ranges.read(first, first + 1);
    expect(fetch).toHaveBeenCalledTimes(2);
    release();
    expect(await current).toEqual(Uint8Array.of(7));
    expect(ranges.stats().binario.fallos).toBe(0);
  });

  it('libera las precargas abandonadas en un salto y conserva las lecturas solicitadas', async () => {
    const mib = 1024 * 1024;
    const first = mib / 4;
    const block = 2 * mib;
    const total = first + 9 * block;
    const downloads = new Map();
    const fetch = vi.fn((url, { headers, signal }) => {
      expect(url.searchParams.get('inspect')).toBe('binary');
      const [start, end] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        downloads.set(start, {
          signal,
          finish: () =>
            resolve(
              new Response(new Uint8Array(end - start + 1).fill(7), {
                headers: { 'X-Nuve-Range': `bytes ${start}-${end}/${total}` },
              }),
            ),
        });
      });
    });
    vi.stubGlobal('fetch', fetch);
    const source = new AbortController().signal;
    const oldConversion = new AbortController();
    const ranges = createNuveRanges('/api/frame/direct?n=fixture', source);
    const size = ranges.size();
    downloads.get(0).finish();
    await size;
    await ranges.read(0, 1);

    const old = ranges.read(first, first + 1, oldConversion.signal, true);
    const needed = ranges.read(first + block, first + block + 1, source, true);
    const abandoned = first + 2 * block;
    const obsolete = downloads.get(abandoned);
    oldConversion.abort();
    ranges.cancelPrefetches();
    await expect(old).rejects.toBe(oldConversion.signal.reason);
    expect(obsolete.signal.aborted).toBe(true);
    expect(downloads.get(first).signal.aborted).toBe(false);
    expect(downloads.get(first + block).signal.aborted).toBe(false);

    const target = first + 6 * block;
    const seek = ranges.read(target, target + 1, source, true);
    const ahead = ranges.read(target + block, target + block + 1, source, true);
    expect(downloads.has(target + 2 * block)).toBe(true);
    downloads.get(target).finish();
    downloads.get(target + block).finish();
    downloads.get(target + 2 * block).finish();
    downloads.get(first).finish();
    downloads.get(first + block).finish();
    await expect(seek).resolves.toEqual(Uint8Array.of(7));
    await expect(ahead).resolves.toEqual(Uint8Array.of(7));
    await expect(needed).resolves.toEqual(Uint8Array.of(7));

    const back = ranges.read(abandoned, abandoned + 1, source);
    expect(downloads.get(abandoned)).not.toBe(obsolete);
    downloads.get(abandoned).finish();
    await expect(back).resolves.toEqual(Uint8Array.of(7));
    expect(ranges.stats()).toMatchObject({
      anticipadosCancelados: 1,
      binario: { fallos: 0 },
      bloques: { solicitudes: 0 },
    });
  });
});
it('conserva la cabecera de TorBox al superar la caché de bloques', async () => {
  const mib = 1024 * 1024;
  const starts = [];
  vi.stubGlobal('fetch', async (_, { headers }) => {
    const [start, end] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
    starts.push(start);
    return new Response(new Uint8Array(end - start + 1), {
      headers: {
        'X-Nuve-Range': 'bytes ' + start + '-' + end + '/' + 60 * mib,
        'X-FGX-Media': 'stream',
      },
    });
  });
  const ranges = createNuveRanges(
    '/api/frame/direct?n=fixture',
    new AbortController().signal,
    null,
    { sequential: true, stream: true },
  );
  await ranges.size();
  for (let i = 0; i < 22; i++) {
    const at = mib / 4 + i * 2 * mib;
    await ranges.read(at, at + 1);
  }
  await ranges.read(0, 100);
  expect(starts.filter((x) => x === 0)).toHaveLength(1);
});

it('en pausa conserva la caché, descarta saltos reemplazados y comparte el destino al reanudar', async () => {
  const starts = [];
  const mib = 1024 * 1024;
  vi.stubGlobal('fetch', async (_, { headers }) => {
    const [start, end] = headers['X-Nuve-Range'].slice(6).split('-').map(Number);
    starts.push(start);
    return new Response(new Uint8Array(end - start + 1), {
      headers: {
        'X-Nuve-Range': 'bytes ' + start + '-' + end + '/' + 60 * mib,
        'X-FGX-Media': 'stream',
      },
    });
  });
  const ranges = createNuveRanges(
    '/api/frame/direct?n=fixture',
    new AbortController().signal,
    null,
    { sequential: true, stream: true },
  );
  await ranges.size();
  ranges.setPaused(true);
  await ranges.read(0, 10);
  const job = new AbortController();
  const old = ranges.read(mib, mib + 1, job.signal);
  const target = ranges.read(4 * mib, 4 * mib + 1);
  const shared = ranges.read(4 * mib, 4 * mib + 1);
  job.abort();
  await expect(old).rejects.toMatchObject({ name: 'AbortError' });
  expect(starts).toEqual([0]);
  ranges.setPaused(false);
  await Promise.all([target, shared]);
  expect(starts).toEqual([0, 2 * mib + mib / 4]);
});
