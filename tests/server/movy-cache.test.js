// @ts-check
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { resolveMovySources } from '../../src/server/lib/movy-sources.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';

const vector = JSON.parse(
  readFileSync(new URL('../fixtures/movy-vectors.json', import.meta.url)),
).movie;
const html =
  '<meta name="fgx-movy-source" content="' +
  encodeURIComponent(JSON.stringify({ id: '603', seed: 'fixture-seed', body: vector })) +
  '">';
const env = {
  MOVY_BROWSER_ENABLED: 'true',
  MOVY_BROWSER_ACCOUNT: 'a'.repeat(32),
  MOVY_BROWSER_TOKEN: 'fixture-token',
};
const origin = 'https://frangaflix.test';
const params = () => new URLSearchParams({ id: '603', type: 'movie', provider: 'movy' });
const signal = () => new AbortController().signal;
function cacheFixture() {
  const entries = new Map();
  const cache = {
    match: vi.fn(async (request) => entries.get(request.url)?.clone()),
    put: vi.fn(async (request, response) => {
      entries.set(request.url, response.clone());
    }),
  };
  vi.stubGlobal('caches', { open: vi.fn(async () => cache) });
  return { cache, entries };
}
const success = () => Response.json({ success: true, result: html });

describe('caché interna de fuentes de Movy', () => {
  it('reutiliza fuentes entre consultas pero firma de nuevo para cada sesión', async () => {
    const { entries } = cacheFixture();
    const fetch = vi.fn(async () => success());
    vi.stubGlobal('fetch', fetch);
    const request = (cookie) =>
      new Request(origin + '/api/frame/stream?' + params(), {
        headers: { Cookie: SESSION_COOKIE + '=' + cookie.repeat(64) },
      });
    const first = await (await frameRoute(request('a'), env)).json();
    const secondResponse = await frameRoute(request('b'), env);
    const second = await secondResponse.json();
    expect(first.sources).toHaveLength(2);
    expect(second.sources).toHaveLength(2);
    expect(first.sources[0].signedUrl).not.toBe(second.sources[0].signedUrl);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.caches.open).toHaveBeenCalledWith('frangaflix-movy-sources-v1');
    expect([...entries.keys()].every((key) => key.startsWith(origin + '/api/frame/'))).toBe(true);
    expect(secondResponse.headers.get('Cache-Control')).toContain('no-store');
    const stored = await entries.values().next().value.json();
    expect(stored.data.sources.every((source) => !source.signedUrl)).toBe(true);
    expect(JSON.stringify(stored)).not.toMatch(/fixture-token|fixture-seed|__Host-/);
  });

  it('renueva al vencer y separa los despliegues', async () => {
    vi.useFakeTimers();
    cacheFixture();
    const fetch = vi.fn(async () => success());
    vi.stubGlobal('fetch', fetch);
    await resolveMovySources(params(), signal(), env, origin);
    await resolveMovySources(params(), signal(), env, origin);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60001);
    await resolveMovySources(params(), signal(), env, origin);
    await resolveMovySources(params(), signal(), env, 'https://other.frangaflix.test');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('no almacena límites ni respuestas fallidas', async () => {
    const { cache } = cacheFixture();
    const fetch = vi.fn(async () => new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(resolveMovySources(params(), signal(), env, origin)).rejects.toMatchObject({
        code: 'MOVY_BROWSER_LIMITED',
      });
    }
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('una caché rota no elimina fuentes y una cancelación no inicia solicitudes', async () => {
    const { cache } = cacheFixture();
    cache.match.mockRejectedValue(Error('fixture read'));
    cache.put.mockRejectedValue(Error('fixture write'));
    const fetch = vi.fn(async () => success());
    vi.stubGlobal('fetch', fetch);
    await expect(resolveMovySources(params(), signal(), env, origin)).resolves.toMatchObject({
      success: true,
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      resolveMovySources(params(), controller.signal, env, origin),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(cache.match).toHaveBeenCalledTimes(1);
  });
});
