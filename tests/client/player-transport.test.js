import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it, vi } from 'vitest';
import assert from 'node:assert/strict';
import { createControls, createPlayer } from '../../src/client/features/player/index.js';
import { createSources } from '../../src/client/features/player/sources.js';
import { createTiming, createSubtitleMatch } from '../../src/client/features/subtitles/index.js';
import { createPlaybackState } from '../../src/client/core/playback-state.js';
import { mountNuve } from '../../src/client/features/player/nuve-playback.js';
import { browserFixture } from '../helpers/browser.js';

vi.mock('../../src/client/features/player/nuve-playback.js', () => ({ mountNuve: vi.fn() }));

// Casos PERF-H03/H04/S03/S04/N03/E02 de docs/test-specs/fuentes-rendimiento.md.
const ORIGIN = 'https://frangaflix.test';
const framed = (target) =>
  ORIGIN +
  '/api/frame/media?path=' +
  encodeURIComponent('/api/proxy?url=' + encodeURIComponent(target));
const layered = (name) => ({
  url: framed('https://cdn.test/' + name + '.m3u8'),
  type: 'hls',
  transports: [
    { kind: 'direct', url: 'https://cdn.test/' + name + '.m3u8' },
    { kind: 'signed', url: ORIGIN + '/api/frame/direct?t=x&u=' + name },
    { kind: 'frame', url: framed('https://cdn.test/' + name + '.m3u8') },
  ],
});

function harness(playlist, resolver, extraDependencies = {}) {
  const { document, get } = browserFixture();
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  get('provider-select').value = '';
  get('subtitle-offset').value = 0;
  const preferences = { quality: 'auto', autoSubtitles: false, autoNext: false, provider: '' };
  const instances = [],
    messages = [];
  class Hls {
    static isSupported() {
      return true;
    }
    static Events = {
      ERROR: 'error',
      FRAG_LOADED: 'fragLoaded',
      MANIFEST_PARSED: 'manifest',
      AUDIO_TRACKS_UPDATED: 'audio',
      LEVEL_SWITCHED: 'level',
      LEVEL_LOADED: 'levelLoaded',
    };
    static ErrorTypes = { MEDIA_ERROR: 'media', NETWORK_ERROR: 'network' };
    constructor(config) {
      this.config = config;
      this.listeners = {};
      this.levels = [];
      this.audioTracks = [];
      instances.push(this);
    }
    on(name, listener) {
      this.listeners[name] = listener;
    }
    emit(name, data) {
      this.listeners[name]?.(name, data);
    }
    loadSource(url) {
      this.url = url;
    }
    attachMedia(video) {
      this.video = video;
    }
    destroy() {}
    startLoad() {}
    recoverMediaError() {}
  }
  const timers = new Map();
  let timerId = 0,
    now = 1000000;
  const host = {
    window: {},
    document,
    localStorage: { getItem: () => null, setItem() {} },
    location: new URL(ORIGIN + '/'),
    AbortController,
    AbortSignal,
    TextDecoder,
    URL,
    URLSearchParams,
    Date: class extends Date {
      static now() {
        return now;
      }
    },
    setTimeout: (fn, ms) => {
      timers.set(++timerId, { fn, ms, at: now + ms });
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
    setInterval: () => 0,
    clearInterval() {},
    fetch: async () => Response.json({ providers: [] }),
    Hls,
  };
  host.window = host;
  const timing = createTiming();
  const subtitleMatch = createSubtitleMatch(host);
  const player = createPlayer(
    {
      captions: { getOffset: () => 0, describeOffset() {}, rememberOffset() {}, getRate: () => 1 },
      preferences: { get: (name) => preferences[name], set: (n, v) => (preferences[n] = v) },
      sources: {
        kind: () => 'hls',
        quality: createSources({}).quality,
        languageRank: createSources({}).languageRank,
        resolve:
          resolver ||
          (async () => ({
            provider: 'miner',
            attemptedProviders: ['miner'],
            sources: playlist.map((source) => ({ ...source })),
            subtitles: [],
          })),
      },
      servers: { message: (text) => messages.push(text) },
      timing,
      subtitleMatch,
      ...extraDependencies,
    },
    host,
  );
  const video = () => get('player').querySelector('video');
  return {
    player,
    host,
    instances,
    video,
    messages,
    preferences,
    get,
    pendingDelays: () => [...timers.values()].map((timer) => timer.ms),
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const next = [...timers]
          .filter(([, timer]) => timer.at <= until)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = until;
    },
    expire(ms) {
      const entry = [...timers].find(([, timer]) => timer.ms === ms);
      assert.ok(entry, 'existe el plazo de carga');
      timers.delete(entry[0]);
      entry[1].fn();
    },
  };
}
const play = (player) =>
  player.play({ id: '1', type: 'movie', title: 'Prueba' }, { season: 1, episode: 1 }, 0, () => {});

describe('capas de transporte en el reproductor', () => {
  it.each(['nuve', 'aiostreams'])(
    'controla el motor portable de %s y mantiene el destino del salto',
    async (provider) => {
      const url = ORIGIN + '/api/frame/direct?n=fixture';
      const state = {
        phase: 'ready',
        position: 5,
        duration: 100,
        paused: false,
        width: 1920,
        height: 1080,
        audio: 1,
        tracks: [
          { id: 1, type: 'audio', lang: 'eng' },
          { id: 2, type: 'audio', lang: 'spa', title: 'Español latino' },
          { id: 1, type: 'sub', lang: 'spa' },
        ],
      };
      const bridge = {
        geometry: vi.fn(async () => {}),
        open: vi.fn(async () => 'fixture'),
        status: vi.fn(async () => ({ ...state })),
        command: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
        copyDiagnostic: vi.fn(async () => true),
      };
      let chrome;
      const controls = {
        mount: (...args) => chrome.mount(...args),
        unmount: () => chrome?.unmount(),
        get current() {
          return chrome?.current;
        },
      };
      const fixture = harness(
        [],
        async () => ({
          provider,
          sources: [{ url, provider, type: 'mkv', transports: [{ kind: 'signed', url }] }],
          subtitles: [],
        }),
        { controls },
      );
      const { host, player, get } = fixture;
      const window = host.document.defaultView;
      host.Event = window.Event;
      host.addEventListener = window.addEventListener.bind(window);
      host.frangaflixDesktop = bridge;
      chrome = createControls({ preferences: { get: () => undefined, set() {} } }, host);
      await play(player);
      await vi.waitFor(() => assert.equal(get('audio-select').options.length, 2));
      const root = get('player');
      assert.ok(root.querySelector('.portable-video'));
      assert.equal(root.querySelector('.fx-time').textContent, '0:05 / 1:40');
      root.querySelector('.fx-forward').click();
      assert.equal(root.querySelector('.fx-time').textContent, '0:15 / 1:40');
      assert.deepEqual(bridge.command.mock.lastCall, ['fixture', 'seek', 15]);

      get('audio-select').value = '2';
      get('audio-select').emit('change');
      assert.deepEqual(bridge.command.mock.lastCall, ['fixture', 'audio', 2]);
      get('subtitle-select').value = 'nuve:1';
      get('subtitle-select').emit('change');
      assert.deepEqual(bridge.command.mock.lastCall, ['fixture', 'subtitle', 1]);

      state.seeking = true;
      fixture.advance(250);
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(root.querySelector('.fx-time').textContent, '0:15 / 1:40');
      state.seeking = false;
      state.position = 15;
      fixture.advance(250);
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(root.querySelector('.fx-time').textContent, '0:15 / 1:40');
      if (provider === 'aiostreams') {
        const button = get('portable-torbox');
        const address = get('portable-torbox-address');
        assert.equal(button.hidden, false);
        button.click();
        address.value = 'https://fixture.tb-cdn.cx/video';
        get('portable-torbox-form').dispatchEvent(new window.Event('submit', { cancelable: true }));
        await vi.waitFor(() => assert.equal(bridge.open.mock.calls.length, 2));
        assert.equal(bridge.open.mock.lastCall[0].cdnAddress, 'https://fixture.tb-cdn.cx/video');
        assert.equal(bridge.open.mock.lastCall[0].start, 0);
        assert.equal(address.value, '');
        get('portable-diagnostic').click();
        const report = bridge.copyDiagnostic.mock.lastCall[0];
        assert.deepEqual(
          JSON.parse(report).pruebas.map(({ conexion }) => conexion),
          ['pages', 'torbox_directo'],
        );
        assert.doesNotMatch(report, /tb-cdn|fixture/);
        button.click();
        await vi.waitFor(() => assert.equal(bridge.open.mock.calls.length, 3));
        assert.equal(bridge.open.mock.lastCall[0].cdnAddress, null);
      }
      player.stop();
      assert.deepEqual(bridge.close.mock.lastCall, ['fixture']);
    },
  );

  it.each(['nuve', 'lat_add', 'aiostreams'])('elige audio y subtítulos de %s', async (provider) => {
    const url = ORIGIN + '/api/frame/direct?n=fixture';
    const source = { url, provider, type: 'mkv', transports: [{ kind: 'signed', url }] };
    let callbacks;
    const subtitle = vi.fn();
    const audio = vi.fn();
    vi.mocked(mountNuve).mockImplementation((_video, _address, _start, events) => {
      callbacks = events;
      return { audio, subtitle, dispose() {} };
    });
    const search = vi.fn();
    const { player, preferences, video, get, host } = harness(
      [],
      async () => ({ provider, sources: [source], subtitles: [] }),
      { openSubtitles: { search } },
    );
    host.VTTCue = class {
      constructor(start, end, text) {
        Object.assign(this, { startTime: start, endTime: end, text });
      }
    };
    if (provider === 'aiostreams') {
      host.fetch = async () =>
        Response.json({ format: 'mkv', signedUrl: '/api/frame/direct?n=cdn' });
    }
    preferences.autoSubtitles = true;
    preferences.subtitle = 'es-419';
    await play(player);
    await vi.dynamicImportSettled();
    if (provider === 'aiostreams') {
      assert.equal(vi.mocked(mountNuve).mock.lastCall[1], ORIGIN + '/api/frame/direct?n=cdn');
    }
    callbacks.audioTracks(
      [
        { number: 1, language: 'es-419', label: 'Español latino' },
        { number: 2, language: 'en', label: 'Inglés' },
      ],
      { number: 2 },
    );
    const audioSelect = get('audio-select');
    assert.equal(audioSelect.disabled, false);
    assert.deepEqual(
      [...audioSelect.options].map((option) => option.textContent),
      ['Español latino', 'Inglés'],
    );
    assert.equal(audioSelect.value, '2');
    audioSelect.value = '1';
    audioSelect.onchange();
    assert.equal(audio.mock.lastCall[0], 1);
    video().readyState = 1;
    video().emit('loadedmetadata');
    assert.equal(search.mock.calls.length, 0);

    const tracks = [
      { number: 1, lang: 'es-419', label: 'Forzados', supported: true, forced: true },
      { number: 2, lang: 'es-419', label: 'Español latino', supported: false },
      { number: 3, lang: 'spa', label: 'Español', supported: true },
      { number: 4, lang: 'eng', label: 'Inglés', supported: true },
    ];
    callbacks.subtitleTracks(tracks);
    assert.equal(get('subtitle-select').value, 'nuve:3');
    assert.equal(subtitle.mock.lastCall[0], 3);
    assert.equal(search.mock.calls.length, 0);
    callbacks.replaceCues([{ start: 1, end: 3, text: 'Texto integrado' }]);
    assert.equal(video().track.mode, 'showing');
    assert.equal(video().track.cues[0].text, 'Texto integrado');

    get('subtitle-select').value = 'nuve:4';
    get('subtitle-select').onchange();
    assert.equal(subtitle.mock.lastCall[0], 4);
    get('subtitle-select').value = '';
    get('subtitle-select').onchange();
    assert.equal(subtitle.mock.lastCall[0], null);
    callbacks.subtitleTracks(tracks);
    assert.equal(get('subtitle-select').value, '');
    assert.equal(video().track.mode, 'disabled');
    player.stop();
  });

  it('restaura audio y subtítulo integrado renumerado sin elegir el forzado', async () => {
    const provider = 'latinobrid',
      url = ORIGIN + '/api/frame/direct?n=fixture';
    const source = { url, provider, type: 'mkv', transports: [{ kind: 'signed', url }] };
    const { player, get, host, preferences } = harness(
      [],
      async () => ({ provider, sources: [source] }),
      { resume: createPlaybackState() },
    );
    await new Promise(setImmediate);
    host.fetch = async () => Response.json({ format: 'mkv', upstreamStatus: 206 });
    const subtitle = vi.fn();
    let callbacks;
    vi.mocked(mountNuve).mockImplementation((_video, _url, _at, events) => {
      callbacks = events;
      return { subtitle, audio: vi.fn(), dispose() {} };
    });
    const onSettings = vi.fn();
    const start = async (resume) => {
      await player.play({ id: '1', type: 'movie' }, null, 0, () => {}, { resume, onSettings });
      await vi.dynamicImportSettled();
    };
    await start(null);
    callbacks.audioTracks(
      [
        { number: 1, language: 'en', label: 'Inglés' },
        { number: 2, language: 'es-419', label: 'Latino' },
      ],
      { number: 1 },
    );
    get('audio-select').value = '2';
    get('audio-select').onchange();
    assert.equal(onSettings.mock.lastCall[0].audio, 'es-419');
    callbacks.subtitleTracks([{ number: 1, lang: 'eng', label: 'English', supported: true }]);
    get('subtitle-select').value = 'nuve:1';
    get('subtitle-select').onchange();
    const saved = onSettings.mock.lastCall[0];
    assert.equal(saved.subtitle.source, 'embedded');
    preferences.audio = 'en';
    await start(saved);
    assert.equal(callbacks.language(), 'es-419');
    callbacks.subtitleTracks([
      { number: 1, lang: 'en', label: 'English', supported: true, forced: true },
      { number: 8, lang: 'en', label: 'Inglés', supported: true },
    ]);
    assert.equal(subtitle.mock.lastCall[0], 8);
    get('subtitle-select').value = '';
    get('subtitle-select').onchange();
    const off = onSettings.mock.lastCall[0];
    assert.equal(off.subtitle.enabled, false);
    await start(off);
    callbacks.subtitleTracks([{ number: 4, lang: 'en', label: 'English', supported: true }]);
    assert.equal(get('subtitle-select').value, '');
    player.stop();
  });

  it('conserva Nuve+ al vencer un salto y reintenta en el minuto buscado', async () => {
    const url = ORIGIN + '/api/frame/direct?n=fixture';
    const nuve = { url, provider: 'nuve', type: 'mkv', transports: [{ kind: 'signed', url }] };
    const royal = { ...layered('royal'), provider: 'royal_champion' };
    const resolve = vi.fn(async (_media, _episode, provider) =>
      provider === 'nuve'
        ? { provider, sources: [nuve, royal], subtitles: [] }
        : { provider: 'royal_champion', sources: [royal], subtitles: [] },
    );
    let callbacks;
    const dispose = vi.fn();
    vi.mocked(mountNuve).mockImplementation((_video, _address, initial, events) => {
      callbacks = events;
      events.preparing(initial, false);
      return { dispose };
    });
    const fixture = harness([], resolve, { resume: createPlaybackState() });
    const { player, get, video, instances, pendingDelays } = fixture;
    await new Promise(setImmediate);
    const provider = get('provider-select');
    const option = provider.ownerDocument.createElement('option');
    option.value = 'nuve';
    provider.append(option);
    await player.play({ id: '1', type: 'movie' }, null, 20, () => {}, {
      resume: { provider: 'nuve' },
    });
    await vi.dynamicImportSettled();
    assert.equal(player.sourceChoices().provider, 'nuve');
    callbacks.ready(true);
    video().emit('playing');
    callbacks.preparing(309.2, true);
    callbacks.diagnostic('nuve_video_compatible');
    video().paused = false;
    video().readyState = 2;
    video().emit('waiting');
    video().emit('timeupdate');
    assert.deepEqual(pendingDelays(), [90000]);
    fixture.advance(45000);
    assert.equal(dispose.mock.calls.length, 0);
    assert.equal(resolve.mock.calls.length, 1);
    fixture.advance(45000);
    assert.equal(dispose.mock.calls.length, 1);
    assert.equal(instances.length, 0, 'no intenta reproducir Royal');
    assert.match(get('diagnostic-message').textContent, /Nuve\+ sigue seleccionado/);

    get('diagnostic-retry').click();
    await new Promise(setImmediate);
    await vi.dynamicImportSettled();
    assert.equal(resolve.mock.calls.at(-1)[2], 'nuve');
    assert.equal(vi.mocked(mountNuve).mock.lastCall[2], 309.2);
    callbacks.failed('lectura');
    get('diagnostic-alternative').click();
    await new Promise(setImmediate);
    assert.equal(resolve.mock.calls.at(-1)[2], '');
    assert.ok(resolve.mock.calls.at(-1)[5].has('nuve'));
    assert.equal(player.sourceChoices().provider, 'royal_champion');
    assert.equal(instances[0].config.startPosition, 309.2);
    player.stop();
  });

  it.each([true, false])(
    'recupera LAT-ADD en el destino del salto (guardado: %s)',
    async (saved) => {
      const latSource = (ticket) => {
        const url = `${ORIGIN}/api/frame/direct?n=${ticket}`;
        return {
          url,
          provider: 'lat_add',
          type: 'mkv',
          transports: [
            { kind: 'direct', url: `https://media.test/${ticket}.mkv` },
            { kind: 'signed', url },
          ],
        };
      };
      const royal = { ...layered('royal'), provider: 'royal_champion' };
      const resolve = vi
        .fn()
        .mockResolvedValueOnce({
          provider: 'lat_add',
          sources: [latSource('first'), latSource('second'), royal],
        })
        .mockResolvedValueOnce({ provider: 'lat_add', sources: [latSource('renewed')] })
        .mockResolvedValueOnce({ provider: 'lat_add', sources: [latSource('manual-retry')] })
        .mockResolvedValueOnce({ provider: 'royal_champion', sources: [royal] });
      vi.mocked(mountNuve).mockImplementation((_video, _url, time, events) => {
        events.preparing(time, false);
        return {
          dispose() {},
          rangeStats: () => ({
            binario: { ultimoFallo: 'http_503' },
            bloques: { solicitudes: 0 },
          }),
        };
      });
      const { player, get, video, instances } = harness([], resolve, {
        resume: createPlaybackState(),
      });
      await new Promise(setImmediate);
      const select = get('provider-select');
      const option = select.ownerDocument.createElement('option');
      option.value = 'lat_add';
      select.append(option);
      await player.play({ id: '1396', type: 'movie' }, null, 20, () => {}, {
        ...(saved ? { resume: { provider: 'lat_add' } } : {}),
      });
      await vi.dynamicImportSettled();
      const mounted = () => vi.mocked(mountNuve).mock.lastCall;
      assert.match(mounted()[1], /n=first$/);
      mounted()[3].ready(true);
      video().emit('playing');

      mounted()[3].preparing(622.9, true);
      video().currentTime = 0;
      mounted()[3].failed('lectura');
      await vi.dynamicImportSettled();
      assert.match(mounted()[1], /n=second$/);
      assert.equal(mounted()[2], 622.9);
      assert.equal(resolve.mock.calls.length, 1);

      mounted()[3].failed('lectura');
      await new Promise(setImmediate);
      await vi.dynamicImportSettled();
      assert.equal(resolve.mock.calls.at(-1)[2], 'lat_add');
      assert.match(mounted()[1], /n=renewed$/);
      assert.equal(mounted()[2], 622.9);

      mounted()[3].failed('lectura');
      assert.equal(resolve.mock.calls.length, 2);
      assert.equal(instances.length, 0);
      assert.match(get('diagnostic-message').textContent, /LAT-ADD sigue seleccionado/);
      assert.match(get('diagnostic-message').textContent, /Última respuesta de lectura: HTTP 503/);
      assert.doesNotMatch(video().src, /media\.test/);
      get('diagnostic-retry').click();
      await new Promise(setImmediate);
      await vi.dynamicImportSettled();
      assert.equal(resolve.mock.calls.at(-1)[2], 'lat_add');
      assert.match(mounted()[1], /n=manual-retry$/);
      assert.equal(mounted()[2], 622.9);

      get('diagnostic-alternative').click();
      await new Promise(setImmediate);
      assert.equal(resolve.mock.calls.at(-1)[2], '');
      assert.ok(resolve.mock.calls.at(-1)[5].has('lat_add'));
      assert.equal(instances[0].config.startPosition, 622.9);
      player.stop();
    },
  );

  it('muestra el 429 de la consulta inicial de LAT-ADD y permite retomar en el mismo minuto', async () => {
    const url = `${ORIGIN}/api/frame/direct?n=renewed`;
    const resolve = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(Error('Respuesta privada'), {
          code: 'ADDON_RATE_LIMITED',
          status: 502,
          upstreamStatus: 429,
        }),
      )
      .mockResolvedValueOnce({
        provider: 'lat_add',
        sources: [{ url, provider: 'lat_add', type: 'mkv', transports: [{ kind: 'signed', url }] }],
      });
    const { player, get, instances } = harness([], resolve, { resume: createPlaybackState() });
    vi.mocked(mountNuve).mockReturnValue({ dispose() {} });
    await new Promise(setImmediate);
    const select = get('provider-select');
    const option = select.ownerDocument.createElement('option');
    option.value = 'lat_add';
    select.append(option);

    await player.play({ id: '1405', type: 'tv' }, { season: 2, episode: 12 }, 2940, () => {}, {
      resume: { provider: 'lat_add' },
    });
    assert.match(get('diagnostic-message').textContent, /consultas de fuentes.*HTTP 429/);
    assert.doesNotMatch(get('diagnostic-message').textContent, /Respuesta privada/);
    assert.equal(resolve.mock.calls.length, 1);
    assert.equal(instances.length, 0);

    option.remove();
    get('diagnostic-retry').click();
    await new Promise(setImmediate);
    await vi.dynamicImportSettled();
    assert.equal(resolve.mock.calls.at(-1)[2], 'lat_add');
    assert.equal(vi.mocked(mountNuve).mock.lastCall[2], 2940);
    player.stop();
  });

  it('mantiene LAT-ADD en el minuto guardado cuando el origen sigue limitando la lectura', async () => {
    const source = (ticket) => {
      const url = `${ORIGIN}/api/frame/direct?n=${ticket}`;
      return { url, provider: 'lat_add', type: 'mkv', transports: [{ kind: 'signed', url }] };
    };
    const resolve = vi.fn().mockResolvedValue({
      provider: 'lat_add',
      sources: [source('first'), source('second')],
    });
    const { player, get, video, instances, advance, host } = harness([], resolve, {
      resume: createPlaybackState(),
    });
    const until = host.Date.now() + 60000;
    vi.mocked(mountNuve).mockImplementation((_video, _url, time, events) => {
      events.preparing(time, false);
      return {
        dispose() {},
        rangeStats: () => ({ limiteSolicitudes: { hasta: until, agotado: true } }),
      };
    });
    await new Promise(setImmediate);
    const select = get('provider-select');
    const option = select.ownerDocument.createElement('option');
    option.value = 'lat_add';
    select.append(option);
    await player.play({ id: '1405', type: 'tv' }, { season: 2, episode: 12 }, 2920, () => {}, {
      resume: { provider: 'lat_add' },
    });
    await vi.dynamicImportSettled();
    const mounted = () => vi.mocked(mountNuve).mock.lastCall;
    mounted()[3].ready(true);
    video().currentTime = 2940;
    video().emit('playing');
    mounted()[3].failed('lectura');

    assert.match(get('diagnostic-message').textContent, /HTTP 429.*LAT-ADD sigue seleccionado/);
    assert.match(mounted()[1], /n=first$/);
    assert.equal(resolve.mock.calls.length, 1);
    assert.equal(instances.length, 0);
    get('diagnostic-retry').click();
    assert.match(get('diagnostic-message').textContent, /Reintentá en 60 s/);
    assert.equal(resolve.mock.calls.length, 1);

    advance(60000);
    get('diagnostic-retry').click();
    await new Promise(setImmediate);
    await vi.dynamicImportSettled();
    assert.equal(resolve.mock.calls.at(-1)[2], 'lat_add');
    assert.equal(mounted()[2], 2940);
    player.stop();
  });

  async function interruptedTorBox(provider, http = 503) {
    const source = (ticket) => {
      const url = `${ORIGIN}/api/frame/direct?n=${ticket}`;
      return {
        url,
        sourceId: ticket,
        provider,
        type: 'mkv',
        transports: [{ kind: 'signed', url }],
      };
    };
    const royal = { ...layered('royal'), provider: 'royal_champion' };
    const resolve = vi.fn().mockResolvedValue({
      provider,
      sources: [source('first'), royal, source('second')],
    });
    const { player, get, video, instances, advance, host } = harness([], resolve, {
      resume: createPlaybackState(),
    });

    vi.mocked(mountNuve).mockImplementation((_video, _url, time, events) => {
      events.preparing(time, false);
      return {
        subtitle: vi.fn(),
        dispose() {},
        rangeStats: () =>
          http !== 503
            ? { binario: { ultimoFallo: 'http_' + http } }
            : { esperaServicio: { hasta: host.Date.now() + 4000, agotado: true } },
      };
    });
    await new Promise(setImmediate);
    host.fetch = async () => Response.json({ format: 'mkv', upstreamStatus: 206 });
    const select = get('provider-select');
    const option = select.ownerDocument.createElement('option');
    option.value = provider;
    select.append(option);
    await player.play({ id: '1', type: 'movie' }, null, 20, () => {}, {
      resume: { provider },
    });
    await vi.dynamicImportSettled();
    const mounted = () => vi.mocked(mountNuve).mock.lastCall;
    mounted()[3].ready(true);
    video().emit('playing');
    mounted()[3].preparing(533.5, true);
    video().currentTime = 0;
    return { player, get, instances, advance, mounted, resolve, source };
  }

  it('cancela la espera al cerrar el reproductor', async () => {
    const { player, advance, mounted, resolve } = await interruptedTorBox('latinobrid');
    mounted()[3].failed('lectura');
    const before = vi.mocked(mountNuve).mock.calls.length;
    player.stop();
    advance(60000);
    await vi.dynamicImportSettled();
    assert.equal(vi.mocked(mountNuve).mock.calls.length, before);
    assert.equal(resolve.mock.calls.length, 1);
  });

  it.each([401, 403, 410])(
    'renueva el enlace tras HTTP %i y conserva el archivo aunque cambie el orden',
    async (http) => {
      const { player, mounted, resolve, source } = await interruptedTorBox('latinobrid', http);
      resolve.mockResolvedValueOnce({
        provider: 'latinobrid',
        sources: [source('second'), { ...source('new'), sourceId: 'first' }],
      });
      mounted()[3].failed('lectura');
      await vi.dynamicImportSettled();
      await vi.waitFor(() => assert.match(mounted()[1], /n=new$/));
      assert.equal(mounted()[2], 533.5);
      assert.equal(resolve.mock.calls[1][2], 'latinobrid');
      mounted()[3].failed('lectura');
      await vi.dynamicImportSettled();
      await vi.waitFor(() => assert.match(mounted()[1], /n=second$/));
      assert.equal(resolve.mock.calls.length, 2);
      player.stop();
    },
  );

  it.each(['aiostreams', 'latinobrid'])(
    'recupera %s en el mismo minuto tras dos 503',
    async (provider) => {
      const { player, get, instances, advance, mounted, resolve } =
        await interruptedTorBox(provider);
      const track = { label: 'Latino', lang: 'es', supported: true, number: 2 };
      mounted()[3].subtitleTracks([track]);
      get('subtitle-select').value = 'nuve:2';
      get('subtitle-select').onchange();
      mounted()[3].failed('lectura');

      const before = vi.mocked(mountNuve).mock.calls.length;
      advance(3999);
      assert.equal(vi.mocked(mountNuve).mock.calls.length, before);
      advance(1);
      await vi.dynamicImportSettled();
      await vi.waitFor(() => assert.equal(vi.mocked(mountNuve).mock.calls.length, before + 1));
      assert.match(mounted()[1], /n=first$/);
      assert.equal(mounted()[2], 533.5);
      mounted()[3].failed('lectura');
      advance(7999);
      assert.equal(vi.mocked(mountNuve).mock.calls.length, before + 1);
      advance(1);
      await vi.dynamicImportSettled();
      await vi.waitFor(() => assert.match(mounted()[1], /n=second$/));
      assert.equal(mounted()[2], 533.5);
      mounted()[3].subtitleTracks([{ ...track, number: 7 }]);
      assert.equal(get('subtitle-select').value, 'nuve:7');
      assert.equal(player.sourceChoices().provider, provider);
      assert.equal(resolve.mock.calls.length, 1);
      assert.equal(instances.length, 0);
      mounted()[3].failed('lectura');
      advance(60000);
      assert.equal(vi.mocked(mountNuve).mock.calls.length, before + 2);
      assert.match(get('diagnostic-message').textContent, /sigue seleccionado/);
      player.stop();
    },
  );

  it('Royal Champion combina calidades de otros manifiestos y conserva el segundo al elegir', async () => {
    const alpha = { ...layered('alpha'), server: 'Royal Champion I · Alpha' };
    const alternate = { ...layered('server2'), server: 'Royal Champion I · Server 2' };
    const { player, host, instances, get, video, preferences } = harness([], async () => ({
      provider: 'royal_champion',
      sources: [alpha, alternate],
      subtitles: [],
    }));
    const calls = [];
    host.fetch = async (url) => {
      calls.push(url);
      return new Response(
        '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=600000,RESOLUTION=854x480\nlow.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=1280x720,BANDWIDTH=900000\nmedium.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=3840x1600,BANDWIDTH=16000000\nuhd.m3u8',
      );
    };
    await play(player);
    const first = instances[0];
    first.levels = [{ width: 2586, height: 1080 }];
    first.emit('manifest');
    await new Promise(setImmediate);
    const quality = get('quality-select');
    assert.equal(instances.length, 1, 'la consulta de calidades no cambia la fuente activa');
    assert.equal(quality.disabled, false);
    assert.deepEqual(
      [...quality.options].map((o) => o.textContent),
      [
        'Automática · según conexión',
        '480p · 854×480',
        '720p · 1280×720',
        '1080p · 2586×1080',
        '4K · 3840×1600',
      ],
    );
    assert.ok(String(calls.at(-1)).startsWith(ORIGIN + '/api/frame/direct?'));
    video().currentTime = 73;
    quality.value = 'royal:1:3840x1600';
    quality.onchange();
    const next = instances.at(-1);
    assert.notEqual(next, first);
    assert.equal(next.config.startPosition, 73);
    assert.equal(preferences.quality, '3840x1600');
    next.levels = [
      { width: 854, height: 480 },
      { width: 3840, height: 1600 },
    ];
    next.emit('manifest');
    await new Promise(setImmediate);
    assert.equal(next.nextLevel, 1);
    assert.equal(quality.value, '1');
    player.stop();
  });

  it('Movy permite fijar una variante o bajar de calidad sólo en automático', async () => {
    const variants = [
      {
        ...layered('miami-uhd'),
        provider: 'movy',
        server: 'Movy · Miami',
        language: 'en',
        quality: '2160p',
      },
      {
        ...layered('miami-hd'),
        provider: 'movy',
        server: 'Movy · Miami',
        language: 'en',
        quality: '1080p',
      },
    ];
    const fixture = harness(variants, async () => ({
      provider: 'movy',
      sources: variants,
      subtitles: [],
    }));
    const { player, instances, preferences, get, video } = fixture;
    await play(player);
    instances.at(-1).levels = [{ width: 3840, height: 1600 }];
    instances.at(-1).emit('manifest');
    assert.equal(get('quality-select').disabled, false);
    assert.deepEqual(
      [...get('quality-select').options].map((item) => item.textContent),
      ['Automática · según conexión', 'Fija · 2160p', 'Fija · 1080p'],
    );
    get('quality-select').value = 'source:1';
    get('quality-select').onchange();
    assert.equal(preferences.quality, 'movy:1080');
    assert.equal(get('source-select').value, '1');
    instances.at(-1).levels = [{ width: 2592, height: 1080 }];
    instances.at(-1).emit('manifest');
    video().emit('playing');
    video().emit('waiting');
    assert.ok(fixture.pendingDelays().includes(10000));
    assert.equal(get('source-select').value, '1', 'la calidad fija no se adapta');

    get('quality-select').value = 'source:0';
    get('quality-select').onchange();
    instances.at(-1).levels = [{ width: 3840, height: 1600 }];
    instances.at(-1).emit('manifest');
    get('quality-select').value = '-1';
    get('quality-select').onchange();
    assert.equal(preferences.quality, 'auto');
    video().paused = false;
    video().emit('playing');
    video().currentTime = 42;
    video().emit('waiting');
    fixture.expire(4000);
    assert.equal(get('source-select').value, '1', 'auto baja de resolución ante un atasco');
    assert.equal(instances.at(-1).config.startPosition, 42);
    assert.equal(preferences.quality, 'auto');
  });

  it('Movy reduce calidad antes del corte si dos segmentos tardan casi lo que duran', async () => {
    const variants = [
      {
        ...layered('miami-uhd'),
        provider: 'movy',
        server: 'Movy · Miami',
        language: 'en',
        quality: '2160p',
      },
      {
        ...layered('miami-hd'),
        provider: 'movy',
        server: 'Movy · Miami',
        language: 'en',
        quality: '1080p',
      },
    ];
    const { player, instances, video, get } = harness(variants, async () => ({
      provider: 'movy',
      sources: variants,
      subtitles: [],
    }));
    await play(player);
    const instance = instances.at(-1);
    instance.levels = [{ width: 3840, height: 1600 }];
    instance.emit('manifest');
    video().paused = false;
    video().currentTime = 91;
    video().emit('playing');
    instance.emit('fragLoaded', {
      stats: { loading: { start: 0, end: 900 } },
      frag: { duration: 6 },
    });
    assert.equal(get('source-select').value, '0');
    instance.emit('fragLoaded', {
      stats: { loading: { start: 0, end: 5000 } },
      frag: { duration: 6 },
    });
    assert.equal(get('source-select').value, '0');
    instance.emit('fragLoaded', {
      stats: { loading: { start: 0, end: 5000 } },
      frag: { duration: 6 },
    });
    assert.equal(get('source-select').value, '1');
    assert.equal(instances.at(-1).config.startPosition, 91);
  });

  it('Movy recupera la calidad fija guardada al volver a abrir un título', async () => {
    const variants = [
      {
        ...layered('miami-uhd'),
        provider: 'movy',
        server: 'Movy · Miami',
        language: '',
        quality: '2160p',
      },
      {
        ...layered('miami-hd'),
        provider: 'movy',
        server: 'Movy · Miami',
        language: '',
        quality: '1080p',
      },
    ];
    const { player, instances, preferences, get } = harness(variants, async () => ({
      provider: 'movy',
      sources: variants,
      subtitles: [],
    }));
    preferences.quality = 'movy:1080';
    await play(player);
    assert.equal(get('source-select').value, '1');
    instances.at(-1).levels = [{ width: 2592, height: 1080 }];
    instances.at(-1).emit('manifest');
    assert.equal(get('quality-select').value, 'source:1');
    player.stop();
    await play(player);
    assert.equal(get('source-select').value, '1');
  });
  it('ARR-H03/S01 carga HLS en el minuto guardado incluso al cambiar de capa', async () => {
    const { player, instances } = harness([layered('uhd')]);
    await player.play(
      { id: '1', type: 'movie', title: 'Prueba' },
      { season: 1, episode: 1 },
      1797,
      () => {},
    );
    assert.equal(instances.at(-1).config.startPosition, 1797);
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    assert.equal(instances.at(-1).config.startPosition, 1797);
    assert.equal(instances.at(-1).url, ORIGIN + '/api/frame/direct?t=x&u=uhd');
  });

  it('ARR-B01 configura el arranque HLS desde cero', async () => {
    const { player, instances } = harness([layered('uhd')]);
    await play(player);
    assert.equal(instances.at(-1).config.startPosition, 0);
  });

  it('ARR-H04/N02 distingue la conexión activa del fallo de red sin filtrar datos', async () => {
    const { player, instances, get } = harness([layered('uhd')]);
    await play(player);
    instances.at(-1).emit('error', {
      fatal: true,
      type: 'network',
      details: 'fragLoadError',
      response: { code: 0 },
      error: Error('https://private.test/?token=secreto'),
    });
    assert.match(get('stream-info').textContent, /Conexión actual: Frangaflix/);
    assert.match(get('stream-info').textContent, /directa:.*segmento.*sin respuesta HTTP/);
    assert.doesNotMatch(get('stream-info').textContent, /private|token|secreto/);
  });

  it('PERF-H04 monta primero la URL directa', async () => {
    const { player, instances } = harness([layered('a')]);
    await play(player);
    assert.equal(instances.at(-1).url, 'https://cdn.test/a.m3u8');
    assert.equal(
      instances.at(-1).config.manifestLoadPolicy.default.timeoutRetry.maxNumRetry,
      0,
      'la capa directa no espera reintentos largos',
    );
  });

  it('PERF-S03 si la directa falla, prueba la firmada de la misma fuente en el mismo minuto', async () => {
    const { player, instances, video, messages } = harness([layered('a'), layered('b')]);
    await play(player);
    Object.defineProperty(video(), 'currentTime', {
      configurable: true,
      writable: true,
      value: 1800,
    });
    instances.at(-1).emit('error', { fatal: true, type: 'network' });
    assert.equal(instances.at(-1).url, ORIGIN + '/api/frame/direct?t=x&u=a');
    assert.ok(messages.some((text) => /conexión Frangaflix de la misma fuente/.test(text)));
    const next = video();
    Object.defineProperty(next, 'duration', { configurable: true, value: 7200 });
    Object.defineProperty(next, 'currentTime', { configurable: true, writable: true, value: 0 });
    next.dispatchEvent(new next.ownerDocument.defaultView.Event('loadedmetadata'));
    assert.equal(next.currentTime, 1800, 'conserva el minuto al cambiar de capa');
  });

  it('PERF-S04 agotadas las capas de una fuente, pasa a la siguiente fuente', async () => {
    const { player, instances } = harness([layered('a'), layered('b')]);
    await play(player);
    instances.at(-1).emit('error', { fatal: true, type: 'network' });
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    assert.equal(instances.at(-1).url, framed('https://cdn.test/a.m3u8'));
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    assert.equal(instances.at(-1).url, 'https://cdn.test/b.m3u8');
  });

  it('conserva el motivo de fallo al pasar de 2160p a otra fuente sin exponer enlaces', async () => {
    const first = { ...layered('private-token'), server: 'Miner · Miami', quality: '2160p' };
    const { player, instances, get, video } = harness([first, layered('b')]);
    await play(player);
    for (let i = 0; i < 3; i++) {
      instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    }
    assert.equal(instances.at(-1).url, 'https://cdn.test/b.m3u8');
    const current = video();
    current.dispatchEvent(new current.ownerDocument.defaultView.Event('timeupdate'));
    const detail = get('stream-info').textContent;
    assert.match(detail, /Miner · Miami.*2160p/);
    assert.match(detail, /FrameXTV.*HTTP 403/);
    assert.doesNotMatch(detail, /private-token|https:|[?&]t=/);
    await play(player);
    assert.doesNotMatch(get('stream-info').textContent, /HTTP 403/);
  });

  it('conserva el plazo agotado de 2160p después del cambio automático', async () => {
    const first = { ...layered('uhd'), server: 'Miner · Miami', quality: '2160p' };
    const { player, instances, get, expire } = harness([first, layered('hd')]);
    await play(player);
    expire(8000);
    expire(15000);
    expire(15000);
    assert.equal(instances.at(-1).url, 'https://cdn.test/hd.m3u8');
    assert.match(get('stream-info').textContent, /2160p.*FrameXTV.*a tiempo/);
  });

  it('REC-S02 ignora fuentes tardías del proveedor anterior tras recuperar por otro', async () => {
    let finish;
    let calls = 0;
    const oldAdditional = new Promise((resolve) => {
      finish = resolve;
    });
    const { player, instances, get } = harness([], async () => {
      calls++;
      return calls === 1
        ? { provider: 'miner', sources: [layered('old')], additional: oldAdditional }
        : { provider: 'valkyrie', sources: [layered('new')] };
    });
    await play(player);
    for (let i = 0; i < 3; i++)
      instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(instances.at(-1).url, 'https://cdn.test/new.m3u8');
    finish([layered('stale')]);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(get('source-select').options.length, 1);
    assert.equal(player.getDownloadState().sources[0].url, layered('new').url);
  });

  it('REC-B01 renueva el plazo sólo con datos y conserva el límite total de 45 s', async () => {
    const { player, instances, advance } = harness([layered('slow-uhd'), layered('next')]);
    await play(player);
    advance(8000); // La capa directa falla rápido; comienza la firmada.
    const signed = instances.at(-1);
    const listeners = {};
    signed.config.xhrSetup({
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
    });
    for (let i = 0; i < 4; i++) {
      advance(10000);
      listeners.progress({ loaded: (i + 1) * 1000 });
      assert.equal(instances.at(-1), signed);
    }
    advance(4999);
    assert.equal(instances.at(-1), signed);
    advance(1);
    assert.notEqual(instances.at(-1), signed);
    assert.equal(instances.at(-1).url, framed('https://cdn.test/slow-uhd.m3u8'));
  });

  it('REC-B02 sin bytes y REC-S03 los eventos de cargas viejas no renuevan la actual', async () => {
    const { player, instances, advance } = harness([layered('slow'), layered('next')]);
    await play(player);
    advance(8000);
    const signed = instances.at(-1),
      listeners = {};
    signed.config.xhrSetup({
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
    });
    advance(14000);
    listeners.progress({ loaded: 0 });
    advance(1000);
    const frame = instances.at(-1);
    assert.notEqual(frame, signed);
    advance(14000);
    listeners.progress({ loaded: 1000 });
    advance(1000);
    assert.equal(instances.at(-1).url, 'https://cdn.test/next.m3u8');
  });

  it('REC-H02 reutiliza la conexión que reprodujo para otras fuentes del mismo host', async () => {
    const { player, instances, get, video } = harness([layered('a'), layered('b')]);
    await play(player);
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    const v = video();
    v.dispatchEvent(new v.ownerDocument.defaultView.Event('playing'));
    get('source-select').value = '1';
    get('source-select').onchange();
    assert.equal(instances.at(-1).url, framed('https://cdn.test/b.m3u8'));
    await play(player);
    assert.equal(instances.at(-1).url, 'https://cdn.test/a.m3u8');
  });

  it('REC-N01 una conexión que funcionó no se aplica a otro host', async () => {
    const other = layered('b');
    other.transports[0].url = 'https://other.test/b.m3u8';
    const { player, instances, get, video } = harness([layered('a'), other]);
    await play(player);
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    const v = video();
    v.dispatchEvent(new v.ownerDocument.defaultView.Event('playing'));
    get('source-select').value = '1';
    get('source-select').onchange();
    assert.equal(instances.at(-1).url, 'https://other.test/b.m3u8');
  });

  it('REC-S01 el reproductor sólo excluye proveedores realmente agotados', async () => {
    const exclusions = [];
    let calls = 0;
    const { player, instances } = harness(
      [],
      async (_media, _episode, _selected, _signal, _status, excluded) => {
        exclusions.push(excluded ? [...excluded] : []);
        calls++;
        return calls === 1
          ? {
              provider: 'valkyrie',
              attemptedProviders: ['miner', 'valkyrie', 'headhunter'],
              exhaustedProviders: ['valkyrie'],
              sources: [layered('first')],
            }
          : { provider: 'miner', sources: [layered('second')] };
      },
    );
    await play(player);
    for (let i = 0; i < 3; i++)
      instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(exclusions[1], ['valkyrie']);
    assert.equal(instances.at(-1).url, 'https://cdn.test/second.m3u8');
  });

  it('REC-B02 eventos repetidos con los mismos bytes no prolongan la carga', async () => {
    const { player, instances, advance } = harness([layered('repeat')]);
    await play(player);
    advance(8000);
    const signed = instances.at(-1),
      events = {};
    signed.config.xhrSetup({ addEventListener: (name, fn) => (events[name] = fn) });
    advance(10000);
    events.progress({ loaded: 1000 });
    advance(10000);
    events.progress({ loaded: 1000 });
    advance(5000);
    assert.notEqual(instances.at(-1), signed);
  });

  it('REC-B04 una descarga directa que recibe datos no se corta a los 8 s', async () => {
    const { player, instances, advance } = harness([layered('direct-uhd')]);
    await play(player);
    const direct = instances.at(-1),
      events = {};
    direct.config.xhrSetup({ addEventListener: (name, fn) => (events[name] = fn) });
    advance(7000);
    events.progress({ loaded: 1000 });
    advance(1001);
    assert.equal(instances.at(-1), direct);
    advance(6999);
    assert.notEqual(instances.at(-1), direct);
  });

  it('REC-H06 una alternativa tardía no vuelve a mostrar carga sobre un video en reproducción', async () => {
    let deliver;
    const { player, get, video } = harness([], async () => ({
      provider: 'miner',
      sources: [layered('a')],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    await play(player);
    const v = video();
    v.dispatchEvent(new v.ownerDocument.defaultView.Event('playing'));
    const message = get('player-status').textContent;
    deliver([layered('b')]);
    assert.equal(get('source-select').options.length, 2);
    assert.equal(get('player-status').textContent, message);
    assert.match(message, /Reproduciendo/);
  });

  it('REC-Q01 Máxima calidad elige una fuente superior tardía y puede volver a la que reproducía', async () => {
    let deliver;
    const low = { ...layered('hd'), quality: '720p', language: 'en' };
    const { player, instances, get, video, preferences } = harness([], async () => ({
      provider: 'miner',
      sources: [low],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    preferences.playbackProfile = 'quality';
    await play(player);
    const old = video();
    old.currentTime = 123;
    old.paused = false;
    old.dispatchEvent(new old.ownerDocument.defaultView.Event('playing'));
    deliver([{ ...layered('uhd'), quality: '2160p', language: 'en' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/uhd.m3u8');
    const upgraded = video();
    upgraded.duration = 7200;
    upgraded.dispatchEvent(new upgraded.ownerDocument.defaultView.Event('loadedmetadata'));
    assert.equal(upgraded.currentTime, 123);
    for (let i = 0; i < 3; i++)
      instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    assert.equal(instances.at(-1).url, 'https://cdn.test/hd.m3u8');
    assert.equal(get('source-select').value, '0');
  });

  it('REC-Q02 respeta una fuente elegida manualmente aunque llegue otra superior', async () => {
    let deliver;
    const { player, instances, get, preferences } = harness([], async () => ({
      provider: 'miner',
      sources: [
        { ...layered('hd'), quality: '720p' },
        { ...layered('manual'), quality: '720p' },
      ],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    preferences.playbackProfile = 'quality';
    await play(player);
    get('source-select').value = '1';
    get('source-select').onchange();
    deliver([{ ...layered('uhd'), quality: '2160p' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/manual.m3u8');
  });

  it('REC-Q03 Equilibrado agrega calidad superior sin interrumpir la reproducción', async () => {
    let deliver;
    const { player, instances } = harness([], async () => ({
      provider: 'miner',
      sources: [{ ...layered('hd'), quality: '720p' }],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    await play(player);
    deliver([{ ...layered('uhd'), quality: '2160p' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/hd.m3u8');
  });

  it('REC-Q04 no cambia inglés por otro idioma para ganar resolución', async () => {
    let deliver;
    const { player, instances, preferences } = harness([], async () => ({
      provider: 'miner',
      sources: [{ ...layered('en'), quality: '720p', language: 'en' }],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    preferences.playbackProfile = 'quality';
    await play(player);
    deliver([{ ...layered('es'), quality: '2160p', language: 'es' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/en.m3u8');
  });

  it('REC-Q05 no reanuda un video pausado para mejorar calidad', async () => {
    let deliver;
    const { player, instances, video, preferences } = harness([], async () => ({
      provider: 'miner',
      sources: [{ ...layered('paused'), quality: '720p' }],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    preferences.playbackProfile = 'quality';
    await play(player);
    video().readyState = 2;
    video().paused = true;
    deliver([{ ...layered('uhd'), quality: '2160p' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/paused.m3u8');
  });

  it('REC-Q06 no interrumpe Cast al llegar una calidad superior', async () => {
    let deliver;
    const { player, instances, preferences } = harness(
      [],
      async () => ({
        provider: 'miner',
        sources: [{ ...layered('cast'), quality: '720p' }],
        subscribeAdditional: (callback) => {
          deliver = callback;
        },
      }),
      { cast: { isRemote: () => true } },
    );
    preferences.playbackProfile = 'quality';
    await play(player);
    deliver([{ ...layered('uhd'), quality: '2160p' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/cast.m3u8');
  });

  it('REC-Q07 respeta una resolución guardada manualmente', async () => {
    let deliver;
    const { player, instances, preferences } = harness([], async () => ({
      provider: 'miner',
      sources: [{ ...layered('hd'), quality: '720p' }],
      subscribeAdditional: (callback) => {
        deliver = callback;
      },
    }));
    preferences.playbackProfile = 'quality';
    preferences.quality = '720';
    await play(player);
    deliver([{ ...layered('uhd'), quality: '2160p' }]);
    assert.equal(instances.at(-1).url, 'https://cdn.test/hd.m3u8');
  });

  it('REC-Q08 Máxima calidad prioriza la resolución entre fuentes iniciales del mismo idioma', async () => {
    const { player, instances, preferences } = harness([
      { ...layered('hd'), quality: '720p', language: 'en' },
      { ...layered('uhd'), quality: '2160p', language: 'en' },
      { ...layered('other'), quality: '2160p', language: 'es' },
    ]);
    preferences.playbackProfile = 'quality';
    await play(player);
    assert.equal(instances.at(-1).url, 'https://cdn.test/uhd.m3u8');
  });

  it('PERF-N03 una fuente sin capas disponibles cede a la siguiente con un motivo', async () => {
    const { player, instances } = harness([
      { url: framed('https://cdn.test/a.m3u8'), type: 'hls', transports: [] },
      layered('b'),
    ]);
    await play(player);
    assert.equal(instances.at(-1).url, 'https://cdn.test/b.m3u8');
  });

  it('PERF-E02 Cast y descargas siguen recibiendo la URL de /api/frame/media', async () => {
    const { player } = harness([layered('a')]);
    await play(player);
    const [source] = player.getDownloadState().sources;
    assert.equal(source.url, framed('https://cdn.test/a.m3u8'));
  });
});

describe('orden y capas de las fuentes', () => {
  function resolveWith(payload, origin = ORIGIN) {
    const sources = createSources(
      { extractors: { resolve: async () => null } },
      {
        location: new URL(origin + '/'),
        URL,
        URLSearchParams,
        AbortController,
        AbortSignal,
        setTimeout,
        clearTimeout,
        fetch: async () => Response.json(payload),
      },
    );
    sources.setProviders([{ id: 'barbarian', category: 'movie_tv', status: 'available' }]);
    return sources.resolve(
      { id: '1', type: 'movie' },
      { season: 1, episode: 1 },
      'barbarian',
      new AbortController().signal,
      () => {},
    );
  }

  it('PERF-H03 ordena primero las fuentes directas sin perder la prioridad de inglés', async () => {
    const result = await resolveWith({
      success: true,
      sources: [
        { url: framed('https://cdn.test/proxied.m3u8'), language: 'en' },
        { url: 'https://cdn.test/spanish.m3u8', skipProxy: true, language: 'es' },
        { url: 'https://cdn.test/direct.m3u8', skipProxy: true, language: 'en' },
      ],
    });
    assert.deepEqual(
      result.sources.map((source) => source.transports[0].url),
      [
        'https://cdn.test/direct.m3u8',
        'https://cdn.test/proxied.m3u8',
        'https://cdn.test/spanish.m3u8',
      ],
    );
  });

  it('ARR-H01 prioriza Pages firmado para una fuente del proxy', async () => {
    const result = await resolveWith({
      success: true,
      sources: [
        {
          url: framed('https://cdn.test/a.m3u8'),
          directUrl: 'https://cdn.test/a.m3u8',
          signedUrl: '/api/frame/direct?t=x&u=y',
        },
      ],
    });
    assert.deepEqual(
      result.sources[0].transports.map((layer) => layer.kind),
      ['signed', 'direct', 'frame'],
    );
    assert.equal(result.sources[0].url, framed('https://cdn.test/a.m3u8'));
  });

  it('ARR-H02 conserva acceso directo para skipProxy y hosts conocidos', async () => {
    for (const [target, skipProxy] of [
      ['https://cdn.test/direct.mp4', true],
      ['https://cheaptruckrepairs.cc/direct.m3u8', false],
    ]) {
      const result = await resolveWith({
        success: true,
        sources: [
          {
            url: framed(target),
            directUrl: target,
            skipProxy,
            signedUrl: '/api/frame/direct?t=x&u=y',
          },
        ],
      });
      assert.deepEqual(
        result.sources[0].transports.map((layer) => layer.kind),
        ['direct', 'signed', 'frame'],
      );
    }
  });

  it('ARR-S02 agota las tres conexiones de 2160p antes de bajar de fuente', async () => {
    const result = await resolveWith({
      success: true,
      sources: [
        {
          url: framed('https://cdn.test/uhd.m3u8'),
          signedUrl: '/api/frame/direct?t=x&u=uhd',
          quality: '2160p',
        },
        {
          url: framed('https://cdn.test/hd.m3u8'),
          signedUrl: '/api/frame/direct?t=x&u=hd',
          quality: '720p',
        },
      ],
    });
    const { player, instances, preferences } = harness(result.sources);
    preferences.playbackProfile = 'quality';
    await player.play(
      { id: '1', type: 'movie', title: 'Prueba' },
      { season: 1, episode: 1 },
      1797,
      () => {},
    );
    for (const expected of [
      ORIGIN + '/api/frame/direct?t=x&u=uhd',
      'https://cdn.test/uhd.m3u8',
      framed('https://cdn.test/uhd.m3u8'),
    ]) {
      assert.equal(instances.at(-1).url, expected);
      assert.equal(instances.at(-1).config.startPosition, 1797);
      instances.at(-1).emit('error', { fatal: true, type: 'network', response: { code: 403 } });
    }
    assert.equal(instances.at(-1).url, ORIGIN + '/api/frame/direct?t=x&u=hd');
    assert.equal(instances.at(-1).config.startPosition, 1797);
  });

  it('PERF-N08 con FrameXTV desactivado no ofrece esa capa', async () => {
    const result = await resolveWith({
      success: true,
      transport: { frameProxy: false },
      sources: [{ url: framed('https://cdn.test/a.m3u8'), signedUrl: '/api/frame/direct?t=x' }],
    });
    assert.deepEqual(
      result.sources[0].transports.map((layer) => layer.kind),
      ['signed', 'direct'],
    );
  });

  it('PERF-N09 no acepta una capa firmada que apunte fuera de Pages', async () => {
    const result = await resolveWith({
      success: true,
      sources: [{ url: framed('https://cdn.test/a.m3u8'), signedUrl: 'https://evil.test/x' }],
    });
    assert.deepEqual(
      result.sources[0].transports.map((layer) => layer.kind),
      ['direct', 'frame'],
    );
  });

  it('PERF-E03 en el servidor local por HTTP conserva las rutas propias y sus capas', async () => {
    const local = 'http://localhost:8788';
    const result = await resolveWith(
      {
        success: true,
        sources: [
          {
            url:
              local +
              '/api/frame/media?path=' +
              encodeURIComponent('/api/proxy?url=' + encodeURIComponent('https://cdn.test/a.m3u8')),
            signedUrl: '/api/frame/direct?t=x&u=y',
          },
          { url: 'http://cdn.test/inseguro.m3u8' },
        ],
      },
      local,
    );
    assert.equal(result.sources.length, 1, 'una URL externa por HTTP sigue sin aceptarse');
    assert.deepEqual(
      result.sources[0].transports.map((layer) => layer.kind),
      ['signed', 'direct', 'frame'],
    );
  });
});

it('cambia de tarjeta conservando el segundo de reproducción', async () => {
  const { player, video, instances } = harness([layered('a'), layered('b')]);
  await play(player);
  video().currentTime = 123.5;
  assert.equal(player.selectSource(1), true);
  assert.equal(instances.at(-1).config.startPosition, 123.5);
  player.stop();
});

it('reconecta HLS en el destino tras cinco segundos de espera sin cambiar de fuente durante el salto', async () => {
  const { player, instances, video, advance } = harness([layered('destino')]);
  await play(player);
  const v = video();
  const hls = instances.at(-1);
  hls.startLoad = vi.fn();
  v.paused = false;
  v.emit('playing');
  v.currentTime = 250;
  v.seeking = true;
  v.emit('waiting');
  advance(5000);
  assert.equal(hls.startLoad.mock.calls[0][0], 250);
  advance(15000);
  assert.equal(video(), v);
  player.stop();
});

it('espera el inventario real antes del primer Play automático', async () => {
  const events = [];
  const sources = {
    setProviders: () => {
      events.push('inventario');
      return ['addon_latam'];
    },
    resolve: async () => {
      events.push('consulta');
      throw Error('fin de prueba');
    },
  };
  const { player } = harness([], null, { sources });
  await player.play({ type: 'movie', id: '603', title: 'Matrix' }, null, 0, () => {}, {
    provider: '',
  });
  assert.deepEqual(events, ['inventario', 'consulta']);
  player.stop();
});
it('muestra el motivo de rechazo del navegador remoto al elegir Movy', async () => {
  const { player, messages } = harness([], async () => {
    throw Object.assign(Error('interno'), { code: 'MOVY_BROWSER_AUTH' });
  });
  await player.play({ type: 'movie', id: '603', title: 'Matrix' }, null, 0, () => {}, {
    provider: 'movy',
  });
  assert.match(messages.at(-1), /Cloudflare rechazó/);
  player.stop();
});

it('Movy omite el manifiesto firmado rechazado y recuerda el rechazo solo para caché', async () => {
  const variants = ['a', 'b'].map((name) => ({
    ...layered(name),
    provider: 'movy',
    server: 'Movy · Miami',
    transports: layered(name).transports.slice(1),
  }));
  let via = 'browser_run';
  const { player, instances, get } = harness(variants, async () => ({
    provider: 'movy',
    movyVia: via,
    sources: variants,
    subtitles: [],
  }));
  await play(player);
  instances.at(-1).emit('error', {
    fatal: true,
    details: 'manifestLoadError',
    response: { code: 403 },
    networkDetails: { getResponseHeader: () => 'proveedor' },
  });
  assert.equal(get('source-select').value, '1');
  player.stop();
  via = 'cache';
  await play(player);
  assert.equal(get('source-select').value, '1');
  player.stop();
  via = 'browser_run';
  await play(player);
  assert.equal(get('source-select').value, '0');
  player.stop();
});
