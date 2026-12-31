import { it, expect } from 'vitest';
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
