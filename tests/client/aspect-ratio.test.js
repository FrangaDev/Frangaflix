// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createAspectRatio } from '../../src/client/features/player/aspect-ratio.js';
import { browserFixture } from '../helpers/browser.js';

describe('aspect-ratio', () => {
  it('conserva los casos de regresión existentes', async () => {
    let preference = 'auto',
      disconnected = 0,
      callback;
    const context = {
      window: {
        FxPreferences: {
          get: () => preference,
          set: (key, value) => {
            assert.equal(key, 'aspectRatio');
            preference = value;
          },
        },
      },
      ResizeObserver: class {
        constructor(cb) {
          callback = cb;
        }
        observe() {}
        disconnect() {
          disconnected++;
        }
      },
    };
    context.window.ResizeObserver = context.ResizeObserver;
    const aspect = createAspectRatio({ preferences: context.window.FxPreferences }, context);
    const { create } = browserFixture();
    const parent = create('div'),
      video = create('video'),
      style = video.style;
    parent.append(video);
    Object.defineProperties(parent, {
      clientWidth: { value: 1600, writable: true },
      clientHeight: { value: 900, writable: true },
    });
    aspect.attach(video);
    assert.equal(style.width, '');
    aspect.set('4:3');
    assert.equal(style.width, '1200px');
    assert.equal(style.height, '900px');
    assert.equal(style.objectFit, 'fill');
    video.parentElement.clientWidth = 300;
    video.parentElement.clientHeight = 200;
    callback();
    assert.equal(style.width, '266.666667px');
    assert.equal(Math.round(parseFloat(style.height)), 200);
    aspect.set('21:9');
    assert.equal(style.width, '300px');
    assert.equal(Math.round(parseFloat(style.height)), 129);
    aspect.set('1:1');
    assert.equal(style.width, '200px');
    assert.equal(style.height, '200px');
    aspect.detach();
    assert.equal(disconnected, 1);
    aspect.attach(video);
    assert.equal(style.width, '200px', 'saved selection applies to a new source');
    aspect.set('bad');
    assert.equal(preference, 'auto');
    assert.equal(style.objectFit, '');
    assert.equal(style.transform, '');
    console.log(
      'Aspect ratio: original reset, forced formats, resize containment, source replacement and invalid preference passed',
    );
  });
});
