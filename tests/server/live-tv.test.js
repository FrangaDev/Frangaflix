import { nautaCatalog } from '../../src/server/lib/nauta-tv.js';
import { liveTV } from '../../src/server/lib/live-tv.js';
import { it, expect, vi } from 'vitest';
import { database } from '../fixtures/d1-fixture.mjs';
import { hash, SESSION_COOKIE } from '../../src/server/lib/auth.js';
import app from '../../src/server/index.js';
import { parsePlaylist, webAddress } from '../../src/shared/live-tv.js';

it('importa metadatos M3U y descarta duplicados, direcciones inseguras y segmentos HLS', () => {
  const { channels, skipped } = parsePlaylist(
    '#EXTM3U\n#EXTINF:-1 tvg-id="x" group-title="A, B" tvg-language="es",Noticias\nhttps://tv.example.com/live\n#EXTINF:-1,Otro\nhttps://tv.example.com/live\n#EXTINF:5,\nhttps://tv.example.com/segment.ts',
  );
  expect(channels).toMatchObject([{ name: 'Noticias', group: 'A, B', guide: 'x', language: 'es' }]);
  expect(skipped).toBe(2);
  for (const url of [
    'file:///x',
    'http://example.com',
    'https://localhost',
    'https://127.0.0.1',
    'https://a:b@example.com',
    'javascript:alert(1)',
  ])
    expect(webAddress(url)).toBe('');
});
it('TV exige sesión, separa entornos, cifra enlaces y verifica permisos por canal', async () => {
  const { env, user, sqlite } = await database();
  env.ADMIN_USERNAME = 'alice';
  env.ADDONS_ENCRYPTION_KEY = 'ab'.repeat(32);
  const tokens = { alice: 'a'.repeat(64), bob: 'b'.repeat(64) };
  for (const [name, token] of Object.entries(tokens)) {
    await user(name, name);
    sqlite
      .prepare('INSERT INTO account_sessions VALUES (?,?,?)')
      .run(await hash(token), name, Date.now() + 60000);
  }
  const request = (owner, body, path = '') =>
    app.fetch(
      new Request('https://tv.test/api/account/tv' + path, {
        method: body ? 'PUT' : 'GET',
        headers: {
          Cookie: SESSION_COOKIE + '=' + tokens[owner],
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }),
      env,
    );
  const url = 'https://tv.example.org/live?test=private',
    playlist = {
      action: 'import',
      name: 'Lista',
      channels: [{ name: 'Deportes', url }],
      events: [['a', 1, 2, 'Título', '']],
    };
  expect((await request('unknown')).status).toBe(401);
  expect((await request('bob')).status).toBe(403);
  expect((await request('alice', playlist)).status).toBe(200);
  expect(JSON.stringify(sqlite.prepare('SELECT * FROM app_settings').all())).not.toContain(
    'private',
  );
  const access = (allowed) => request('alice', { action: 'access', id: 'bob', allowed });
  expect((await access(true)).status).toBe(200);
  const data = await (await request('bob')).json();
  expect(data.users).toBeUndefined();
  expect(JSON.stringify(data)).not.toContain('private');
  const id = data.lists[0].id,
    channel = id + ':0';
  expect((await request('bob', playlist)).status).toBe(403);
  expect(await (await request('bob', undefined, '?play=' + channel)).json()).toEqual({ url });
  expect(await (await request('bob', undefined, '?guide=' + id)).json()).toEqual({
    events: playlist.events,
  });
  await request('bob', { action: 'prefs', favorites: [channel], recent: [channel] });
  expect((await (await request('bob')).json()).favorites).toEqual([channel]);
  expect((await (await request('alice')).json()).favorites).toBeUndefined();
  env.ADDONS_STORAGE_SCOPE = 'production';
  expect((await (await request('alice')).json()).lists).toEqual([]);
  env.ADDONS_STORAGE_SCOPE = 'preview';
  sqlite.prepare('INSERT INTO user_limits(user_id,simultaneous) VALUES(?,1)').run('bob');
  expect((await request('bob', undefined, '?play=' + channel + '&dual=1')).status).toBe(403);
  const update = { action: 'guide', id, events: [['a', 3, 4, 'Otro', '']] };
  expect((await request('bob', update)).status).toBe(403);
  expect((await request('alice', update)).status).toBe(200);
  expect(await (await request('bob', undefined, '?guide=' + id)).json()).toEqual({
    events: update.events,
  });
  await access(false);
  expect((await request('bob', undefined, '?play=' + channel)).status).toBe(403);
  await request('alice', { action: 'delete', id });
  expect((await request('alice', undefined, '?play=' + channel)).status).toBe(404);
});

it('NautaTV consulta el manifiesto y resuelve la señal solo al sintonizar, sin publicar la ruta personal', async () => {
  const { env, sqlite } = await database();
  env.ADDONS_ENCRYPTION_KEY = 'cd'.repeat(32);
  const admin = { id: 'a', isAdmin: true },
    viewer = { id: 'b', isAdmin: false };
  const secret = 'fixture-private',
    base = 'https://nautatv.kozow.com/u/' + secret + '/',
    manifest = base + 'manifest.json';
  const upstream = vi.fn(async (url) => {
    if (url === manifest)
      return Response.json({
        catalogs: [
          {
            id: 'live:ar',
            type: 'tv',
            name: 'Argentina',
            extra: [{ name: 'genre', options: ['En vivo'] }],
          },
        ],
      });
    if (url === base + 'catalog/tv/live%3Aar/genre=En%20vivo.json')
      return Response.json({
        metas: [
          { name: 'Canal 1', id: 'ar:1', poster: base + 'secret.jpg' },
          { name: 'Repetido', id: 'ar:1' },
        ],
      });
    if (url === base + 'stream/tv/ar%3A1.json')
      return Response.json({
        streams: [{ url: base + 'live.m3u8' }, { url: 'https://tv.example.org/channel.m3u8' }],
      });
    throw Error('Ruta inesperada');
  });
  vi.stubGlobal('fetch', upstream);
  const run = (user, body, query = '') =>
    liveTV(
      new Request('https://tv.test/api/account/tv' + query, {
        method: body ? 'PUT' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      env,
      user,
      (data, status = 200) => ({ data, status }),
    );
  try {
    const payload = { action: 'nauta', manifest };
    expect((await run(viewer, payload)).status).toBe(403);
    await expect(
      run(admin, { ...payload, manifest: manifest.replace('.com/', '.com.example.org/') }),
    ).rejects.toMatchObject({ status: 400 });
    expect(upstream).not.toHaveBeenCalled();
    expect((await run(admin, payload)).data.catalogs).toEqual(['Argentina', 'Argentina · En vivo']);
    expect(
      (await run(admin, { ...payload, choice: 1, expected: 'Argentina · En vivo' })).data.count,
    ).toBe(1);
    expect(upstream).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM app_settings').all())).not.toContain(
      secret,
    );
    const info = await run(admin);
    expect(JSON.stringify(info)).not.toContain(secret);
    const query = '?play=' + info.data.lists[0].id + ':0';
    expect((await run(viewer, undefined, query)).status).toBe(403);
    expect((await run(admin, undefined, query)).data.url).toBe(
      'https://tv.example.org/channel.m3u8',
    );
    expect(upstream).toHaveBeenCalledTimes(4);
    upstream.mockResolvedValueOnce(Response.json({ streams: [{ url: base + 'token' }] }));
    await expect(run(admin, undefined, query)).rejects.toMatchObject({ status: 422 });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('usa redirección manual en Workers y no reenvía el enlace personal de NautaTV', async () => {
  const manifest = 'https://nautatv.kozow.com/u/fixture-private/manifest.json';
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(Response.redirect('https://example.org/fixture-private', 302))
    .mockRejectedValueOnce(Error(manifest));
  vi.stubGlobal('fetch', upstream);
  try {
    const load = () => nautaCatalog(manifest, undefined, new AbortController().signal);
    await expect(load()).rejects.toMatchObject({
      status: 502,
      message: expect.stringContaining('HTTP 302'),
    });
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledWith(
      manifest,
      expect.objectContaining({ redirect: 'manual' }),
    );
    await expect(load()).rejects.toMatchObject({
      status: 502,
      message: expect.not.stringContaining('fixture-private'),
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
