// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createCard } from '../../src/client/features/catalog/view.js';
import { createDiscovery } from '../../src/client/features/catalog/discovery.js';

const movie = {
  id: '1',
  type: 'movie',
  title: 'Película',
  year: '2026',
  poster: 'https://image.tmdb.org/t/p/w500/poster.jpg',
  backdrop: 'https://image.tmdb.org/t/p/w1280/backdrop.jpg',
};
function fixture() {
  const { document, window, get } = browserFixture();
  const deps = {
    dom: { $: get, esc: String },
    media: { normalize: (item) => item, key: (item) => `${item.type}:${item.id}` },
    store: { favorites: {}, playbackHistory: {} },
    filters: { apply: (items) => items },
    catalog: { openDetail: vi.fn(), toggleFavorite: vi.fn(() => true), resumeWatching: vi.fn() },
  };
  const state = {
    view: 'home',
    catalog: {
      rails: { trending_all: { results: [movie] }, trending_movies: { results: [movie] } },
    },
  };
  deps.catalog.card = createCard(deps, state, { document, window });
  return { document, window, get, deps, state };
}
describe('pósters verticales de Inicio', () => {
  it('usa los pósters originales en recomendaciones y conserva las acciones', async () => {
    const f = fixture();
    const discovery = createDiscovery(f.deps, f.state, { document: f.document, window: f.window });
    f.state.platforms.netflix = [movie];
    discovery.render();
    const cards = [...f.get('content').querySelectorAll('.card-wrap')];
    expect(cards.length).toBeGreaterThan(1);
    expect(cards.some((card) => card.classList.contains('card-landscape'))).toBe(false);
    expect(cards.every((card) => card.querySelector('img').src === movie.poster)).toBe(true);
    cards[0].querySelector('.card').click();
    cards[0].querySelector('.card-favorite').click();
    expect(f.deps.catalog.openDetail).toHaveBeenCalledWith(movie);
    expect(f.deps.catalog.toggleFavorite).toHaveBeenCalledWith(movie);
    expect(movie.poster).toContain('/w500/poster.jpg');
    await f.window.happyDOM.close();
  });
  it('mantiene las grillas verticales y permite continuar desde la panorámica', async () => {
    const f = fixture();
    f.deps.catalog.card(movie, f.get('content'));
    f.deps.catalog.card(movie, f.get('resume'));
    expect(f.get('content').querySelector('img').src).toBe(movie.poster);
    const img = f.get('resume').querySelector('img');
    expect(img.src).toBe(movie.backdrop);
    img.dispatchEvent(new f.window.Event('error'));
    expect(img.src).toBe(movie.poster);
    f.get('resume').querySelector('.card').click();
    expect(f.deps.catalog.resumeWatching).toHaveBeenCalledWith(movie);
    await f.window.happyDOM.close();
  });
  it('una imagen rota se retira sin sustituir el póster por una panorámica', async () => {
    const f = fixture();
    f.deps.catalog.card(movie, f.get('content'));
    const img = f.get('content').querySelector('img');
    expect(img.src).toBe(movie.poster);
    img.dispatchEvent(new f.window.Event('error'));
    expect(f.get('content').querySelector('img')).toBeNull();
    expect(f.get('content').querySelector('.card-title').textContent).toBe(movie.title);
    await f.window.happyDOM.close();
  });
});

it('retira variantes rotas y mantiene el título al fallar las imágenes de Seguir viendo', async () => {
  const f = fixture();
  const rail = f.get('resume');
  f.deps.catalog.card(movie, rail);
  const image = rail.querySelector('img');
  Object.defineProperty(image, 'currentSrc', { value: movie.backdrop });
  image.dispatchEvent(new f.window.Event('error'));
  expect(image.hasAttribute('srcset')).toBe(false);
  expect(image.src).toBe(movie.poster);
  image.dispatchEvent(new f.window.Event('error'));
  expect(rail.querySelector('.resume-placeholder').textContent).toBe(movie.title);
  await f.window.happyDOM.close();
});

it('prioriza la panorámica de la serie y conserva la imagen del capítulo como respaldo', async () => {
  const f = fixture();
  const series = { ...movie, type: 'tv', season: 1, episode: 2 };
  f.deps.store.playbackHistory['tv:1'] = series;
  f.deps.metadata = {
    get: () => ({
      episodes: [{ season: 1, episode: 2, image: 'https://static.tvmaze.com/episode.jpg' }],
    }),
  };
  const rail = f.get('resume');
  f.deps.catalog.card(series, rail);
  const img = rail.querySelector('img');
  expect(img.src).toBe(series.backdrop);
  img.dispatchEvent(new f.window.Event('error'));
  expect(img.src).toBe('https://static.tvmaze.com/episode.jpg');
  await f.window.happyDOM.close();
});
it('recupera la panorámica de una película del catálogo si falta en el historial', async () => {
  const f = fixture();
  f.deps.catalog.card({ ...movie, backdrop: '' }, f.get('resume'));
  expect(f.get('resume').querySelector('img').src).toBe(movie.backdrop);
  await f.window.happyDOM.close();
});
