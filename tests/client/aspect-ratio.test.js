// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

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
    vm.runInNewContext(
      await readFile(new FileURL('../../web/aspect-ratio.js', import.meta.url), 'utf8'),
      context,
    );
    const aspect = context.window.FxAspectRatio;
    const style = {
      removeProperty(key) {
        delete this[key === 'object-fit' ? 'objectFit' : key];
      },
    };
    const video = { style, parentElement: { clientWidth: 1600, clientHeight: 900 } };
    aspect.attach(video);
    assert.equal(style.width, undefined);
    aspect.set('4:3');
    assert.equal(style.width, '1200px');
    assert.equal(style.height, '900px');
    assert.equal(style.objectFit, 'fill');
    video.parentElement.clientWidth = 300;
    video.parentElement.clientHeight = 200;
    callback();
    assert.equal(style.width, '266.66666666666663px');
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
    assert.equal(style.objectFit, undefined);
    assert.equal(style.transform, undefined);
    console.log(
      'Aspect ratio: original reset, forced formats, resize containment, source replacement and invalid preference passed',
    );
  });
});
