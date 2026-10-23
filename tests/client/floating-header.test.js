// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createHeader } from '../../src/client/features/catalog/header.js';

const windows = [];
afterEach(async () => Promise.all(windows.splice(0).map((window) => window.happyDOM.close())));
function fixture() {
  const f = browserFixture();
  windows.push(f.window);
  const suggestions = { close: vi.fn() };
  const header = createHeader({ suggestions }, f.window);
  return { ...f, header, suggestions };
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
});
