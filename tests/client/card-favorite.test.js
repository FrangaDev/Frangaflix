// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createCard, createFavoriteLabel } from '../../src/client/features/catalog/view.js';
import { createToggleFavorite } from '../../src/client/features/catalog/actions.js';
import { browserFixture } from '../helpers/browser.js';

function cards() {
  const { document, window, get } = browserFixture();
  const movie = { id: '1', type: 'movie', title: 'Película', year: '2026' };
  const series = { id: '1', type: 'tv', title: 'Serie', year: '2026' };
  const store = { favorites: { 'tv:1': series }, playbackHistory: {}, save: vi.fn() };
  const state = { selected: null };
  const account = { mode: 'account' };
  const catalog = { openDetail: vi.fn(), openAnime: vi.fn() };
  const deps = {
    store,
    account,
    catalog,
    media: { key: (m) => m.type + ':' + m.id },
    dom: { $: get, esc: (value) => String(value || '') },
  };
  catalog.card = createCard(deps, state, { document, window });
  catalog.favoriteLabel = createFavoriteLabel(deps, state, { document, window });
  catalog.toggleFavorite = createToggleFavorite(deps);
  catalog.render = () => {
    get('content').replaceChildren();
    catalog.card(movie, get('content'));
    catalog.card(series, get('content'));
  };
  catalog.render();
  catalog.card(movie, get('related-titles'));
  return { document, get, catalog, store, state, account, movie };
}

describe('marcador de Mi lista en las portadas', () => {
  it('refleja guardados y alterna el mismo título en todas las tarjetas sin abrir la ficha', () => {
    const { document, get, catalog, store, state, movie } = cards();
    const buttons = (key) =>
      [...document.querySelectorAll('.card-favorite')].filter(
        (button) => button.dataset.favoriteKey === key,
      );
    expect(buttons('movie:1').map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
    ]);
    expect(buttons('tv:1')[0].getAttribute('aria-pressed')).toBe('true');
    buttons('movie:1')[0].click();
    expect(store.favorites['movie:1']).toEqual(movie);
    expect(store.save).toHaveBeenCalledWith('fran-cinema-favorites', store.favorites);
    expect(catalog.openDetail).not.toHaveBeenCalled();
    expect(buttons('movie:1').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true']);
    expect(buttons('movie:1')[0].getAttribute('aria-label')).toBe('Quitar de Mi lista: Película');
    expect(get('content').querySelector('button button')).toBeNull();
    state.selected = movie;
    buttons('movie:1')[1].click();
    expect(store.favorites['movie:1']).toBeUndefined();
    expect(store.favorites['tv:1']).toBeDefined();
    expect(buttons('movie:1').map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
    ]);
    expect(get('favorite').textContent).toBe('＋ Mi lista');
    get('content').querySelector('.card').click();
    expect(catalog.openDetail).toHaveBeenCalledWith(movie);
  });

  it('deshabilita el marcador y rechaza guardados sin una cuenta habilitada', () => {
    const { get, account, catalog, movie, store } = cards();
    account.mode = 'locked';
    catalog.render();
    const snapshot = JSON.stringify(store.favorites);
    expect(get('content').querySelector('.card-favorite').disabled).toBe(true);
    get('content').querySelector('.card-favorite').click();
    expect(catalog.toggleFavorite(movie)).toBe(false);
    expect(JSON.stringify(store.favorites)).toBe(snapshot);
    expect(store.save).not.toHaveBeenCalled();
  });
});

it('Seguir viendo conserva la ficha y quitar sin mostrar el marcador', () => {
  const { get, catalog, movie } = cards();
  const rail = get('resume');
  catalog.card(movie, rail);
  expect(rail.querySelector('.card-poster-actions')).toBeNull();
  expect(rail.querySelector('.resume-detail')).toBeTruthy();
  expect(rail.querySelector('.remove-history')).toBeTruthy();
  expect(get('content').querySelector('.card-favorite')).toBeTruthy();
});
