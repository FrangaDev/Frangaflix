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
function browserUpstream(handler) {
  const browser = vi.fn(handler);
  const direct = vi.fn(async () => new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', (value) =>
    new URL(value).hostname === 'api.cloudflare.com' ? browser() : direct(),
  );
  return { browser, direct };
}

describe('caché interna de fuentes de Movy', () => {
  it('reutiliza fuentes entre consultas pero firma de nuevo para cada sesión', async () => {
    const { entries } = cacheFixture();
    const { browser, direct } = browserUpstream(async () => success());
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
    expect(browser).toHaveBeenCalledTimes(1);
    expect(direct).toHaveBeenCalledTimes(1);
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
    const { browser } = browserUpstream(async () => success());
    await resolveMovySources(params(), signal(), env, origin);
    await resolveMovySources(params(), signal(), env, origin);
    expect(browser).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60001);
    await resolveMovySources(params(), signal(), env, origin);
    await resolveMovySources(params(), signal(), env, 'https://other.frangaflix.test');
    expect(browser).toHaveBeenCalledTimes(3);
  });

  it('omite el proxy pausado de Movy y conserva la conexión firmada', async () => {
    const { entries } = cacheFixture();
    const eligible = 'https://sun1.warmsquare.top/fixture/master.m3u8';
    const unknown = 'https://sun1.warmsquare.top.test/fixture/master.m3u8';
    entries.set(
      origin + '/api/frame/__movy-cache/movie/603',
      Response.json({
        expiresAt: Date.now() + 60_000,
        data: { success: true, provider: 'movy', sources: [{ url: eligible }, { url: unknown }] },
      }),
    );
    const request = new Request(origin + '/api/frame/stream?' + params(), {
      headers: { Cookie: SESSION_COOKIE + '=' + 'a'.repeat(64) },
    });
    const { sources } = await (await frameRoute(request, env)).json();
    expect(sources[0].frameUrl).toBeUndefined();
    expect(sources[0].signedUrl).toContain('/api/frame/direct');
    expect(sources[1].frameUrl).toBeUndefined();
  });

  it('no almacena límites ni respuestas fallidas', async () => {
    const { cache } = cacheFixture();
    const { browser } = browserUpstream(async () => new Response(null, { status: 429 }));
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(resolveMovySources(params(), signal(), env, origin)).rejects.toMatchObject({
        code: 'MOVY_BROWSER_LIMITED',
      });
    }
    expect(browser).toHaveBeenCalledTimes(2);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('una caché rota no elimina fuentes y una cancelación no inicia solicitudes', async () => {
    const { cache } = cacheFixture();
    cache.match.mockRejectedValue(Error('fixture read'));
    cache.put.mockRejectedValue(Error('fixture write'));
    const { browser } = browserUpstream(async () => success());
    await expect(resolveMovySources(params(), signal(), env, origin)).resolves.toMatchObject({
      success: true,
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      resolveMovySources(params(), controller.signal, env, origin),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(browser).toHaveBeenCalledTimes(1);
    expect(cache.match).toHaveBeenCalledTimes(1);
  });
});

it('Movy separa cada episodio sin necesitar Browser Run', async () => {
  const { entries } = cacheFixture();
  for (const episode of ['1', '2']) {
    entries.set(
      origin + '/api/frame/__movy-cache/tv/1396/1/' + episode,
      Response.json({
        expiresAt: Date.now() + 60000,
        data: {
          success: true,
          provider: 'movy',
          sources: [{ url: 'https://example.test/' + episode }],
        },
      }),
    );
  }
  for (const episode of ['2', '1']) {
    const data = await resolveMovySources(
      new URLSearchParams({ type: 'tv', id: '1396', season: '1', episode }),
      signal(),
      {},
      origin,
    );
    expect(data.sources[0].url).toBe('https://example.test/' + episode);
  }
});
