// @ts-check
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createHeroCarousel } from '../../src/client/features/catalog/hero-carousel.js';
import { createDiscovery } from '../../src/client/features/catalog/discovery.js';

const items = [1, 2, 3].map((id) => ({
  id: String(id),
  type: 'movie',
  title: `Destacado ${id}`,
  backdrop: `https://image.tmdb.org/t/p/w1280/${id}.jpg`,
}));
const windows = [];
function fixture(reduced = false) {
  const { document, window, get } = browserFixture();
  windows.push(window);
  let visibility;
  const preference = new window.EventTarget();
  preference.matches = reduced;
  window.matchMedia = () => preference;
  const animation = vi.spyOn(window.Element.prototype, 'animate').mockImplementation(() => ({
    cancel: vi.fn(),
    finished: Promise.resolve(),
    onfinish: null,
  }));
  const deps = {
    dom: { $: get },
    media: { key: (item) => `${item.type}:${item.id}` },
    store: { favorites: {} },
    catalog: { openDetail: vi.fn(), toggleFavorite: vi.fn(() => true) },
    isHome: () => true,
  };
  const carousel = createHeroCarousel(deps, {
    window,
    document,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    queueMicrotask: (callback) => Promise.resolve().then(callback),
    IntersectionObserver: class {
      constructor(callback) {
        visibility = callback;
      }
      observe() {
        visibility([{ isIntersecting: true }]);
      }
    },
  });
  const root = get('hero');
  carousel.render(items);
  const control = (label) => root.querySelector(`[aria-label="${label}"]`);
  const title = () => root.querySelector('h1').textContent;
  return {
    carousel,
    root,
    get,
    document,
    window,
    deps,
    title,
    control,
    preference,
    animation,
    visible: (value) => visibility([{ isIntersecting: value }]),
  };
}
const tick = () => vi.advanceTimersByTimeAsync(7000);
beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

describe('carrusel de destacados', () => {
  it('al cambiar de colección vuelve al primer título aunque compartan películas', () => {
    const f = fixture();
    f.control('Siguiente destacado').click();
    f.carousel.render(items, 'Recién añadidos');
    expect(f.title()).toBe('Destacado 1');
    expect(f.root.querySelector('.eyebrow').textContent).toContain('RECIÉN AÑADIDOS');
  });
  it('renueva el logo al cambiar de título y conserva el texto ante errores', () => {
    const f = fixture();
    f.carousel.render(items.map((m, i) => ({ ...m, imdb: 'tt123456' + i })));
    const logo = () => f.root.querySelector('.featured-logo');
    expect(logo().src).toContain('tt1234560');
    f.control('Siguiente destacado').click();
    expect(logo().src).toContain('tt1234561');
    logo().dispatchEvent(new f.window.Event('error'));
    expect(logo()).toBeNull();
    expect(f.title()).toBe('Destacado 2');
  });
  it('avanza cada siete segundos, vuelve al principio y no duplica temporizadores al renderizar', async () => {
    const f = fixture();
    f.carousel.render(items);
    await tick();
    expect(f.title()).toBe('Destacado 2');
    await tick();
    expect(f.title()).toBe('Destacado 3');
    await tick();
    expect(f.title()).toBe('Destacado 1');
  });
  it('sincroniza la barra del destacado con el avance automático', async () => {
    const f = fixture();
    const bars = () => f.root.querySelectorAll('.hero-dot span');
    expect(bars()).toHaveLength(1);
    await tick();
    expect(bars()[0].parentElement.getAttribute('aria-pressed')).toBe('true');
    f.control('Pausar destacados').click();
    expect(bars()).toHaveLength(0);
    expect(fixture(true).root.querySelector('.hero-dot span')).toBeNull();
  });
  it('la pausa manual persiste al actualizar los datos y se puede reanudar', async () => {
    const f = fixture();
    f.control('Pausar destacados').click();
    f.carousel.render(items);
    await tick();
    expect(f.title()).toBe('Destacado 1');
    f.control('Reanudar destacados').click();
    await tick();
    expect(f.title()).toBe('Destacado 2');
  });
  it('pausa por mouse o foco y conserva el mismo control al navegar manualmente', async () => {
    const f = fixture();
    const pauseIcon = f.control('Pausar destacados').firstElementChild;
    f.root.dispatchEvent(new f.window.PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(f.control('Pausar destacados').firstElementChild).toBe(pauseIcon);
    await tick();
    expect(f.title()).toBe('Destacado 1');
    f.root.dispatchEvent(new f.window.PointerEvent('pointerleave', { pointerType: 'mouse' }));
    const next = f.control('Siguiente destacado');
    next.focus();
    next.click();
    await tick();
    expect(f.title()).toBe('Destacado 2');
    expect(f.document.activeElement).toBe(next);
    expect(f.control('Siguiente destacado')).toBe(next);
    expect(f.root.querySelector('[aria-live]').textContent).toContain('Destacado 2');
    next.blur();
    await Promise.resolve();
    await tick();
    expect(f.title()).toBe('Destacado 3');
    expect(f.root.querySelector('[aria-live]').textContent).toContain('Destacado 2');
  });
  it('detiene el avance fuera de pantalla, en otra vista y con la pestaña oculta', async () => {
    const f = fixture();
    f.visible(false);
    await tick();
    expect(f.title()).toBe('Destacado 1');
    f.visible(true);
    await tick();
    expect(f.title()).toBe('Destacado 2');
    Object.defineProperty(f.document, 'hidden', { configurable: true, value: true });
    f.document.dispatchEvent(new f.window.Event('visibilitychange'));
    await tick();
    expect(f.title()).toBe('Destacado 2');
    Object.defineProperty(f.document, 'hidden', { configurable: true, value: false });
    f.deps.isHome = () => false;
    f.document.dispatchEvent(new f.window.Event('visibilitychange'));
    await tick();
    expect(f.title()).toBe('Destacado 2');
    f.deps.isHome = () => true;
    f.root.hidden = true;
    f.visible(true);
    await tick();
    expect(f.title()).toBe('Destacado 2');
    f.root.hidden = false;
    f.visible(true);
    await tick();
    expect(f.title()).toBe('Destacado 3');
  });
  it('no cambia el destacado mientras una ficha está abierta', async () => {
    const f = fixture();
    const dialog = f.document.createElement('dialog');
    dialog.setAttribute('open', '');
    f.document.body.append(dialog);
    await tick();
    expect(f.title()).toBe('Destacado 1');
    dialog.remove();
    await tick();
    expect(f.title()).toBe('Destacado 2');
  });
  it('movimiento reducido conserva navegación manual sin deslizamiento ni avance automático', async () => {
    const f = fixture(true);
    await tick();
    expect(f.title()).toBe('Destacado 1');
    f.control('Siguiente destacado').click();
    expect(f.title()).toBe('Destacado 2');
    expect(f.animation).not.toHaveBeenCalled();
    f.preference.matches = false;
    f.preference.dispatchEvent(new f.window.Event('change'));
    await tick();
    expect(f.title()).toBe('Destacado 3');
  });
  it('cancela transiciones interrumpidas y no acumula imágenes al avanzar rápidamente', async () => {
    const f = fixture();
    vi.spyOn(f.window.HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
    f.control('Siguiente destacado').click();
    f.control('Destacado anterior').click();
    f.control('Siguiente destacado').click();
    expect(f.title()).toBe('Destacado 2');
    expect(f.root.querySelectorAll('.hero-artwork')).toHaveLength(2);
    expect(f.animation.mock.results[0].value.cancel).toHaveBeenCalled();
    await Promise.resolve();
    const exits = f.animation.mock.results.filter((result) => result.value.onfinish);
    expect(exits).toHaveLength(1);
    const lastExit = exits[0].value;
    lastExit.onfinish();
    expect(f.root.querySelectorAll('.hero-artwork')).toHaveLength(1);
    f.get('hero-actions').firstElementChild.click();
    expect(f.deps.catalog.openDetail).toHaveBeenCalledWith(items[1]);
  });
  it('un único título no rota y cambiar el catálogo conserva el destacado si sigue disponible', async () => {
    const f = fixture();
    f.control('Siguiente destacado').click();
    f.carousel.render([items[1]]);
    await tick();
    expect(f.title()).toBe('Destacado 2');
    expect(f.root.querySelector('.hero-pagination').hidden).toBe(true);
    f.carousel.render([items[2]]);
    expect(f.title()).toBe('Destacado 3');
  });

  it('se compone con los puertos heredados del catálogo real', () => {
    const { window, document, get } = browserFixture();
    windows.push(window);
    const dependencies = {
      dom: { $: get },
      store: { favorites: {} },
      media: { normalize: (item) => item, key: (item) => `${item.type}:${item.id}` },
      catalog: { openDetail: vi.fn() },
    };
    const discovery = createDiscovery(
      Object.create(dependencies),
      {
        view: 'home',
        catalog: { rails: { trending_movies: { results: items } } },
      },
      {
        window,
        document,
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
      },
    );
    discovery.hero();
    get('hero-actions').firstElementChild.click();
    expect(dependencies.catalog.openDetail).toHaveBeenCalledWith(items[0]);
  });
});
it('anticipa el próximo título con la imagen precargada y permite seleccionarlo', () => {
  const f = fixture();
  const preview = f.root.querySelector('.featured-next');
  expect(preview.querySelector('strong').textContent).toBe(items[1].title);
  expect(preview.querySelectorAll('img')).toHaveLength(1);
  preview.click();
  expect(f.title()).toBe(items[1].title);
  expect(preview.querySelector('strong').textContent).toBe(items[2].title);
  expect(preview.querySelectorAll('img')).toHaveLength(1);
});
it('detiene rotación y animaciones al activar rendimiento, sin impedir navegación manual', async () => {
  const f = fixture();
  f.document.body.dataset.motion = 'off';
  f.window.dispatchEvent(new f.window.Event('frangaflix:appearance'));
  await tick();
  expect(f.title()).toBe('Destacado 1');
  expect(f.root.querySelector('.featured-next').hidden).toBe(true);
  f.control('Siguiente destacado').click();
  expect(f.title()).toBe('Destacado 2');
  expect(f.animation).not.toHaveBeenCalled();
});
it('separa información y reproducción y respeta la temporada guardada', () => {
  const f = fixture();
  f.get('hero-actions').replaceChildren();
  f.deps.catalog.watchEpisode = vi.fn();
  f.deps.store.playbackHistory = { 'tv:1': { season: 3, episode: 7 } };
  const series = {
    ...items[0],
    type: 'tv',
    runtime: '44 min',
    quality: '1080p',
    genres: ['Drama'],
  };
  f.carousel.render([series]);
  f.root.querySelector('.hero-play').click();
  expect(f.deps.catalog.watchEpisode).toHaveBeenCalledWith(series, { season: 3, episode: 7 });
  expect(f.deps.catalog.openDetail).not.toHaveBeenCalled();
  f.root.querySelector('.hero-info').click();
  expect(f.deps.catalog.openDetail).toHaveBeenCalledWith(series);
  expect(f.root.querySelector('.hero-meta').textContent).toContain('Drama');
});
