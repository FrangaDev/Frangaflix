// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createControls } from '../../src/client/features/player/controls.js';
import { browserFixture } from '../helpers/browser.js';

function fixture(tv = true) {
  const { window, document, create, get } = browserFixture();
  document.body.classList.toggle('tv-mode', tv);
  get('player-settings-panel').hidden = true;
  const prefs = { speed: 1, volume: 0.6, muted: false };
  const controls = createControls(
    {
      preferences: {
        get: (name) => prefs[name],
        set: (name, value) => {
          prefs[name] = value;
        },
      },
    },
    { window, document, setTimeout: () => 1, clearTimeout() {} },
  );
  const video = create('video');
  Object.assign(video, { currentTime: 60, duration: 240, readyState: 4 });
  video.focus = vi.fn();
  const api = controls.mount(video, { title: 'Prueba', type: 'movie' });
  const surface = document.querySelector('.fx-surface');
  surface.getBoundingClientRect = () => ({ left: 0, width: 640, height: 360 });
  surface.setPointerCapture = vi.fn();
  function pointer(type, x, y, pointerType = 'touch') {
    const event = new window.PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType,
      clientX: x,
      clientY: y,
    });
    surface.dispatchEvent(event);
    return event;
  }
  return { document, video, api, surface, pointer, prefs };
}

describe('desplazamiento sobre el reproductor en TV', () => {
  it.each([100, 540])(
    'deja pasar el arrastre en el lado %s sin volumen, brillo ni captura',
    (x) => {
      const f = fixture();
      f.pointer('pointerdown', x, 200);
      const move = f.pointer('pointermove', x, 110);
      f.pointer('pointerup', x, 110);
      expect(move.defaultPrevented).toBe(false);
      expect(f.surface.setPointerCapture).not.toHaveBeenCalled();
      expect(f.video.volume).toBe(0.6);
      expect(f.video.style.filter).toBe('');
      expect(f.video.currentTime).toBe(60);
      expect(f.video.focus).not.toHaveBeenCalled();
      expect(f.video.paused).toBe(true);
    },
  );
  it.each([100, 540])('mantiene los gestos del modo normal en el lado %s', (x) => {
    const f = fixture(false);
    f.pointer('pointerdown', x, 200);
    const move = f.pointer('pointermove', x, 110);
    f.pointer('pointerup', x, 110);
    expect(move.defaultPrevented).toBe(true);
    expect(f.surface.setPointerCapture).toHaveBeenCalledTimes(1);
    if (x === 100) expect(f.video.style.filter).toBe('brightness(1.25)');
    else expect(f.video.volume).toBeCloseTo(0.85);
  });
  it('un arrastre de ratón virtual tampoco pausa, reproduce ni devuelve el foco al video', () => {
    const f = fixture();
    f.pointer('pointerdown', 540, 200, 'mouse');
    const move = f.pointer('pointermove', 540, 110, 'mouse');
    f.pointer('pointerup', 540, 110, 'mouse');
    expect(move.defaultPrevented).toBe(false);
    expect(f.video.paused).toBe(true);
    expect(f.video.focus).not.toHaveBeenCalled();
    expect(f.video.volume).toBe(0.6);
  });
  it('activar TV durante un gesto impide que siga ajustando el video', () => {
    const f = fixture(false);
    f.pointer('pointerdown', 100, 200);
    f.document.body.classList.add('tv-mode');
    expect(f.pointer('pointermove', 100, 110).defaultPrevented).toBe(false);
    f.pointer('pointerup', 100, 110);
    expect(f.video.style.filter).toBe('');
    expect(f.video.focus).not.toHaveBeenCalled();
  });
  it('al desactivar TV recupera los gestos sin volver a montar el reproductor', () => {
    const f = fixture();
    f.pointer('pointerdown', 540, 200);
    f.pointer('pointerup', 540, 200);
    f.document.body.classList.remove('tv-mode');
    f.pointer('pointerdown', 540, 200);
    expect(f.pointer('pointermove', 540, 110).defaultPrevented).toBe(true);
    expect(f.video.volume).toBeCloseTo(0.85);
  });
  it('los botones de reproducción y volumen siguen funcionando en TV', () => {
    const f = fixture();
    f.document.querySelector('.fx-main-play').click();
    expect(f.video.paused).toBe(false);
    const slider = f.document.querySelector('.fx-volume');
    slider.value = '80';
    slider.dispatchEvent(new f.document.defaultView.Event('input'));
    expect(f.video.volume).toBe(0.8);
    f.document.querySelector('.fx-back').click();
    expect(f.video.currentTime).toBe(50);
  });
  it('los toques sobre la superficie TV sólo muestran controles y no hacen saltos', () => {
    const f = fixture();
    for (let index = 0; index < 2; index++) {
      f.pointer('pointerdown', 100, 200);
      f.pointer('pointerup', 100, 200);
    }
    expect(f.video.currentTime).toBe(60);
    expect(f.video.paused).toBe(true);
    expect(f.video.focus).not.toHaveBeenCalled();
  });
});
