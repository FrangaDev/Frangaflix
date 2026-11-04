// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { nuveManifestUrl, resolveNuveSources } from '../../src/server/lib/nuve-sources.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';
import { verifyPass } from '../../src/server/lib/media-pass.js';
import app from '../../src/server/index.js';

const env = {
  NUVE_MANIFEST_URL: 'https://addon.example.com/private-fixture/manifest.json?key=fixture',
};
const manifest = { resources: ['stream'], types: ['movie', 'series'], idPrefixes: ['tt'] };
const params = (extra = {}) =>
  new URLSearchParams({
    id: '603',
    type: 'movie',
    provider: 'nuve',
    imdb: 'tt0133093',
    ...extra,
  });
const request = (extra = {}, init = {}) =>
  new Request('https://frangaflix.test/api/frame/stream?' + params(extra), init);
const stream = (extra = {}) => ({
  url: 'https://video.example.com/fixture.mp4',
  name: '1080p',
  ...extra,
});
function upstream(streams = [stream()], config = manifest) {
  const remote = vi.fn(async (value, options) => {
    const target = new URL(value);
    expect(target.origin).toBe('https://addon.example.com');
    expect(target.search).toBe('?key=fixture');
    expect(options.redirect).toBe('manual');
    expect(options.signal).toBeInstanceOf(AbortSignal);
    return target.pathname.endsWith('/manifest.json')
      ? Response.json(config)
      : Response.json({ streams });
  });
  vi.stubGlobal('fetch', remote);
  return remote;
}

describe('Nuve+ mediante el protocolo Stremio', () => {
  it('consulta sólo manifest y streams privados, normaliza HTTPS y no prueba videos', async () => {
    const remote = upstream([
      stream({ description: 'English', language: 'en' }),
      stream({ url: 'https://video.example.com/master.m3u8', name: '4K Latino', language: 'es' }),
      stream(),
      stream({ url: 'magnet:?xt=private' }),
      { infoHash: 'a'.repeat(40) },
      { externalUrl: 'https://external.example.com/' },
      stream({ url: 'http://video.example.com/insecure.mp4' }),
      stream({ url: 'https://user:pass@video.example.com/video.mp4' }),
      stream({ url: 'https://127.0.0.1/private.mp4' }),
      stream({ url: 'https://metadata.google.internal/private.mp4' }),
      stream({ url: 'https://video.example.com:8443/private.mp4' }),
    ]);
    const data = await resolveNuveSources(params(), new AbortController().signal, env);
    expect(data.sources).toHaveLength(2);
    expect(data.sources[0]).toMatchObject({
      provider: 'nuve',
      type: 'mp4',
      quality: '1080p',
      language: 'en',
    });
    expect(data.sources[1]).toMatchObject({ type: 'hls', quality: '4K', language: 'es' });
    expect(remote).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(new URL(remote.mock.calls[1][0]).pathname)).toBe(
      '/private-fixture/stream/movie/tt0133093.json',
    );
    expect(JSON.stringify(data)).not.toMatch(/private-fixture|key=fixture|infoHash|externalUrl/);
  });

  it('conserva la identidad exacta, temporada y episodio de series', async () => {
    const remote = upstream();
    await resolveNuveSources(
      params({ type: 'tv', season: '2', episode: '3' }),
      new AbortController().signal,
      env,
    );
    expect(decodeURIComponent(new URL(remote.mock.calls[1][0]).pathname)).toBe(
      '/private-fixture/stream/series/tt0133093:2:3.json',
    );
  });

  it('usa TMDB sólo si está declarado y respeta los recursos completos del SDK', async () => {
    const remote = upstream([stream()], {
      ...manifest,
      resources: [{ name: 'stream', types: ['movie'], idPrefixes: ['tmdb:'] }],
    });
    await resolveNuveSources(params({ imdb: '' }), new AbortController().signal, env);
    expect(decodeURIComponent(new URL(remote.mock.calls[1][0]).pathname)).toBe(
      '/private-fixture/stream/movie/tmdb:603.json',
    );
    upstream([stream()], {
      ...manifest,
      idPrefixes: ['other:'],
      resources: [{ name: 'stream', types: ['movie'] }],
    });
    await expect(
      resolveNuveSources(params(), new AbortController().signal, env),
    ).resolves.toMatchObject({ success: true });
  });

  it.each([
    [{ ...manifest, resources: ['catalog'] }, 'NUVE_UNSUPPORTED_TYPE'],
    [{ ...manifest, types: ['series'] }, 'NUVE_UNSUPPORTED_TYPE'],
    [{ ...manifest, idPrefixes: ['other:'] }, 'NUVE_UNSUPPORTED_ID'],
  ])('rechaza tipos e identificadores no anunciados', async (config, code) => {
    const remote = upstream([stream()], config);
    await expect(
      resolveNuveSources(params(), new AbortController().signal, env),
    ).rejects.toMatchObject({ code });
    expect(remote).toHaveBeenCalledTimes(1);
  });

  it('pide identificación IMDb sin inventar una coincidencia por nombre', async () => {
    const remote = upstream();
    const response = await frameRoute(request({ imdb: '' }), env);
    // Un parámetro IMDb vacío es inválido; su ausencia permite solicitar identificación.
    expect(response.status).toBe(400);
    const url = new URL(request().url);
    url.searchParams.delete('imdb');
    const needed = await frameRoute(new Request(url), env);
    expect(needed.status).toBe(422);
    expect(await needed.json()).toMatchObject({ code: 'NUVE_ID_REQUIRED' });
    expect(remote).toHaveBeenCalledTimes(1);
  });

  it('firma Referer y Origin con la sesión existente y no expone campos extra', async () => {
    upstream([
      stream({
        name: 'https://secret.example.com/?token=hidden',
        behaviorHints: {
          proxyHeaders: {
            request: { Referer: 'https://addon.example.com/', Origin: 'https://addon.example.com' },
          },
        },
        secret: 'private-fixture',
      }),
    ]);
    const cookie = SESSION_COOKIE + '=' + 'a'.repeat(64);
    const response = await frameRoute(request({}, { headers: { Cookie: cookie } }), env);
    expect(response.status).toBe(200);
    const data = await response.json();
    const signed = new URL(data.sources[0].signedUrl, request().url);
    const pass = await verifyPass(
      request({}, { headers: { Cookie: cookie } }),
      signed.searchParams.get('t'),
      new URL(data.sources[0].url),
    );
    expect(pass.referer).toBe('https://addon.example.com/');
    expect(pass.redirects).toBe(3);
    expect(pass.requestOrigin).toBe('https://addon.example.com');
    expect(data.sources[0].server).toBe('Nuve+');
    expect(JSON.stringify(data)).not.toMatch(/private-fixture|hidden/);
  });

  it.each([
    [[], 'NUVE_NO_SOURCES'],
    [[{ infoHash: 'a'.repeat(40) }], 'NUVE_UNSUPPORTED_STREAMS'],
    [
      [stream({ behaviorHints: { proxyHeaders: { request: { Authorization: 'private' } } } })],
      'NUVE_UNSUPPORTED_STREAMS',
    ],
    [
      [stream({ behaviorHints: { proxyHeaders: { request: { Referer: 'javascript:bad' } } } })],
      'NUVE_UNSUPPORTED_STREAMS',
    ],
  ])('distingue ausencia de fuentes y transportes incompatibles', async (streams, code) => {
    upstream(streams);
    const response = await frameRoute(request(), env);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code });
  });

  it.each([
    'http://addon.example.com/manifest.json',
    'https://user:pass@addon.example.com/manifest.json',
    'https://addon.example.com/configure',
    'https://127.0.0.1/manifest.json',
    'https://addon.internal/manifest.json',
    'https://addon.example.com:8443/manifest.json',
    'https://addon.example.com/manifest.json#token',
  ])('rechaza configuración inválida sin red: %s', async (value) => {
    const remote = upstream();
    const response = await frameRoute(request(), { NUVE_MANIFEST_URL: value });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'NUVE_INVALID_CONFIG' });
    expect(remote).not.toHaveBeenCalled();
  });

  it('acepta el enlace stremio y devuelve 503 controlado sin configurar', async () => {
    expect(
      nuveManifestUrl({ NUVE_MANIFEST_URL: 'stremio://addon.example.com/fixture/manifest.json' })
        .protocol,
    ).toBe('https:');
    const remote = upstream();
    const response = await frameRoute(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'NUVE_NOT_CONFIGURED' });
    expect(remote).not.toHaveBeenCalled();
  });

  it.each([
    { id: '../bad' },
    { imdb: 'tt1/../bad' },
    { type: 'file' },
    { type: 'tv', season: '0', episode: '1' },
    { type: 'tv', season: '1', episode: '' },
    { url: 'https://untrusted.example.com' },
  ])('valida consultas sin llamar al addon', async (extra) => {
    const remote = upstream();
    expect((await frameRoute(request(extra), env)).status).toBe(400);
    expect(remote).not.toHaveBeenCalled();
  });

  it('protege sesión, origen, método y parámetros duplicados', async () => {
    const remote = upstream();
    expect((await app.fetch(request(), { ...env, ACCOUNTS_ENABLED: 'true', DB: {} })).status).toBe(
      401,
    );
    expect(
      (await frameRoute(request({}, { headers: { Origin: 'https://evil.example.com' } }), env))
        .status,
    ).toBe(403);
    expect((await frameRoute(request({}, { method: 'POST' }), env)).status).toBe(405);
    expect((await frameRoute(new Request(request().url + '&id=604'), env)).status).toBe(400);
    expect(remote).not.toHaveBeenCalled();
  });

  it.each([
    () => new Response(null, { status: 302, headers: { Location: 'https://evil.example.com' } }),
    () => new Response('private-fixture', { status: 401 }),
    () => new Response('private-fixture'),
    () => new Response('{}', { headers: { 'Content-Length': '256001' } }),
    () => new Response(' '.repeat(256001)),
  ])('acota y sanitiza errores del manifest sin seguir redirecciones', async (response) => {
    const remote = vi.fn(async () => response());
    vi.stubGlobal('fetch', remote);
    const result = await frameRoute(request(), env);
    expect(result.status).toBe(502);
    const text = await result.text();
    expect(JSON.parse(text)).toMatchObject({ code: 'NUVE_MANIFEST_FAILED' });
    expect(text).not.toMatch(/private-fixture|evil|key=fixture/);
    expect(remote).toHaveBeenCalledTimes(1);
  });

  it('acota y valida también la respuesta de streams', async () => {
    for (const result of [
      () => Response.json({ invalid: [] }),
      () => new Response(' '.repeat(2000001)),
    ]) {
      vi.stubGlobal('fetch', async (value) =>
        new URL(value).pathname.endsWith('/manifest.json') ? Response.json(manifest) : result(),
      );
      const response = await frameRoute(request(), env);
      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({ code: 'NUVE_STREAM_FAILED' });
    }
  });

  it('cancela la consulta al cambiar de título', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      (_value, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const pending = resolveNuveSources(params(), controller.signal, env);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('publica Nuve+ sólo con configuración válida, sin revelar el enlace', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        providers: [
          { id: 'miner', category: 'movie_tv', status: 'available' },
          { id: 'nuve', name: 'Nombre ajeno', category: 'movie_tv', status: 'available' },
        ],
      }),
    );
    for (const [config, included] of [
      [env, true],
      [{}, false],
      [{ NUVE_MANIFEST_URL: 'invalid' }, false],
    ]) {
      const response = await frameRoute(
        new Request('https://frangaflix.test/api/frame/providers'),
        config,
      );
      const text = await response.text(),
        data = JSON.parse(text);
      expect(data.providers.some((p) => p.id === 'nuve')).toBe(included);
      expect(text).not.toMatch(/private-fixture|key=fixture|Nombre ajeno/);
    }
  });

  it('conserva Nuve+ y Movy disponibles si falla el catálogo remoto', async () => {
    for (const fail of [
      async () => new Response(null, { status: 503 }),
      async () => {
        throw Error('private-fixture');
      },
    ]) {
      vi.stubGlobal('fetch', fail);
      const response = await frameRoute(
        new Request('https://frangaflix.test/api/frame/providers'),
        env,
      );
      expect(response.status).toBe(200);
      expect((await response.json()).providers.map((p) => p.id)).toEqual(['movy', 'nuve']);
    }
  });

  it('no deja Nuve+ oculto detrás de un catálogo que nunca termina', async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Tiempo agotado', 'TimeoutError')), ms);
      return controller.signal;
    });
    vi.stubGlobal(
      'fetch',
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const pending = frameRoute(new Request('https://frangaflix.test/api/frame/providers'), env);
    await vi.advanceTimersByTimeAsync(5000);
    const response = await pending;
    expect(response.status).toBe(200);
    expect((await response.json()).providers.map((p) => p.id)).toEqual(['movy', 'nuve']);
  });
});
