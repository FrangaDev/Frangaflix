// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createDiscovery } from '../../src/client/features/catalog/discovery.js';
import { createCard, createRender } from '../../src/client/features/catalog/view.js';
import { createAllCatalogItems } from '../../src/client/features/catalog/actions.js';
import { createFilters } from '../../src/client/features/catalog/filters.js';

const movie = { id: '1', type: 'movie', title: 'Película', year: '2025', genres: [] };
const series = { id: '2', type: 'tv', title: 'Serie', year: '2025', genres: [] };
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function fixture(api) {
  const { document, window, get } = browserFixture();
  const state = {
    view: 'home',
    searchTerm: '',
    catalog: {
      rails: { trending_all: { results: [movie] }, trending_movies: { results: [movie] } },
    },
  };
  const metadata = { get: () => null };
  const deps = {
    api,
    metadata,
    dom: { $: get, esc: String },
    store: { favorites: {}, playbackHistory: {}, watched: {} },
    media: { normalize: (item) => item, key: (item) => `${item.type}:${item.id}` },
    catalog: { openDetail: vi.fn(), syncNewEpisodes() {} },
  };
  deps.filters = createFilters({ metadata }, { document, window });
  const discovery = createDiscovery(deps, state, { document, window });
  deps.catalog.discovery = discovery;
  deps.catalog.card = createCard(deps, state, { document, window });
  deps.catalog.allCatalogItems = createAllCatalogItems(deps, state);
  deps.catalog.render = createRender(deps, state, { document, window });
  const platform = (name) => document.querySelector(`[data-platform="${name}"]`);
  return { state, deps, discovery, document, window, get, platform };
}

describe('regresiones del PR review: cargas concurrentes del catálogo', () => {
  it('renderiza resultados de descubrimiento sin catálogo habitual', () => {
    const f = fixture(vi.fn());
    f.state.catalog = null;
    f.state.discoveryRails.discovery_trending = { results: [movie] };
    f.state.discoveryRails.discovery_weekly = { results: [movie] };
    f.deps.catalog.render();
    expect(f.get('content').querySelector('.discovery-ranking h3').textContent).toBe(
      'Top 10 de Movy',
    );
    expect(f.get('content').querySelectorAll('.card')).toHaveLength(1);
    expect(f.get('content').textContent).toContain('Película');
  });

  it('una portada válida elimina el error anterior de Netflix', async () => {
    const home = deferred();
    const f = fixture((path) =>
      path === '/api/discovery' ? home.promise : Promise.reject(Error('No disponible')),
    );
    f.deps.catalog.render();
    const loading = f.discovery.load();
    f.platform('netflix').click();
    await settle();
    home.resolve({ rails: {}, platforms: { netflix: [series] } });
    await loading;
    await settle();
    const section = f.document.querySelector('.discovery-platforms');
    expect(section.textContent).not.toContain('No pudimos cargar');
    expect(section.querySelectorAll('.card')).toHaveLength(1);
  });

  it('un error tardío no tapa datos válidos recibidos desde la portada', async () => {
    const home = deferred(),
      platform = deferred();
    const f = fixture((path) => (path === '/api/discovery' ? home.promise : platform.promise));
    f.deps.catalog.render();
    const loading = f.discovery.load();
    f.platform('netflix').click();
    home.resolve({ rails: {}, platforms: { netflix: [series] } });
    await loading;
    expect(f.document.querySelectorAll('.discovery-platforms .card')).toHaveLength(1);
    platform.reject(Error('Falló después'));
    await settle();
    expect(f.document.querySelectorAll('.discovery-platforms .card')).toHaveLength(1);
    expect(f.document.querySelector('.discovery-platforms').textContent).not.toContain(
      'No pudimos cargar',
    );
  });

  it('terminar Disney no reemplaza la tarjeta enfocada de Netflix ni mueve su carrusel', async () => {
    const disney = deferred();
    const f = fixture((path) =>
      path === '/api/discovery'
        ? Promise.resolve({ rails: {}, platforms: { netflix: [series] } })
        : disney.promise,
    );
    f.deps.catalog.render();
    await f.discovery.load();
    f.platform('disney').click();
    f.platform('netflix').click();
    await settle();
    const card = f.document.querySelector('.discovery-platforms .card');
    const track = f.document.querySelector('.discovery-platforms .discovery-track');
    track.scrollLeft = 80;
    card.focus();
    disney.resolve({ results: [{ ...series, id: '3' }] });
    await settle();
    expect(f.document.activeElement).toBe(card);
    expect(f.document.querySelector('.discovery-platforms .discovery-track')).toBe(track);
    expect(track.scrollLeft).toBe(80);
  });

  it('Para ti incorpora una plataforma recién cargada sin otro render manual', async () => {
    const netflix = deferred();
    const f = fixture((path) =>
      path === '/api/discovery' ? Promise.resolve({ rails: {}, platforms: {} }) : netflix.promise,
    );
    f.deps.store.favorites = { 'tv:99': { ...series, id: '99' } };
    f.deps.catalog.render();
    await f.discovery.load();
    expect(f.document.querySelectorAll('.for-you-section .card')).toHaveLength(0);
    netflix.resolve({ results: [{ ...series, year: '1999' }] });
    await settle();
    expect(f.document.querySelectorAll('.for-you-section .card')).toHaveLength(1);
    expect([...f.get('filter-year').options].map((option) => option.value)).toContain('1999');
  });

  it('actualizar Para ti conserva el foco, el desplazamiento y el filtro de año', async () => {
    const disney = deferred();
    const f = fixture((path) =>
      path === '/api/discovery'
        ? Promise.resolve({ rails: {}, platforms: { netflix: [series] } })
        : disney.promise,
    );
    f.deps.store.favorites = { 'tv:99': { ...series, id: '99' } };
    f.deps.catalog.render();
    await f.discovery.load();
    f.platform('disney').click();
    f.platform('netflix').click();
    await settle();
    const favorite = f.document.querySelector('.for-you-section .card-favorite');
    const track = f.document.querySelector('.for-you-section .discovery-track');
    track.scrollLeft = 90;
    favorite.focus();
    f.get('filter-year').value = '2025';
    disney.resolve({ results: [{ ...series, id: '3', year: '1999' }] });
    await settle();
    expect(f.document.activeElement.dataset.favoriteKey).toBe('tv:2');
    expect(f.document.querySelector('.for-you-section .discovery-track').scrollLeft).toBe(90);
    expect(f.get('filter-year').value).toBe('2025');
    expect([...f.get('filter-year').options].map((option) => option.value)).toContain('1999');
    expect(f.document.querySelectorAll('.for-you-section .card')).toHaveLength(1);
  });

  it('una actualización de portada conserva el foco en la misma sección aunque se repita el título', async () => {
    const home = deferred();
    const f = fixture(() => home.promise);
    f.deps.store.favorites = { 'tv:99': { ...series, id: '99' } };
    f.state.platforms.netflix = [series];
    f.state.discoveryRails.platform_netflix = { results: [series] };
    f.deps.catalog.render();
    await settle();
    f.document.querySelector('.discovery-platforms .card').focus();
    const loading = f.discovery.load();
    home.resolve({ rails: {}, platforms: { netflix: [series] } });
    await loading;
    await settle();
    expect(f.document.activeElement).toBe(f.document.querySelector('.discovery-platforms .card'));
  });
});

it('reutiliza las filas sin cambios y actualiza favoritos y metadatos', () => {
  const f = fixture(vi.fn());
  const card = vi.spyOn(f.deps.catalog, 'card');
  f.deps.catalog.render();
  const initial = f.get('content').querySelector('.discovery-ranking .card');
  expect(initial).toBeTruthy();
  card.mockClear();
  f.deps.catalog.render();
  expect(card).not.toHaveBeenCalled();
  expect(f.get('content').querySelector('.discovery-ranking .card')).toBe(initial);
  f.deps.store.favorites = { 'movie:1': movie };
  f.deps.catalog.render();
  expect(
    f
      .get('content')
      .querySelector('.discovery-ranking .card-favorite')
      .getAttribute('aria-pressed'),
  ).toBe('true');
  f.state.catalog.rails.trending_all.results = [{ ...movie, title: 'Actualizada' }];
  f.deps.catalog.render();
  expect(f.get('content').querySelector('.discovery-ranking .card').textContent).toContain(
    'Actualizada',
  );
});

it('actualiza las tendencias sin bloquear la portada ni mezclar cuentas', async () => {
  const a = deferred(),
    b = deferred();
  const f = fixture(vi.fn());
  const trends = vi.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
  f.deps.account = { mode: 'account', user: { id: 'a' }, trends };
  f.deps.catalog.render();
  f.deps.account.user = { id: 'b' };
  f.deps.catalog.render();
  a.resolve({ items: [movie] });
  await settle();
  expect(f.document.querySelector('.community-row')).toBeNull();
  b.resolve({ items: [movie] });
  await settle();
  expect(f.document.querySelector('.community-row .card').title).toBe('Película');
  f.deps.store.watched = { 'movie:1': true };
  f.deps.catalog.render();
  expect(f.document.querySelector('.community-row')).toBeNull();
  expect(trends).toHaveBeenCalledTimes(2);
});

it('separa las próximas películas de la búsqueda y reutiliza los estrenos ya consultados', async () => {
  const upcoming = deferred();
  const api = vi.fn((path) =>
    path.includes('explore=upcoming') ? upcoming.promise : Promise.resolve({ results: [series] }),
  );
  const f = fixture(api);
  f.get('upcoming-films').click();
  f.get('person-name').value = 'Julia';
  f.get('person-form').onsubmit({ preventDefault() {} });
  await settle();
  upcoming.resolve({
    results: [
      { ...movie, date: '2099-02-01' },
      { ...movie, id: '5', title: 'Primera', date: '2099-01-01' },
    ],
  });
  await settle();
  expect(f.get('film-premieres-list').querySelector('.card').title).toBe('Primera');
  expect(f.get('explore-results').querySelector('.card').title).toBe('Serie');
  f.get('upcoming-films').click();
  await settle();
  expect(api.mock.calls.filter(([path]) => path.includes('explore=upcoming'))).toHaveLength(1);
});

it('conserva la portada al actualizar la puntuación y espera a la imagen nueva', () => {
  const f = fixture(vi.fn());
  const show = (rating, poster) => {
    f.state.catalog.rails.trending_all.results = [{ ...movie, rating, poster }];
    f.deps.catalog.render();
    return f.get('content').querySelector('.card');
  };
  const card = show(6, '/a.jpg');
  const image = card.querySelector('img');
  const animate = vi.fn();
  image.animate = animate;
  const loaded = () => new f.window.Event('load');
  image.dispatchEvent(loaded());
  expect(animate).toHaveBeenCalledTimes(1);
  expect(show(8, '/a.jpg')).toBe(card);
  expect(card.querySelector('.rating').textContent).toBe('★ 8');
  expect(card.querySelector('img')).toBe(image);
  const next = show(8, '/b.jpg');
  expect(next.querySelector('.poster-previous')).toBe(image);
  next.querySelector('img:not(.poster-previous)').dispatchEvent(loaded());
  expect(next.contains(image)).toBe(false);
  const again = show(8, '/a.jpg').querySelector('img:not(.poster-previous)');
  again.animate = animate;
  again.dispatchEvent(loaded());
  expect(animate).toHaveBeenCalledTimes(1);
});
it('espera la configuración y muestra solo la colección elegida', () => {
  const f = fixture(vi.fn());
  const results = Array.from({ length: 12 }, (_, i) => ({
    ...movie,
    id: String(i + 1),
    title: 'Semanal ' + i,
    backdrop: 'https://image.tmdb.org/t/p/original/test.jpg',
  }));
  f.state.catalog.rails.trending_movies.results = results;
  f.state.discoveryRails.discovery_trending = { results: results.slice().reverse() };
  f.state.featured = null;
  f.discovery.hero(results[0]);
  expect(f.get('hero').hidden).toBe(true);
  f.state.featured = 'trending_movies';
  f.state.homePending = true;
  f.discovery.hero(results[0]);
  expect(f.get('hero').hidden).toBe(true);
  f.state.homePending = false;
  f.discovery.hero();
  const dots = () => f.get('hero').querySelectorAll('.hero-dot');
  expect(dots()).toHaveLength(10);
  expect(dots()[0].getAttribute('aria-label')).toContain('Semanal 0');
  f.state.featured = 'discovery_recent';
  f.discovery.hero();
  expect(f.get('hero').hidden).toBe(true);
  f.state.featured = 'auto';
  f.discovery.hero();
  expect(f.get('hero').hidden).toBe(false);
  expect(dots()).toHaveLength(5);
  expect(dots()[0].getAttribute('aria-label')).toContain('Semanal 11');
  f.window.close();
});
it('carga la plataforma elegida para destacados sin tener que abrir su pestaña', async () => {
  const api = vi.fn(async (path) => {
    if (path === '/api/discovery') return { rails: {}, platforms: { netflix: [movie] } };
    if (path === '/catalog') return { lists: [], featured: 'platform_hulu' };
    if (path === '/api/discovery?exclusive=hulu')
      return {
        results: [{ ...series, backdrop: 'https://image.tmdb.org/t/p/original/serie.jpg' }],
      };
    throw Error(path);
  });
  const f = fixture(api);
  await f.discovery.load();
  await f.discovery.loadPublic();
  await settle();
  expect(api).toHaveBeenCalledWith('/api/discovery?exclusive=hulu');
  expect(f.get('hero').hidden).toBe(false);
  expect(f.get('hero').textContent).toContain('HULU');
  f.window.close();
});

it('oculta el panel de exploración manual al entrar y volver a Inicio', () => {
  const f = fixture(vi.fn());
  expect(f.get('explore').hidden).toBe(true);
  f.deps.catalog.render();
  expect(f.get('explore').hidden).toBe(true);
  f.state.view = 'favorites';
  f.deps.catalog.render();
  expect(f.get('explore').hidden).toBe(false);
  f.state.view = 'home';
  f.deps.catalog.render();
  expect(f.get('explore').hidden).toBe(true);
  expect(f.get('content').querySelector('.discovery-ranking')).toBeTruthy();
});
