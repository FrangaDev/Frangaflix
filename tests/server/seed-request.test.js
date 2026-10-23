// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { requestSeed } from '../../src/shared/seed-request.js';

const clock = (delays) => ({
  Date,
  setTimeout: (callback, delay) => {
    delays.push(delay);
    return setTimeout(callback, 0);
  },
  clearTimeout,
});

describe('clave temporal limitada', () => {
  it('LIM-P01 respeta Retry-After y recupera la clave', async () => {
    const delays = [];
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(Response.json({ seed: 'fixture-seed' }));
    const response = await requestSeed(request, new AbortController().signal, clock(delays));
    expect(await response.json()).toEqual({ seed: 'fixture-seed' });
    expect(delays).toEqual([2000]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('LIM-N01 no insiste si el segundo intento también devuelve 429', async () => {
    const delays = [];
    const request = vi.fn(async () => new Response(null, { status: 429 }));
    const response = await requestSeed(request, new AbortController().signal, clock(delays));
    expect(response.status).toBe(429);
    expect(delays).toEqual([1000]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('LIM-N02 no anticipa una espera larga ni reintenta una cabecera inválida', async () => {
    for (const retry of ['6', '120', 'invalid']) {
      const delays = [];
      const request = vi.fn(
        async () =>
          new Response(null, {
            status: 429,
            headers: { 'Retry-After': retry },
          }),
      );
      expect((await requestSeed(request, new AbortController().signal, clock(delays))).status).toBe(
        429,
      );
      expect(delays).toEqual([]);
      expect(request).toHaveBeenCalledTimes(1);
    }
  });

  it('LIM-S01 cancelar la espera impide la segunda consulta', async () => {
    const controller = new AbortController();
    const request = vi.fn(async () => new Response(null, { status: 429 }));
    let begin;
    const started = new Promise((resolve) => {
      begin = resolve;
    });
    const environment = {
      Date,
      clearTimeout,
      setTimeout: () => {
        begin();
        return 0;
      },
    };
    const pending = requestSeed(request, controller.signal, environment);
    await started;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('LIM-N03 no reintenta un rechazo 403', async () => {
    const request = vi.fn(async () => new Response(null, { status: 403 }));
    expect((await requestSeed(request, new AbortController().signal)).status).toBe(403);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('LIM-P02 interpreta Retry-After como fecha HTTP', async () => {
    const delays = [];
    const now = Date.UTC(2026, 9, 23);
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 429,
          headers: {
            'Retry-After': new Date(now + 3000).toUTCString(),
          },
        }),
      )
      .mockResolvedValueOnce(new Response('ok'));
    const environment = { ...clock(delays), Date: { now: () => now } };
    expect((await requestSeed(request, new AbortController().signal, environment)).status).toBe(
      200,
    );
    expect(delays).toEqual([3000]);
  });
});
