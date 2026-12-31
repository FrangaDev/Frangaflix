// @ts-check
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/server/index.js';
import { database } from '../fixtures/d1-fixture.mjs';
import { SESSION_COOKIE, hash } from '../../src/server/lib/auth.js';
import { listAddons, readAddon, saveAddon } from '../../src/server/lib/account-addons.js';

const origin = 'https://frangaflix.test';
const nuve = 'https://api.nuvehub.app/fixture-personal-key/manifest.json?auth=fixture-value';
const latam = 'https://addonlatam.duckdns.org/fixture-other-key/manifest.json';
const latAdd = 'https://lat-add.lzid.me/fixture-lat-add-key/manifest.json';
const midnight = 'https://aiostreamsfortheweebsstable.midnightignite.me';
const aio = midnight + '/stremio/u/fixture-profile/manifest.json?v=fixture';
const movie = '/api/frame/stream?id=603&type=movie&provider=nuve';
const episode = '/api/frame/stream?id=1396&type=tv&provider=addon_latam&season=2&episode=3';
const latAddEpisode = episode.replace('addon_latam', 'lat_add') + '&imdb=tt0903747';

async function fixture() {
  const { env, sqlite, user } = await database();
  env.ADDONS_ENCRYPTION_KEY = 'a1'.repeat(32);
  const tokens = { alice: 'a'.repeat(64), bob: 'b'.repeat(64) };
  for (const [name, token] of Object.entries(tokens)) {
    await user(name, name);
    sqlite
      .prepare('INSERT INTO account_sessions VALUES (?, ?, ?)')
      .run(await hash(token), name, Date.now() + 60000);
  }
  function request(path, owner, body, range, binaryRange) {
    return app.fetch(
      new Request(origin + path, {
        method: body ? (body.action ? 'PATCH' : 'PUT') : 'GET',
        headers: {
          ...(owner ? { Cookie: SESSION_COOKIE + '=' + tokens[owner] } : {}),
          ...(body ? { Origin: origin, 'Content-Type': 'application/json' } : {}),
          ...(range ? { Range: range } : {}),
          ...(binaryRange ? { 'X-Nuve-Range': binaryRange } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
    );
  }
  return { request, sqlite, env };
}
describe('complementos privados de la cuenta', () => {
  it('inicia permisos desde una base anterior a la migración 0009', async () => {
    const { env, request, sqlite } = await fixture();
    env.ADMIN_USERNAME = 'alice';
    sqlite.exec('DROP TABLE account_addon_shares');
    await saveAddon(env, { id: 'alice' }, 'aiostreams', { url: aio, idType: 'imdb' });
    expect(await listAddons(env, { id: 'alice' })).toEqual(['aiostreams']);
    const path = '/api/account/admin/users';
    expect((await request(path, 'alice')).status).toBe(200);
    expect(
      (
        await request(path, 'alice', {
          id: 'bob',
          action: 'share',
          provider: 'aiostreams',
          enabled: true,
        })
      ).status,
    ).toBe(200);
    expect(await listAddons(env, { id: 'bob' })).toEqual(['aiostreams']);
  });
  it.each(['aiostreams', 'latinobrid'])(
    'comparte %s sin divulgar enlaces y revoca pases activos',
    async (provider) => {
      const { request, env } = await fixture();
      env.ADMIN_USERNAME = 'alice';
      const admin = '/api/account/admin/users';
      const status = '/api/account/addons';
      const owner = { id: 'alice' };
      const share = { action: 'share', id: 'bob', provider, enabled: true };
      const url =
        provider === 'aiostreams'
          ? aio
          : 'https://latinobrid.stremx.net/private_config/manifest.json';
      await saveAddon(env, owner, provider, { url, idType: 'imdb' });
      expect((await request(admin, 'bob', share)).status).toBe(403);
      expect((await request(admin, 'alice', { ...share, provider: 'nuve' })).status).toBe(400);
      expect((await request(admin, 'alice', share)).status).toBe(200);
      expect(await (await request(status, 'bob')).json()).toEqual({
        connected: [provider],
        shared: [provider],
      });
      const panel = await (await request(admin, 'alice')).json();
      expect(panel.users.find((u) => u.id === 'bob').shared).toEqual([provider]);
      expect(JSON.stringify(panel)).not.toContain(url);
      env.ADDONS_STORAGE_SCOPE = 'production';
      expect(await (await request(status, 'bob')).json()).toEqual({ connected: [] });
      env.ADDONS_STORAGE_SCOPE = 'preview';
      const upstream = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            streams: [{ title: '1080p', url: 'https://fixture.tb-cdn.io/private.mkv' }],
          }),
        )
        .mockResolvedValueOnce(new Response('video', { headers: { 'Content-Type': 'video/mp4' } }))
        .mockResolvedValueOnce(
          new Response('video', {
            headers: { 'Content-Type': 'video/mp4', 'Content-Length': '15000000001' },
          }),
        )
        .mockResolvedValueOnce(
          new Response('video', {
            headers: { 'Content-Type': 'video/mp4', 'Content-Length': '5' },
          }),
        );
      vi.stubGlobal('fetch', upstream);
      const stream = movie.replace('nuve', provider) + '&imdb=tt0133093';
      const data = await (await request(stream, 'bob')).json();
      expect(JSON.stringify(data)).not.toMatch(/fixture-profile|private_config|tb-cdn/);
      const ticket = data.sources[0].signedUrl;
      expect(await (await request(ticket, 'bob')).json()).toMatchObject({
        code: 'TORBOX_SIZE_UNKNOWN',
      });
      expect(await (await request(ticket, 'bob')).json()).toMatchObject({
        code: 'TORBOX_SIZE_LIMIT',
      });
      expect((await request(ticket, 'bob')).status).toBe(200);
      expect((await request(admin, 'alice', { ...share, enabled: false })).status).toBe(200);
      expect((await request(ticket, 'bob')).status).toBe(403);
      expect((await request(stream, 'bob')).status).toBe(403);
      expect((await request(admin, 'alice', share)).status).toBe(200);
      expect((await request(ticket, 'bob')).status).toBe(403);
      await saveAddon(env, { id: 'bob' }, provider, { url, idType: 'imdb' });
      expect(await (await request(status, 'bob')).json()).toEqual({ connected: [provider] });
      await saveAddon(env, owner, provider, null);
      expect(await (await request(status, 'bob')).json()).toEqual({ connected: [provider] });
      expect(upstream).toHaveBeenCalledTimes(4);
    },
  );

  it('conserva las conexiones de preview y producción con claves distintas en la misma D1', async () => {
    const { env, user } = await database();
    await user('alice', 'alice');
    const account = { id: 'alice' };
    const preview = { ...env, ADDONS_ENCRYPTION_KEY: 'a1'.repeat(32) };
    const production = {
      ...env,
      ADDONS_ENCRYPTION_KEY: 'a2'.repeat(32),
      ADDONS_STORAGE_SCOPE: 'production',
    };
    const testConfig = { url: latam };
    const productionConfig = {
      url: 'https://addonlatam.duckdns.org/production-fixture/manifest.json',
    };

    await saveAddon(preview, account, 'addon_latam', testConfig);
    expect(await listAddons(production, account)).toEqual([]);
    expect(await readAddon(production, account, 'addon_latam')).toBeNull();
    await saveAddon(production, account, 'addon_latam', productionConfig);
    expect(await listAddons(production, account)).toEqual(['addon_latam']);
    expect(await readAddon(production, account, 'addon_latam')).toEqual(productionConfig);
    expect(await readAddon(preview, account, 'addon_latam')).toEqual(testConfig);
    await saveAddon(production, account, 'addon_latam', null);
    expect(await listAddons(production, account)).toEqual([]);
    expect(await readAddon(preview, account, 'addon_latam')).toEqual(testConfig);
    await saveAddon(preview, account, 'lat_add', { url: latAdd });
    expect(await listAddons(preview, account)).toEqual(['addon_latam', 'lat_add']);
    expect(await readAddon(production, account, 'lat_add')).toBeNull();
    const productionLatAdd = { url: 'https://lat-add.lzid.me/fixture-production/manifest.json' };
    await saveAddon(production, account, 'lat_add', productionLatAdd);
    expect(await listAddons(production, account)).toEqual(['lat_add']);
    expect(await readAddon(production, account, 'lat_add')).toEqual(productionLatAdd);
    await saveAddon(production, account, 'lat_add', null);
    expect(await readAddon(preview, account, 'lat_add')).toEqual({ url: latAdd });
  });

  it('conecta, cifra, aísla y desconecta Nuve+ y Addon Latam por usuario', async () => {
    const { request, sqlite } = await fixture();
    const upstream = vi.fn(async (input, options) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/manifest.json')) {
        const isNuve = url.hostname === 'api.nuvehub.app';
        return Response.json({
          name: isNuve ? 'Nuve+' : 'Addon Latam',
          resources: [{ name: 'stream', idPrefixes: [isNuve ? 'tt' : 'tmdb:'] }],
        });
      }
      if (url.hostname === 'api.framextv.tech') return Response.json({ providers: [] });
      expect(options.redirect).toBe('manual');
      if (url.hostname === 'api.nuvehub.app') {
        expect(url.pathname).toBe('/fixture-personal-key/stream/movie/tt0133093.json');
        expect(url.searchParams.get('auth')).toBe('fixture-value');
        return Response.json({
          streams: [
            { url: 'https://media.example/movie/master.m3u8', title: '4K · Latino' },
            { url: 'https://media.example/other.mkv', description: 'UHD' },
            { url: 'https://media.example/movie_2160p_latino.mkv' },
            { url: 'https://media.example/opaque-uhd', resolution: '3840×1600' },
            { url: 'https://media.example/movie/sd.m3u8', title: '1080p · Latino' },
            { url: 'https://media.example/fixture-personal-key/video.mp4' },
            { externalUrl: 'https://media.example/' },
            { infoHash: '0123456789' },
          ],
        });
      }
      expect(url.pathname).toBe('/fixture-other-key/stream/series/tmdb:1396:2:3.json');
      return Response.json({
        streams: [
          { url: 'https://media.example/movie.mp4', title: '1080p Latino' },
          { url: 'https://media.example/latam/master.m3u8', title: '2160p' },
        ],
      });
    });
    vi.stubGlobal('fetch', upstream);

    const privateRoute = '/api/account/addons';
    expect((await request(privateRoute)).status).toBe(401);
    const connected = await request(privateRoute, 'alice', { provider: 'nuve', url: nuve });
    expect(connected.status).toBe(200);
    expect(await connected.json()).toEqual({ connected: ['nuve'] });
    expect(
      (await request(privateRoute, 'bob', { provider: 'addon_latam', url: latam })).status,
    ).toBe(200);
    const stored = sqlite.prepare('SELECT encrypted_config FROM account_addons').all();
    expect(JSON.stringify(stored)).not.toMatch(/fixture-|https|manifest/);
    const aliceProviders = await (await request('/api/frame/api/providers', 'alice')).json();
    const bobProviders = await (await request('/api/frame/api/providers', 'bob')).json();
    expect(aliceProviders.providers.map((p) => p.id)).not.toContain('nuve');
    expect(aliceProviders.providers.map((p) => p.id)).not.toContain('addon_latam');
    expect(bobProviders.providers.map((p) => p.id)).toContain('addon_latam');
    const beforeForbidden = upstream.mock.calls.length;
    expect((await request(movie + '&imdb=tt0133093', 'bob')).status).toBe(403);
    expect(upstream.mock.calls.length).toBe(beforeForbidden);
    expect(await (await request(movie, 'alice')).json()).toMatchObject({
      code: 'ADDON_NEEDS_IMDB',
    });
    const nuveResult = await (await request(movie + '&imdb=tt0133093', 'alice')).json();
    expect(nuveResult.sources).toHaveLength(2);
    expect(nuveResult.sources[0]).toMatchObject({ type: 'hls', quality: '1080p', language: 'es' });
    expect(nuveResult.sources[0].signedUrl).toMatch(/^\/api\/frame\/direct\?/);
    expect(JSON.stringify(nuveResult)).not.toMatch(/fixture-|manifest\.json/);
    const latamResult = await (await request(episode, 'bob')).json();
    expect(latamResult.sources[0]).toMatchObject({ type: 'mp4', quality: '1080p' });
    expect(latamResult.sources[0].signedUrl).not.toMatch(/[?&]n=/);
    expect(latamResult.sources[1]).toMatchObject({ type: 'hls', quality: '2160p' });
    expect(latamResult.sources[1].signedUrl).not.toMatch(/[?&]n=/);
    expect((await request(privateRoute, 'alice', { provider: 'nuve', url: null })).status).toBe(
      200,
    );
    expect(await (await request(privateRoute, 'alice')).json()).toEqual({ connected: [] });
  });

  it('entrega los archivos de LAT-ADD por rangos privados sin exponer el enlace', async () => {
    const { request, sqlite } = await fixture();
    const media = 'https://media.example/fixture-lat-add-key/opaque';
    const ebml = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3);
    const upstream = vi.fn(async (input, options) => {
      const url = new URL(input);
      if (url.href === latAdd)
        return Response.json({
          name: 'LAT-ADD',
          resources: [{ name: 'stream', idPrefixes: ['tt'] }],
        });
      if (url.hostname === 'lat-add.lzid.me') {
        expect(url.pathname).toBe('/fixture-lat-add-key/stream/series/tt0903747:2:3.json');
        return Response.json({
          streams: [
            {
              url: media,
              behaviorHints: { proxyHeaders: { request: { 'User-Agent': 'FixturePlayer' } } },
            },
            { url: 'https://media.example/regular.mkv' },
            { url: 'https://media.example/regular.webm' },
          ],
        });
      }
      expect(url.href).toBe(media);
      expect(options.headers['User-Agent']).toBe('FixturePlayer');
      expect(options.headers.Range).toMatch(/^bytes=0-(?:3|4095)$/);
      return new Response(ebml, { status: 206, headers: { 'Content-Range': 'bytes 0-3/4' } });
    });
    vi.stubGlobal('fetch', upstream);
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'lat_add', url: latam })).status,
    ).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'lat_add', url: latAdd })).status,
    ).toBe(200);
    expect(await (await request('/api/account/addons', 'alice')).json()).toEqual({
      connected: ['lat_add'],
    });
    expect(await (await request('/api/account/addons', 'bob')).json()).toEqual({ connected: [] });
    expect(
      JSON.stringify(sqlite.prepare('SELECT encrypted_config FROM account_lat_add').all()),
    ).not.toContain('fixture-lat-add-key');
    expect((await request(latAddEpisode, 'bob')).status).toBe(403);
    const result = await (await request(latAddEpisode, 'alice')).json();
    expect(result.sources).toMatchObject([
      { type: 'mp4', provider: 'lat_add' },
      { type: 'mkv', mime: 'video/x-matroska' },
      { type: 'mkv', mime: 'video/webm' },
    ]);
    expect(JSON.stringify(result)).not.toMatch(/fixture-lat-add-key|FixturePlayer|\/opaque/);
    const { url, signedUrl } = result.sources[0];
    expect(url).toBe(signedUrl);
    expect(await (await request(url + '&inspect=prefix', 'alice')).json()).toEqual({
      format: 'mkv',
      bytes: 4,
      upstreamStatus: 206,
    });
    const binary = url + '&inspect=binary';
    const before = upstream.mock.calls.length;
    expect((await request(binary, 'bob', null, null, 'bytes=0-3')).status).toBe(403);
    expect(upstream).toHaveBeenCalledTimes(before);
    const part = await request(binary, 'alice', null, null, 'bytes=0-3');
    expect(part.status).toBe(200);
    expect(part.headers.get('X-Nuve-Range')).toBe('bytes 0-3/4');
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(ebml);
    for (const [value, expected] of [
      ['12', '12'],
      ['inválido', null],
    ]) {
      upstream.mockResolvedValueOnce(
        new Response('Límite del origen', {
          status: 429,
          headers: { 'Retry-After': value },
        }),
      );
      const throttled = await request(binary, 'alice', null, null, 'bytes=0-3');
      expect(throttled.status).toBe(502);
      expect(throttled.headers.get('Retry-After')).toBe(expected);
      expect(await throttled.json()).toEqual({ success: false, upstreamStatus: 429 });
    }
    const variants = [
      [{ streams: [] }, 422, 'LAT_ADD_NO_STREAMS'],
      [{ streams: [{ infoHash: 'fixture' }] }, 422, 'LAT_ADD_UNSUPPORTED_STREAMS'],
      [{ streams: null }, 502, 'ADDON_RESPONSE_FORMAT'],
    ];
    for (const [body, status, code] of variants) {
      upstream.mockResolvedValueOnce(Response.json(body));
      const empty = await request(latAddEpisode, 'alice');
      expect(empty.status).toBe(status);
      expect(await empty.json()).toMatchObject({ code });
    }
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'lat_add', url: null })).status,
    ).toBe(200);
    expect((await request(latAddEpisode, 'alice')).status).toBe(403);
  });

  it('recupera una caída temporal de LAT-ADD y conserva el diagnóstico de las demás consultas', async () => {
    const { request } = await fixture();
    expect((await request(latAddEpisode, 'alice')).status).toBe(403);
    expect(await (await request(latAddEpisode, 'alice')).json()).toMatchObject({
      code: 'ADDON_NOT_CONNECTED',
    });
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ name: 'LAT-ADD', resources: ['stream'] }));
    vi.stubGlobal('fetch', upstream);
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'lat_add', url: latAdd })).status,
    ).toBe(200);

    upstream
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(
        Response.json({ streams: [{ url: 'https://media.example/test.mkv' }] }),
      );
    const recovered = await request(latAddEpisode, 'alice');
    expect(recovered.status).toBe(200);
    expect((await recovered.json()).sources).toHaveLength(1);
    expect(String(upstream.mock.calls[1][0])).toEqual(String(upstream.mock.calls[2][0]));

    for (const [http, status, code] of [
      [503, 502, 'ADDON_UPSTREAM_HTTP'],
      [429, 502, 'ADDON_RATE_LIMITED'],
      [403, 422, 'ADDON_LINK_REJECTED'],
    ]) {
      const before = upstream.mock.calls.length;
      upstream.mockResolvedValueOnce(
        new Response('Respuesta privada del proveedor', {
          status: http,
          headers: http === 503 ? { 'Retry-After': '30' } : {},
        }),
      );
      const failure = await request(latAddEpisode, 'alice');
      expect(failure.status).toBe(status);
      const data = await failure.json();
      expect(data).toMatchObject({ code, upstreamStatus: http });
      expect(data.error).not.toContain('Respuesta privada');
      expect(upstream).toHaveBeenCalledTimes(before + 1);
    }
  });

  it('conecta AIOStreams y entrega el MKV de TorBox con un pase reutilizable de la sesión', async () => {
    const { request, sqlite } = await fixture();
    const streams = latAddEpisode.replace('lat_add', 'aiostreams');
    const resolver = midnight + '/api/v1/debrid/playback/fixture-secret/file/token/episode';
    const cdn = 'https://store-fixture.wnam.tb-cdn.io/video?token=fixture-cdn-token';
    const rejected = 'https://wrong.example/video.mkv';
    const ebml = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3);
    const upstream = vi.fn(async (input, options) => {
      const url = new URL(input);
      expect(options.redirect).toBe('manual');
      if (url.href === aio) {
        return Response.json({
          id: 'aiostreams.fixture',
          name: 'Streams del usuario',
          resources: ['stream'],
        });
      }
      if (url.pathname.includes('/stream/')) {
        expect(url.href).toBe(
          midnight + '/stremio/u/fixture-profile/stream/series/tt0903747:2:3.json?v=fixture',
        );
        return Response.json({
          streams: [
            { url: resolver, title: '1080p', behaviorHints: { filename: 'episode.mkv' } },
            { url: rejected },
            { url: midnight + '/static/no-streams.mkv' },
            { infoHash: 'fixture-torrent' },
          ],
        });
      }
      if (url.href === resolver)
        return new Response(null, { status: 307, headers: { Location: cdn } });
      expect(url.href).toBe(cdn);
      expect(options.headers.Range).toMatch(/^bytes=0-(?:3|4095)$/);
      return new Response(ebml, { status: 206, headers: { 'Content-Range': 'bytes 0-3/4' } });
    });
    vi.stubGlobal('fetch', upstream);
    const addons = '/api/account/addons';
    expect(
      (
        await request(addons, 'alice', {
          provider: 'aiostreams',
          url: rejected.replace('video.mkv', 'manifest.json'),
        })
      ).status,
    ).toBe(422);
    expect(upstream).not.toHaveBeenCalled();
    const saved = await request(addons, 'alice', {
      provider: 'aiostreams',
      url: aio.replace('https:', 'stremio:'),
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ connected: ['aiostreams'] });
    expect(await (await request(addons, 'bob')).json()).toEqual({ connected: [] });
    expect(
      JSON.stringify(sqlite.prepare('SELECT encrypted_config FROM account_aiostreams').all()),
    ).not.toContain('fixture-profile');
    expect((await request(streams, 'bob')).status).toBe(403);
    const result = await (await request(streams, 'alice')).json();
    expect(result.sources).toMatchObject([
      { provider: 'aiostreams', quality: '1080p', type: 'mkv' },
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /fixture-secret|fixture-cdn-token|midnightignite|wrong\.example/,
    );

    const original = result.sources[0].signedUrl;
    expect(original).toBe(result.sources[0].url);
    const prefix = await (await request(original + '&inspect=prefix', 'alice')).json();
    expect(prefix).toMatchObject({ format: 'mkv', upstreamStatus: 206, rangeMode: 'stream' });
    expect(prefix.signedUrl).toMatch(/^\/api\/frame\/direct\?n=/);
    expect(prefix.signedUrl).not.toBe(original);
    const binary = prefix.signedUrl + '&inspect=binary';
    expect((await request(binary, 'bob', null, null, 'bytes=0-3')).status).toBe(403);
    expect((await request(binary, 'bob', null, 'bytes=0-3')).status).toBe(403);
    expect((await request(binary, 'alice', null, 'bytes=0-2097152')).status).toBe(400);
    const part = await request(binary, 'alice', null, null, 'bytes=0-3');
    expect(part.status).toBe(200);
    expect(part.headers.get('X-FGX-Media')).toBe('buffer');
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(ebml);
    const streaming = new TransformStream();
    upstream.mockResolvedValueOnce(
      new Response(streaming.readable, {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-3/4', 'Content-Length': '4' },
      }),
    );
    const forwarded = await request(binary, 'alice', null, null, 'bytes=0-3');
    expect(forwarded.headers.get('X-FGX-Media')).toBe('stream');
    expect(forwarded.headers.get('X-Nuve-Range')).toBe('bytes 0-3/4');
    const reading = forwarded.arrayBuffer();
    const writer = streaming.writable.getWriter();
    await writer.write(ebml);
    await writer.close();
    expect(new Uint8Array(await reading)).toEqual(ebml);
    upstream.mockResolvedValueOnce(
      new Response(ebml, {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-3/4', 'Content-Length': '5' },
      }),
    );
    expect((await request(binary, 'alice', null, null, 'bytes=0-3')).status).toBe(502);
    const partial = await request(binary, 'alice', null, 'bytes=0-3');
    expect(partial.status).toBe(206);
    expect(partial.headers.get('Content-Range')).toBe('bytes 0-3/4');
    expect(partial.headers.get('Content-Length')).toBe('4');
    expect(new Uint8Array(await partial.arrayBuffer())).toEqual(ebml);
    upstream.mockResolvedValueOnce(
      new Response(null, { status: 503, headers: { 'Retry-After': '2' } }),
    );
    const unavailable = await request(binary, 'alice', null, 'bytes=0-3');
    expect(unavailable.status).toBe(502);
    expect(unavailable.headers.get('Retry-After')).toBe('2');
    expect(await unavailable.json()).toEqual({
      success: false,
      upstreamStatus: 503,
      upstreamHop: 'torbox_cdn',
    });
    expect(
      upstream.mock.calls.map(([url]) => String(url)).filter((url) => url === resolver),
    ).toHaveLength(1);

    upstream.mockResolvedValueOnce(
      new Response(null, { status: 307, headers: { Location: rejected } }),
    );
    const beforeRedirect = upstream.mock.calls.length;
    const denied = await request(original + '&inspect=prefix', 'alice');
    expect(denied.status).toBe(502);
    expect(await denied.json()).toEqual({
      success: false,
      code: 'AIOSTREAMS_MEDIA_REDIRECT_DESTINATION',
      upstreamStatus: 307,
    });
    expect(upstream).toHaveBeenCalledTimes(beforeRedirect + 1);
  });

  it('lee fuentes de TorBox después de los avisos y conserva los motivos de descarte', async () => {
    const { request } = await fixture();
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: 'aiostreams.fixture', resources: ['stream'] }));
    vi.stubGlobal('fetch', upstream);
    const addons = '/api/account/addons';
    expect((await request(addons, 'alice', { provider: 'aiostreams', url: aio })).status).toBe(200);

    const streams = '/api/frame/stream?id=969681&type=movie&provider=aiostreams&imdb=tt0133093';
    const torrentio =
      'https://torrentio.strem.fun/resolve/torbox/fixture-secret/fixture-hash/file/undefined/movie.mkv';
    const torbox =
      'https://api.torbox.app/v1/api/torrents/requestdl?token=fixture-token-for-test&torrent_id=12&file_id=1&redirect=true';
    const cdn = 'https://fixture.latm.tb-cdn.cx/video';
    const notice = {
      externalUrl: 'https://github.com/Viren070/AIOStreams',
      streamData: { type: 'statistic' },
    };
    upstream.mockResolvedValueOnce(
      Response.json({
        streams: [
          ...Array(49).fill(notice),
          { url: torrentio, title: '1080p' },
          { url: torbox, title: '1080p' },
          { url: torrentio.replace('/torbox/', '/other/'), title: '1080p' },
          { url: torbox.replace('/requestdl', '/mylist'), title: '1080p' },
          { url: torbox.replace('redirect=true', 'redirect=false'), title: '1080p' },
        ],
      }),
    );
    const valid = await request(streams, 'alice');
    expect(valid.status).toBe(200);
    const found = (await valid.json()).sources;
    expect(found).toHaveLength(2);
    expect(JSON.stringify(found)).not.toMatch(
      /torrentio\.strem\.fun|api\.torbox\.app|fixture-secret|fixture-token/,
    );

    const ebml = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3);
    upstream
      .mockResolvedValueOnce(new Response(null, { status: 307, headers: { Location: torbox } }))
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: cdn } }))
      .mockResolvedValueOnce(
        new Response(ebml, { status: 206, headers: { 'Content-Range': 'bytes 0-3/4' } }),
      );
    const prefix = await request(found[0].signedUrl + '&inspect=prefix', 'alice');
    expect(await prefix.json()).toMatchObject({
      format: 'mkv',
      signedUrl: expect.stringMatching(/^\/api\/frame\/direct\?n=/),
    });
    expect(upstream.mock.calls.slice(-3).map(([url]) => String(url))).toEqual([
      torrentio,
      torbox,
      cdn,
    ]);

    upstream.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: '/videos/downloading_v3.mp4' },
      }),
    );
    const beforeNotice = upstream.mock.calls.length;
    const pending = await request(found[0].signedUrl + '&inspect=prefix', 'alice');
    expect(pending.status).toBe(502);
    expect(await pending.json()).toEqual({
      success: false,
      code: 'AIOSTREAMS_MEDIA_PENDING',
      upstreamStatus: 302,
    });
    expect(upstream).toHaveBeenCalledTimes(beforeNotice + 1);

    for (const [entries, code, counts] of [
      [[notice], 'AIOSTREAMS_NOTICES', { avisos: 1, p2p: 0 }],
      [[notice, { infoHash: 'fixture-hash' }], 'AIOSTREAMS_P2P_ONLY', { avisos: 1, p2p: 1 }],
      [
        [
          notice,
          { url: 'https://fixture.example/private.mkv', title: '1080p' },
          {
            url: cdn,
            title: '1080p',
            behaviorHints: { proxyHeaders: { request: { Cookie: 'private-fixture' } } },
          },
        ],
        'AIOSTREAMS_UNSUPPORTED_STREAMS',
        { avisos: 1, destino: 1, encabezados: 1 },
      ],
    ]) {
      upstream.mockResolvedValueOnce(Response.json({ streams: entries }));
      const failure = await request(streams, 'alice');
      expect(failure.status).toBe(422);
      const data = await failure.json();
      expect(data).toMatchObject({
        code,
        upstreamStatus: 200,
        aioStreams: { total: entries.length, ...counts },
      });
      expect(JSON.stringify(data)).not.toMatch(/fixture\.example|fixture-hash|private-fixture/);
    }
  });

  it('reintenta una consulta de AIOStreams tras un 503 transitorio y respeta Retry-After', async () => {
    const { request } = await fixture();
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: 'aiostreams.fixture', resources: ['stream'] }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({
          streams: [{ url: 'https://fixture.tb-cdn.cx/movie.mkv', title: '1080p' }],
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'Retry-After': '60' } }));
    vi.stubGlobal('fetch', upstream);
    await request('/api/account/addons', 'alice', { provider: 'aiostreams', url: aio });
    const streams = '/api/frame/stream?id=969681&type=movie&provider=aiostreams&imdb=tt0133093';
    expect((await request(streams, 'alice')).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(3);
    const failure = await request(streams, 'alice');
    expect(await failure.json()).toMatchObject({
      code: 'ADDON_UPSTREAM_HTTP',
      upstreamStatus: 503,
    });
    expect(upstream).toHaveBeenCalledTimes(4);
  });

  it('busca todas las fuentes de AIOStreams y prioriza Full HD antes de HD y manual', async () => {
    const { request } = await fixture();
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: 'aiostreams.fixture', resources: ['stream'] }));
    vi.stubGlobal('fetch', upstream);
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'aiostreams', url: aio })).status,
    ).toBe(200);
    const streams = '/api/frame/stream?id=969681&type=movie&provider=aiostreams&imdb=tt0133093';
    const cdn = 'https://fixture.latm.tb-cdn.cx/';
    const nonMatching = [
      { url: cdn + '720.mkv', title: '720p' },
      { url: cdn + 'unknown.mkv' },
      { url: cdn + 'hd.mkv', title: '1080i' },
      { url: cdn + '4k.mkv', resolution: '2160p', title: '1080p de referencia' },
    ];
    upstream.mockResolvedValueOnce(
      Response.json({
        streams: [
          ...Array.from({ length: 300 }, (_, index) => ({
            url: cdn + index + '.mkv',
            title: '4K',
          })),
          ...nonMatching,
          { url: cdn + 'full%20hd.mkv' },
          { url: cdn + '1920x1080.mp4' },
          { url: cdn + 'parsed.mkv', streamData: { parsedFile: { resolution: '1080p' } } },
        ],
      }),
    );
    const success = await request(streams, 'alice');
    expect(success.status).toBe(200);
    expect((await success.json()).sources.map(({ quality, type }) => [quality, type])).toEqual([
      ['1080p', 'mkv'],
      ['1080p', 'mp4'],
      ['1080p', 'mkv'],
      ['720p', 'mkv'],
      ['Sin identificar', 'mkv'],
    ]);

    upstream.mockResolvedValueOnce(Response.json({ streams: nonMatching.slice(2) }));
    const empty = await request(streams, 'alice');
    expect(empty.status).toBe(422);
    expect(await empty.json()).toMatchObject({
      code: 'AIOSTREAMS_NO_HD',
      aioStreams: { calidad: 2 },
    });
  });

  it('conecta LatinoBrid y entrega fuentes privadas Full HD y HD', async () => {
    const { request } = await fixture();
    const url = 'https://latinobrid.stremx.net/config_prueba/manifest.json';
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ name: 'LatinoBrid', resources: ['stream'] }))
      .mockResolvedValueOnce(
        Response.json({
          streams: [
            { title: '720p', url: 'https://fixture.tb-cdn.io/low.mkv' },
            { title: '2160p', url: 'https://fixture.tb-cdn.io/high.mkv' },
            { title: '1080p', url: 'https://example.org/invalid.mkv' },
            { title: '1080p', url: 'https://latinobrid.stremx.net/config_prueba/play/file.mkv' },
            { title: '1080p', url: 'https://latinobrid.stremx.net/api/v1/video/file.mkv' },
            {
              title: '1080p movie.mkv',
              url: 'https://latinobrid.stremx.net/resolve?id=example&file=movie.mkv',
            },
            { title: '1080p', url: 'https://latinobrid.stremx.net/config_prueba/manifest.json' },
            {
              title: '1080p WEB-DL H.264 EAC3 Latino English 2.4 GB',
              url: 'https://fixture.tb-cdn.io/movie.mkv',
            },
          ],
        }),
      );
    vi.stubGlobal('fetch', upstream);
    const save = (link) =>
      request('/api/account/addons', 'alice', { provider: 'latinobrid', url: link });
    expect((await save(url.replace('.net/', '.net.example.org/'))).status).toBe(400);
    expect(await (await save(url)).json()).toEqual({ connected: ['latinobrid'] });
    const result = await (
      await request(
        '/api/frame/stream?id=969681&type=movie&provider=latinobrid&imdb=tt0133093',
        'alice',
      )
    ).json();
    expect(result.sources).toHaveLength(5);
    expect(result.sources.find((s) => s.details?.video === 'H.264')?.details).toMatchObject({
      torbox: true,
      dual: true,
      bytes: 2400000000,
      release: 'WEB-DL',
      audio: 'Dolby Digital Plus',
    });
    expect(new Set(result.sources.map((s) => s.sourceId)).size).toBe(5);
    expect(result.sources.map((s) => s.quality)).toEqual([
      '1080p',
      '1080p',
      '1080p',
      '1080p',
      '720p',
    ]);
    expect(JSON.stringify(result)).not.toMatch(/config_prueba|fixture.tb-cdn/);
    upstream.mockResolvedValueOnce(
      Response.json({ streams: [{ title: '1080p', url: 'https://example.org/private.mkv' }] }),
    );
    const failed = await request(
      '/api/frame/stream?id=969682&type=movie&provider=latinobrid&imdb=tt0133094',
      'alice',
    );
    expect(await failed.json()).toMatchObject({ aioStreams: { destino: 1, otroDominio: 1 } });
    upstream.mockImplementation(async () => new Response('', { status: 503 }));
    for (const user of ['alice', 'bob']) {
      const inventory = await (await request('/api/frame/providers', user)).json();
      expect(inventory.framePlaybackPaused).toBe(true);
      expect(inventory.providers.some((p) => p.id === 'latinobrid')).toBe(user === 'alice');
      expect(JSON.stringify(inventory)).not.toContain('config_prueba');
    }
  });

  it('acepta una lista extendida de AIOStreams y distingue las respuestas inválidas', async () => {
    const { request } = await fixture();
    const upstream = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: 'aiostreams.fixture', resources: ['stream'] }));
    vi.stubGlobal('fetch', upstream);
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'aiostreams', url: aio })).status,
    ).toBe(200);

    const streams = '/api/frame/stream?id=969681&type=movie&provider=aiostreams&imdb=tt0133093';
    const longList = Response.json({
      streams: [{ url: 'https://fixture.wnam.tb-cdn.io/movie.mkv', title: '1080p' }],
      diagnostics: 'fixture'.repeat(90_000),
    });
    expect((await longList.clone().arrayBuffer()).byteLength).toBeGreaterThan(512_000);
    upstream.mockResolvedValueOnce(longList);
    const valid = await request(streams, 'alice');
    expect(valid.status).toBe(200);
    expect((await valid.json()).sources).toMatchObject([{ provider: 'aiostreams', type: 'mkv' }]);

    for (const [body, code] of [
      [new Response('   <html>respuesta privada</html>'), 'AIOSTREAMS_RESPONSE_HTML'],
      [new Response('{"streams": [respuesta privada'), 'AIOSTREAMS_RESPONSE_JSON'],
      [Response.json({ message: 'respuesta privada' }), 'AIOSTREAMS_RESPONSE_SCHEMA'],
      [
        new Response('respuesta privada', { headers: { 'Content-Length': '4194305' } }),
        'AIOSTREAMS_RESPONSE_TOO_LARGE',
      ],
    ]) {
      upstream.mockResolvedValueOnce(body);
      const failure = await request(streams, 'alice');
      expect(failure.status).toBe(502);
      const diagnosis = await failure.json();
      expect(diagnosis).toMatchObject({ code, upstreamStatus: 200 });
      expect(JSON.stringify(diagnosis)).not.toContain('respuesta privada');
    }
  });

  it('informa cuando Nuve+ solo entrega opciones 4K', async () => {
    const { request } = await fixture();
    vi.stubGlobal('fetch', async (input) =>
      new URL(input).pathname.endsWith('/manifest.json')
        ? Response.json({ name: 'Nuve+', resources: ['stream'] })
        : Response.json({ streams: [{ url: 'https://media.example/only.mkv', quality: 2160 }] }),
    );
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'nuve', url: nuve })).status,
    ).toBe(200);
    const result = await request(movie + '&imdb=tt0133093', 'alice');
    expect(result.status).toBe(422);
    expect(await result.json()).toMatchObject({
      code: 'ADDON_UHD_ONLY',
      error: 'Nuve+ no devolvió ninguna fuente compatible fuera de 4K para este título.',
    });
  });

  it('rechaza dominios ajenos y conserva el enlace anterior si uno nuevo falla', async () => {
    const { request } = await fixture();
    const upstream = vi.fn(async (input) => {
      const host = new URL(input).hostname;
      if (host === 'api.nuvehub.app') {
        if (new URL(input).pathname.startsWith('/invalid/'))
          return new Response(null, { status: 403 });
        return Response.json({ name: 'Nuve+', resources: ['stream'] });
      }
      throw Error('Dominio inesperado');
    });
    vi.stubGlobal('fetch', upstream);
    const path = '/api/account/addons';
    expect(
      (
        await request(path, 'alice', {
          provider: 'nuve',
          url: 'https://api.nuvehub.app.example.com/access/manifest.json',
        })
      ).status,
    ).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
    expect((await request(path, 'alice', { provider: 'nuve', url: nuve })).status).toBe(200);
    expect(
      (
        await request(path, 'alice', {
          provider: 'nuve',
          url: 'https://api.nuvehub.app/invalid/manifest.json',
        })
      ).status,
    ).toBe(422);
    expect(await (await request(path, 'alice')).json()).toEqual({ connected: ['nuve'] });
  });
  it('sigue el manifiesto canónico y consulta las fuentes en esa misma ruta', async () => {
    const { request } = await fixture();
    const seen = [];
    const canonical = 'https://plus.nuvehub.app/fixture-canonical-key/manifest.json/';
    vi.stubGlobal('fetch', async (input, options) => {
      const url = new URL(input);
      expect(options.redirect).toBe('manual');
      seen.push(url.href);
      if (url.href === nuve)
        return new Response(null, { status: 308, headers: { Location: canonical } });
      if (url.href === canonical) return Response.json({ name: 'Nuve+', resources: ['stream'] });
      return Response.json({
        streams: [
          { url: 'https://media.example/video.mp4' },
          { url: 'https://media.example/fixture-personal-key/video.mp4' },
        ],
      });
    });
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'nuve', url: nuve })).status,
    ).toBe(200);
    const result = await (await request(movie + '&imdb=tt0133093', 'alice')).json();
    expect(result.sources).toHaveLength(2);
    expect(result.sources[1].url).toMatch(/^\/api\/frame\/direct\?n=/);
    expect(seen).toEqual([
      nuve,
      canonical,
      'https://plus.nuvehub.app/fixture-canonical-key/stream/movie/tt0133093.json',
    ]);
  });

  it('devuelve un MKV privado de Nuve+ y entrega sus rangos solo a la sesión que lo pidió', async () => {
    const { request } = await fixture();
    const media = 'https://media.example/fixture-personal-key/fuente.mkv';
    const final = 'https://cdn.example/fuente';
    const content = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3);
    const upstream = vi.fn(async (input, options) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/manifest.json'))
        return Response.json({ name: 'Nuve+', resources: ['stream'] });
      if (url.hostname === 'api.nuvehub.app')
        return Response.json({
          streams: [
            {
              url: media,
              behaviorHints: { proxyHeaders: { request: { 'User-Agent': 'FixturePlayer' } } },
            },
          ],
        });
      expect(options.redirect).toBe('manual');
      expect(options.headers.Range).toBe('bytes=0-3');
      if (url.href === media) {
        expect(options.headers['User-Agent']).toBe('FixturePlayer');
        return new Response(null, { status: 307, headers: { Location: final } });
      }
      expect(url.href).toBe(final);
      expect(options.headers['User-Agent']).toBeUndefined();
      return new Response(content, {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-3/26', 'Content-Type': 'application/octet-stream' },
      });
    });
    vi.stubGlobal('fetch', upstream);
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'nuve', url: nuve })).status,
    ).toBe(200);
    const result = await (await request(movie + '&imdb=tt0133093', 'alice')).json();
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ type: 'mkv', mime: 'video/x-matroska' });
    expect(JSON.stringify(result)).not.toMatch(/fixture-personal-key|FixturePlayer|media\.example/);
    const address = result.sources[0].signedUrl;
    const binaryAddress = address + '&inspect=binary';
    const beforeDenied = upstream.mock.calls.length;
    expect((await request(address, 'bob', null, 'bytes=0-3')).status).toBe(403);
    expect((await request(address + '&inspect=chunk', 'alice', null, 'bytes=0-')).status).toBe(400);
    expect((await request(binaryAddress, 'bob', null, null, 'bytes=0-3')).status).toBe(403);
    expect((await request(binaryAddress, 'alice', null, null, 'bytes=0-2097152')).status).toBe(400);
    expect((await request(binaryAddress, 'alice', null, 'bytes=0-3', 'bytes=0-3')).status).toBe(
      400,
    );
    expect(upstream.mock.calls.length).toBe(beforeDenied);
    const binary = await request(address, 'alice', null, 'bytes=0-3');
    expect(binary.status).toBe(206);
    expect(binary.headers.get('Content-Type')).toBe('video/x-matroska');
    expect(new Uint8Array(await binary.arrayBuffer())).toEqual(content);
    const part = new Uint8Array(131072).fill(42);
    const fullRange = { 'Content-Range': 'bytes 524288-786431/1048576' };
    upstream.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(part);
            controller.enqueue(part);
            controller.close();
          },
        }),
        { status: 206, headers: fullRange },
      ),
    );
    const materialized = await request(binaryAddress, 'alice', null, null, 'bytes=524288-786431');
    expect(upstream.mock.lastCall[1].headers.Range).toBe('bytes=524288-786431');
    expect(materialized.status).toBe(200);
    expect(materialized.headers.get('X-Nuve-Range')).toBe(fullRange['Content-Range']);
    expect(materialized.headers.has('Content-Range')).toBe(false);
    expect(new Uint8Array(await materialized.arrayBuffer())).toEqual(
      new Uint8Array(262144).fill(42),
    );
    upstream.mockResolvedValueOnce(new Response(part, { status: 206, headers: fullRange }));
    expect((await request(binaryAddress, 'alice', null, null, 'bytes=524288-786431')).status).toBe(
      502,
    );
    const block = await request(address + '&inspect=chunk', 'alice', null, 'bytes=0-3');
    expect(block.status).toBe(200);
    expect(await block.json()).toMatchObject({ start: 0, end: 3, total: 26, bytes: 'GkXfow==' });
    upstream.mockRejectedValueOnce(new DOMException('Tiempo agotado', 'TimeoutError'));
    expect((await request(address + '&inspect=chunk', 'alice', null, 'bytes=0-3')).status).toBe(
      504,
    );
  });

  it('inspecciona el prefijo de un archivo Nuve+ sin extensión aunque el origen ignore Range', async () => {
    const { request } = await fixture();
    const content = new Uint8Array(8192);
    content.set([0x1a, 0x45, 0xdf, 0xa3]);
    const upstream = vi.fn(async (input, options) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/manifest.json'))
        return Response.json({ name: 'Nuve+', resources: ['stream'] });
      if (url.hostname === 'api.nuvehub.app')
        return Response.json({ streams: [{ url: 'https://media.example/opaque' }] });
      expect(options.headers.Range).toBe('bytes=0-4095');
      return new Response(content, { headers: { 'Content-Type': 'application/octet-stream' } });
    });
    vi.stubGlobal('fetch', upstream);
    expect(
      (await request('/api/account/addons', 'alice', { provider: 'nuve', url: nuve })).status,
    ).toBe(200);
    const { sources } = await (await request(movie + '&imdb=tt0133093', 'alice')).json();
    expect(sources[0].type).toBe('mp4');
    const address = sources[0].signedUrl + '&inspect=prefix';
    const beforeDenied = upstream.mock.calls.length;
    expect((await request(address, 'bob')).status).toBe(403);
    expect((await request(address, 'alice', null, 'bytes=5-9')).status).toBe(400);
    expect(upstream.mock.calls.length).toBe(beforeDenied);
    const inspected = await request(address, 'alice');
    expect(await inspected.json()).toEqual({ format: 'mkv', bytes: 4096, upstreamStatus: 200 });
  });

  it('detiene redirecciones ajenas y diferencia una página HTML de un fallo de red', async () => {
    const { request, sqlite } = await fixture();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const connect = () => request('/api/account/addons', 'alice', { provider: 'nuve', url: nuve });
    fetch.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: 'https://unrelated.example/fixture-personal-key/manifest.json' },
      }),
    );
    const denied = await connect();
    expect(denied.status).toBe(422);
    expect(await denied.json()).toMatchObject({ code: 'ADDON_REDIRECT' });
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockResolvedValueOnce(new Response('<html>Fixture</html>'));
    expect(await (await connect()).json()).toMatchObject({ code: 'ADDON_RESPONSE_FORMAT' });
    fetch.mockRejectedValueOnce(Error('Could not fetch: ' + nuve));
    const offline = await connect();
    expect(offline.status).toBe(502);
    const offlineJson = await offline.json();
    expect(offlineJson.code).toBe('ADDON_NETWORK');
    expect(JSON.stringify(offlineJson)).not.toMatch(/fixture-|https:/);
    expect(sqlite.prepare('SELECT provider FROM account_addons').all()).toEqual([]);
  });
});

it.each(['aiostreams', 'latinobrid'])(
  'aplica el límite global en el listado y los pases de %s',
  async (provider) => {
    const { request, env } = await fixture();
    env.ADMIN_USERNAME = 'alice';
    const url =
      provider === 'aiostreams' ? aio : 'https://latinobrid.stremx.net/config_prueba/manifest.json';
    await saveAddon(env, { id: 'bob' }, provider, { url, idType: 'imdb' });
    const settings = '/api/account/admin/settings';
    const change = (owner, torboxLimit) => request(settings, owner, { torboxLimit });
    expect((await change('bob', false)).status).toBe(403);
    expect((await change('alice', 'false')).status).toBe(400);
    const path = '/api/frame/stream?id=969681&type=movie&provider=' + provider + '&imdb=tt0133093';
    const limit = 15000000000;
    const source = (videoSize, i) => ({
      title: '1080p',
      url: 'https://fixture.tb-cdn.io/' + i + '.mkv',
      behaviorHints: { videoSize },
    });
    const big = Array.from({ length: 49 }, (_, i) => source(limit + 1, i));
    let streams = [...big, source(limit, 50), source(undefined, 51)];
    let total = limit;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input) =>
        String(input).includes('/stream/')
          ? Response.json({ streams })
          : new Response(Uint8Array.of(26, 69, 223, 163), {
              status: 206,
              headers: { 'Content-Range': 'bytes 0-3/' + total },
            }),
      ),
    );
    const list = await (await request(path, 'bob')).json();
    expect(list.sources?.map((s) => s.details.bytes)).toEqual([limit, 0]);
    const ticket = list.sources[1].signedUrl;
    const prefix = () => request(ticket + '&inspect=prefix', 'bob');
    expect((await prefix()).status).toBe(200);
    const setGB = (limitGB) => request(settings, 'alice', { torboxLimit: true, limitGB });
    expect((await setGB(8)).status).toBe(200);
    expect((await prefix()).status).toBe(403);
    expect((await (await request(path, 'bob')).json()).sources).toHaveLength(1);
    expect((await setGB(15)).status).toBe(200);
    total = limit + 1;
    expect(await (await prefix()).json()).toMatchObject({ code: 'TORBOX_SIZE_LIMIT' });
    total = '*';
    expect(await (await prefix()).json()).toMatchObject({ code: 'TORBOX_SIZE_UNKNOWN' });
    streams = [big[0]];
    expect(await (await request(path, 'bob')).json()).toMatchObject({ code: 'TORBOX_SIZE_LIMIT' });
    expect((await change('alice', false)).status).toBe(200);
    total = limit + 1;
    const large = (await (await request(path, 'bob')).json()).sources[0].signedUrl;
    expect((await request(large + '&inspect=prefix', 'bob')).status).toBe(200);
    expect((await change('alice', true)).status).toBe(200);
    expect((await request(large + '&inspect=binary', 'bob', null, 'bytes=0-3')).status).toBe(403);
    expect((await request(large, 'bob', null, 'bytes=0-3')).status).toBe(403);
  },
);

it('clasifica un episodio antes del límite de 48 sin divulgar rutas de TorBox', async () => {
  const { request } = await fixture();
  const cdn = 'https://fixture.tb-cdn.io/';
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ id: 'aiostreams.fixture', resources: ['stream'] }))
    .mockResolvedValueOnce(
      Response.json({
        streams: [
          ...Array.from({ length: 49 }, (_, i) => ({ name: 'Comet 720p', url: cdn + i + '.mkv' })),
          { name: '[P2P] Comet 720p', url: cdn + 'peer.mkv' },
          {
            name: '[TB ⚡] Comet 1080p',
            description: 'AVC DD+ 846 MB Latino',
            behaviorHints: { filename: 'Ben 10 (2005) - S01E01.mkv' },
            url: cdn + 'secret.mkv',
          },
          { name: 'Torrentio FHD', description: 'Latino English x264', url: cdn + 'dual.mkv' },
        ],
      }),
    );
  vi.stubGlobal('fetch', upstream);
  await request('/api/account/addons', 'alice', { provider: 'aiostreams', url: aio });
  const result = await (
    await request(
      '/api/frame/stream?id=4686&type=tv&provider=aiostreams&imdb=tt0760437&season=1&episode=1',
      'alice',
    )
  ).json();
  expect(String(upstream.mock.calls[1][0].url || upstream.mock.calls[1][0])).toContain(
    '/series/tt0760437:1:1.json',
  );
  expect(result.aioStreams).toMatchObject({
    total: 52,
    p2p: 1,
    disponibles1080: 2,
    disponibles720: 46,
    limiteLista: 3,
  });
  expect(result.sources[0]).toMatchObject({
    quality: '1080p',
    details: { languages: ['Latino'], video: 'H.264', dual: false },
  });
  expect(result.sources[1].details.dual).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/secret.mkv|fixture.tb-cdn/);
});
