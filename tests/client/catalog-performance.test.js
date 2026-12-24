import { it, expect, vi } from 'vitest';
import { createInit } from '../../src/client/features/catalog/actions.js';
import { createPublicLists } from '../../src/client/features/catalog/public-lists.js';
import { createFilters } from '../../src/client/features/catalog/filters.js';
import { createMedia } from '../../src/client/core/media.js';
import { browserFixture } from '../helpers/browser.js';

it('inicia las tres consultas sin esperar el respaldo ni sobrescribir la respuesta nueva', async () => {
  let finish;
  const local = new Promise((r) => {
    finish = r;
  });
  const state = { view: 'home' };
  const remote = { hero: { title: 'Actual' }, rails: {} };
  const api = vi.fn(async () => remote);
  const catalog = { render: vi.fn(), applyRoute: vi.fn(), discovery: { load: vi.fn() } };
  const load = createInit({ dom: { notice: vi.fn() }, catalog, api }, state, {
    fetch: () => local,
  });
  const task = load();
  expect(api).toHaveBeenCalledWith('/api/home');
  expect(catalog.discovery.load).toHaveBeenCalledOnce();
  await task;
  finish(Response.json({ rails: {}, hero: { title: 'Vieja' } }));
  await new Promise((r) => setTimeout(r, 0));
  expect(state.catalog).toBe(remote);
  expect(catalog.render).toHaveBeenCalledOnce();
  expect(catalog.applyRoute).toHaveBeenCalledOnce();
});
it('conserva el catálogo local si falla el remoto', async () => {
  const state = { view: 'home' };
  const catalog = { render: vi.fn(), applyRoute: vi.fn(), discovery: { load: vi.fn() } };
  await createInit(
    {
      dom: { notice: vi.fn() },
      catalog,
      api: async () => {
        throw Error();
      },
    },
    state,
    { fetch: async () => Response.json({ rails: {}, hero: { title: 'Local' } }) },
  )();
  expect(state.catalog.hero.title).toBe('Local');
});
it('agrupa seis listas rápidas y mantiene dos consultas simultáneas como máximo', async () => {
  const lists = [
    'movie_top',
    'series_top',
    'movie_year',
    'series_year',
    'movie_imdbRating',
    'series_imdbRating',
  ];
  let active = 0,
    peak = 0;
  const api = async (path) => {
    if (path === '/catalog') return { lists };
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return { results: [{ id: path }] };
  };
  const refresh = vi.fn(),
    state = { discoveryRails: {} };
  await createPublicLists({ api }, state, refresh)();
  expect(refresh).toHaveBeenCalledOnce();
  expect(peak).toBe(2);
  expect(Object.keys(state.discoveryRails)).toHaveLength(6);
});
it('agrupa las actualizaciones de 80 fichas sin perder el resultado final', async () => {
  const { window, document, get } = browserFixture();
  const metadata = { load: vi.fn(async () => {}), get: () => null };
  const filters = createFilters({ metadata }, { window, document });
  const render = vi.fn();
  filters.bind(render, () => Array.from({ length: 80 }, (_, id) => ({ id })));
  await get('enrich-catalog').onclick();
  expect(metadata.load).toHaveBeenCalledTimes(80);
  expect(render).toHaveBeenCalledOnce();
});
it('reutiliza las imágenes validadas sin aceptar orígenes rechazados', () => {
  const safeImage = vi.fn((value) => (value.includes('image.tmdb.org') ? value : ''));
  const media = createMedia({ metadata: { safeImage } });
  const poster = 'https://image.tmdb.org/t/p/w500/a.jpg';
  for (let i = 0; i < 10; i++) expect(media.normalize({ poster }).poster).toBe(poster);
  expect(safeImage).toHaveBeenCalledOnce();
  expect(media.image('https://example.org/a.jpg')).toBe('');
});
