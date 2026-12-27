import { it, expect, vi } from 'vitest';
import { database } from '../fixtures/d1-fixture.mjs';
import { catalogRoute, editCatalog, catalogSettings } from '../../src/server/lib/catalog-addons.js';
import app from '../../src/server/index.js';
const origin = 'https://frangaflix.test';
const request = (suffix = '') => new Request(origin + '/api/frame/catalog' + suffix);
const page = '?list=movie_top';
const entry = {
  id: 'tt0133093',
  type: 'movie',
  name: 'The Matrix',
  moviedb_id: 603,
  releaseInfo: '1999',
};
it('exige sesión y reserva el orden global al administrador de cada entorno', async () => {
  const { env } = await database();
  expect((await app.fetch(request(), env)).status).toBe(401);
  const put = (lists, user = { username: 'ana', isAdmin: true }) =>
    editCatalog(
      new Request(origin + '/api/account/admin/catalog', {
        method: 'PUT',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ lists }),
      }),
      env,
      user,
    );
  expect((await put([], {})).status).toBe(403);
  expect((await put(['movie_top', 'movie_top'])).status).toBe(400);
  expect((await put(['https://example.org/manifest.json'])).status).toBe(400);
  expect((await put(['series_year', 'movie_imdbRating'])).status).toBe(200);
  expect(await catalogSettings(env)).toEqual(['series_year', 'movie_imdbRating']);
  expect(await catalogSettings({ ...env, ADDONS_STORAGE_SCOPE: 'production' })).toEqual([
    'movie_top',
    'series_top',
  ]);
  expect((await catalogRoute(request(page), env)).status).toBe(400);
  expect((await put([])).status).toBe(200);
  expect(await catalogSettings(env)).toEqual([]);
});
it('sigue únicamente el CDN público y comparte filas normalizadas entre sesiones', async () => {
  const cache = new Map();
  vi.stubGlobal('caches', {
    default: {
      match: async (key) => cache.get(key.url)?.clone(),
      put: async (key, res) => cache.set(key.url, res),
    },
  });
  const metas = Array.from({ length: 10 }, (_, i) => ({
    ...entry,
    id: 'tt123456' + i,
    moviedb_id: i + 1,
  }));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.redirect('https://cinemeta-catalogs.strem.io/top/catalog/movie/top.json', 307),
    )
    .mockResolvedValueOnce(Response.json({ metas }));
  vi.stubGlobal('fetch', fetch);
  for (let i = 0; i < 2; i++) {
    const response = await catalogRoute(request(page), {});
    expect(response.headers.get('Cache-Control')).toContain('private');
    expect((await response.json()).results).toHaveLength(10);
  }
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][1].headers).toEqual({ Accept: 'application/json' });
});
it('rechaza destinos externos y opciones inventadas', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.redirect('https://example.com/path', 307));
  vi.stubGlobal('fetch', fetch);
  expect((await catalogRoute(request('?list=movie_top&url=otro'), {})).status).toBe(400);
  expect((await catalogRoute(request(page), {})).status).toBe(502);
  expect(fetch).toHaveBeenCalledOnce();
});
it('resuelve IMDb a TMDB sin confundir títulos ni copiar URLs arbitrarias', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        metas: [
          { id: entry.id, type: 'movie' },
          { id: entry.id, type: 'movie' },
          { id: 'tt0133094', type: 'movie' },
          { id: 'tt0133095', type: 'series' },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ meta: { ...entry, poster: 'https://example.org/poster' } }),
    )
    .mockResolvedValueOnce(Response.json({ meta: entry }));
  vi.stubGlobal('fetch', fetch);
  const response = await catalogRoute(request(page + '&q=Matrix'), {});
  expect((await response.json()).results).toMatchObject([
    { id: '603', imdb: 'tt0133093', type: 'movie', poster: '' },
  ]);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('detiene nuevas solicitudes cuando el proveedor limita las lecturas', async () => {
  const metas = Array.from({ length: 12 }, (_, i) => ({ id: 'tt123456' + i, type: 'movie' }));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ metas }))
    .mockImplementation(async () => new Response(null, { status: 429 }));
  vi.stubGlobal('fetch', fetch);
  expect((await catalogRoute(request(page), {})).status).toBe(502);
  expect(fetch.mock.calls.length).toBeLessThanOrEqual(4);
});
it('valida y persiste el origen de destacados en cada entorno', async () => {
  const { env } = await database();
  const put = (featured) =>
    editCatalog(
      new Request(origin + '/api/account/admin/catalog', {
        method: 'PUT',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ lists: ['movie_top'], featured }),
      }),
      env,
      { isAdmin: true, username: 'ana' },
    );
  for (const id of ['series_fake', '__proto__', 'https://example.org'])
    expect((await put(id)).status).toBe(400);
  for (const featured of [
    'movie_top',
    'series_top',
    'platform_netflix',
    'comedy_movies',
    'trending_movies',
    'auto',
  ]) {
    expect((await put(featured)).status).toBe(200);
    expect(await (await catalogRoute(request(), env)).json()).toEqual({
      lists: ['movie_top'],
      featured,
    });
  }
});
it('permite leer la lista de portada oculta sin habilitarla para búsquedas', async () => {
  const { env } = await database();
  await editCatalog(
    new Request(origin + '/api/account/admin/catalog', {
      method: 'PUT',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ lists: [], featured: 'movie_top' }),
    }),
    env,
    { isAdmin: true, username: 'ana' },
  );
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ metas: [entry] })));
  expect((await catalogRoute(request(page), env)).status).toBe(200);
  expect((await catalogRoute(request(page + '&q=Matrix'), env)).status).toBe(400);
  expect((await catalogRoute(request('?list=series_top'), env)).status).toBe(400);
});
