import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { mountRailDrag } from '../../src/client/features/catalog/rail-drag.js';
it('distingue el clic del arrastre y conserva los gestos táctiles', () => {
  const { document, window } = browserFixture();
  document.body.dataset.motion = 'off';
  mountRailDrag(document);
  const row = document.createElement('div');
  row.className = 'discovery-track';
  Object.defineProperties(row, { scrollWidth: { value: 950 }, clientWidth: { value: 300 } });
  row.setPointerCapture = vi.fn();
  const button = document.createElement('button');
  row.append(button);
  document.body.append(row);
  button.onclick = vi.fn();
  function gesture(dx, pointerType = 'mouse') {
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click'])
      button.dispatchEvent(
        new window.PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          detail: 1,
          pointerId: 1,
          isPrimary: true,
          pointerType,
          button: 0,
          buttons: 1,
          clientX: type === 'pointerdown' ? 200 : 200 - dx,
        }),
      );
  }
  gesture(100);
  expect(row.scrollLeft).toBe(100);
  expect(button.onclick).not.toHaveBeenCalled();
  gesture(2);
  expect(button.onclick).toHaveBeenCalledTimes(1);
  gesture(80, 'touch');
  expect(row.scrollLeft).toBe(100);
});
