// @ts-check
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/server/index.js';
import { database } from '../fixtures/d1-fixture.mjs';
import { SESSION_COOKIE, hash } from '../../src/server/lib/auth.js';

const origin = 'https://frangaflix.test';
const nuve = 'https://api.nuvehub.app/fixture-personal-key/manifest.json?auth=fixture-value';
const latam = 'https://addonlatam.duckdns.org/fixture-other-key/manifest.json';
const movie = '/api/frame/stream?id=603&type=movie&provider=nuve';
const episode = '/api/frame/stream?id=1396&type=tv&provider=addon_latam&season=2&episode=3';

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
  function request(path, owner, body) {
    return app.fetch(
      new Request(origin + path, {
        method: body ? 'PUT' : 'GET',
        headers: {
          ...(owner ? { Cookie: SESSION_COOKIE + '=' + tokens[owner] } : {}),
          ...(body ? { Origin: origin, 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
    );
  }
  return { request, sqlite };
}
describe('complementos privados de la cuenta', () => {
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
      expect(options.redirect).toBe('error');
      if (url.hostname === 'api.nuvehub.app') {
        expect(url.pathname).toBe('/fixture-personal-key/stream/movie/tt0133093.json');
        expect(url.searchParams.get('auth')).toBe('fixture-value');
        return Response.json({
          streams: [
            { url: 'https://media.example/movie/master.m3u8', title: '4K · Latino' },
            { url: 'https://media.example/fixture-personal-key/video.mp4' },
            { externalUrl: 'https://media.example/' },
            { infoHash: '0123456789' },
          ],
        });
      }
      expect(url.pathname).toBe('/fixture-other-key/stream/series/tmdb:1396:2:3.json');
      return Response.json({
        streams: [{ url: 'https://media.example/movie.mp4', title: '1080p Latino' }],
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
    expect(aliceProviders.providers.map((p) => p.id)).toContain('nuve');
    expect(aliceProviders.providers.map((p) => p.id)).not.toContain('addon_latam');
    expect(bobProviders.providers.map((p) => p.id)).toContain('addon_latam');
    const beforeForbidden = upstream.mock.calls.length;
    expect((await request(movie + '&imdb=tt0133093', 'bob')).status).toBe(403);
    expect(upstream.mock.calls.length).toBe(beforeForbidden);
    expect(await (await request(movie, 'alice')).json()).toMatchObject({
      code: 'ADDON_NEEDS_IMDB',
    });
    const nuveResult = await (await request(movie + '&imdb=tt0133093', 'alice')).json();
    expect(nuveResult.sources).toHaveLength(1);
    expect(nuveResult.sources[0]).toMatchObject({ type: 'hls', quality: '4K', language: 'es' });
    expect(nuveResult.sources[0].signedUrl).toMatch(/^\/api\/frame\/direct\?/);
    expect(JSON.stringify(nuveResult)).not.toMatch(/fixture-|manifest\.json/);
    const latamResult = await (await request(episode, 'bob')).json();
    expect(latamResult.sources[0]).toMatchObject({ type: 'mp4', quality: '1080p' });
    expect((await request(privateRoute, 'alice', { provider: 'nuve', url: null })).status).toBe(
      200,
    );
    expect(await (await request(privateRoute, 'alice')).json()).toEqual({ connected: [] });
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
});
