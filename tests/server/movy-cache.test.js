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
    expect(first.movyVia).toBe('browser_run');
    expect(second.movyVia).toBe('cache');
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
    expect((await resolveMovySources(params(), signal(), env, origin)).movyVia).toBe('cache');
    expect(browser).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120000);
    await resolveMovySources(params(), signal(), env, origin);
    await resolveMovySources(params(), signal(), env, 'https://other.frangaflix.test');
    expect(browser).toHaveBeenCalledTimes(3);
  });

  it('mantiene el pase firmado sin generar enlaces de FrameXTV', async () => {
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
    expect(sources[0].signedUrl).toBeTruthy();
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
it('conserva el fallo directo y separa el 401 de Browser Run sin filtrar la respuesta', async () => {
  cacheFixture();
  browserUpstream(async () =>
    Response.json({ errors: [{ code: 10000, message: 'secret-failure' }] }, { status: 401 }),
  );
  const response = await frameRoute(
    new Request(origin + '/api/frame/stream?' + params(), {
      headers: { Cookie: SESSION_COOKIE + '=' + 'a'.repeat(64) },
    }),
    env,
  );
  const data = await response.json();
  expect(data).toMatchObject({
    code: 'MOVY_BROWSER_AUTH',
    cloudflareCode: 10000,
    upstreamStatus: 401,
    environment: 'preview',
    direct: { codigo: 'MOVY_SEED_FAILED', httpProveedor: 403 },
  });
  expect(JSON.stringify(data)).not.toMatch(/fixture-token|secret-failure/);
});

it.each([
  [true, 'preview', 'active', 'usuario_activo', 1],
  [true, 'preview', 'account', 'cuenta_activa', 2],
  [true, 'preview', 'expired', 'vencido', 1],
  [true, 'preview', 'bad', 'rechazado_en_ambos', 2],
  [true, 'preview', 'offline', 'indeterminado', 2],
  [false, 'preview', 'active', undefined, 0],
  [true, 'production', 'active', undefined, 0],
])(
  'verificación restringida de Browser Run %s %s %s',
  async (isAdmin, scope, status, expected, count) => {
    cacheFixture();
    const checks = [];
    vi.stubGlobal('fetch', async (url, options) => {
      if (!String(url).endsWith('/tokens/verify'))
        return new Response(null, {
          status: new URL(url).hostname === 'api.cloudflare.com' ? 401 : 403,
        });
      checks.push([url, options.redirect]);
      if (status === 'offline') throw Error('private');
      if (status === 'bad' || (status === 'account' && checks.length === 1))
        return Response.json({ success: false }, { status: 401 });
      return Response.json({
        success: true,
        result: { id: 'private', status: status === 'account' ? 'active' : status },
      });
    });
    const response = await frameRoute(
      new Request(origin + '/api/frame/stream?' + params(), {
        headers: { Cookie: SESSION_COOKIE + '=' + 'a'.repeat(64) },
      }),
      { ...env, ADDONS_STORAGE_SCOPE: scope },
      { isAdmin },
    );
    const data = await response.json();
    expect(data.code).toBe('MOVY_BROWSER_AUTH');
    expect(data.credentialState).toBe(expected);
    expect(checks).toEqual(
      ['user', 'accounts/' + env.MOVY_BROWSER_ACCOUNT]
        .slice(0, count)
        .map((path) => [
          'https://api.cloudflare.com/client/v4/' + path + '/tokens/verify',
          'manual',
        ]),
    );
    expect(JSON.stringify(data)).not.toMatch(/private|fixture-token/);
  },
);

it('preview utiliza el servicio privado sin credencial REST ni parámetros externos', async () => {
  cacheFixture();
  const { browser } = browserUpstream(async () => new Response(null, { status: 401 }));
  const worker = (await import('../../workers/movy-preview.js')).default;
  const quickAction = vi.fn(async () => success());
  const service = {
    fetch: async (url, options) => {
      expect(options.headers).toBeUndefined();
      expect(options.redirect).toBe('manual');
      return worker.fetch(new Request(url, options), { BROWSER: { quickAction } });
    },
  };
  await expect(
    resolveMovySources(
      params(),
      signal(),
      { MOVY_BROWSER_ENABLED: 'true', MOVY_PREVIEW: service },
      origin,
    ),
  ).resolves.toMatchObject({ success: true });
  expect(browser).not.toHaveBeenCalled();
  expect(quickAction).toHaveBeenCalledWith(
    'content',
    expect.objectContaining({ url: 'https://www.movy.sc/movie/603?play=true' }),
  );
  for (const path of ['/movie/abc', '/movie/1234567890123', '/other']) {
    expect(
      (await worker.fetch(new Request('https://movy.internal' + path, { method: 'POST' }), {}))
        .status,
    ).toBe(404);
  }
});
