// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createAnimeCatalog } from '../../src/client/features/catalog/anime.js';
import { createCard, createGrid, createRender } from '../../src/client/features/catalog/view.js';
import { createAllCatalogItems } from '../../src/client/features/catalog/actions.js';
const series = { id: '46260', type: 'tv', title: 'Naruto', year: '2002' };
const movie = { id: '129', type: 'movie', title: 'El viaje de Chihiro', year: '2001' };
const data = { rails: { anime_tv: { results: [series] }, anime_movies: { results: [movie] } } };
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function fixture(api) {
  const { document, window, get } = browserFixture();
  const state = { view: 'anime', searchTerm: '', catalog: null };
  const deps = {
    api,
    dom: { $: get, esc: String },
    router: { routeState: () => ({ kind: 'home' }) },
    media: { normalize: (item) => item, key: (item) => `${item.type}:${item.id}` },
    filters: { years() {}, apply: (items) => items },
    store: { favorites: {}, playbackHistory: {} },
    catalog: { syncNewEpisodes() {}, openDetail: vi.fn(), openAnime: vi.fn() },
  };
  deps.catalog.anime = createAnimeCatalog(deps, state, { document, window });
  deps.catalog.card = createCard(deps, state, { document, window });
  deps.catalog.grid = createGrid(deps, state, { document, window });
  deps.catalog.allCatalogItems = createAllCatalogItems(deps, state);
  deps.catalog.render = createRender(deps, state, { document, window });
  return { state, deps, get };
}
describe('sección de anime', () => {
  it('carga sin home ni colecciones antiguas y abre fichas con identidad nativa', async () => {
    const api = vi.fn(async () => data),
      f = fixture(api);
    expect(api).not.toHaveBeenCalled();
    f.deps.catalog.render();
    expect(f.get('content').textContent).toContain('Cargando anime');
    f.deps.catalog.render();
    expect(api).toHaveBeenCalledTimes(1);
    await settle();
    expect(f.get('content').querySelectorAll('.card')).toHaveLength(2);
    f.get('content').querySelectorAll('.card')[1].click();
    expect(f.deps.catalog.openDetail).toHaveBeenCalledWith(movie);
    expect(f.deps.catalog.openAnime).not.toHaveBeenCalled();
    expect(f.deps.catalog.allCatalogItems()).toEqual([series, movie]);
    f.deps.catalog.render();
    expect(api).toHaveBeenCalledTimes(1);
  });
  it('permite reintentar error o respuesta vacía sin dejar una sección en blanco', async () => {
    for (const result of [null, { rails: {} }]) {
      const api = vi
          .fn()
          .mockImplementationOnce(async () => {
            if (!result) throw Error('Sin conexión');
            return result;
          })
          .mockResolvedValueOnce(data),
        f = fixture(api);
      f.deps.catalog.render();
      await settle();
      expect(f.get('content').textContent).toContain('No pudimos cargar el anime');
      f.get('content').querySelector('button').click();
      await settle();
      expect(f.get('content').querySelectorAll('.card')).toHaveLength(2);
      expect(api).toHaveBeenCalledTimes(2);
    }
  });
  it('conserva una carga tardía sin reemplazar otra sección ni los resultados de búsqueda', async () => {
    for (const searching of [false, true]) {
      let resolve;
      const f = fixture(
        () =>
          new Promise((ok) => {
            resolve = ok;
          }),
      );
      f.deps.catalog.render();
      if (searching) f.state.searchTerm = 'Naruto';
      else f.state.view = 'favorites';
      f.get('content').textContent = 'Vista posterior';
      resolve(data);
      await settle();
      expect(f.get('content').textContent).toBe('Vista posterior');
      f.state.view = 'anime';
      f.state.searchTerm = '';
      f.deps.catalog.render();
      expect(f.get('content').querySelectorAll('.card')).toHaveLength(2);
    }
  });
});
