// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createTVMode } from '../../src/client/features/tv-mode/index.js';
import { browserFixture } from '../helpers/browser.js';

describe('tv-mode', () => {
  it('conserva los casos de regresión existentes', async () => {
    function environment(userAgent, stored) {
      const { window, document } = browserFixture();
      const values = new Map(stored ? [['frangaflix-tv-mode', stored]] : []);
      const context = {
        window,
        document,
        navigator: { userAgent },
        localStorage: {
          getItem: (k) => values.get(k),
          setItem: (k, v) => values.set(k, v),
          removeItem: (k) => values.delete(k),
        },
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
        MutationObserver: class {
          observe() {}
        },
        requestAnimationFrame() {},
      };
      const tv = createTVMode({}, context);
      const button = document.getElementById('tv-mode-toggle');
      return {
        tv,
        values,
        classes: { has: (name) => document.body.classList.contains(name) },
        button,
      };
    }
    for (const agent of [
      'Mozilla Android TV',
      'Mozilla SmartTV Tizen',
      'Mozilla Web0S',
      'Mozilla Android MiBOX3',
      'Mozilla AFTMM',
      'Mozilla SHIELD Android',
    ])
      assert.equal(environment(agent).tv.enabled, true, agent);
    for (const agent of [
      'Mozilla Chrome Linux x86_64',
      'Mozilla Android 14 Pixel 8',
      'Mozilla iPhone',
    ])
      assert.equal(environment(agent).tv.enabled, false, agent);
    assert.equal(
      environment('Android TV', 'off').tv.enabled,
      false,
      'manual desktop preference overrides TV detection',
    );
    const manual = environment('Chrome');
    manual.button.onclick();
    assert.equal(manual.tv.enabled, true);
    assert.equal(manual.values.get('frangaflix-tv-mode'), 'on');
    manual.tv.setMode('off');
    assert.equal(manual.classes.has('tv-mode'), false);
    manual.tv.setMode('auto');
    assert.equal(manual.values.has('frangaflix-tv-mode'), false);
    const { nearest } = manual.tv,
      rect = { x: 100, y: 100, width: 100, height: 100 },
      items = [
        { node: 'right', rect: { x: 220, y: 100, width: 100, height: 100 } },
        { node: 'diagonal', rect: { x: 210, y: 260, width: 100, height: 100 } },
        { node: 'down', rect: { x: 100, y: 240, width: 100, height: 100 } },
        { node: 'left', rect: { x: 0, y: 100, width: 60, height: 100 } },
      ];
    assert.equal(nearest(rect, items, 'ArrowRight'), 'right');
    assert.equal(nearest(rect, items, 'ArrowDown'), 'down');
    assert.equal(nearest(rect, items, 'ArrowLeft'), 'left');
    assert.equal(nearest(rect, items, 'ArrowUp'), null);
    console.log(
      'Passed TV mode: device detection, no phone/PC false positives, remembered manual override and directional focus geometry.',
    );
  });
});
