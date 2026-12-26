import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { database } from '../fixtures/d1-fixture.mjs';
import app from '../../src/server/index.js';
const accountRoute = (request, env) => app.fetch(request, env);
const castRoute = (request, env) => app.fetch(request, env);

describe('cast-proxy', () => {
  it.each(['https://spatula.hybrows.workers.dev/', 'https://api.framextv.tech/api/proxy'])(
    'PROXY-H02/N01/S01 conserva pases, alcance y subtítulos de %s',
    async (worker) => {
      const { env, sqlite, user } = await database();
      await user('caster', 'caster');
      const origin = 'https://frangaflix.pages.dev';
      const login = await accountRoute(
          new Request(origin + '/api/account/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'caster',
              password: 'test password with sufficient length',
            }),
          }),
          env,
        ),
        cookie = login.headers.get('Set-Cookie').split(';')[0];
      const proxy = (url) =>
        worker +
        '?' +
        new URLSearchParams({
          url,
          ref: 'https://provider.test/',
          origin: 'https://provider.test',
        });
      const prepare = (url, subtitle) =>
        castRoute(
          new Request(origin + '/api/cast/prepare', {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ url, subtitle }),
          }),
          env,
        );
      const old = globalThis.fetch;
      let observedRange,
        expectedWorker = worker,
        proxiedPlaylist = false,
        largePlaylist = false;
      globalThis.fetch = async (address, options) => {
        const url = new URL(address);
        assert.equal(url.origin, new URL(expectedWorker).origin);
        assert.equal(new Headers(options.headers).has('Cookie'), false);
        assert.equal(options.redirect, 'error');
        const target = new URL(url.searchParams.get('url'));
        if (target.pathname === '/master.m3u8' && largePlaylist)
          return new Response(
            '#EXTM3U\n' +
              Array.from(
                { length: 1106 },
                (_, i) => '#EXTINF:6,\nhttps://cdn.test/chunks/' + i + '.m4s',
              ).join('\n'),
            { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } },
          );
        if (target.pathname === '/master.m3u8')
          return new Response(
            '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\n' +
              (proxiedPlaylist ? proxy('https://cdn.test/sub/variant.m3u8') : 'sub/variant.m3u8'),
            { headers: { 'Content-Type': 'application/octet-stream' } },
          );
        if (target.pathname === '/sub/variant.m3u8') {
          assert.equal(url.searchParams.get('ref'), 'https://provider.test/');
          return new Response(
            '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXT-X-KEY:METHOD=AES-128,URI="https://keys.test/key.bin"\n#EXTINF:5,\n../segment.m4s',
            { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } },
          );
        }
        if (target.pathname === '/captions.srt')
          return new Response('1\n00:00:01,000 --> 00:00:03,000\nHola desde el proveedor');
        observedRange = new Headers(options.headers).get('Range');
        return new Response('MEDIA', {
          status: observedRange ? 206 : 200,
          headers: {
            'Content-Type': 'video/mp4',
            'Accept-Ranges': 'bytes',
            ...(observedRange ? { 'Content-Range': 'bytes 0-4/5' } : {}),
          },
        });
      };
      try {
        const result = await (
          await prepare(
            proxy('https://cdn.test/master.m3u8'),
            proxy('https://cdn.test/captions.srt'),
          )
        ).json();
        assert.match(result.url, /\/api\/cast\/media\?/);
        assert.equal(result.fallbackUrl, proxy('https://cdn.test/master.m3u8'));
        const root = await castRoute(new Request(result.url), env);
        assert.match(root.headers.get('Content-Type'), /mpegurl/);
        assert.equal(root.headers.get('Access-Control-Allow-Origin'), '*');
        const variant = (await root.text()).split('\n').find((line) => line.startsWith('https:'));
        const playlist = await castRoute(new Request(variant), env),
          text = await playlist.text();
        const init = text.match(/MAP:URI="([^"]+)"/)[1],
          key = text.match(/128,URI="([^"]+)"/)[1],
          segment = text.split('\n').find((line) => line.startsWith('https:'));
        for (const url of [init, key])
          assert.equal((await castRoute(new Request(url), env)).status, 200);
        const response = await castRoute(
          new Request(segment, { headers: { Range: 'bytes=0-4' } }),
          env,
        );
        assert.equal(response.status, 206);
        assert.equal(observedRange, 'bytes=0-4');
        assert.equal(response.headers.get('Content-Range'), 'bytes 0-4/5');
        const sub = await castRoute(
          new Request(
            origin +
              '/api/cast/subtitle?' +
              new URLSearchParams({
                ticket: result.ticket,
                source: 'provider',
                offset: '2',
                rate: '1.04',
              }),
          ),
          env,
        );
        assert.equal(sub.status, 200);
        assert.match(await sub.text(), /00:00:03.040 --> 00:00:05.120\nHola desde el proveedor/);
        const rawCaption = await (
          await prepare(proxy('https://cdn.test/master.m3u8'), 'https://cdn.test/captions.srt')
        ).json();
        expectedWorker = 'https://api.framextv.tech/api/proxy';
        const rawSub = await castRoute(
          new Request(
            origin +
              '/api/cast/subtitle?' +
              new URLSearchParams({
                ticket: rawCaption.ticket,
                source: 'provider',
              }),
          ),
          env,
        );
        assert.equal(rawSub.status, 200);
        assert.match(await rawSub.text(), /Hola desde el proveedor/);
        expectedWorker = worker;
        proxiedPlaylist = true;
        const wrappedRoot = await castRoute(new Request(result.url), env);
        const wrappedVariant = (await wrappedRoot.text())
          .split('\n')
          .find((line) => line.startsWith('https:'));
        assert.match(
          await (await castRoute(new Request(wrappedVariant), env)).text(),
          /#EXT-X-MAP/,
        );
        proxiedPlaylist = false;
        const escaped = new URL(variant);
        escaped.searchParams.set('resource', '../secret.m3u8');
        assert.equal(
          (await castRoute(new Request(escaped), env)).status,
          403,
          'a scoped pass cannot leave its authorized directory',
        );
        escaped.searchParams.set('resource', 'https://private.test/stream');
        assert.equal(
          (await castRoute(new Request(escaped), env)).status,
          403,
          'a scoped pass cannot change the media origin',
        );
        largePlaylist = true;
        const large = await castRoute(new Request(result.url), env),
          largeText = await large.text(),
          links = largeText.split('\n').filter((line) => line.startsWith('https:'));
        assert.equal(links.length, 1106);
        assert.equal(
          new Set(links.map((link) => new URL(link).searchParams.get('ticket'))).size,
          1,
          'long playlists reuse one signed scope instead of signing every segment',
        );
        largePlaylist = false;
        assert.equal((await prepare(worker + '?url=http://private.test/stream')).status, 400);
        assert.equal(
          (await prepare(worker + '?url=https://user:pass@private.test/stream')).status,
          400,
        );
        assert.equal(
          (await prepare(worker + 'other?url=https://cdn.test/master.m3u8')).status,
          400,
        );
        const direct = await (await prepare('https://cdn.test/video.mp4')).json();
        assert.equal(
          direct.url,
          'https://cdn.test/video.mp4',
          'unrecognized external origins retain direct delivery',
        );
        const denied = await castRoute(
          new Request(
            origin +
              '/api/cast/subtitle?' +
              new URLSearchParams({
                ticket: direct.ticket,
                source: 'provider',
                url: 'https://untrusted.test/secret',
              }),
          ),
          env,
        );
        assert.equal(
          denied.status,
          400,
          'provider captions require a URL bound to the signed ticket',
        );
      } finally {
        globalThis.fetch = old;
        sqlite.close();
      }
      console.log(
        'Cast proxy: worker HLS, relative variants/maps/keys/segments, octet-stream manifests, ranges/CORS and signed SRT conversion passed',
      );
    },
  );
});
