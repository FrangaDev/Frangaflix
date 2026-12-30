// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createControls } from '../../src/client/features/player/controls.js';
import { browserFixture } from '../helpers/browser.js';

describe('controls', () => {
  it('conserva los casos de regresión existentes', async () => {
    const { document, get: el, create } = browserFixture();
    document.pictureInPictureEnabled = true;
    const prefs = { speed: 1.5, volume: 0.6, muted: false },
      timers = new Map();
    let timerId = 0,
      captionVertical = 84;
    const context = {
      window: {},
      document,
      fetch: async (url) => {
        if (url.startsWith('/chapters/')) return Response.json({});
        assert.equal(url, '/api/frame/chapters?imdb=tt0773262&season=1&episode=2');
        return Response.json({
          intro: { start: 50, end: 75 },
          recap: { start: 0, end: 20 },
          credits: { start: 220, end: 239 },
        });
      },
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
    const option = create('option');
    option.value = '';
    option.textContent = 'Automático';
    el('provider-select').append(option);
    context.FxControls = createControls(
      {
        get captions() {
          return context.CaptionSettings;
        },
        get cast() {
          return context.FxCast;
        },
        get preferences() {
          return context.FxPreferences;
        },
        get settings() {
          return context.FxSettingsMenu;
        },
      },
      context,
    );
    const video = create('video');
    Object.assign(video, {
      paused: true,
      ended: false,
      currentTime: 60,
      duration: 240,
      volume: 1,
      muted: false,
      buffered: { length: 1, start: () => 0, end: () => 120 },
      textTracks: [{ mode: 'showing', cues: [{ text: 'Primera línea\nSegunda línea' }] }],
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
        { title: 'Prueba', type: 'tv', imdb: 'tt0773262' },
        { season: 1, episode: 2 },
        895,
      ),
      root = el('player').children[0],
      q = (s) => root.querySelector(s);
    assert.equal(video.controls, false);
    assert.equal(q('.fx-reserve').textContent, 'Búfer 60 s');
    assert.equal(video.playbackRate, 1.5);
    assert.equal(video.volume, 0.6);
    assert.equal(q('.fx-title').textContent, 'Prueba · T1 E2');
    assert.equal(q('.fx-seek').value, '250');
    assert.equal(q('.fx-resume').hidden, false);
    assert.equal(q('.fx-resume-time').textContent, '14:55');
    assert.equal(q('.fx-skip').hidden, true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const [at, end, label] of [
      [60, 75, 'intro'],
      [3, 20, 'resumen'],
      [222, 239, 'créditos'],
    ]) {
      video.currentTime = at;
      api.update();
      const skip = q('.fx-skip');
      assert.equal(skip.hidden, false);
      assert.equal(skip.textContent, 'Saltar ' + label);
      assert.equal(video.currentTime, at);
      skip.click();
      assert.equal(video.currentTime, end);
      api.update();
      assert.equal(skip.hidden, true);
    }
    video.currentTime = 60;
    const destinations = [];
    api.setPendingSeek(130, (at) => destinations.push(at));
    video.currentTime = 0;
    video.duration = NaN;
    video.emit('durationchange');
    assert.equal(q('.fx-time').textContent, '2:10 / 4:00');
    q('.fx-forward').click();
    assert.deepEqual(destinations, [140]);
    assert.equal(q('.fx-time').textContent, '2:20 / 4:00');
    video.currentTime = 140;
    video.duration = 240;
    api.setPendingSeek(null);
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
    assert.equal(q('.fx-volume').style.getPropertyValue('--volume-fill'), '80%');
    assert.equal(prefs.volume, 0.8);
    el('playback-speed').value = '2';
    el('playback-speed').onchange();
    assert.equal(video.playbackRate, 2);
    const shell = el('player-shell');
    Object.defineProperties(shell, { clientHeight: { value: 600 }, clientWidth: { value: 960 } });
    shell.getBoundingClientRect = () => ({ left: 20, top: 40 });
    q('.fx-bottom').getBoundingClientRect = () => ({ top: 530, right: 962, height: 92 });
    api.openSettings();
    const panelStyle = el('player-settings-panel').style;
    assert.equal(panelStyle.getPropertyValue('--toolbar-top'), '110px');
    assert.equal(panelStyle.getPropertyValue('--toolbar-right'), '18px');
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
    video.currentTime = 60;
    api.update();
    const jumpButton = q('.fx-skip');
    assert.equal(jumpButton.hidden, false);
    const rest = [...timers.values()].at(-1);
    rest();
    api.update();
    assert.equal(jumpButton.classList.contains('skip-resting'), true);
    video.currentTime = 3;
    api.update();
    assert.equal(jumpButton.classList.contains('skip-resting'), false);
    [...timers.values()].at(-1)();
    el('player').emit('pointermove', { pointerType: 'mouse' });
    assert.equal(el('player-shell').classList.contains('fx-idle'), false);
    assert.equal(q('.fx-skip-countdown').hidden, true);
    assert.equal(jumpButton.textContent, 'Saltar resumen');
    video.currentTime = 60;
    api.update();
    assert.equal(q('.fx-skip-countdown').hidden, false);
    const expire = [...timers.values()].at(-1);
    el('player').emit('pointermove', { pointerType: 'mouse' });
    expire();
    api.update();
    assert.equal(q('.fx-skip-countdown').hidden, true);
    assert.equal(jumpButton.hidden, false);
    video.currentTime = 100;
    api.update();
    assert.equal(jumpButton.hidden, true);
    video.pause();
    assert.equal(el('player-shell').classList.contains('fx-idle'), false);
    const surface = q('.fx-surface');
    surface.getBoundingClientRect = () => ({ left: 0, width: 640, height: 360 });
    surface.setPointerCapture = () => {};
    surface.emit('pointerdown', { pointerType: 'touch', clientX: 100, clientY: 200, pointerId: 1 });
    surface.emit('pointermove', { clientX: 100, clientY: 110, preventDefault() {} });
    assert.equal(video.style.filter, 'brightness(1.25)');
    surface.emit('pointerup', { pointerType: 'touch', clientX: 100, clientY: 110 });
    await api.pip();
    assert.equal(document.pictureInPictureElement, video);
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 84);
    assert.equal(video.textTracks[0].cues[0].lineAlign, 'end');
    assert.equal(video.textTracks[0].cues[0].size, 88);
    assert.equal(video.textTracks[0].cues[0].position, 50);
    captionVertical = 66;
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 66);
    assert.equal(video.textTracks[0].cues[0].lineAlign, 'center');
    captionVertical = 16;
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 16);
    assert.equal(video.textTracks[0].cues[0].lineAlign, 'start');
    captionVertical = 44;
    api.update();
    assert.equal(video.textTracks[0].cues[0].line, 44);
    const cue = video.textTracks[0].cues[0];
    video.getBoundingClientRect = () => ({ top: 100, width: 640, height: 360, bottom: 460 });
    const toolbar = q('.fx-bottom');
    toolbar.getBoundingClientRect = () => ({ top: 360, height: 80 });
    q('.fx-center').getBoundingClientRect = () => ({ top: 280, bottom: 330 });
    video.textTracks[0].activeCues = [cue];
    captionVertical = 84;
    api.show();
    assert.ok(
      Math.abs(cue.line - 56.52) < 0.01,
      'visible controls leave room for both caption lines above the toolbar',
    );
    assert.equal(cue.lineAlign, 'start');
    assert.equal(root.classList.contains('fx-caption-over-center'), true);
    captionVertical = 20;
    api.update();
    assert.equal(cue.line, 20, 'a caption already above the toolbar stays in place');
    assert.equal(cue.lineAlign, 'start');
    assert.equal(root.classList.contains('fx-caption-over-center'), false);
    captionVertical = 84;
    await video.play();
    [...timers.values()].at(-1)();
    assert.equal(el('player-shell').classList.contains('fx-idle'), true);
    assert.equal(cue.line, 84, 'the configured position returns when controls hide');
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
    assert.equal(root.isConnected, false);
    assert.equal(context.FxControls.current, null);
    assert.equal(video.style.filter, '');
    assert.equal(context.FxControls.clock(3661), '1:01:01');
    assert.equal(context.FxControls.clock(Infinity), '0:00');
    console.log(
      'Passed: custom timeline, remaining time, volume/mute, speed, settings, auto-hide, brightness gesture, PiP, caption layout and cleanup.',
    );
  });
});
