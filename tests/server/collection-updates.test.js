import { it, expect, vi, afterEach } from 'vitest';
import { database } from '../fixtures/d1-fixture.mjs';
import { movieGroups } from '../../src/shared/movie-groups.js';
import { mergeCollections } from '../../src/shared/collection-updates.js';
import { collectionRoute, editCollections } from '../../src/server/lib/collection-updates.js';
const origin = 'https://frangaflix.test';
const request = (id) => new Request(origin + '/api/frame/collections' + (id ? '?id=' + id : ''));
const admin = { username: 'ana', isAdmin: true };
function write(env, data, user = admin) {
  return editCollections(
    new Request(origin + '/api/account/admin/collections', {
      method: 'PUT',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    env,
    user,
  );
}
afterEach(() => vi.unstubAllGlobals());
it('verifica pertenencia, reutiliza la caché de D1 y conserva entregas si falla la consulta', async () => {
  const { env } = await database();
  const group = movieGroups().find((g) => g.id === 'world');
  const parts = group.items.map((m) => ({ id: Number(m.id) }));
  const extra = { id: 888888, title: 'Estreno', genre_ids: [28], release_date: '2031-05-12' };
  const fetch = vi.fn(async (url) =>
    Response.json(
      url.includes('/movie/')
        ? { belongs_to_collection: { id: 7 } }
        : { id: 7, parts: [...parts, extra, extra] },
    ),
  );
  vi.stubGlobal('fetch', fetch);
  for (let i = 0; i < 2; i++) {
    const { patch } = await (await collectionRoute(request('world'), env)).json();
    expect(patch.automatic).toHaveLength(1);
    expect(patch.automatic[0]).toMatchObject({ date: '2031-05-12', genres: ['Action'] });
    expect(
      mergeCollections(movieGroups(), [patch])
        .find((g) => g.id === 'jurassic')
        .items.at(-1).title,
    ).toBe('Estreno');
  }
  expect(fetch).toHaveBeenCalledTimes(2);
  expect((await collectionRoute(request('mcu'), env)).status).toBe(400);
  parts.pop();
  const other = await (await collectionRoute(request('shrek'), env)).json();
  expect(other.patch.automatic).toEqual([]);
  fetch.mockRejectedValue(Error());
  expect((await write(env, { action: 'sync', id: 'world' })).status).toBe(502);
  expect(
    (await (await collectionRoute(request('world'), env)).json()).patch.automatic,
  ).toHaveLength(1);
});
it('reserva la edición al administrador, separa entornos y permite restaurar', async () => {
  const { env } = await database();
  const input = {
    action: 'save',
    id: 'custom-cine',
    name: 'Cine',
    category: 'Comedia',
    imdb: 'tt0145487',
  };
  expect((await write(env, input, {})).status).toBe(403);
  expect((await write(env, input)).status).toBe(200);
  expect((await write(env, { ...input, name: 'Héroes', imdb: 'tt0316654' })).status).toBe(200);
  expect((await write(env, { id: input.id, action: 'remove', film: '557' })).status).toBe(200);
  for (const action of ['hide', 'restore']) {
    const { patch } = await (await write(env, { id: input.id, action })).json();
    expect(patch.hidden).toBe(action === 'hide');
  }
  const { changes } = await (await collectionRoute(request(), env)).json();
  expect(mergeCollections([], changes)[0]).toMatchObject({
    name: 'Héroes',
    items: [{ imdb: 'tt0316654' }],
  });
  expect(
    (
      await (
        await collectionRoute(request(), { ...env, ADDONS_STORAGE_SCOPE: 'production' })
      ).json()
    ).changes,
  ).toEqual([]);
});
