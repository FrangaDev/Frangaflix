import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it, expect, vi } from 'vitest';
import app from '../../src/server/index.js';
import { onRequest } from '../../functions/api/[[path]].js';
import { hash, SESSION_COOKIE } from '../../src/server/lib/auth.js';
import { nuveTicketSigner } from '../../src/server/lib/nuve-private-media.js';
import { database } from '../fixtures/d1-fixture.mjs';

const origin = 'https://frangaflix.test';
const protectedPaths = [
  '/api/frame/home',
  '/api/frame/api/providers',
  '/api/subtitlecat/search?q=Prueba',
  '/api/opensubtitles/search?type=movie&id=tt0133093',
];

describe('Contrato del router Hono', () => {
  it.each(protectedPaths)('HON-N01 protege %s sin llamar al proveedor', async (path) => {
    const { env, sqlite } = await database();
    const remote = vi.fn();
    vi.stubGlobal('fetch', remote);
    try {
      const response = await app.fetch(new Request(origin + path), env);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'Iniciá sesión para continuar.' });
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(remote).not.toHaveBeenCalled();
    } finally {
      sqlite.close();
    }
  });

  it('HON-N02 conserva el error de configuración sin filtrar detalles', async () => {
    const response = await app.fetch(new Request(origin + '/api/frame/home'), {
      ACCOUNTS_ENABLED: 'true',
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'No se pudo verificar tu cuenta.' });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('identifica un fallo de verificación de sesión antes de consultar el video firmado', async () => {
    const remote = vi.fn();
    vi.stubGlobal('fetch', remote);
    const response = await app.fetch(
      new Request(origin + '/api/frame/direct?n=fixture&inspect=chunk', {
        headers: { Cookie: `${SESSION_COOKIE}=${'0'.repeat(64)}`, Range: 'bytes=0-3' },
      }),
      {
        ACCOUNTS_ENABLED: 'true',
        DB: {
          prepare: () => ({
            bind: () => ({
              first: async () => {
                throw Error('Detalle privado de D1');
              },
            }),
          }),
        },
      },
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'No se pudo verificar tu cuenta.',
      code: 'MEDIA_SESSION_UNAVAILABLE',
    });
    expect(remote).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'recupera la consulta de D1 y comprueba que la cuenta siga activa (%s)',
    async (active) => {
      const { env, DB, sqlite, user } = await database();
      try {
        await user('player', 'player');
        const token = '2'.repeat(64);
        sqlite
          .prepare('INSERT INTO account_sessions VALUES (?, ?, ?)')
          .run(await hash(token), 'player', Date.now() + 60000);
        if (!active) sqlite.prepare('UPDATE accounts SET active = 0 WHERE id = ?').run('player');

        const headers = { Cookie: `${SESSION_COOKIE}=${token}`, Range: 'bytes=0-3' };
        const secret = 'a1'.repeat(32);
        const issue = await nuveTicketSigner(new Request(origin, { headers }), secret);
        const cdn = 'https://fixture.latm.tb-cdn.cx/video.mkv';
        const path = await issue(cdn, {}, true, 'https://aiostreams.elfhosted.com');
        const prepare = vi.fn(DB.prepare).mockImplementationOnce(() => {
          throw Error('Falla transitoria de D1');
        });
        const remote = vi.fn(
          async () =>
            new Response(Uint8Array.of(1, 2, 3, 4), {
              status: 206,
              headers: { 'Content-Range': 'bytes 0-3/8' },
            }),
        );
        vi.stubGlobal('fetch', remote);

        const response = await app.fetch(
          new Request(origin + path + '&inspect=binary', { headers }),
          {
            ...env,
            DB: { ...DB, prepare },
            ADDONS_ENCRYPTION_KEY: secret,
          },
        );

        expect(prepare.mock.calls.filter(([sql]) => !sql.includes('app_settings'))).toHaveLength(2);
        expect(prepare.mock.calls.filter(([sql]) => sql.includes('app_settings'))).toHaveLength(
          active ? 1 : 0,
        );
        expect(response.status).toBe(active ? 206 : 401);
        expect(remote).toHaveBeenCalledTimes(active ? 1 : 0);
        if (active)
          expect(new Uint8Array(await response.arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3, 4));
      } finally {
        sqlite.close();
      }
    },
  );

  it.each([undefined, 'false', true])(
    'HON-H02 solo activa auth con el texto true (%s)',
    async (flag) => {
      const response = await app.fetch(
        new Request(origin + '/api/frame/providers', { method: 'POST' }),
        { ACCOUNTS_ENABLED: flag },
      );
      expect(response.status).toBe(405);
      expect(await response.json()).toEqual({ success: false, error: 'Método no permitido' });
    },
  );

  it.each(['media', 'subtitle'])('HON-H04 mantiene preflight público de Cast %s', async (route) => {
    const response = await app.fetch(
      new Request(origin + '/api/cast/' + route, { method: 'OPTIONS' }),
      { ACCOUNTS_ENABLED: 'true' },
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Range');
    expect(await response.text()).toBe('');
  });

  it.each(['/api', '/api/desconocida', '/api/frame-otra/providers'])(
    'HON-N03 devuelve JSON 404 para %s',
    async (path) => {
      const response = await app.fetch(new Request(origin + path), { ACCOUNTS_ENABLED: 'true' });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'No encontrado' });
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    },
  );

  it('HON-H05 conserva HEAD, Range y CORS con pase firmado sin cookie', async () => {
    const { env, sqlite, user } = await database();
    try {
      await user('router', 'router');
      const login = await app.fetch(
        new Request(origin + '/api/account/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'router',
            password: 'test password with sufficient length',
          }),
        }),
        env,
      );
      expect(login.status).toBe(200);
      const cookie = login.headers.get('Set-Cookie').split(';')[0];
      const prepared = await app.fetch(
        new Request(origin + '/api/cast/prepare', {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url:
              origin +
              '/api/frame/media?' +
              new URLSearchParams({
                path: '/api/proxy?' + new URLSearchParams({ url: 'https://cdn.test/video.mp4' }),
              }),
          }),
        }),
        env,
      );
      expect(prepared.status).toBe(200);
      const { url } = await prepared.json();
      const remote = vi.fn(async (_url, options) => {
        expect(new Headers(options.headers).get('Range')).toBe('bytes=0-4');
        return new Response('MEDIA', {
          status: 206,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Range': 'bytes 0-4/5',
            'Accept-Ranges': 'bytes',
          },
        });
      });
      vi.stubGlobal('fetch', remote);
      const response = await app.fetch(
        new Request(url, { method: 'HEAD', headers: { Range: 'bytes=0-4' } }),
        env,
      );
      expect(response.status).toBe(206);
      expect(response.headers.get('Content-Range')).toBe('bytes 0-4/5');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Accept-Ranges')).toBe('bytes');
      expect(await response.text()).toBe('');
      expect(remote).toHaveBeenCalledTimes(1);
    } finally {
      sqlite.close();
    }
  });
  it('HON-H06 Pages conserva bindings, login público y autorización de administrador', async () => {
    const { env, sqlite, user } = await database();
    env.ADMIN_USERNAME = 'pages';
    const through = (request) =>
      onRequest({ request, env, waitUntil() {}, passThroughOnException() {} });
    try {
      await user('pages', 'pages');
      const login = await through(
        new Request(origin + '/api/account/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'pages',
            password: 'test password with sufficient length',
          }),
        }),
      );
      expect(login.status).toBe(200);
      const cookie = login.headers.get('Set-Cookie').split(';')[0];
      const session = await through(
        new Request(origin + '/api/account/session', { headers: { Cookie: cookie } }),
      );
      expect(session.status).toBe(200);
      expect((await session.json()).user.isAdmin).toBe(true);
      const publish = (message) =>
        through(
          new Request(origin + '/api/account/admin/control', {
            method: 'PUT',
            headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'announcement', message }),
          }),
        );
      const read = async (path) =>
        (
          await through(
            new Request(origin + '/api/account/' + path, { headers: { Cookie: cookie } }),
          )
        ).json();
      expect((await publish('a'.repeat(281))).status).toBe(400);
      expect((await publish('  Novedades  ')).status).toBe(200);
      expect((await read('session')).settings.announcement.message).toBe('Novedades');
      expect((await read('admin/control?announcement=1')).announcement.message).toBe('Novedades');
      expect((await publish('')).status).toBe(200);
      expect((await read('session')).settings.announcement).toBeUndefined();
      expect((await read('admin/control')).breakdown).toEqual([]);
      const limits = (quotas) =>
        through(
          new Request(origin + '/api/account/admin/control', {
            method: 'PUT',
            headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'limits',
              id: 'pages',
              simultaneous: 0,
              monthly: 0,
              quotas,
            }),
          }),
        );
      expect((await limits({ aiostreams: -1 })).status).toBe(400);
      expect((await limits({ aiostreams: 1 })).status).toBe(200);
      expect((await read('admin/control?devices=1')).users[0].quotas.aiostreams).toBe(1);
      sqlite
        .prepare(
          'INSERT INTO playback_usage(user_id,day,provider,seconds,estimated_bytes,failures,last_error,updated,playing) VALUES(?,?,?,?,?,?,?,?,?)',
        )
        .run(
          'pages',
          Math.floor((Date.now() - 10800000) / 86400000),
          'aiostreams',
          50,
          1e9,
          0,
          0,
          Date.now(),
          0,
        );
      const { playbackBlock } = await import('../../src/server/lib/control.js');
      const req = new Request(origin, { headers: { Cookie: cookie } });
      expect(await playbackBlock(req, env, { id: 'pages' }, 'aiostreams')).toContain('AIOStreams');
      expect(await playbackBlock(req, env, { id: 'pages' }, 'latinobrid')).toBeUndefined();
      expect((await limits({ aiostreams: 0 })).status).toBe(200);
      expect(await playbackBlock(req, env, { id: 'pages' }, 'aiostreams')).toBeUndefined();
      const admin = await through(
        new Request(origin + '/api/account/admin/users', { headers: { Cookie: cookie } }),
      );
      expect(admin.status).toBe(200);
      expect((await through(new Request(origin + '/api/frame/home'))).status).toBe(401);
    } finally {
      sqlite.close();
    }
  });

  it('HON-N04 el error inesperado no expone excepciones internas', async () => {
    const env = Object.defineProperty({}, 'ACCOUNTS_ENABLED', {
      get() {
        throw Error('detalle interno sensible');
      },
    });
    const response = await app.fetch(new Request(origin + '/api/frame/home'), env);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'No se pudo procesar la solicitud.' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
