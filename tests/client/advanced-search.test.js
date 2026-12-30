import { it, vi, expect } from 'vitest';
import { createSearch } from '../../src/client/features/catalog/actions.js';
import { createSearchMatch } from '../../src/client/features/catalog/search-match.js';
import { browserFixture } from '../helpers/browser.js';
import { createSuggestions } from '../../src/client/features/catalog/suggestions.js';
import { createFilters } from '../../src/client/features/catalog/filters.js';

it('reutiliza la primera página predictiva y resuelve una saga local sin otra petición', async () => {
  const { window, document, get } = browserFixture();
  const host = {
    window,
    document,
    localStorage: window.localStorage,
    fetch: vi.fn(async () =>
      Response.json({
        results: [{ id: 1, type: 'movie', title: 'Prueba' }],
        people: [{ id: '5', name: 'Prueba', role: 'actor' }],
        totalPages: 2,
      }),
    ),
    URLSearchParams,
    AbortSignal,
    AbortController,
    innerWidth: 800,
    innerHeight: 600,
    setTimeout,
    clearTimeout,
  };
  const state = { view: 'home', request: 0 };
  const deps = {
    router: { routeState: () => ({ kind: 'home' }) },
    dom: { $: get, notice: vi.fn() },
    media: { normalize: (m) => m },
    searchMatch: createSearchMatch(),
    catalog: { view: 'home', searchCandidates: () => [], render: vi.fn() },
    api: vi.fn(),
    sagas: { groups: [{ name: 'Prueba', items: [{ id: 3, type: 'movie', title: 'Parte tres' }] }] },
  };
  deps.suggestions = createSuggestions(deps, host);
  const search = createSearch(deps, state, host);
  get('query').value = 'prueba';
  get('query').dispatchEvent(new window.Event('input'));
  await vi.waitFor(() => expect(deps.suggestions.cached('prueba', 'multi')).toBeTruthy());
  expect(
    [...document.querySelectorAll('.suggestion-group')].map((node) => node.textContent),
  ).toEqual(['Películas', 'Personas']);
  await search();
  expect(state.totalPages).toBe(2);
  expect(state.results[0].id).toBe(1);
  get('query').value = 'saga: Prueba';
  await search();
  expect(state.results[0].id).toBe(3);
  expect(host.fetch).toHaveBeenCalledTimes(1);
  expect(deps.api).not.toHaveBeenCalled();
  await window.happyDOM.close();
});
it('cambiar género no descarga fichas, el botón deduplica títulos', async () => {
  const { window, document, get } = browserFixture();
  const metadata = { get: () => null, load: vi.fn() };
  const filters = createFilters(
    { metadata },
    { document, window, AbortController, setTimeout, clearTimeout },
  );
  const title = { type: 'movie', id: '1' };
  filters.bind(vi.fn(), () => [title, title]);
  get('filter-genre').value = 'Drama';
  get('filter-genre').onchange();
  expect(metadata.load).not.toHaveBeenCalled();
  await get('enrich-catalog').onclick();
  expect(metadata.load).toHaveBeenCalledTimes(1);
  await window.happyDOM.close();
});
