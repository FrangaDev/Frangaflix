import '../fixtures/frame-enabled.js';
// @ts-check
import { afterEach, describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { frameRoute } from '../../src/server/routes/frame.js';
import {
  MEDIA_PASS_TTL_MS,
  mediaTarget,
  passSigner,
  verifyPass,
} from '../../src/server/lib/media-pass.js';
import { saveFrameProxy } from '../../src/server/lib/settings.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';
import { database } from '../fixtures/d1-fixture.mjs';

// Casos PERF de docs/test-specs/fuentes-rendimiento.md para la capa firmada y el interruptor.
const ORIGIN = 'https://frangaflix.test';
const SESSION = { Cookie: SESSION_COOKIE + '=' + 'a'.repeat(64) };
const OTHER_SESSION = { Cookie: SESSION_COOKIE + '=' + 'b'.repeat(64) };
const PROXIED =
  'https://api.framextv.tech/api/proxy?url=' +
  encodeURIComponent('https://cdn.test/hls/master.m3u8') +
  '&ref=' +
  encodeURIComponent('https://player.test/') +
  '&origin=' +
  encodeURIComponent('https://player.test');
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function upstream(handler) {
  const calls = [];
  globalThis.fetch = async (address, options = {}) => {
    const url = new URL(address);
    calls.push({ url, headers: options.headers || {} });
    return handler(url, options);
  };
  return calls;
}
const stream = () =>
  Response.json({
    success: true,
    sources: [{ url: PROXIED, type: 'hls' }, { url: 'https://direct.test/movie.mp4' }],
  });
const streamRequest = (headers = {}) =>
  new Request(ORIGIN + '/api/frame/stream?id=1&type=movie&provider=giant', { headers });

describe('transporte firmado de video', () => {
  it('FIR-P01 comparte HMAC concurrente sin mezclar orígenes ni encabezados', async () => {
    const originalSign = crypto.subtle.sign;
    let calls = 0;
    crypto.subtle.sign = async (...args) => {
      calls++;
      return originalSign.apply(crypto.subtle, args);
    };
    try {
      const signer = await passSigner(new Request(ORIGIN, { headers: SESSION }), { now: 1000 });
      const paths = await Promise.all(
        Array.from({ length: 1105 }, (_, i) =>
          signer.sign('https://cdn.test/segment-' + i + '.m4s', {
            referer: 'https://player.test/',
          }),
        ),
      );
      assert.equal(calls, 1);
      assert.equal(
        new Set(paths.map((path) => new URL(path, ORIGIN).searchParams.get('t'))).size,
        1,
      );
      const otherHost = await signer.sign('https://other.test/segment.m4s', {
        referer: 'https://player.test/',
      });
      const otherHeaders = await signer.sign('https://cdn.test/segment.m4s', {
        referer: 'https://second.test/',
      });
      assert.equal(calls, 3);
      assert.notEqual(
        new URL(otherHost, ORIGIN).searchParams.get('t'),
        new URL(paths[0], ORIGIN).searchParams.get('t'),
      );
      assert.notEqual(
        new URL(otherHeaders, ORIGIN).searchParams.get('t'),
        new URL(paths[0], ORIGIN).searchParams.get('t'),
      );
    } finally {
      crypto.subtle.sign = originalSign;
    }
  });

  it('PERF-H05 agrega la URL directa y la capa firmada a cada fuente con sesión', async () => {
    upstream(stream);
    const data = await (await frameRoute(streamRequest(SESSION))).json();
    assert.equal(data.transport.frameProxy, true);
    assert.equal(data.sources[0].directUrl, 'https://cdn.test/hls/master.m3u8');
    assert.ok(data.sources[0].url.startsWith(ORIGIN + '/api/frame/media?path='));
    const signed = new URL(data.sources[0].signedUrl, ORIGIN);
    assert.equal(signed.pathname, '/api/frame/direct');
    assert.equal(signed.searchParams.get('u'), 'https://cdn.test/hls/master.m3u8');
    assert.equal(data.sources[1].directUrl, 'https://direct.test/movie.mp4');
  });

  it('PERF-H06 sin sesión conserva la URL directa pero no firma', async () => {
    upstream(stream);
    const data = await (await frameRoute(streamRequest())).json();
    assert.equal(data.sources[0].directUrl, 'https://cdn.test/hls/master.m3u8');
    assert.equal(data.sources[0].signedUrl, undefined);
  });

  it('FGX-076 conserva la lista y segmentos de Royal Champion en el mismo origen', async () => {
    const royal = 'https://shrek.dragonballzfans.xyz/proxy?data=fixture';
    const unlisted = 'https://shrek.dragonballzfans.xyz.test/proxy?data=fixture';
    const segment = 'https://media.test/segment.ts';
    const upstreamSegment =
      'https://api.framextv.tech/api/proxy?' + new URLSearchParams({ url: segment });
    const calls = upstream((url, options) => {
      assert.equal(url.hostname, 'api.framextv.tech');
      if (url.pathname === '/api/stream') {
        assert.equal(url.searchParams.get('provider'), 'royal_champion');
        return Response.json({
          success: true,
          sources: [
            { url: royal, type: 'hls', skipProxy: true },
            { url: unlisted, type: 'hls' },
          ],
        });
      }
      assert.equal(url.pathname, '/api/proxy');
      if (url.searchParams.get('url') === royal)
        return new Response('#EXTM3U\n#EXTINF:6,\n' + upstreamSegment, {
          headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
        });
      assert.equal(url.searchParams.get('url'), segment);
      assert.equal(options.headers.Range, 'bytes=0-2');
      return new Response(new Uint8Array([1, 2, 3]), { status: 206 });
    });
    const request = new Request(
      ORIGIN + '/api/frame/stream?id=1&type=movie&provider=royal_champion',
      {
        headers: SESSION,
      },
    );
    const { sources } = await (await frameRoute(request)).json();
    assert.equal(calls.length, 1, 'la consulta de fuentes no prueba el video');
    assert.equal(sources[0].url, royal);
    assert.equal(sources[0].directUrl, royal);
    assert.ok(sources[0].signedUrl);
    assert.equal(sources[1].frameUrl, undefined);
    const list = await frameRoute(new Request(sources[0].frameUrl, { headers: SESSION }));
    assert.equal(list.status, 200);
    const localSegment = new URL((await list.text()).trim().split('\n').at(-1));
    assert.equal(localSegment.origin, ORIGIN);
    assert.equal(localSegment.pathname, '/api/frame/media');
    const bytes = await frameRoute(
      new Request(localSegment, { headers: { ...SESSION, Range: 'bytes=0-2' } }),
    );
    assert.equal(bytes.status, 206);

    const { env } = await database();
    await saveFrameProxy(env, false, { username: 'admin' });
    const disabled = await (await frameRoute(request, env)).json();
    assert.equal(disabled.transport.frameProxy, false);
    assert.equal(disabled.sources[0].frameUrl, undefined);
    assert.ok(disabled.sources[0].signedUrl);
  });

  it('PERF-H07 la lista firmada pide directo con Referer y firma hijos sin FrameXTV', async () => {
    const calls = upstream((url) => {
      assert.notEqual(url.hostname, 'api.framextv.tech', 'la capa firmada no usa FrameXTV');
      return new Response(
        '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:6,\nseg-1.ts\n#EXTINF:6,\nhttps://other-cdn.test/seg-2.ts',
        { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } },
      );
    });
    const signer = await passSigner(new Request(ORIGIN, { headers: SESSION }));
    const path = await signer.sign('https://cdn.test/hls/master.m3u8', {
      referer: 'https://player.test/',
      origin: 'https://player.test',
    });
    const response = await frameRoute(new Request(ORIGIN + path, { headers: SESSION }));
    assert.equal(response.status, 200);
    assert.equal(calls[0].headers.Referer, 'https://player.test/');
    assert.equal(calls[0].headers.Origin, 'https://player.test');
    const lines = (await response.text()).split('\n');
    const key = new URL(lines[1].match(/URI="([^"]+)"/)[1], ORIGIN);
    assert.equal(key.pathname, '/api/frame/direct');
    assert.equal(key.searchParams.get('u'), 'https://cdn.test/hls/key.bin');
    const other = new URL(lines.at(-1), ORIGIN);
    assert.equal(other.searchParams.get('u'), 'https://other-cdn.test/seg-2.ts');
    const segment = await frameRoute(new Request(new URL(lines[3], ORIGIN), { headers: SESSION }));
    assert.equal(segment.status, 200);
    assert.equal(calls.at(-1).url.href, 'https://cdn.test/hls/seg-1.ts');
  });

  it('PERF-N04 rechaza un pase alterado, de otra sesión o para otro origen sin contactar al destino', async () => {
    const calls = upstream(() => new Response('no'));
    const signer = await passSigner(new Request(ORIGIN, { headers: SESSION }));
    const signed = new URL(await signer.sign('https://cdn.test/a.ts'), ORIGIN);
    const tampered = new URL(signed);
    tampered.searchParams.set(
      't',
      signed.searchParams.get('t').replace(/.$/, (c) => (c === '0' ? '1' : '0')),
    );
    const foreign = new URL(signed);
    foreign.searchParams.set('u', 'https://evil.test/a.ts');
    for (const [url, headers] of [
      [tampered, SESSION],
      [signed, OTHER_SESSION],
      [signed, {}],
      [foreign, SESSION],
    ]) {
      const response = await frameRoute(new Request(url, { headers }));
      assert.equal(response.status, 403);
      assert.deepEqual(Object.keys(await response.json()).sort(), ['error', 'success']);
    }
    assert.equal(calls.length, 0);
  });

  it('PERF-B04 el pase vale hasta 1 ms antes de vencer y no después', async () => {
    const now = 1_000_000;
    const request = new Request(ORIGIN, { headers: SESSION });
    const signed = new URL(
      await (await passSigner(request, { now })).sign('https://cdn.test/a.ts'),
      ORIGIN,
    );
    const token = signed.searchParams.get('t'),
      target = new URL('https://cdn.test/a.ts'),
      expires = now + MEDIA_PASS_TTL_MS;
    assert.equal((await verifyPass(request, token, target, { now: expires - 1 })).expires, expires);
    await assert.rejects(verifyPass(request, token, target, { now: expires }), /vencido/);
    await assert.rejects(verifyPass(request, token, target, { now: expires + 1000 }), /vencido/);
  });

  it('PERF-N05 solo firma destinos HTTPS con dominio público y sin credenciales', () => {
    for (const value of [
      'http://cdn.test/a.ts',
      'https://user:pass@cdn.test/a.ts',
      'https://127.0.0.1/a.ts',
      'https://[::1]/a.ts',
      'https://localhost/a.ts',
      'https://app.localhost/a.ts',
      'https://cdn.test/' + 'x'.repeat(5000),
    ])
      assert.throws(() => mediaTarget(value), /no válido/, value);
    assert.equal(mediaTarget('https://cdn.test/a.ts').hostname, 'cdn.test');
  });

  it('PERF-N07 no sigue redirecciones del servidor del video', async () => {
    upstream(
      () => new Response(null, { status: 302, headers: { Location: 'https://evil.test/' } }),
    );
    const signer = await passSigner(new Request(ORIGIN, { headers: SESSION }));
    const response = await frameRoute(
      new Request(new URL(await signer.sign('https://cdn.test/a.ts'), ORIGIN), {
        headers: SESSION,
      }),
    );
    assert.equal(response.status, 502);
  });
});

describe('interruptor de FrameXTV', () => {
  const mediaRequest = () =>
    new Request(
      ORIGIN +
        '/api/frame/media?path=' +
        encodeURIComponent('/api/proxy?url=' + encodeURIComponent('https://cdn.test/a.ts')),
    );

  it('PERF-N06 con FrameXTV desactivado responde 503 sin contactarlo', async () => {
    const { env } = await database();
    await saveFrameProxy(env, false, { username: 'frangallardo' });
    const calls = upstream(() => new Response('no'));
    const response = await frameRoute(mediaRequest(), env);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'FRAME_PROXY_DISABLED');
    assert.equal(calls.length, 0);
  });

  it('PERF-H08 con FrameXTV activado el transporte por proxy sigue funcionando', async () => {
    const { env } = await database();
    await saveFrameProxy(env, true, { username: 'frangallardo' });
    const calls = upstream(
      () => new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'video/mp2t' } }),
    );
    const response = await frameRoute(mediaRequest(), env);
    assert.equal(response.status, 200);
    assert.equal(calls[0].url.origin, 'https://api.framextv.tech');
  });

  it('PERF-H09 informa el estado del interruptor en la respuesta de fuentes', async () => {
    const { env } = await database();
    await saveFrameProxy(env, false, { username: 'franlopez' });
    upstream(stream);
    const data = await (await frameRoute(streamRequest(SESSION), env)).json();
    assert.equal(data.transport.frameProxy, false);
  });
});

async function movyPlaylist() {
  const signer = await passSigner(new Request(ORIGIN, { headers: SESSION }));
  const link = await signer.sign('https://cdn.test/first/master.m3u8', {
    origin: 'https://www.movy.sc',
    referer: 'https://www.movy.sc/',
  });
  return frameRoute(new Request(new URL(link, ORIGIN), { headers: SESSION }), {});
}
it('Movy resuelve la lista en el origen firmado y usa la base final', async () => {
  const calls = upstream((url) =>
    url.pathname.startsWith('/first')
      ? new Response(null, { status: 302, headers: { Location: '/final/list' } })
      : new Response('#EXTM3U\nchunk.ts'),
  );
  const response = await movyPlaylist();
  assert.equal(response.status, 200);
  assert.equal(calls.length, 2);
  const child = new URL((await response.text()).split('\n')[1], ORIGIN);
  assert.equal(child.searchParams.get('u'), 'https://cdn.test/final/chunk.ts');
});
it('Movy informa el fallo de lista sin seguir otros orígenes ni divulgar respuestas', async () => {
  for (const [status, stage] of [
    [302, 'redireccion'],
    [403, 'proveedor'],
    [200, 'formato'],
  ]) {
    const calls = upstream(
      () =>
        new Response('private', { status, headers: { Location: 'https://other.test/private' } }),
    );
    const reply = await movyPlaylist();
    assert.equal(calls.length, 1);
    assert.equal(reply.status, status === 403 ? 403 : 502);
    assert.equal(reply.headers.get('X-Movy-Stage'), stage);
    assert.equal(reply.headers.get('X-Movy-Status'), String(status));
    assert.doesNotMatch(await reply.text(), /private/);
  }
});
