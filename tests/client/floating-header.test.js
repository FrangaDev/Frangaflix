// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createHeader } from '../../src/client/features/catalog/header.js';

const windows = [];
afterEach(async () => Promise.all(windows.splice(0).map((window) => window.happyDOM.close())));
function fixture({ reduced = true, motion = false, viewport = false } = {}) {
  const f = browserFixture();
  windows.push(f.window);
  const animations = [];
  f.window.matchMedia = () => ({ matches: reduced, addEventListener: vi.fn() });
  if (motion)
    f.window.Element.prototype.animate = function (keyframes, options) {
      let finish;
      const animation = {
        node: this,
        keyframes,
        options,
        finished: new Promise((resolve) => {
          finish = resolve;
        }),
        cancel: vi.fn(),
        finish: () => finish(),
      };
      animations.push(animation);
      return animation;
    };
  if (viewport) {
    f.window.visualViewport = Object.assign(new f.window.EventTarget(), {
      height: 800,
      offsetTop: 0,
    });
    f.window.innerHeight = 800;
    f.document.body.style.setProperty('--mobile-dock-active', '1');
  }
  const suggestions = { close: vi.fn(), reposition: vi.fn() };
  const header = createHeader({ suggestions }, f.window);
  return { ...f, header, suggestions, animations };
}
describe('header flotante', () => {
  it('abre la búsqueda con foco y cierra con Escape antes de activar acciones de la página', () => {
    const f = fixture(),
      next = vi.fn();
    f.document.addEventListener('keydown', next, true);
    expect(f.get('search-form').hidden).toBe(true);
    f.get('search-toggle').click();
    expect(f.get('search-form').hidden).toBe(false);
    expect(f.document.activeElement).toBe(f.get('query'));
    expect(f.get('search-toggle').getAttribute('aria-expanded')).toBe('true');
    f.get('query').dispatchEvent(
      new f.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(f.get('search-form').hidden).toBe(true);
    expect(f.document.activeElement).toBe(f.get('search-toggle'));
    expect(f.get('search-toggle').getAttribute('aria-expanded')).toBe('false');
    expect(f.suggestions.close).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });
  it('respeta clics en sugerencias y cierra al salir, navegar o abrir cuenta, sin borrar la consulta', () => {
    const f = fixture(),
      popup = f.document.createElement('div');
    popup.id = 'search-suggestions';
    f.document.body.append(popup);
    f.get('query').value = 'Hope';
    f.get('search-toggle').click();
    popup.dispatchEvent(new f.window.Event('pointerdown', { bubbles: true }));
    expect(f.get('search-form').hidden).toBe(false);
    f.window.dispatchEvent(new f.window.Event('frangaflix:account-opened'));
    expect(f.get('search-form').hidden).toBe(true);
    f.get('search-toggle').click();
    f.document.querySelector('[data-view="favorites"]').click();
    expect(f.get('search-form').hidden).toBe(true);
    expect(f.get('query').value).toBe('Hope');
    f.get('search-toggle').click();
    f.document.body.dispatchEvent(new f.window.Event('pointerdown', { bubbles: true }));
    expect(f.get('search-form').hidden).toBe(true);
  });
  it('conserva el envío existente y cierra con Atrás del control remoto sin cambiar de página', () => {
    const f = fixture(),
      submit = vi.fn((event) => event.preventDefault());
    f.get('search-form').onsubmit = submit;
    f.get('search-toggle').click();
    f.get('search-form').dispatchEvent(
      new f.window.Event('submit', { bubbles: true, cancelable: true }),
    );
    expect(submit).toHaveBeenCalledOnce();
    expect(f.get('search-form').hidden).toBe(true);
    f.get('search-toggle').click();
    const back = new f.window.KeyboardEvent('keydown', {
      keyCode: 461,
      bubbles: true,
      cancelable: true,
    });
    f.get('query').dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(f.get('search-form').hidden).toBe(true);
  });
  it('una finalización tardía del cierre no oculta una búsqueda reabierta', async () => {
    const f = fixture({ reduced: false, motion: true });
    f.get('search-toggle').click();
    expect(f.document.querySelector('header nav').hasAttribute('inert')).toBe(true);
    expect(f.animations[0].options.duration).toBe(580);
    f.header.close(true);
    const closing = f.animations.at(-1);
    expect(f.get('search-form').hasAttribute('inert')).toBe(true);
    expect(f.document.querySelector('header nav').hasAttribute('inert')).toBe(false);
    f.get('search-toggle').click();
    closing.finish();
    await Promise.resolve();
    expect(f.get('search-form').hidden).toBe(false);
    expect(f.get('search-form').hasAttribute('inert')).toBe(false);
    expect(f.get('search-toggle').getAttribute('aria-expanded')).toBe('true');
    f.header.close(true);
    f.animations.at(-1).finish();
    await Promise.resolve();
    expect(f.get('search-form').hidden).toBe(true);
    expect(f.document.activeElement).toBe(f.get('search-toggle'));
  });
  it('movimiento reducido cambia el estado y conserva el foco sin desplazamientos', () => {
    const f = fixture({ reduced: true, motion: true });
    f.get('search-toggle').click();
    expect(f.animations).toHaveLength(0);
    expect(f.document.activeElement).toBe(f.get('query'));
    f.header.close(true);
    expect(f.get('search-form').hidden).toBe(true);
    expect(f.document.activeElement).toBe(f.get('search-toggle'));
    expect(f.document.querySelector('header nav').hasAttribute('inert')).toBe(false);
  });
  it('mantiene el buscador sobre el teclado y limpia el desplazamiento al volver a escritorio', () => {
    const f = fixture({ viewport: true });
    f.get('search-toggle').click();
    const controls = f.document.querySelector('.header-controls'),
      viewport = f.window.visualViewport;
    viewport.height = 400;
    viewport.offsetTop = 20;
    viewport.dispatchEvent(new f.window.Event('resize'));
    expect(controls.style.getPropertyValue('--mobile-keyboard-offset')).toBe('380px');
    expect(f.document.activeElement).toBe(f.get('query'));
    expect(f.suggestions.reposition).toHaveBeenCalled();
    viewport.height = 800;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new f.window.Event('scroll'));
    expect(controls.style.getPropertyValue('--mobile-keyboard-offset')).toBe('0px');
    f.document.body.style.removeProperty('--mobile-dock-active');
    f.window.dispatchEvent(new f.window.Event('resize'));
    expect(controls.style.getPropertyValue('--mobile-keyboard-offset')).toBe('');
  });
});
