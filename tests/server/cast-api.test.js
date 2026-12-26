import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { database } from '../fixtures/d1-fixture.mjs';
import app from '../../src/server/index.js';
const accountRoute = (request, env) => app.fetch(request, env);
const castRoute = (request, env) => app.fetch(request, env);
import { vtt } from '../../src/server/routes/cast.js';

describe('cast-api', () => {
  it('conserva los casos de regresión existentes', async () => {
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
    );
    assert.equal(login.status, 200);
    const cookie = login.headers.get('Set-Cookie').split(';')[0];
    const source =
      origin +
      '/api/frame/media?' +
      new URLSearchParams({
        path:
          '/api/proxy?' +
          new URLSearchParams({
            url: 'https://cdn.test/master.m3u8',
            referer: 'https://provider.test',
          }),
      });
    const prepare = (url = source, headers = { Cookie: cookie }) =>
      castRoute(
        new Request(origin + '/api/cast/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ url }),
        }),
        env,
      );
    const original = globalThis.fetch;
    let range;
    globalThis.fetch = async (address, options) => {
      const u = new URL(address);
      assert.equal(new Headers(options.headers).has('Cookie'), false);
      if (u.origin === 'https://www.subtitlecat.com')
        return new Response('1\n00:00:01,000 --> 00:00:03,000\nHola TV');
      assert.equal(u.origin, 'https://api.framextv.tech');
      assert.equal(u.pathname, '/api/proxy');
      assert.equal(u.searchParams.get('referer'), 'https://provider.test');
      const media = new URL(u.searchParams.get('url'));
      if (media.pathname === '/master.m3u8')
        return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nvariant.m3u8\n', {
          headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
        });
      if (media.pathname === '/variant.m3u8')
        return new Response(
          '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:5,\nsegment.ts\n',
          { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } },
        );
      range = new Headers(options.headers).get('Range');
      return new Response('MEDIA', {
        status: range ? 206 : 200,
        headers: {
          'Content-Type': 'video/mp2t',
          'Accept-Ranges': 'bytes',
          ...(range ? { 'Content-Range': 'bytes 0-4/5' } : {}),
        },
      });
    };
    try {
      assert.equal((await prepare(source, {})).status, 401);
      assert.equal(
        (await prepare(source, { Cookie: cookie, Origin: 'https://evil.test' })).status,
        403,
      );
      assert.equal((await prepare(origin + '/api/account/library')).status, 400);
      assert.equal((await prepare('http://127.0.0.1/private')).status, 400);
      const p = await prepare();
      assert.equal(p.status, 200);
      const result = await p.json();
      assert.ok(!result.ticket.includes(cookie.split('=')[1]));
      const root = await castRoute(
        new Request(result.url, { headers: { Origin: 'https://receiver.test' } }),
        env,
      );
      assert.equal(root.status, 200);
      assert.equal(root.headers.get('Access-Control-Allow-Origin'), '*');
      const variant = (await root.text()).split('\n').find((line) => line.startsWith('https:'));
      assert.match(variant, /api\/cast\/media\?ticket=/);
      const playlist = await castRoute(new Request(variant), env);
      assert.equal(playlist.status, 200);
      const text = await playlist.text(),
        key = text.match(/URI="([^"]+)"/)[1],
        segment = text.split('\n').find((line) => line.startsWith('https:'));
      assert.equal((await castRoute(new Request(key), env)).status, 200);
      const part = await castRoute(new Request(segment, { headers: { Range: 'bytes=0-4' } }), env);
      assert.equal(part.status, 206);
      assert.equal(range, 'bytes=0-4');
      assert.equal(part.headers.get('Content-Range'), 'bytes 0-4/5');
      const caption =
        origin +
        '/api/cast/subtitle?' +
        new URLSearchParams({
          ticket: result.ticket,
          source: 'subtitlecat',
          path: '/subs/9/Test-es.srt',
          offset: '2',
          rate: '1.04',
        });
      const sub = await castRoute(new Request(caption), env);
      assert.equal(sub.status, 200);
      assert.match(sub.headers.get('Content-Type'), /text\/vtt/);
      assert.match(await sub.text(), /00:00:03.040 --> 00:00:05.120/);
      assert.equal(
        (await castRoute(new Request(caption.replace('source=subtitlecat', 'source=local')), env))
          .status,
        400,
      );
      const bad = new URL(result.url);
      bad.searchParams.set(
        'ticket',
        result.ticket.slice(0, -1) + (result.ticket.endsWith('0') ? '1' : '0'),
      );
      assert.equal((await castRoute(new Request(bad), env)).status, 401);
      assert.equal((await castRoute(new Request(origin + '/api/cast/media'), env)).status, 401);
      assert.equal(
        (await castRoute(new Request(result.url, { method: 'OPTIONS' }), env)).status,
        204,
      );
      sqlite.prepare('DELETE FROM account_sessions').run();
      assert.equal(
        (await castRoute(new Request(result.url), env)).status,
        401,
        'logging out revokes TV access',
      );
      assert.match(
        vtt('1\n00:00:01,000 --> 00:00:02,000\nHola', -1, 1),
        /00:00:00.000 --> 00:00:01.000/,
      );
    } finally {
      globalThis.fetch = original;
      sqlite.close();
    }
    console.log(
      'Passed Cast API: real SQL auth, cookie-free TV access, signed master/variant/key/segment URLs, ranges, VTT timing, CORS, tampering and session revocation.',
    );
  });
});
