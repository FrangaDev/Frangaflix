// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createTVMode } from '../../src/client/features/tv-mode/index.js';

function fixture(search = '') {
  const { window, document } = browserFixture();
  window.location.search = search;
  document.body.innerHTML =
    '<header><div class="header-controls"><nav><button class="active">Inicio</button></nav></div></header><button id="outside">Catálogo</button>';
  const host = {
    window,
    document,
    navigator: { userAgent: 'Chrome' },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    requestAnimationFrame: (callback) => {
      host.pending = callback;
    },
    MutationObserver: class {
      observe() {}
    },
  };
  function node(tag, attributes = {}, rect = { x: 0, y: 0, width: 50, height: 50 }) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    element.getClientRects = () => [rect];
    element.getBoundingClientRect = () => rect;
    element.scrollIntoView = vi.fn();
    document.body.append(element);
    return element;
  }
  for (const element of document.querySelectorAll('*')) {
    element.getClientRects = () => [{ x: 0, y: 0, width: 50, height: 50 }];
    element.scrollIntoView = vi.fn();
  }
  const controls = {
    current: { video: { paused: true }, toggle: vi.fn(), seek: vi.fn(), show: vi.fn() },
  };
  const catalog = {
    selected: { id: '1' },
    setRoute: vi.fn(),
    detailURL: () => '/movie/1',
    applyRoute: vi.fn(),
  };
  const tv = createTVMode({ controls, catalog }, host);
  function key(key, keyCode = 0, repeat = false) {
    const event = new window.KeyboardEvent('keydown', {
      key,
      keyCode,
      repeat,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement.dispatchEvent(event);
    return event;
  }
  function flush() {
    host.pending?.();
  }
  return { window, document, tv, node, key, controls, catalog, flush };
}

describe('control remoto TV', () => {
  it('permite entrar por enlace sin detectar un dispositivo TV', () => {
    const f = fixture('?tv=1');
    expect(f.tv.enabled).toBe(true);
    expect(f.window.localStorage.getItem('frangaflix-tv-mode')).toBe('on');
    expect(f.document.getElementById('tv-mode-launcher').hidden).toBe(true);
    expect(f.document.getElementById('tv-remote-guide').hidden).toBe(false);
  });
  it('permite entrar por el botón y salir por cuenta', () => {
    const f = fixture();
    f.document.getElementById('tv-mode-launcher').click();
    expect(f.tv.enabled).toBe(true);
    f.document.getElementById('tv-mode-toggle').click();
    expect(f.tv.enabled).toBe(false);
    expect(f.document.getElementById('tv-remote-guide').hidden).toBe(true);
  });
  it('las flechas y OK de Android seleccionan sin clics repetidos', () => {
    const f = fixture('?tv=1');
    const first = f.node('button', {}, { x: 0, y: 100, width: 50, height: 50 });
    const second = f.node('button', {}, { x: 70, y: 100, width: 50, height: 50 });
    const click = vi.fn();
    second.onclick = click;
    first.focus();
    f.key('Unidentified', 22);
    expect(f.document.activeElement).toBe(second);
    f.key('Unidentified', 23);
    f.key('Unidentified', 23, true);
    expect(click).toHaveBeenCalledTimes(1);
  });
  it('no sale del diálogo ni enfoca controles ocultos', () => {
    const f = fixture('?tv=1');
    const dialog = f.node('dialog', { open: '' });
    const first = f.node('button', {}, { x: 0, y: 0, width: 50, height: 50 });
    const hidden = f.node('button', { hidden: '' }, { x: 60, y: 0, width: 50, height: 50 });
    const next = f.node('button', {}, { x: 120, y: 0, width: 50, height: 50 });
    dialog.append(first, hidden, next);
    first.focus();
    f.key('ArrowRight');
    expect(f.document.activeElement).toBe(next);
    f.key('ArrowRight');
    expect(f.document.activeElement).toBe(next);
  });
  it('recupera el foco del catálogo al cerrar un diálogo', () => {
    const f = fixture('?tv=1');
    const outside = f.document.getElementById('outside');
    outside.focus();
    f.flush();
    const dialog = f.node('dialog', { open: '' });
    const inside = f.node('button');
    dialog.append(inside);
    f.flush();
    inside.focus();
    f.key('BrowserBack');
    f.flush();
    expect(dialog.open).toBe(false);
    expect(f.document.activeElement).toBe(outside);
  });
  it('Atrás cierra servidores antes de abandonar la reproducción', () => {
    const f = fixture('?tv=1');
    f.document.body.classList.add('route-watch');
    const popup = f.node('div', { id: 'server-popup' });
    const close = f.node('button', { 'aria-label': 'Cerrar servidores' });
    close.onclick = () => {
      popup.hidden = true;
    };
    popup.append(close);
    close.focus();
    expect(f.key('BrowserBack').defaultPrevented).toBe(true);
    expect(popup.hidden).toBe(true);
    expect(f.catalog.setRoute).not.toHaveBeenCalled();
    f.key('BrowserBack');
    expect(f.catalog.setRoute).toHaveBeenCalledWith('/movie/1');
  });
  it('permite ajustar un rango y salir con abajo', () => {
    const f = fixture('?tv=1');
    const range = f.node(
      'input',
      { type: 'range', min: '0', max: '100', value: '50', step: '10' },
      { x: 0, y: 100, width: 150, height: 30 },
    );
    const next = f.node('button', {}, { x: 0, y: 180, width: 50, height: 50 });
    const changed = vi.fn();
    range.addEventListener('input', changed);
    range.focus();
    f.key('ArrowRight');
    expect(range.value).toBe('60');
    expect(changed).toHaveBeenCalledTimes(1);
    f.key('ArrowDown');
    expect(f.document.activeElement).toBe(next);
  });
  it('mantiene edición de texto y selección nativa', () => {
    const f = fixture('?tv=1');
    const input = f.node('input', { type: 'text' });
    input.focus();
    expect(f.key('ArrowLeft').defaultPrevented).toBe(false);
    const select = f.node('select');
    select.focus();
    expect(f.key('ArrowDown').defaultPrevented).toBe(false);
  });
  it('en pantalla completa no enfoca acciones de la ficha que quedan detrás', () => {
    const f = fixture('?tv=1');
    const detail = f.node('dialog', { id: 'detail', open: '' });
    const full = f.node('div');
    const first = f.node('button', {}, { x: 0, y: 100, width: 50, height: 50 });
    const behind = f.node('button', {}, { x: 70, y: 100, width: 50, height: 50 });
    const next = f.node('button', {}, { x: 150, y: 100, width: 50, height: 50 });
    detail.append(full, behind);
    full.append(first, next);
    Object.defineProperty(f.document, 'fullscreenElement', { value: full, configurable: true });
    first.focus();
    f.key('ArrowRight');
    expect(f.document.activeElement).toBe(next);
  });
  it('procesa botones multimedia sin duplicar play por repetición', () => {
    const f = fixture('?tv=1');
    f.key('MediaPlayPause');
    f.key('MediaPlayPause', 0, true);
    f.key('MediaFastForward');
    expect(f.controls.current.toggle).toHaveBeenCalledTimes(1);
    expect(f.controls.current.seek).toHaveBeenCalledWith(10);
  });
});
