// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createDiscovery } from '../../src/client/features/catalog/discovery.js';
import { createCard } from '../../src/client/features/catalog/view.js';

function fixture() {
  const { document, window, get } = browserFixture();
  const movie = { id: '1', type: 'tv', title: 'Serie', year: '2026' };
  const api = vi.fn(async (path) =>
    path === '/api/discovery'
      ? { rails: {}, platforms: { netflix: [movie] } }
      : { results: [movie] },
  );
  const deps = {
    api,
    dom: { $: get, esc: String },
    store: { favorites: {}, playbackHistory: {} },
    media: { normalize: (item) => item, key: (item) => `${item.type}:${item.id}` },
    filters: { apply: (items) => items },
    catalog: { openDetail() {} },
  };
  const state = { view: 'home', catalog: { rails: { trending_movies: { results: [movie] } } } };
  const discovery = createDiscovery(deps, state, { document, window });
  deps.catalog.card = createCard(deps, state, { document, window });
  deps.catalog.render = () => {
    get('content').replaceChildren();
    discovery.render();
  };
  deps.catalog.render();
  return { document, window, get, discovery, api };
}
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
describe('logos del selector de plataformas', () => {
  it('identifica las siete plataformas con imágenes locales y nombres accesibles', async () => {
    const f = fixture();
    await f.discovery.load();
    const tiles = [...f.document.querySelectorAll('[data-platform]')];
    expect(tiles).toHaveLength(7);
    for (const tile of tiles) {
      expect(tile.getAttribute('aria-label')).toBe(tile.title);
      expect(tile.querySelector('img').getAttribute('src')).toBe(
        `/platforms/${tile.dataset.platform}.png`,
      );
      expect(tile.querySelector('img').alt).toBe('');
      expect(tile.querySelector('.platform-fallback').hidden).toBe(true);
    }
    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(f.document.querySelector('.platform-header .platform-selector')).not.toBeNull();
    await f.window.happyDOM.close();
  });
  it('si falla un logo muestra el nombre y permite seleccionar manteniendo el foco', async () => {
    const f = fixture();
    await f.discovery.load();
    const tile = f.document.querySelector('[data-platform="primevideo"]');
    tile.querySelector('img').dispatchEvent(new f.window.Event('error'));
    expect(tile.querySelector('img')).toBeNull();
    expect(tile.querySelector('.platform-fallback').hidden).toBe(false);
    expect(tile.querySelector('.platform-fallback').textContent).toBe('Prime Video');
    tile.focus();
    tile.click();
    await settle();
    expect(f.api).toHaveBeenCalledWith('/api/discovery?exclusive=primevideo');
    const selected = f.document.querySelector('[data-platform="primevideo"]');
    expect(selected.getAttribute('aria-pressed')).toBe('true');
    expect(f.document.activeElement).toBe(selected);
    expect(f.get('content').textContent).toContain('Exclusivos de Prime Video');
    await f.window.happyDOM.close();
  });
});
