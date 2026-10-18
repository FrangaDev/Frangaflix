// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

describe('controls', () => {
  it('conserva los casos de regresión existentes', async () => {
    class Element {
      constructor(tag = 'div') {
        this.tagName = tag;
        this.children = [];
        this.listeners = {};
        this.attributes = {};
        this.style = {};
        this.hidden = false;
        this.value = '';
        this.textContent = '';
        this.classes = new Set();
        this.classList = {
          add: (...cs) => cs.forEach((c) => this.classes.add(c)),
          remove: (...cs) => cs.forEach((c) => this.classes.delete(c)),
          contains: (c) => this.classes.has(c),
          toggle: (c, value) => {
            const on = value ?? !this.classes.has(c);
            on ? this.classes.add(c) : this.classes.delete(c);
            return on;
          },
        };
      }
      set className(v) {
        this.classes = new Set(v.split(' '));
      }
      get className() {
        return [...this.classes].join(' ');
      }
      set innerHTML(html) {
        this.children = [];
        for (const match of html.matchAll(
          /<(button|div|span|strong|input|output)[^>]*class="([^"]+)"[^>]*>/g,
        )) {
          const node = new Element(match[1]);
          node.className = match[2];
          node.hidden = match[0].includes(' hidden');
          this.children.push(node);
        }
      }
      querySelector(s) {
        return this.children.find((n) => n.classList.contains(s.slice(1)));
      }
      querySelectorAll(s) {
        return this.children.filter((n) => n.classList.contains(s.slice(1)));
      }
      append(child) {
        this.children.push(child);
      }
      replaceChildren() {
        this.children = [];
      }
      get options() {
        return this.children;
      }
      contains(el) {
        return this.children.includes(el);
      }
      addEventListener(n, fn, options = {}) {
        (this.listeners[n] ??= []).push({ fn, options });
      }
      emit(n, e = {}) {
        for (const h of this.listeners[n] || []) if (!h.options.signal?.aborted) h.fn(e);
      }
      setAttribute(n, v) {
        this.attributes[n] = v;
      }
      getAttribute(n) {
        return this.attributes[n] ?? null;
      }
      remove() {
        this.removed = true;
      }
      click() {
        this.onclick?.();
        this.emit('click');
      }
      focus() {}
      scrollIntoView() {}
      getBoundingClientRect() {
        return { left: 0, width: 640, height: 360 };
      }
      setPointerCapture() {}
    }
    const nodes = new Map();
    const el = (id) => {
      if (!nodes.has(id)) nodes.set(id, new Element());
      return nodes.get(id);
    };
    const document = new Element();
    document.getElementById = el;
    document.createElement = (t) => new Element(t);
    document.activeElement = null;
    document.pictureInPictureEnabled = true;
    const prefs = { speed: 1.5, volume: 0.6, muted: false },
      timers = new Map();
    let timerId = 0,
      captionVertical = 84;
    const context = {
      window: {},
      document,
      CaptionSettings: { getVertical: () => captionVertical },
      FxPreferences: { get: (k) => prefs[k], set: (k, v) => (prefs[k] = v) },
      AbortController,
      Event,
      Date,
      Number,
      Math,
      Array,
      setTimeout(fn) {
        timers.set(++timerId, fn);
        return timerId;
      },
      clearTimeout(i) {
        timers.delete(i);
      },
    };
    context.window = context;
    el('player-settings-panel').hidden = true;
    const option = new Element('option');
    option.value = '';
    option.textContent = 'Automático';
    el('provider-select').append(option);
    vm.createContext(context);
    vm.runInContext(
      await readFile(new FileURL('../../web/player-controls.js', import.meta.url), 'utf8'),
      context,
    );
    const video = new Element('video');
    Object.assign(video, {
      paused: true,
      ended: false,
      currentTime: 60,
      duration: 240,
      volume: 1,
      muted: false,
      buffered: { length: 1, start: () => 0, end: () => 120 },
      textTracks: [{ mode: 'showing', cues: [{}] }],
      readyState: 4,
    });
    video.play = async () => {
      video.paused = false;
      video.emit('play');
      video.emit('playing');
    };
    video.pause = () => {
      video.paused = true;
      video.emit('pause');
    };
    video.requestPictureInPicture = async () => {
      document.pictureInPictureElement = video;
    };
    const api = context.FxControls.mount(
        video,
        { title: 'Prueba', type: 'tv' },
        { season: 1, episode: 2 },
        895,
      ),
      root = el('player').children[0],
      q = (s) => root.querySelector(s);
    assert.equal(video.controls, false);
    assert.equal(video.playbackRate, 1.5);
    assert.equal(video.volume, 0.6);
    assert.equal(q('.fx-title').textContent, 'Prueba · T1 E2');
    assert.equal(q('.fx-seek').value, 250);
    assert.equal(q('.fx-resume').hidden, false);
    assert.equal(q('.fx-resume-time').textContent, '14:55');
    q('.fx-restart').click();
    assert.equal(video.currentTime, 0);
    assert.equal(q('.fx-resume').hidden, true);
    video.currentTime = 60;
    api.update();
    q('.fx-seek').value = '500';
    q('.fx-seek').emit('input');
    q('.fx-seek').emit('change');
    assert.equal(video.currentTime, 120);
    q('.fx-back').click();
    assert.equal(video.currentTime, 110);
    q('.fx-time').click();
    assert.equal(q('.fx-time').textContent, '1:50 / -2:10');
    q('.fx-mute').click();
    assert.equal(video.muted, true);
    assert.equal(prefs.muted, true);
    q('.fx-volume').value = '80';
    q('.fx-volume').emit('input');
    assert.equal(video.volume, 0.8);
    assert.equal(prefs.volume, 0.8);
    el('playback-speed').value = '2';
    el('playback-speed').onchange();
    assert.equal(video.playbackRate, 2);
    api.openSettings();
    assert.equal(el('player-settings-panel').hidden, false);
    el('player-panel-close').click();
    assert.equal(el('player-settings-panel').hidden, true);
    q('.fx-menu').click();
    assert.equal(el('player-settings-panel').hidden, false);
    assert.equal(q('.fx-menu').getAttribute('aria-expanded'), 'true');
    q('.fx-menu').click();
    assert.equal(el('player-settings-panel').hidden, true, 'gear toggles settings closed');
    api.openSettings();
    let escaped = false;
    el('player-settings-panel').emit('keydown', {
      key: 'Escape',
      preventDefault() {
        escaped = true;
      },
      stopPropagation() {},
    });
    assert.equal(escaped, true);
    assert.equal(el('player-settings-panel').hidden, true, 'Escape closes settings');
    await video.play();
    const hide = [...timers.values()].at(-1);
    hide();
    assert.equal(el('player-shell').classList.contains('fx-idle'), true);
    video.pause();
    assert.equal(el('player-shell').classList.contains('fx-idle'), false);
    const surface = q('.fx-surface');
    surface.emit('pointerdown', { pointerType: 'touch', clientX: 100, clientY: 200, pointerId: 1 });
    surface.emit('pointermove', { clientX: 100, clientY: 110, preventDefault() {} });
    assert.equal(video.style.filter, 'brightness(1.25)');
    surface.emit('pointerup', { pointerType: 'touch', clientX: 100, clientY: 110 });
    await api.pip();
    assert.equal(document.pictureInPictureElement, video);
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 84);
    assert.equal(video.textTracks[0].cues[0].size, 88);
    assert.equal(video.textTracks[0].cues[0].position, 50);
    captionVertical = 66;
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 66);
    captionVertical = 16;
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 16);
    captionVertical = 44;
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 44);
    await video.play();
    [...timers.values()].at(-1)();
    assert.equal(el('player-shell').classList.contains('fx-idle'), true);
    for (const event of [
      { key: 'AudioVolumeUp' },
      { key: 'AudioVolumeDown' },
      { key: 'AudioVolumeMute' },
      { key: 'VolumeUp' },
      { key: 'Unidentified', keyCode: 174 },
    ]) {
      el('player').emit('keydown', event);
      assert.equal(
        el('player-shell').classList.contains('fx-idle'),
        true,
        'system volume keys keep the HUD hidden',
      );
    }
    video.emit('volumechange');
    assert.equal(
      el('player-shell').classList.contains('fx-idle'),
      true,
      'volume updates do not reveal the HUD',
    );
    el('player').emit('keydown', { key: 'AudioVolumeUp' });
    assert.equal(
      el('player-shell').classList.contains('fx-keyboard-focus'),
      false,
      'volume keys do not select HUD buttons',
    );
    api.focusRemote();
    assert.equal(
      el('player-shell').classList.contains('fx-keyboard-focus'),
      true,
      'remote navigation retains a visible focus indicator',
    );
    document.emit('pointerdown');
    assert.equal(
      el('player-shell').classList.contains('fx-keyboard-focus'),
      false,
      'pointer use clears keyboard highlight',
    );
    el('player').emit('keydown', { key: 'Tab' });
    assert.equal(el('player-shell').classList.contains('fx-keyboard-focus'), true);
    el('player').emit('pointermove', { pointerType: 'mouse' });
    assert.equal(el('player-shell').classList.contains('fx-keyboard-focus'), false);
    context.FxControls.unmount();
    assert.equal(root.removed, true);
    assert.equal(context.FxControls.current, null);
    assert.equal(video.style.filter, '');
    assert.equal(context.FxControls.clock(3661), '1:01:01');
    assert.equal(context.FxControls.clock(Infinity), '0:00');
    console.log(
      'Passed: custom timeline, remaining time, volume/mute, speed, settings, auto-hide, brightness gesture, PiP, caption layout and cleanup.',
    );
  });
});
