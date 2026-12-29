// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createDiscovery } from '../../src/client/features/catalog/discovery.js';
import { createCard, createFavoriteLabel } from '../../src/client/features/catalog/view.js';
import {
  createKnownMedia,
  createAllCatalogItems,
  createToggleFavorite,
} from '../../src/client/features/catalog/actions.js';

const first = {
  id: '1',
  type: 'movie',
  title: 'Primera',
  year: '2025',
  backdrop: 'https://image.tmdb.org/t/p/w1280/a.jpg',
};
const second = { ...first, id: '2', title: '<Segunda>' };
function fixture(api) {
  const { document, window, get } = browserFixture();
  const state = {
    view: 'home',
    catalog: {
      rails: {
        trending_movies: { results: [first, second] },
      },
    },
  };
  state.catalog.rails.trending_all = state.catalog.rails.trending_movies;
  const deps = {
    api,
    dom: { $: get, esc: (text) => String(text).replaceAll('<', '&lt;').replaceAll('>', '&gt;') },
    media: { normalize: (item) => item, key: (item) => item.type + ':' + item.id },
    store: { favorites: {}, playbackHistory: {} },
    filters: { apply: (items) => items },
    catalog: { openDetail: vi.fn(), toggleFavorite: vi.fn(() => true), routeMedia: () => ({}) },
  };
  const discovery = createDiscovery(deps, state, { document, window });
  deps.catalog.card = createCard(deps, state, { document, window });
  deps.catalog.render = () => {
    get('content').replaceChildren();
    discovery.render();
  };
  return { document, window, get, state, deps, discovery };
}
const settle = async () => {
  for (let count = 0; count < 8; count++) await Promise.resolve();
};

describe('portada de descubrimiento', () => {
  it('conserva las fichas y Mi lista y permite elegir el destacado sin HTML externo', () => {
    const { get, discovery, deps } = fixture(vi.fn());
    discovery.render();
    expect(get('content').textContent).toContain('Top 10 semanal');
    get('hero-actions').firstElementChild.click();
    expect(deps.catalog.openDetail).toHaveBeenCalledWith(first);
    get('hero-actions').lastElementChild.click();
    expect(deps.catalog.toggleFavorite).toHaveBeenCalledWith(first);
    expect(get('hero-actions').lastElementChild).toBe(get('hero').ownerDocument.activeElement);
    get('hero').querySelectorAll('.hero-dot')[1].click();
    expect(get('hero').querySelector('h1').textContent).toBe('<Segunda>');
    expect(get('hero').querySelector('h1').children).toHaveLength(0);
    get('content').querySelector('.card-favorite').click();
    expect(deps.catalog.toggleFavorite).toHaveBeenLastCalledWith(first);
  });

  it('permite recorrer y volver por los destacados deslizando con el dedo', () => {
    const { discovery, get, window } = fixture(vi.fn());
    discovery.render();
    const root = get('hero');
    const title = () => root.querySelector('h1').textContent;
    const touch = (type, x, y, target = root) =>
      target.dispatchEvent(
        new window.PointerEvent(type, {
          bubbles: true,
          pointerType: 'touch',
          pointerId: 1,
          isPrimary: true,
          clientX: x,
          clientY: y,
        }),
      );
    touch('pointerdown', 250, 150);
    touch('pointerup', 100, 160);
    expect(title()).toBe('<Segunda>');
    touch('pointerdown', 100, 150);
    touch('pointerup', 250, 150);
    expect(title()).toBe('Primera');
    touch('pointerdown', 100, 150);
    touch('pointerup', 250, 150);
    expect(title()).toBe('<Segunda>');
  });

  it('ignora el desplazamiento vertical, toques cortos, gestos cancelados y controles', () => {
    const { discovery, get, window, deps } = fixture(vi.fn());
    discovery.render();
    const root = get('hero');
    const touch = (type, x, y, target = root) =>
      target.dispatchEvent(
        new window.PointerEvent(type, {
          bubbles: true,
          pointerType: 'touch',
          pointerId: 1,
          isPrimary: true,
          clientX: x,
          clientY: y,
        }),
      );
    touch('pointerdown', 200, 100);
    touch('pointerup', 190, 250);
    touch('pointerdown', 200, 100);
    touch('pointerup', 180, 100);
    touch('pointerdown', 200, 100);
    touch('pointercancel', 180, 100);
    touch('pointerup', 50, 100);
    touch('pointerdown', 200, 100, get('hero-actions').firstElementChild);
    touch('pointerup', 50, 100);
    expect(root.querySelector('h1').textContent).toBe('Primera');
    get('hero-actions').firstElementChild.click();
    expect(deps.catalog.openDetail).toHaveBeenCalledExactlyOnceWith(first);
    get('hero-actions').lastElementChild.click();
    expect(deps.catalog.toggleFavorite).toHaveBeenCalledExactlyOnceWith(first);
  });

  it('carga plataformas bajo demanda, resuelve carreras, cachea y permite reintentar', async () => {
    let resolveDisney;
    const api = vi.fn((path) => {
      if (path === '/api/discovery')
        return Promise.resolve({ rails: {}, platforms: { netflix: [first] } });
      if (path.endsWith('disney'))
        return new Promise((resolve) => {
          resolveDisney = resolve;
        });
      return Promise.reject(Error('Offline'));
    });
    const { document, discovery, get, state, deps } = fixture(api);
    discovery.render();
    await discovery.load();
    const platform = (name) => document.querySelector(`[data-platform="${name}"]`);
    platform('disney').click();
    expect(get('content').textContent).toContain('Buscando exclusivos de Disney+');
    platform('netflix').click();
    resolveDisney({ results: [second] });
    await settle();
    expect(platform('netflix').getAttribute('aria-pressed')).toBe('true');
    expect(get('content').textContent).toContain('Exclusivos de Netflix');
    platform('disney').click();
    expect(get('content').textContent).toContain('Exclusivos de Disney+');
    expect(api.mock.calls.filter(([path]) => path.endsWith('disney'))).toHaveLength(1);
    platform('hulu').click();
    await settle();
    expect(get('content').textContent).toContain('No pudimos cargar');
    [...get('content').querySelectorAll('button')]
      .find((button) => button.textContent === 'Reintentar')
      .click();
    await settle();
    expect(api.mock.calls.filter(([path]) => path.endsWith('hulu'))).toHaveLength(2);
    expect(createKnownMedia(deps, state)('movie', '2')).toEqual(second);
    expect(createAllCatalogItems(deps, state)()).toContainEqual(second);
  });

  it('muestra las mismas selecciones públicas en orden sin mezclarlas con colecciones del respaldo', async () => {
    const rails = Object.fromEntries(
      ['trending', 'weekly', 'upcoming', 'recent', 'rated'].map((name, index) => [
        'discovery_' + name,
        { results: [{ ...first, id: String(index + 10), title: name }] },
      ]),
    );
    const { discovery, get, state } = fixture(
      vi.fn(async () => ({ rails, platforms: { netflix: [second] } })),
    );
    state.catalog.rails.action_movies = { results: [{ ...first, title: 'Solo respaldo' }] };
    discovery.render();
    expect(get('content').textContent).toContain('Solo respaldo');
    await discovery.load();
    const headings = [...get('content').querySelectorAll('h3')].map((node) => node.textContent);
    expect(headings).toEqual([
      'Para ti',
      'Top 10 semanal',
      'Géneros populares',
      'Series actuales y próximas',
      'Tendencias de la semana',
      'Explorá por plataforma',
      'Exclusivos de Netflix',
      'Recién añadidos',
      'Mejor valorados',
    ]);
    expect(get('content').textContent).not.toContain('Solo respaldo');
    expect(get('content').querySelectorAll('[data-platform]')).toHaveLength(7);
  });

  it('personaliza, respeta filtros y cambia inmediatamente con la biblioteca', () => {
    const { discovery, get, deps, state } = fixture(vi.fn());
    deps.store.favorites = { 'movie:99': { ...first, id: '99', genres: ['Drama'] } };
    state.catalog.rails.trending_movies.results = [
      { ...first, genres: ['Drama'] },
      { ...second, genres: ['Comedy'] },
    ];
    discovery.render();
    const section = () => get('content').querySelector('.for-you-section');
    expect(section().querySelector('.card-title').textContent).toBe('Primera');
    expect(section().textContent).toContain('Basado en Mi lista');
    deps.filters.apply = (items) => items.filter((item) => item.genres.includes('Drama'));
    deps.catalog.render();
    expect(section().querySelectorAll('.card')).toHaveLength(1);
    deps.store.favorites = {};
    deps.store.playbackHistory = {};
    deps.store.watched = {};
    deps.catalog.render();
    expect(section().querySelectorAll('.card')).toHaveLength(0);
    expect(section().textContent).toContain('Guardá títulos');
    deps.account = { mode: 'locked' };
    deps.catalog.render();
    expect(section()).toBeNull();
  });

  it('guardar una recomendación la retira y conserva el foco en la siguiente o en el encabezado', () => {
    const { discovery, get, deps, state, document } = fixture(vi.fn());
    deps.store.favorites = { 'movie:99': { ...first, id: '99', genres: ['Drama'] } };
    deps.store.save = vi.fn();
    deps.catalog.discovery = discovery;
    deps.catalog.favoriteLabel = () => {};
    deps.catalog.toggleFavorite = createToggleFavorite(deps);
    state.catalog.rails.trending_movies.results = [
      { ...first, genres: ['Drama'] },
      { ...second, genres: ['Drama'] },
    ];
    discovery.render();
    const buttons = () => [...get('content').querySelectorAll('.for-you-section .card-favorite')];
    buttons()[0].click();
    expect(deps.store.favorites['movie:1']).toBeTruthy();
    expect(buttons()).toHaveLength(1);
    expect(document.activeElement).toBe(buttons()[0]);
    buttons()[0].click();
    expect(buttons()).toHaveLength(0);
    expect(document.activeElement).toBe(get('content').querySelector('.for-you-section h3'));
    expect(deps.catalog.openDetail).not.toHaveBeenCalled();
  });

  it('mantiene el catálogo local utilizable cuando falla la actualización', async () => {
    const { discovery, get } = fixture(
      vi.fn(async () => {
        throw Error('Offline');
      }),
    );
    discovery.render();
    await discovery.load();
    await settle();
    expect(get('content').querySelectorAll('.card').length).toBeGreaterThan(0);
    expect(get('content').textContent).toContain('No pudimos cargar la selección de Netflix');
  });
});

it('sincroniza favoritos sin desmontar filas públicas, reiniciar destacados ni perder el foco', () => {
  const { document, window, deps, get, state, discovery } = fixture(vi.fn());
  deps.store.save = vi.fn();
  deps.catalog.discovery = discovery;
  deps.catalog.favoriteLabel = createFavoriteLabel(deps, state, { document, window });
  deps.catalog.toggleFavorite = createToggleFavorite(deps);
  discovery.render();
  const content = get('content');
  const button = content.querySelector('.discovery-ranking .card-favorite');
  const track = button.closest('.discovery-track');
  const hero = get('hero-actions').lastElementChild;
  const artwork = get('hero').querySelector('.hero-artwork');
  track.scrollLeft = 75;
  button.focus();
  button.click();
  expect(document.activeElement).toBe(button);
  expect(track.scrollLeft).toBe(75);
  expect(get('hero').querySelector('.hero-artwork')).toBe(artwork);
  expect(hero.getAttribute('aria-pressed')).toBe('true');
  expect(button.getAttribute('aria-pressed')).toBe('true');
  hero.click();
  expect(button.isConnected).toBe(true);
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(hero.getAttribute('aria-pressed')).toBe('false');
  state.view = 'favorites';
  const render = vi.spyOn(deps.catalog, 'render').mockImplementation(() => {});
  deps.catalog.toggleFavorite(first);
  expect(render).toHaveBeenCalledOnce();
});

it('carga los géneros bajo demanda, conserva el último elegido y no duplica títulos', async () => {
  let finish;
  const delayed = new Promise((resolve) => {
    finish = resolve;
  });
  const api = vi.fn((path) =>
    path.includes('Comedy') ? delayed : Promise.resolve({ results: [first, first] }),
  );
  const { discovery, get, deps } = fixture(api);
  discovery.render();
  const root = get('content');
  const tiles = root.querySelectorAll('.genre-tile');
  expect(tiles).toHaveLength(12);
  expect(api).not.toHaveBeenCalled();
  tiles[0].click();
  tiles[1].click();
  await settle();
  finish({ results: [second] });
  await settle();
  expect(root.querySelector('.genre-results h3').textContent).toBe('Acción');
  expect(root.querySelectorAll('.genre-results .card')).toHaveLength(1);
  root.querySelector('.genre-results .card').click();
  expect(deps.catalog.openDetail).toHaveBeenCalledWith(first);
  tiles[1].click();
  expect(root.querySelector('.genre-results').children).toHaveLength(0);
  tiles[0].click();
  await settle();
  expect(api).toHaveBeenCalledTimes(4);
  expect(root.querySelector('.genre-results h3').textContent).toBe('Comedia');
});
it('conserva la colección local cuando falla el catálogo remoto y numera hasta 10', async () => {
  const { discovery, get, state } = fixture(
    vi.fn(async () => {
      throw Error('offline');
    }),
  );
  state.catalog.rails.trending_movies.results = Array.from({ length: 10 }, (_, i) => ({
    ...first,
    id: String(i + 1),
  }));
  state.catalog.rails.comedy_movies = { results: [second] };
  discovery.render();
  expect(
    [...get('content').querySelectorAll('.discovery-rank')].map((el) => el.textContent),
  ).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  get('content').querySelector('.genre-tile').click();
  await settle();
  expect(get('content').querySelector('.genre-results .card').textContent).toContain(second.title);
});

it('fija las tendencias semanales antes de Cinemeta y conserva los puestos al filtrar', () => {
  const { state, deps, get, window } = fixture(vi.fn());
  state.publicLists = ['movie_top'];
  state.discoveryRails.movie_top = { results: [first] };
  state.discoveryRails.discovery_trending = { results: [first] };
  window.localStorage.setItem(
    'frangaflix-home:local',
    JSON.stringify({ order: ['Películas populares', 'El Top 10'] }),
  );
  deps.filters.apply = (rows) => rows.filter((m) => m.id !== '1');
  deps.catalog.render();
  const root = get('content');
  const top = root.querySelector('.discovery-ranking');
  expect(root.querySelector('.for-you-section').nextElementSibling).toBe(top);
  expect(top.querySelector('.discovery-rank').textContent).toBe('2');
  expect(top.querySelector('.card-title').textContent).toBe(second.title);
  state.homeSnapshot = true;
  deps.catalog.render();
  expect(root.querySelector('.discovery-ranking h3').textContent).toBe('Top 10 de Movy');
});

it('respeta el orden mixto semanal y usa Movy si falta la lista semanal', () => {
  const { state, deps, get } = fixture(vi.fn());
  const series = { ...first, type: 'tv', title: 'Serie' };
  state.catalog.rails.trending_all.results = [
    series,
    first,
    ...Array(10)
      .fill(0)
      .map((_, i) => ({ ...first, id: String(i + 3) })),
  ];
  state.discoveryRails.discovery_weekly = { results: [second, series] };
  const titles = () =>
    Array.from(
      get('content').querySelectorAll('.discovery-ranking .card-title'),
      (n) => n.textContent,
    );
  deps.catalog.render();
  expect(titles()).toHaveLength(10);
  expect(titles().slice(0, 2)).toEqual(['Serie', 'Primera']);
  delete state.catalog.rails.trending_all;
  deps.catalog.render();
  expect(titles()).toEqual([second.title, 'Serie']);
});

it('muestra el Top 10 debajo de Para ti cuando solo responde Cinemeta', () => {
  const { state, deps, get } = fixture(vi.fn());
  state.homeSnapshot = true;
  state.publicLists = ['movie_top', 'series_top'];
  const results = Array.from({ length: 12 }, (_, i) => ({
    ...first,
    id: String(i + 1),
    title: 'Película ' + i,
  }));
  state.discoveryRails.movie_top = { results };
  deps.catalog.render();
  const ranking = () => get('content').querySelector('.for-you-section').nextElementSibling;
  expect(ranking().querySelectorAll('.discovery-rank')).toHaveLength(10);
  state.discoveryRails.series_top = {
    results: results.map((m) => ({ ...m, type: 'tv', title: 'Serie ' + m.id })),
  };
  deps.catalog.render();
  expect(ranking().getAttribute('aria-label')).toBe('Top 10 de populares');
  expect(
    [...ranking().querySelectorAll('.card-title')].map((n) => n.textContent).slice(0, 4),
  ).toEqual(['Película 0', 'Serie 1', 'Película 1', 'Serie 2']);
  state.homeSnapshot = false;
  state.catalog.rails.trending_all = { results };
  deps.catalog.render();
  expect(ranking().getAttribute('aria-label')).toBe('Top 10 semanal');
  expect(get('content').querySelectorAll('.discovery-ranking')).toHaveLength(1);
});
