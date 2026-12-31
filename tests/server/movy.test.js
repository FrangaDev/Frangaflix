import '../fixtures/frame-enabled.js';
// @ts-check
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { resolveMovySources } from '../../src/server/lib/movy-sources.js';
import { decryptMovy } from '../../src/shared/movy-codec.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import { verifyPass } from '../../src/server/lib/media-pass.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';
import app from '../../src/server/index.js';
import { attachSourceTransport } from '../../src/server/lib/client-source-transport.js';

// Vectores sintéticos cifrados con el descifrador publicado por Movy el 21/10/2026.
// Contienen únicamente dominios de ejemplo, sin tokens ni URLs de videos reales.
const vectors = JSON.parse(readFileSync(new URL('../fixtures/movy-vectors.json', import.meta.url)));
const query = (extra = {}) =>
  new URLSearchParams({
    provider: 'movy',
    type: 'movie',
    id: '603',
    title: 'The Matrix',
    year: '1999',
    ...extra,
  });
const cookie = SESSION_COOKIE + '=' + 'a'.repeat(64);
const titlePage = (id = 603, mediaType = 'movie') =>
  '<script id="__NEXT_DATA__" type="application/json">' +
  JSON.stringify({
    props: {
      pageProps: {
        details: {
          tmdbId: id,
          mediaType,
          titleEnglish: 'The Matrix',
          titleGerman: 'Die Matrix',
          year: 1999,
          imdbId: 'tt0133093',
          seasons: [{}, {}],
        },
      },
    },
  }) +
  '</script>';

function upstream({ tv = false, fail = '', renew = false } = {}) {
  const calls = [];
  let seedCount = 0,
    active = 0,
    peak = 0;
  vi.stubGlobal('fetch', async (value, options) => {
    const url = new URL(value);
    calls.push({ url, options });
    expect(options.redirect).toBe('manual');
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.headers.Referer).toBe('https://www.movy.sc/');
    if (url.hostname === 'www.movy.sx')
      return new Response(titlePage(tv ? 1396 : 603, tv ? 'tv' : 'movie'));
    expect(url.hostname).toBe('api.wecollege.net');
    if (url.pathname === '/seed') {
      seedCount++;
      return Response.json({ seed: seedCount > 1 ? 'renewed-seed' : 'fixture-seed' });
    }
    active++;
    peak = Math.max(peak, active);
    await Promise.resolve();
    active--;
    if (url.pathname === '/' + fail + '/sources') return new Response(null, { status: 503 });
    if (renew && url.searchParams.get('seed') === 'fixture-seed')
      return new Response(null, { status: 401 });
    return new Response(
      tv
        ? vectors.tv
        : renew
          ? vectors.renewed
          : url.pathname === '/cancun/sources'
            ? vectors.extra
            : vectors.movie,
    );
  });
  return { calls, seeds: () => seedCount, peak: () => peak };
}

describe('Movy sin embed', () => {
  it('firma el respaldo de Movy sólo para CDNs conocidos con origen propio y sesión', async () => {
    const response = await attachSourceTransport(
      new Request('https://frangaflix.test/api/frame/attach', {
        method: 'POST',
        headers: {
          Cookie: cookie,
          Origin: 'https://frangaflix.test',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          provider: 'movy',
          sources: [
            { url: 'https://moon.zenoak.top/fixture/master.m3u8' },
            { url: 'https://untrusted.example.com/private.m3u8' },
            { url: 'https://moon.zenoak.top.evil.example.com/private.m3u8' },
          ],
        }),
      }),
    );
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.sources).toHaveLength(1);
    const signed = new URL(data.sources[0].signedUrl, 'https://frangaflix.test');
    const request = new Request('https://frangaflix.test/api/frame/direct', {
      headers: { Cookie: cookie },
    });
    expect(
      (await verifyPass(request, signed.searchParams.get('t'), new URL(data.sources[0].directUrl)))
        .referer,
    ).toBe('https://www.movy.sc/');
  });
  it('descifra el protocolo publicado y rechaza un seed o ID incorrectos', () => {
    expect(JSON.parse(decryptMovy(vectors.movie, 'fixture-seed', 603)).sources[0].quality).toBe(
      '2160p',
    );
    expect(() => decryptMovy(vectors.movie, 'bad-seed', 603)).toThrow();
    expect(() => decryptMovy(vectors.movie, 'fixture-seed', 604)).toThrow();
    expect(() => decryptMovy('AAAA', 'fixture-seed', 603)).toThrow();
  });

  it('consulta los 18 servidores, conserva calidades, subtítulos y la última ciudad', async () => {
    const mock = upstream();
    const data = await resolveMovySources(query(), new AbortController().signal);
    expect(data.success).toBe(true);
    expect(data.sources).toHaveLength(3);
    expect(data.sources.map((s) => s.quality)).toEqual(
      expect.arrayContaining(['2160p', '1080p', '720p']),
    );
    expect(data.sources.find((s) => s.server === 'Movy · Cancun').language).toBe('es');
    expect(data.subtitles).toHaveLength(1);
    expect(data.partial).toBe(false);
    expect(mock.calls.filter((c) => c.url.pathname.endsWith('/sources'))).toHaveLength(18);
    expect(mock.seeds()).toBe(1);
    expect(mock.peak()).toBeLessThanOrEqual(4);
    expect(
      mock.calls.find((c) => c.url.pathname === '/miami/sources').url.searchParams.get('title'),
    ).toBe('The%20Matrix');
    expect(
      mock.calls.find((c) => c.url.pathname === '/munich/sources').url.searchParams.get('language'),
    ).toBe('german');
    expect(mock.calls.every((c) => c.url.hostname === 'api.wecollege.net')).toBe(true);
  });

  it('usa temporada y episodio concretos de series', async () => {
    const mock = upstream({ tv: true });
    await resolveMovySources(
      query({ id: '1396', type: 'tv', season: '2', episode: '3' }),
      new AbortController().signal,
    );
    expect(mock.calls[0].url.pathname).toBe('/seed');
    expect(mock.calls[0].url.searchParams.get('mediaId')).toBe('1396');
    for (const { url } of mock.calls.filter((c) => c.url.pathname.endsWith('/sources'))) {
      expect(url.searchParams.get('mediaType')).toBe('tv');
      expect(url.searchParams.get('seasonId')).toBe('2');
      expect(url.searchParams.get('episodeId')).toBe('3');
    }
  });

  it('conserva fuentes si un servidor falla y renueva un seed vencido una sola vez', async () => {
    const mock = upstream({ fail: 'miami', renew: true });
    const data = await resolveMovySources(query(), new AbortController().signal);
    expect(data.sources).toHaveLength(2);
    expect(data.partial).toBe(true);
    expect(mock.seeds()).toBe(2);
  });

  it('firma las fuentes para la sesión sin consultar FrameXTV', async () => {
    const mock = upstream();
    const request = new Request('https://frangaflix.test/api/frame/stream?' + query(), {
      headers: { Cookie: cookie },
    });
    const response = await frameRoute(request);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.provider).toBe('movy');
    for (const source of data.sources) {
      const signed = new URL(source.signedUrl, request.url);
      expect(signed.pathname).toBe('/api/frame/direct');
      expect(source.url).toBe(source.directUrl);
      const pass = await verifyPass(request, signed.searchParams.get('t'), new URL(source.url));
      expect(pass.referer).toBe('https://www.movy.sc/');
    }
    expect(mock.calls.some((c) => c.url.hostname.includes('framextv'))).toBe(false);
  });

  it('sirve HLS firmado, referencias hijas y rangos MP4 con encabezados de Movy', async () => {
    upstream();
    const initial = await frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + query(), {
        headers: { Cookie: cookie },
      }),
    );
    const data = await initial.json();
    vi.stubGlobal('fetch', async (url, options) => {
      expect(new URL(url).hostname).toBe('media.example.com');
      expect(options.headers.Referer).toBe('https://www.movy.sc/');
      expect(options.redirect).toBe('manual');
      if (String(url).endsWith('.mp4')) {
        expect(options.headers.Range).toBe('bytes=0-3');
        return new Response(new Uint8Array([0, 1, 2, 3]), {
          status: 206,
          headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-3/100' },
        });
      }
      return new Response('#EXTM3U\n#EXTINF:5,\nsegment.ts\n', {
        headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
      });
    });
    const hls = await frameRoute(
      new Request(new URL(data.sources[0].signedUrl, 'https://frangaflix.test'), {
        headers: { Cookie: cookie },
      }),
    );
    expect(hls.status).toBe(200);
    expect(await hls.text()).toContain('/api/frame/direct?');
    const mp4 = await frameRoute(
      new Request(new URL(data.sources[1].signedUrl, 'https://frangaflix.test'), {
        headers: { Cookie: cookie, Range: 'bytes=0-3' },
      }),
    );
    expect(mp4.status).toBe(206);
    expect(mp4.headers.get('Content-Range')).toBe('bytes 0-3/100');
    expect((await mp4.arrayBuffer()).byteLength).toBe(4);
  });

  it('rechaza episodios inválidos sin red y conserva el bloqueo de sesión y origen', async () => {
    const fetch = vi.fn(() => {
      throw Error('Sin red');
    });
    vi.stubGlobal('fetch', fetch);
    for (const extra of [
      { id: '../x' },
      { type: 'file' },
      { type: 'tv', season: '0' },
      { type: 'tv', episode: '-1' },
    ])
      await expect(
        resolveMovySources(query(extra), new AbortController().signal),
      ).rejects.toThrow();
    const unauthenticated = await app.request(
      '/api/frame/stream?' + query(),
      {},
      {
        ACCOUNTS_ENABLED: 'true',
        DB: {
          prepare: () => {
            throw Error('Sin sesión');
          },
        },
      },
    );
    expect(unauthenticated.status).toBe(401);
    const crossOrigin = await frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + query(), {
        headers: { Origin: 'https://evil.example.com' },
      }),
    );
    expect(crossOrigin.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rechaza redirecciones, un seed inválido y cuerpos excesivos', async () => {
    for (const response of [
      new Response(null, { status: 302, headers: { Location: 'https://evil.example.com' } }),
      new Response('invalid-seed'),
      new Response('large', { headers: { 'Content-Length': '2000001' } }),
    ]) {
      const fetch = vi.fn(async () => response);
      vi.stubGlobal('fetch', fetch);
      await expect(resolveMovySources(query(), new AbortController().signal)).rejects.toThrow();
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it('cancela la investigación al cambiar de título', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const pending = resolveMovySources(query(), controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow();
  });

  it('un servidor lento no elimina fuentes ni deja consultas abiertas', async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Tiempo agotado', 'TimeoutError')), ms);
      return controller.signal;
    });
    let active = 0;
    vi.stubGlobal('fetch', async (value, { signal }) => {
      const url = new URL(value);
      if (url.hostname === 'www.movy.sx') return new Response(titlePage());
      if (url.pathname === '/seed') return Response.json({ seed: 'fixture-seed' });
      if (url.pathname === '/miami/sources') return new Response(vectors.movie);
      active++;
      return new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            active--;
            reject(signal.reason);
          },
          { once: true },
        );
      });
    });
    const pending = resolveMovySources(query(), new AbortController().signal);
    await vi.advanceTimersByTimeAsync(40000);
    const data = await pending;
    expect(data.sources).toHaveLength(2);
    expect(data.partial).toBe(true);
    expect(active).toBe(0);
  });

  it('conserva Movy y las vías propias que FrameXTV omite o reporta caídas', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        providers: [
          { id: 'barbarian', category: 'movie_tv', status: 'down' },
          { id: 'royal_champion', category: 'movie_tv', status: 'available' },
        ],
      }),
    );
    const response = await frameRoute(new Request('https://frangaflix.test/api/frame/providers'));
    expect((await response.json()).providers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'movy', status: 'available' }),
        expect.objectContaining({ id: 'barbarian', status: 'unknown' }),
        expect.objectContaining({ id: 'super_barbarian', status: 'unknown' }),
        expect.objectContaining({ id: 'royal_champion', status: 'available' }),
      ]),
    );
  });

  it('mantiene todas las ciudades directas aunque Browser Run esté habilitado', async () => {
    const mock = upstream();
    const data = await resolveMovySources(query(), new AbortController().signal, {
      MOVY_BROWSER_ENABLED: 'true',
      MOVY_BROWSER_ACCOUNT: 'a'.repeat(32),
      MOVY_BROWSER_TOKEN: 'fixture-token',
    });
    expect(data.sources.some((source) => source.server === 'Movy · Cancun')).toBe(true);
    expect(mock.calls).toHaveLength(19);
    expect(mock.calls.every((call) => call.url.hostname === 'api.wecollege.net')).toBe(true);
  });

  it('consulta por ID aunque la web de Movy no pueda abrirse y no haya título', async () => {
    const mock = upstream();
    const data = await resolveMovySources(
      query({ title: '', year: '' }),
      new AbortController().signal,
    );
    expect(data.sources.length).toBeGreaterThan(0);
    expect(mock.calls.every((c) => c.url.hostname === 'api.wecollege.net')).toBe(true);
    expect(
      mock.calls.find((c) => c.url.pathname === '/miami/sources').url.searchParams.get('tmdbId'),
    ).toBe('603');
  });

  it('identifica el rechazo inicial de Movy sin exponer la respuesta original', async () => {
    const fetch = vi.fn(
      async () => new Response('https://private.example/?token=secret', { status: 403 }),
    );
    vi.stubGlobal('fetch', fetch);
    const response = await frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + query()),
    );
    const text = await response.text();
    expect(response.status).toBe(502);
    expect(JSON.parse(text)).toMatchObject({ code: 'MOVY_SEED_FAILED', upstreamStatus: 403 });
    expect(text).not.toMatch(/private|token|secret/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('LIM-N04 distingue el límite de claves temporales sin reintentar antes de Retry-After', async () => {
    const fetch = vi.fn(
      async () =>
        new Response('private', {
          status: 429,
          headers: { 'Retry-After': '60' },
        }),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(resolveMovySources(query(), new AbortController().signal)).rejects.toMatchObject({
      code: 'MOVY_RATE_LIMITED',
      upstreamStatus: 429,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('distingue servidores rechazados de una consulta válida sin fuentes', async () => {
    vi.stubGlobal('fetch', async (value) =>
      new URL(value).pathname === '/seed'
        ? Response.json({ seed: 'fixture-seed' })
        : new Response('upstream-private', { status: 429 }),
    );
    await expect(resolveMovySources(query(), new AbortController().signal)).rejects.toMatchObject({
      code: 'MOVY_SOURCES_FAILED',
      upstreamStatus: 429,
    });
  });
});

it('valida Vidy sin pedir fuentes ni exponer la sesión', async () => {
  const run = (extra) =>
    frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + query({ mode: 'vidy', ...extra }), {
        headers: { Cookie: cookie },
      }),
    );
  expect(await (await run({})).json()).toEqual({
    success: true,
    embed: 'https://www.vidy.st/es/movie/603?color=DC2626',
  });
  expect(await (await run({ type: 'tv', season: '2', episode: '3' })).json()).toMatchObject({
    embed: 'https://www.vidy.st/es/tv/603/2/3?color=DC2626',
  });
  expect((await run({ type: 'tv', season: '2', episode: '3?x' })).status).toBe(400);
});
