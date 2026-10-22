// @ts-check
import { afterEach, describe, expect, it } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createHeroCarousel } from '../../src/client/features/catalog/hero-carousel.js';
const windows = [];
afterEach(async () => Promise.all(windows.splice(0).map((window) => window.happyDOM.close())));
const items = [1, 2].map((id) => ({
  id: String(id),
  type: 'movie',
  title: 'Título ' + id,
  backdrop: `https://image.tmdb.org/t/p/w1280/${id}.jpg`,
}));
function fixture() {
  const { document, window, get } = browserFixture();
  windows.push(window);
  const carousel = createHeroCarousel(
    {
      dom: { $: get },
      store: { favorites: {} },
      media: { key: (item) => `${item.type}:${item.id}` },
      catalog: { openDetail() {}, toggleFavorite() {} },
      isHome: () => true,
    },
    { document, window },
  );
  carousel.render(items);
  return { carousel, document, root: get('hero'), actions: get('hero-actions') };
}
describe('foco del destacado al actualizar descubrimiento', () => {
  it.each(['Destacado anterior', 'Siguiente destacado', 'Pausar destacados'])(
    'conserva el foco en %s al sustituir el catálogo de respaldo',
    (label) => {
      const f = fixture();
      f.root.querySelector(`[aria-label="${label}"]`).focus();
      f.carousel.render(items.map((item) => ({ ...item, id: String(Number(item.id) + 10) })));
      expect(f.document.activeElement).toBe(f.root.querySelector(`[aria-label="${label}"]`));
    },
  );
  it('conserva el foco en el punto del mismo título aunque cambie de posición o nombre', () => {
    const f = fixture();
    f.root.querySelectorAll('.hero-dot')[1].focus();
    f.carousel.render([{ ...items[1], title: 'Título actualizado' }, items[0]]);
    expect(f.document.activeElement).toBe(f.root.querySelectorAll('.hero-dot')[0]);
  });
  it('traslada el foco a Ver ficha si la actualización deja un único destacado', () => {
    const f = fixture();
    f.root.querySelector('[aria-label="Siguiente destacado"]').focus();
    f.carousel.render([items[0]]);
    expect(f.root.querySelector('.hero-pagination').hidden).toBe(true);
    expect(f.document.activeElement).toBe(f.actions.firstElementChild);
  });
});
