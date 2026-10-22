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
  const state = { view: 'home', catalog: { rails: { trending_movies: { results: [movie] } } } };
  deps.catalog.card = createCard(deps, state, { document, window });
  return { document, window, get, deps, state };
}
describe('portadas horizontales de Inicio', () => {
  it('usa panorámicas en las recomendaciones y conserva las acciones con los datos originales', async () => {
    const f = fixture();
    const discovery = createDiscovery(f.deps, f.state, { document: f.document, window: f.window });
    f.state.platforms.netflix = [movie];
    discovery.render();
    const cards = [...f.get('content').querySelectorAll('.card-wrap')];
    expect(cards.length).toBeGreaterThan(1);
    expect(cards.every((card) => card.classList.contains('card-landscape'))).toBe(true);
    expect(cards.every((card) => card.querySelector('img').src === movie.backdrop)).toBe(true);
    cards[0].querySelector('.card').click();
    cards[0].querySelector('.card-favorite').click();
    expect(f.deps.catalog.openDetail).toHaveBeenCalledWith(movie);
    expect(f.deps.catalog.toggleFavorite).toHaveBeenCalledWith(movie);
    expect(movie.poster).toContain('/w500/poster.jpg');
    await f.window.happyDOM.close();
  });
  it('conserva el póster en las grillas y en Seguir viendo aunque se solicite formato horizontal', async () => {
    const f = fixture();
    f.deps.catalog.card(movie, f.get('content'));
    f.deps.catalog.card(movie, f.get('resume'), { landscape: true });
    for (const container of [f.get('content'), f.get('resume')]) {
      expect(container.querySelector('.card-landscape')).toBeNull();
      expect(container.querySelector('img').src).toBe(movie.poster);
    }
    f.get('resume').querySelector('.card').click();
    expect(f.deps.catalog.resumeWatching).toHaveBeenCalledWith(movie);
    await f.window.happyDOM.close();
  });
  it('recupera el póster si falla la panorámica y no repite indefinidamente una imagen rota', async () => {
    const f = fixture();
    f.deps.catalog.card(movie, f.get('content'), { landscape: true });
    const img = f.get('content').querySelector('img');
    img.dispatchEvent(new f.window.Event('error'));
    expect(img.src).toBe(movie.poster);
    expect(img.classList.contains('portrait-fallback')).toBe(true);
    img.dispatchEvent(new f.window.Event('error'));
    expect(f.get('content').querySelector('img')).toBeNull();
    f.deps.catalog.card({ ...movie, backdrop: '' }, f.get('content'), { landscape: true });
    expect(f.get('content').querySelector('img').classList.contains('portrait-fallback')).toBe(
      true,
    );
    await f.window.happyDOM.close();
  });
});
