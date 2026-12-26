// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createOpenDetail } from '../../src/client/features/catalog/actions.js';
import { createRouter } from '../../src/client/core/router.js';
const windows = [];
afterEach(async () => Promise.all(windows.splice(0).map((window) => window.happyDOM.close())));
const movie = {
  id: '1',
  type: 'movie',
  title: 'Película',
  year: '2026',
  poster: 'https://image.tmdb.org/t/p/w500/poster.jpg',
  backdrop: 'https://image.tmdb.org/t/p/w1280/background.jpg',
  overview: 'Sinopsis original.',
};
function fixture() {
  const { document, window, get } = browserFixture();
  windows.push(window);
  const state = { selected: null };
  const deps = {
    dom: { $: get, esc: String },
    media: { key: (item) => `${item.type}:${item.id}` },
    store: { playbackHistory: {} },
    router: createRouter({}, { document, window }),
    catalog: {
      stop: vi.fn(),
      rememberMedia: (item) => ({ ...item }),
      favoriteLabel: vi.fn(),
      renderEpisodes: vi.fn(),
      play: vi.fn(),
    },
    details: { loadDetail: vi.fn() },
    sagas: { load: vi.fn(), clear: vi.fn() },
  };
  const open = createOpenDetail(deps, state, { document, window });
  return { document, window, get, open, deps };
}
describe('panorama de la ficha', () => {
  it('agrega la imagen horizontal decorativa conservando el póster, la información y los controles', () => {
    const f = fixture();
    f.open(movie, { route: false });
    const image = f.get('detail-backdrop').querySelector('img');
    expect(image.src).toBe(movie.backdrop);
    expect(image.alt).toBe('');
    expect(f.get('detail-backdrop').getAttribute('aria-hidden')).toBe('true');
    image.dispatchEvent(new f.window.Event('load'));
    expect(f.get('detail-backdrop').hidden).toBe(false);
    expect(f.get('detail-backdrop').querySelector('canvas')).toBeNull();
    expect(f.get('detail').classList.contains('has-backdrop')).toBe(true);
    expect(f.get('detail-info').querySelector('img').src).toBe(movie.poster);
    expect(f.get('detail-info').querySelector('h2').textContent).toBe(movie.title);
    expect(f.get('detail-overview').textContent).toBe(movie.overview);
    expect(f.get('play').disabled).toBe(false);
    expect(f.get('favorite').textContent).toContain('Mi lista');
    expect(f.deps.details.loadDetail).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1' }),
      undefined,
    );
  });
  it('no recupera imágenes de una ficha anterior y retira un panorama fallido sin afectar la ficha', () => {
    const f = fixture();
    f.open(movie, { route: false });
    const oldImage = f.get('detail-backdrop').firstElementChild;
    f.open({ ...movie, id: '2', backdrop: '' }, { route: false });
    oldImage.dispatchEvent(new f.window.Event('load'));
    expect(f.get('detail-backdrop').hidden).toBe(true);
    expect(f.get('detail-backdrop').children).toHaveLength(0);
    f.open({ ...movie, id: '3' }, { route: false });
    f.get('detail-backdrop').firstElementChild.dispatchEvent(new f.window.Event('error'));
    expect(f.get('detail').classList.contains('has-backdrop')).toBe(false);
    expect(f.get('detail-backdrop').hidden).toBe(true);
    expect(f.get('detail-info').querySelector('img').src).toBe(movie.poster);
    expect(f.get('play').disabled).toBe(false);
  });
  it('extiende el fondo hasta Mi lista y vuelve a medir sin mezclar fichas', () => {
    const f = fixture();
    let resize;
    const disconnect = vi.fn();
    f.window.ResizeObserver = class {
      constructor(callback) {
        resize = callback;
      }
      observe() {}
      disconnect() {
        disconnect();
      }
    };
    f.open({ ...movie, rating: 7.5 }, { route: false });
    const root = f.get('detail-backdrop');
    root.getBoundingClientRect = () => ({ top: 30 });
    let bottom = 600;
    f.get('favorite').getBoundingClientRect = () => ({ bottom });
    root.firstElementChild.dispatchEvent(new f.window.Event('load'));
    expect(root.style.getPropertyValue('--detail-backdrop-height')).toBe('594px');
    bottom = 800;
    resize();
    expect(root.style.getPropertyValue('--detail-backdrop-height')).toBe('794px');
    expect(f.get('detail-tag').closest('p').textContent).toContain('★ 7.5 · Película');
    expect(f.get('detail').querySelector('.modal-head #detail-tag')).toBeNull();
    expect(f.get('close').getAttribute('aria-label')).toBe('Volver');
    expect(f.get('close').querySelector('svg')).not.toBeNull();
    f.open({ ...movie, id: '2', backdrop: '' }, { route: false });
    resize();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(root.style.getPropertyValue('--detail-backdrop-height')).toBe('');
  });
  it('abrir directamente la reproducción no solicita el panorama y conserva el inicio de video', () => {
    const f = fixture();
    f.open(movie, { route: false, watch: true });
    expect(f.get('detail-backdrop').children).toHaveLength(0);
    expect(f.get('detail-backdrop').hidden).toBe(true);
    expect(f.document.body.classList.contains('route-watch')).toBe(true);
    expect(f.deps.catalog.play).toHaveBeenCalledWith(false);
  });
});
it('muestra el panorama sin generar una segunda capa de color', () => {
  const f = fixture();
  const drawImage = vi.fn();
  const spy = vi
    .spyOn(f.window.HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ drawImage });
  try {
    f.open(movie, { route: false });
    const root = f.get('detail-backdrop');
    const img = root.querySelector('img');
    Object.defineProperty(img, 'naturalWidth', { value: 1280, configurable: true });
    img.dispatchEvent(new f.window.Event('load'));
    expect(spy).not.toHaveBeenCalled();
    expect(root.querySelectorAll('img')).toHaveLength(1);
    expect(root.querySelector('canvas')).toBeNull();
  } finally {
    spy.mockRestore();
  }
});
