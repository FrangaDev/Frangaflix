import { it, expect, vi } from 'vitest';
import {
  catalogSections,
  createPublicLists,
  searchPublicLists,
} from '../../src/client/features/catalog/public-lists.js';
import { mountCatalogSettings } from '../../src/client/features/account/catalog-settings.js';
it('respeta el orden y mantiene el catálogo existente si una lista falla', async () => {
  const state = { discoveryRails: { discovery_weekly: { results: [1] } } };
  const api = vi
    .fn()
    .mockResolvedValueOnce({ lists: ['series_top', 'movie_year', 'movie_top'] })
    .mockResolvedValueOnce({ results: [2] })
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce({ results: [3] });
  const load = createPublicLists({ api }, state, vi.fn());
  await load();
  expect(catalogSections(state).map((row) => row.id)).toEqual(['series_top', 'movie_top']);
  api.mockResolvedValueOnce({ lists: [] });
  await load();
  expect(state.discoveryRails).toEqual({ discovery_weekly: { results: [1] } });
});
it('busca solo en el tipo habilitado', async () => {
  const api = vi.fn().mockResolvedValue({ results: [{ id: '1396' }] });
  await searchPublicLists(api, ['movie_top', 'series_top'], 'Breaking Bad', 'tv');
  expect(api).toHaveBeenCalledExactlyOnceWith('/catalog?list=series_top&q=Breaking%20Bad');
});
it('guarda el orden de las filas que selecciona el administrador', async () => {
  const panel = document.createElement('div');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ lists: ['movie_top', 'series_top'] }))
    .mockResolvedValueOnce(Response.json({ lists: ['series_top', 'movie_top'] }));
  mountCatalogSettings(panel, { window, Event, AbortSignal, fetch }, () => true);
  const section = panel.querySelector('details');
  section.open = true;
  await vi.waitFor(() => expect(section.querySelectorAll('input')).toHaveLength(6));
  section.querySelector('[aria-label="Subir Series populares"]').click();
  section.querySelector('select').value = 'trending_movies';
  section.querySelector('.primary').click();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetch.mock.calls[1][1].body).featured).toBe('trending_movies');
  expect(JSON.parse(fetch.mock.calls[1][1].body).lists).toEqual(['series_top', 'movie_top']);
});
it('actualiza el carrusel aun cuando no hay filas públicas', async () => {
  const state = { discoveryRails: {} },
    refresh = vi.fn();
  const api = vi.fn().mockResolvedValue({ lists: [], featured: 'trending_movies' });
  await createPublicLists({ api }, state, refresh)();
  expect(state.featured).toBe('trending_movies');
  expect(refresh).toHaveBeenCalledOnce();
});
it('permite destacar Cinemeta sin activar su fila y la carga una sola vez', async () => {
  const state = { discoveryRails: {} };
  const api = vi
    .fn()
    .mockResolvedValueOnce({ lists: [], featured: 'series_year' })
    .mockResolvedValueOnce({ results: [{ id: '42' }] });
  await createPublicLists({ api }, state, vi.fn())();
  expect(api).toHaveBeenLastCalledWith('/catalog?list=series_year');
  expect(api).toHaveBeenCalledTimes(2);
  expect(state.discoveryRails.series_year.results[0].id).toBe('42');
  expect(catalogSections(state)).toEqual([]);
});
it('mantiene la selección de destacados al apagar la fila', async () => {
  const panel = document.createElement('div');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ lists: ['series_top'], featured: 'series_top' }))
    .mockResolvedValueOnce(Response.json({ lists: [], featured: 'series_top' }));
  mountCatalogSettings(panel, { window, Event, AbortSignal, fetch }, () => true);
  panel.querySelector('details').open = true;
  await vi.waitFor(() => expect(panel.querySelectorAll('input')).toHaveLength(6));
  const input = panel.querySelector('input');
  input.checked = false;
  input.dispatchEvent(new Event('change'));
  const select = panel.querySelector('select');
  expect(select.value).toBe('series_top');
  expect(Array.from(select.options).some((o) => o.disabled)).toBe(false);
  panel.querySelector('.primary').click();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ lists: [], featured: 'series_top' });
});
