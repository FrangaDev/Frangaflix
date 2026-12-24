// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createFilters } from '../../src/client/features/catalog/filters.js';
import { createGrid, createRender } from '../../src/client/features/catalog/view.js';
import { browserFixture } from '../helpers/browser.js';

describe('tipo de título en Mi lista', () => {
  it('combina tipo, búsqueda y filtros sin borrar guardados ni filtrar otras secciones', () => {
    const { document, window, get } = browserFixture();
    const movie = { id: '1', type: 'movie', title: 'Película', genres: ['Drama'] };
    const series = { id: '2', type: 'tv', title: 'Serie', genres: ['Drama'] };
    const comedy = { id: '3', type: 'movie', title: 'Comedia', genres: ['Comedy'] };
    const favorites = { 'movie:1': movie, 'tv:2': series, 'movie:3': comedy };
    const original = JSON.stringify(favorites);
    const state = {
      view: 'favorites',
      searchTerm: '',
      results: [],
      page: 1,
      totalPages: 1,
      catalog: { rails: { popular_tv: { results: [series] } } },
    };
    const metadata = { get: () => null, load: vi.fn() };
    const filters = createFilters({ metadata }, { document });
    const catalog = {
      allCatalogItems: () => Object.values(favorites),
      syncNewEpisodes() {},
      card(item, root) {
        const card = document.createElement('span');
        card.dataset.titleId = item.id;
        root.append(card);
      },
    };
    const deps = {
      catalog,
      filters,
      store: { favorites, playbackHistory: {} },
      dom: { $: get },
      media: { normalize: (item) => item },
    };
    catalog.grid = createGrid(deps, state, { document, window });
    const render = createRender(deps, state, { document, window });
    filters.bind(render, catalog.allCatalogItems);
    const ids = () =>
      [...get('content').querySelectorAll('[data-title-id]')].map((node) => node.dataset.titleId);
    render();
    expect(get('favorites-type-label').hidden).toBe(false);
    expect(ids()).toEqual(['1', '2', '3']);
    deps.metadata = { get: () => ({ episodes: [{ season: 1, episode: 1 }] }) };
    deps.store.watched = { 'tv:2:1:1': {} };
    get('content').querySelector('[data-library="finished"]').click();
    expect(ids()).toEqual(['2']);
    get('content').querySelector('[data-library="all"]').click();
    get('favorites-type').value = 'movie';
    get('favorites-type').dispatchEvent(new window.Event('change'));
    expect(ids()).toEqual(['1', '3']);
    get('filter-genre').value = 'Drama';
    render();
    expect(ids()).toEqual(['1']);
    get('filter-reset').click();
    expect(ids()).toEqual(['1', '2', '3']);
    expect(get('favorites-type').value).toBe('');

    get('favorites-type').value = 'tv';
    state.searchTerm = 'Título';
    state.results = [movie, series];
    render();
    expect(ids()).toEqual(['2']);
    state.results = [movie];
    render();
    expect(get('content').textContent).toContain('No encontramos resultados');
    state.view = 'movie';
    render();
    expect(get('favorites-type-label').hidden).toBe(true);
    expect(ids()).toEqual(['1']);
    expect(JSON.stringify(favorites)).toBe(original);
    expect(metadata.load).not.toHaveBeenCalled();
  });
});
