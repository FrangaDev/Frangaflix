// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNuveRanges } from '../../src/client/features/player/nuve-ranges.js';

afterEach(() => vi.unstubAllGlobals());

describe('lectura de rangos de Nuve+', () => {
  it('mantiene una sola lectura anticipada y reutiliza sus bytes al avanzar', async () => {
    const first = 256 * 1024;
    const block = 2 * 1024 * 1024;
    const total = first + 4 * block;
    const pending = new Map();
    const fetch = vi.fn((_url, { headers }) => {
      const [start, end] = headers.Range.slice(6).split('-').map(Number);
      return new Promise((resolve) => {
        pending.set(start, () =>
          resolve(
            new Response(new Uint8Array(end - start + 1).fill(start ? 1 : 2), {
              status: 206,
              headers: { 'Content-Range': `bytes ${start}-${end}/${total}` },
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
    const read = ranges.read(first, first + 1);
    expect([...pending.keys()]).toEqual([0, first, first + block]);
    pending.get(first)();
    expect(await read).toEqual(new Uint8Array([1]));

    const prefetched = ranges.read(first + block, first + block + 1);
    expect(fetch).toHaveBeenCalledTimes(3);
    pending.get(first + block)();
    expect(await prefetched).toEqual(new Uint8Array([1]));
    expect(ranges.stats()).toMatchObject({
      anticipados: 1,
      aprovechados: 1,
      binario: { solicitudes: 3, bytes: first + 2 * block, fallos: 0 },
    });
  });
});
