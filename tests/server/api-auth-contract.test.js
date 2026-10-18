// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { database } from '../fixtures/d1-fixture.mjs';
import { onRequest as middleware } from '../../functions/api/_middleware.js';
import { accountRoute } from '../../server/account.js';
import { castRoute } from '../../server/cast.js';
import { frameRoute } from '../../server/frame.js';

describe('api-auth-contract', () => {
  it('conserva los casos de regresión existentes', async () => {
    const { env, sqlite, user } = await database();
    const origin = 'https://frangaflix.test';
    await user('route-user', 'route-user');

    function through(request) {
      const path = new URL(request.url).pathname;
      return middleware({
        request,
        env,
        next: () => {
          if (path.startsWith('/api/account/')) return accountRoute(request, env);
          if (path.startsWith('/api/cast/')) return castRoute(request, env);
          return frameRoute(request);
        },
      });
    }

    const originalFetch = globalThis.fetch;
    let providerCalls = 0;
    globalThis.fetch = async (address) => {
      providerCalls += 1;
      const target = new URL(address);
      assert.equal(target.origin, 'https://api.framextv.tech');
      return target.pathname === '/api/providers'
        ? Response.json({ providers: [] })
        : new Response(new Uint8Array([1, 2, 3]), {
            headers: { 'Content-Type': 'video/mp4' },
          });
    };

    try {
      const login = await through(
        new Request(origin + '/api/account/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'route-user',
            password: 'test password with sufficient length',
          }),
        }),
      );
      assert.equal(login.status, 200, 'ROUTE-H01: el ingreso no requiere sesión previa');
      const cookie = login.headers.get('Set-Cookie').split(';')[0];

      for (const path of [
        '/api/frame/providers',
        '/api/frame/api/providers',
        '/api/subtitlecat/search',
        '/api/opensubtitles/search',
      ]) {
        assert.equal((await through(new Request(origin + path))).status, 401, 'ROUTE-N01');
      }
      assert.equal(providerCalls, 0, 'las solicitudes sin sesión no llegan al proveedor');

      const headers = { Cookie: cookie };
      const session = await through(new Request(origin + '/api/account/session', { headers }));
      assert.equal(session.status, 200, 'ROUTE-H02');
      assert.equal((await session.json()).user.username, 'route-user');
      assert.equal(
        (
          await through(
            new Request(origin + '/api/account/session', {
              method: 'POST',
              headers,
            }),
          )
        ).status,
        405,
        'ROUTE-N02',
      );
      assert.equal(
        (await through(new Request(origin + '/api/frame/providers', { headers }))).status,
        200,
        'ROUTE-H03',
      );

      const source =
        origin +
        '/api/frame/media?' +
        new URLSearchParams({
          path: '/api/proxy?' + new URLSearchParams({ url: 'https://media.test/movie.mp4' }),
        });
      const prepared = await through(
        new Request(origin + '/api/cast/prepare', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: source }),
        }),
      );
      assert.equal(prepared.status, 200);
      const media = await through(new Request((await prepared.json()).url));
      assert.equal(media.status, 200, 'ROUTE-H04: el receptor usa el pase sin cookie');
      assert.equal(media.headers.get('Access-Control-Allow-Origin'), '*');
      assert.equal((await media.arrayBuffer()).byteLength, 3);
      for (const route of ['media', 'subtitle']) {
        const preflight = await through(
          new Request(origin + '/api/cast/' + route, { method: 'OPTIONS' }),
        );
        assert.equal(preflight.status, 204, 'ROUTE-H05');
        assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
        assert.equal(
          (await through(new Request(origin + '/api/cast/' + route))).status,
          401,
          'ROUTE-N03',
        );
      }
    } finally {
      globalThis.fetch = originalFetch;
      sqlite.close();
    }
    console.log(
      'Pasó el contrato API: login público, sesión, proveedores protegidos y Cast con pase sin cookie.',
    );
  });
});
