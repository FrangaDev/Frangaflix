// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createQueryPool } from '../../src/client/features/player/query-pool.js';

describe('consultas compartidas de Movy', () => {
  it('comparte la consulta sin que cancelar un consumidor cancele al otro', async () => {
    const pool = createQueryPool();
    let complete;
    let upstream;
    const run = vi.fn((signal) => {
      upstream = signal;
      return new Promise((resolve) => {
        complete = resolve;
      });
    });
    const first = new AbortController();
    const second = new AbortController();
    const a = pool('movie:603', first.signal, run);
    const b = pool('movie:603', second.signal, run);
    await Promise.resolve();
    const cancelled = expect(a).rejects.toMatchObject({ name: 'AbortError' });
    first.abort();
    await cancelled;
    expect(upstream.aborted).toBe(false);
    complete({ sources: ['fixture'] });
    await expect(b).resolves.toEqual({ sources: ['fixture'] });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('cancela la solicitud cuando salen todos y permite una nueva consulta', async () => {
    const pool = createQueryPool();
    const controller = new AbortController();
    let upstream;
    const run = vi.fn((signal) => {
      upstream = signal;
      return new Promise((resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      );
    });
    const pending = pool('movie:603', controller.signal, run);
    await Promise.resolve();
    const cancelled = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await cancelled;
    expect(upstream.aborted).toBe(true);
    await expect(pool('movie:603', new AbortController().signal, async () => 'new')).resolves.toBe(
      'new',
    );
  });

  it('no comparte títulos distintos ni conserva un rechazo', async () => {
    const pool = createQueryPool();
    const run = vi.fn(async () => {
      throw Error('fixture failure');
    });
    const signal = new AbortController().signal;
    await expect(pool('603', signal, run)).rejects.toThrow('fixture failure');
    await expect(pool('603', signal, async () => 603)).resolves.toBe(603);
    const calls = vi.fn(async () => 'ok');
    await Promise.all([pool('604', signal, calls), pool('605', signal, calls)]);
    expect(calls).toHaveBeenCalledTimes(2);
  });
});
