import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { frameRoute } from '../../src/server/routes/frame.js';

describe('frame', () => {
  it('FGX-082 omite las 17 fuentes retiradas aunque FrameXTV las anuncie como disponibles', async () => {
    const retired = [
      'miner',
      'valkyrie',
      'headhunter',
      'electro_wizard',
      'lavahound',
      'hog_rider',
      'golem',
      'witch',
      'dragon',
      'pekka',
      'archer',
      'wizard',
      'mini_pekka',
      'wall_breaker',
      'yeti',
      'super_dragon',
      'ice_golem',
      'miner_xix',
      'lava_hound_xii',
    ];
    const kept = ['dragon_rider', 'super_pekka', 'royal_champion', 'electro_dragon'];
    const base = 'https://frangaflix.test/api/frame';
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (address) => {
      const target = new URL(address);
      calls.push(target.pathname);
      return Response.json({
        providers: [
          ...[...retired, ...kept].map((id) => ({ id, category: 'movie_tv', status: 'available' })),
          {
            id: 'archived_wizard',
            name: 'Electro Wizard XXXII',
            category: 'movie_tv',
            status: 'available',
          },
        ],
      });
    };
    try {
      const response = await frameRoute(new Request(base + '/providers'));
      assert.equal(response.status, 200);
      const ids = (await response.json()).providers.map(({ id }) => id);
      assert.deepEqual(ids, [...kept, 'movy', 'barbarian', 'super_barbarian']);
      for (const path of ['/stream', '/api/stream']) {
        for (const provider of retired) {
          const response = await frameRoute(
            new Request(base + path + '?id=1&type=movie&provider=' + provider),
          );
          assert.equal(response.status, 404, provider);
        }
      }
      assert.deepEqual(calls, ['/api/providers']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('conserva los casos de regresión existentes', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (address, options) => {
      const u = new URL(address);
      calls.push({ u, options });
      if (u.origin === 'https://db.wecollege.net')
        return Response.json({ id: u.pathname.split('/').pop(), title: 'Ficha' });
      assert.equal(u.origin, 'https://api.framextv.tech');
      if (u.pathname === '/api/stream')
        return Response.json({
          success: true,
          sources: [
            {
              url: 'https://api.framextv.tech/api/proxy?url=https%3A%2F%2Fvideo.test%2Fmaster.m3u8&ref=https%3A%2F%2Fvideo.test%2F',
              language: 'en',
            },
            { url: 'https://cdn.test/video.mp4' },
          ],
        });
      if (u.pathname === '/api/proxy') {
        if (u.searchParams.get('url')?.includes('nested.m3u8'))
          return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nvariant.m3u8', {
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
          });
        if (u.searchParams.get('url')?.includes('variant.m3u8'))
          return new Response('#EXTM3U\n#EXTINF:6,\npart.ts', {
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
          });
        if (u.searchParams.get('url')?.includes('master.m3u8'))
          return new Response(
            '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:10,\nsegment.ts',
            { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } },
          );
        if (u.searchParams.get('url')?.includes('bad.m3u8'))
          return new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="javascript:bad"', {
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
          });
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 206,
          headers: { 'Content-Type': 'video/mp2t', 'Content-Range': 'bytes 0-2/3' },
        });
      }
      return Response.json({ success: true, providers: [] });
    };
    try {
      const response = await frameRoute(
        new Request(
          'https://frangaflix.test/api/frame/stream?id=1084244&type=movie&provider=giant&title=Toy+Story+5&year=2026',
        ),
      );
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.ok(data.sources[0].url.startsWith('https://frangaflix.test/api/frame/media?path='));
      assert.equal(
        data.sources[1].url,
        'https://cdn.test/video.mp4',
        'external media server URL unchanged',
      );
      assert.equal(calls[0].u.searchParams.get('provider'), 'giant');
      const master = await frameRoute(new Request(data.sources[0].url));
      const text = await master.text();
      const segmentUrl = text.trim().split('\n').at(-1);
      const keyUrl = text.match(/URI="([^"]+)"/)[1];
      for (const [resource, expected] of [
        [segmentUrl, 'https://video.test/segment.ts'],
        [keyUrl, 'https://video.test/key.bin'],
      ]) {
        const local = new URL(resource);
        assert.equal(local.origin, 'https://frangaflix.test');
        assert.equal(local.pathname, '/api/frame/media');
        const proxy = new URL(local.searchParams.get('path'), 'https://api.framextv.tech');
        assert.equal(proxy.searchParams.get('url'), expected);
        assert.equal(proxy.searchParams.get('ref'), 'https://video.test/');
      }
      const segment = await frameRoute(
        new Request(segmentUrl, { headers: { Range: 'bytes=0-2' } }),
      );
      assert.equal(segment.status, 206);
      assert.equal(segment.headers.get('Content-Range'), 'bytes 0-2/3');
      assert.equal(calls.at(-1).options.headers.Range, 'bytes=0-2');
      assert.equal((await segment.arrayBuffer()).byteLength, 3);
      assert.equal(calls.at(-1).u.searchParams.get('url'), 'https://video.test/segment.ts');
      const nested = await frameRoute(
        new Request(
          'https://frangaflix.test/api/frame/media?path=' +
            encodeURIComponent('/api/proxy?url=https://video.test/nested.m3u8'),
        ),
      );
      const variantUrl = (await nested.text()).trim().split('\n').at(-1);
      assert.equal(new URL(variantUrl).pathname, '/api/frame/media');
      const variant = await frameRoute(new Request(variantUrl));
      const partUrl = (await variant.text()).trim().split('\n').at(-1);
      assert.equal(new URL(partUrl).pathname, '/api/frame/media');
      await frameRoute(new Request(partUrl));
      assert.equal(calls.at(-1).u.searchParams.get('url'), 'https://video.test/part.ts');
      const bad = await frameRoute(
        new Request(
          'https://frangaflix.test/api/frame/media?path=' +
            encodeURIComponent('/api/proxy?url=https://video.test/bad.m3u8'),
        ),
      );
      assert.equal(bad.status, 502);
      const detail = await frameRoute(
        new Request('https://frangaflix.test/api/frame/details?id=603&type=movie'),
      );
      assert.equal(detail.status, 200);
      assert.deepEqual(
        calls.slice(-2).map((c) => c.u.pathname),
        ['/3/movie/603', '/3/movie/603/credits'],
      );

      const legacyDetail = await frameRoute(
        new Request('https://frangaflix.test/api/frame/api/details?id=1399&type=tv'),
      );
      assert.equal(legacyDetail.status, 200);
      const before = calls.length;
      for (const query of [
        'id=../secret&type=movie',
        'id=603&type=bad',
        'id=603&type=movie&url=https://evil.test',
      ])
        assert.equal(
          (await frameRoute(new Request('https://frangaflix.test/api/frame/details?' + query)))
            .status,
          400,
        );

      for (const request of [
        new Request('https://frangaflix.test/api/frame/media?path=https://evil.test/x'),
        new Request('https://frangaflix.test/api/frame/stream?id=1&type=movie&provider=bad/id'),
        new Request('https://frangaflix.test/api/frame/search?url=https://evil.test'),
      ])
        assert.equal((await frameRoute(request)).status, 400);
      assert.equal(
        (
          await frameRoute(
            new Request('https://frangaflix.test/api/frame/providers', { method: 'POST' }),
          )
        ).status,
        405,
      );
      assert.equal(
        (
          await frameRoute(
            new Request('https://frangaflix.test/api/frame/providers', {
              headers: { Origin: 'https://evil.test' },
            }),
          )
        ).status,
        403,
      );
      assert.equal(calls.length, before, 'invalid requests never reach upstream');
    } finally {
      globalThis.fetch = originalFetch;
    }
    console.log(
      'Pasó Frame en Cloudflare: Giant, origen, rutas fijas, URLs externas, listas HLS y rangos de video.',
    );
    // Fixed season endpoint: validate IDs and the existing playback season range.
    const oldSeasonFetch = globalThis.fetch;
    let seasonCalls = 0;
    globalThis.fetch = async (address) => {
      const u = new URL(address);
      seasonCalls++;
      assert.equal(u.origin, 'https://db.wecollege.net');
      assert.equal(u.pathname, '/3/tv/46260/season/1');
      return Response.json({ success: true, season_number: 1, episodes: [{ episode_number: 1 }] });
    };
    try {
      for (const prefix of ['/api/frame/season', '/api/frame/api/season']) {
        const response = await frameRoute(
          new Request('https://frangaflix.test' + prefix + '?id=46260&season=1'),
        );
        assert.equal(response.status, 200);
        assert.equal((await response.json()).episodes.length, 1);
      }
      const count = seasonCalls;
      for (const query of [
        'id=x&season=1',
        'id=46260&season=0',
        'id=46260&season=2002',
        'id=46260&season=1&url=https://evil.test',
        'id=46260&season=-1',
      ])
        assert.equal(
          (await frameRoute(new Request('https://frangaflix.test/api/frame/season?' + query)))
            .status,
          400,
        );
      assert.equal(seasonCalls, count);
    } finally {
      globalThis.fetch = oldSeasonFetch;
    }
    console.log(
      'Passed season adapter: canonical upstream route, both public prefixes, strict IDs/query keys and no year-as-season forwarding.',
    );
  });
});
