import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createPlayer } from '../../src/client/features/player/index.js';
import { createTiming, createSubtitleMatch } from '../../src/client/features/subtitles/index.js';
import { createPlaybackState } from '../../src/client/core/playback-state.js';
import { browserFixture } from '../helpers/browser.js';

describe('player', () => {
  it('conserva los casos de regresión existentes', async () => {
    const { document, get, create } = browserFixture();
    Object.defineProperty(document, 'hidden', { configurable: true, writable: true, value: false });
    get('provider-select').value = '';
    get('subtitle-offset').value = 0;
    const preferences = {
      quality: '800',
      audio: 'es',
      subtitle: 'es-419',
      autoSubtitles: false,
      autoNext: false,
      provider: '',
    };
    let latestHls,
      resolveCalls = [],
      progress = [],
      clock = Date.now();
    class Hls {
      static isSupported() {
        return true;
      }
      static Events = {
        ERROR: 'error',
        MANIFEST_PARSED: 'manifest',
        AUDIO_TRACKS_UPDATED: 'audio',
        LEVEL_SWITCHED: 'level',
        LEVEL_LOADED: 'levelLoaded',
      };
      static ErrorTypes = { MEDIA_ERROR: 'media', NETWORK_ERROR: 'network' };
      constructor(config) {
        latestHls = this;
        this.config = config;
        this.listeners = {};
        this.levels = [
          { width: 1280, height: 720 },
          { width: 1920, height: 800 },
        ];
        this.audioTracks = [{ lang: 'en' }, { lang: 'es' }];
        this.audioTrack = 0;
      }
      on(n, fn) {
        this.listeners[n] = fn;
      }
      emit(n, data) {
        this.listeners[n]?.(n, data);
      }
      loadSource(url) {
        this.url = url;
      }
      attachMedia(video) {
        this.video = video;
      }
      destroy() {}
      startLoad() {
        this.restarts = (this.restarts || 0) + 1;
      }
      recoverMediaError() {}
    }
    const timers = new Map(),
      timerDelays = new Map(),
      intervals = new Map();
    let timerId = 0;
    const context = {
      Date: class extends Date {
        static now() {
          return clock;
        }
      },
      window: {},
      document,
      localStorage: {
        getItem() {
          return null;
        },
        setItem() {},
      },
      AbortController,
      AbortSignal,
      TextDecoder,
      URL,
      URLSearchParams,
      VTTCue: class {
        constructor(start, end, text) {
          this.startTime = start;
          this.endTime = end;
          this.text = text;
        }
      },
      setTimeout(fn, delay) {
        timers.set(++timerId, fn);
        timerDelays.set(timerId, delay);
        return timerId;
      },
      clearTimeout(id) {
        timers.delete(id);
        timerDelays.delete(id);
      },
      setInterval(fn) {
        timers.set(++timerId, fn);
        intervals.set(timerId, fn);
        return timerId;
      },
      clearInterval(id) {
        timers.delete(id);
        intervals.delete(id);
      },
      fetch: async () => ({
        ok: true,
        json: async () => ({ providers: [] }),
        arrayBuffer: async () =>
          new TextEncoder().encode('1\n00:00:01,000 --> 00:00:02,000\nHola').buffer,
      }),
      Hls,
      FxPreferences: {
        get: (n) => preferences[n],
        set(n, v) {
          preferences[n] = v;
        },
      },
      NativeSources: null,
    };
    context.window = context;
    context.CaptionSettings = { getOffset: () => 0, describeOffset() {}, rememberOffset() {} };
    context.NativeSources = {
      kind: () => 'hls',
      resolve: async (m, e, p, signal, status, excluded) => {
        resolveCalls.push(excluded ? Array.from(excluded) : []);
        return {
          provider: excluded ? 'royal_champion' : 'bowler',
          attemptedProviders: excluded ? ['royal_champion'] : ['miner', 'valkyrie', 'bowler'],
          exhaustedProviders: excluded ? ['royal_champion'] : ['miner', 'valkyrie', 'bowler'],
          sources: (excluded
            ? ['https://video.test/3']
            : ['https://video.test/1', 'https://video.test/2']
          ).map((url) => ({ url, type: 'hls' })),
          subtitles: [],
        };
      },
    };
    context.FxTiming = createTiming();
    context.FxSubtitleMatch = createSubtitleMatch(context);
    document.body.insertAdjacentHTML(
      'beforeend',
      '<input type="checkbox" id="fx-marathon"><select id="fx-sleep"><option value="0">Off</option><option value="episodes2">2</option><option value="end">Fin</option></select>',
    );
    context.Event = document.defaultView.Event;
    context.DirectPlayer = createPlayer(
      {
        get aspectRatio() {
          return context.FxAspectRatio;
        },
        get captions() {
          return context.CaptionSettings;
        },
        get cast() {
          return context.FxCast;
        },
        get controls() {
          return context.FxControls;
        },
        get getNext() {
          return context.FxGetNext;
        },
        get metadata() {
          return context.FxMetadata;
        },
        get openSubtitles() {
          return context.OpenSubtitleSearch;
        },
        get preferences() {
          return context.FxPreferences;
        },
        get resume() {
          return context.FxResume;
        },
        get servers() {
          return context.FxServerMenu;
        },
        get settings() {
          return context.FxSettingsMenu;
        },
        get sourceHealth() {
          return context.FxSourceHealth;
        },
        get sources() {
          return context.NativeSources;
        },
        get subtitleCat() {
          return context.SubtitleCatSearch;
        },
        get subtitleMatch() {
          return context.FxSubtitleMatch;
        },
        get subtitleMemory() {
          return context.FxSubtitleMemory;
        },
        get timing() {
          return context.FxTiming;
        },
      },
      context,
    );
    await context.DirectPlayer.play(
      { id: '1', type: 'tv', title: 'Prueba' },
      { season: 1, episode: 2 },
      100,
      (time, duration) => progress.push([time, duration]),
    );
    assert.ok(
      [...timerDelays.values()].includes(15000),
      'una fuente sin primeros datos permite probar la siguiente tras 15 s',
    );
    let video = get('player').children[0];
    video.duration = 200;
    video.currentTime = 0;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 100);
    latestHls.emit('manifest');
    assert.equal(latestHls.nextLevel, 1, 'restore resolution rather than fragile level index');
    assert.equal(latestHls.config.maxBufferLength, 120, 'keeps a resilient forward buffer');
    assert.equal(
      latestHls.config.fragLoadPolicy.default.timeoutRetry.maxNumRetry,
      4,
      'uses modern fragment retry policies',
    );
    assert.equal(
      latestHls.config.fragLoadPolicy.default.errorRetry.maxNumRetry,
      6,
      'backs off repeated fragment errors',
    );
    assert.equal(
      latestHls.config.capLevelToPlayerSize,
      true,
      'avoids wasting bandwidth above the screen size',
    );
    // Manual quality survives buffering and overrides automatic profile caps.
    preferences.playbackProfile = 'stable';
    latestHls.levels = [
      { width: 1280, height: 720, bitrate: 1500000 },
      { width: 1920, height: 800, bitrate: 4000000 },
      { width: 3840, height: 1600, bitrate: 12000000 },
    ];
    latestHls.emit('manifest');
    get('quality-select').value = '2';
    get('quality-select').onchange();
    assert.equal(latestHls.nextLevel, 2);
    assert.equal(latestHls.autoLevelCapping, -1);
    assert.equal(latestHls.capLevelToPlayerSize, false);
    assert.equal(preferences.quality, '3840x1600');
    video.currentTime = 110;
    video.emit('waiting');
    assert.equal(get('quality-select').value, '2', 'buffering does not silently select Auto');
    assert.equal(preferences.quality, '3840x1600');
    assert.equal(latestHls.nextLevel, 2, 'buffering preserves manual HLS level');
    video.emit('playing');
    assert.match(get('player-status').textContent, /calidad elegida/);
    get('quality-select').value = '-1';
    get('quality-select').onchange();
    assert.equal(latestHls.nextLevel, -1);
    assert.equal(latestHls.autoLevelCapping, 1, 'stable Auto excludes widescreen 4K');
    assert.equal(latestHls.capLevelToPlayerSize, true);
    assert.equal(preferences.quality, 'auto');
    get('quality-select').value = '99';
    get('quality-select').onchange();
    assert.equal(latestHls.nextLevel, -1, 'invalid selection does not reach HLS');
    assert.equal(preferences.quality, 'auto');
    preferences.quality = '3840x1600';
    latestHls.levels.reverse();
    latestHls.emit('manifest');
    assert.equal(
      get('quality-select').value,
      '0',
      'restores dimensions across reordered manifests',
    );
    assert.equal(latestHls.nextLevel, 0);
    latestHls.levels = [{ width: 1280, height: 720 }];
    latestHls.emit('manifest');
    assert.equal(
      get('quality-select').disabled,
      true,
      'single-quality manifests have no misleading selector',
    );
    assert.match(get('quality-select').options[0].textContent, /Calidad única/);
    assert.equal(latestHls.nextLevel, -1);
    assert.equal(preferences.quality, '3840x1600', 'fixed source does not erase manual preference');
    latestHls.levels = [{}];
    latestHls.emit('manifest');
    assert.match(get('quality-select').options[0].textContent, /Resolución no informada/);
    assert.doesNotMatch(get('quality-select').options[0].textContent, /0 kbps/);
    latestHls.levels = [
      { width: 1280, height: 720 },
      { width: 1920, height: 800 },
    ];
    latestHls.emit('manifest');
    assert.equal(get('quality-select').disabled, false);
    assert.equal(get('quality-select').value, '-1', 'missing resolution falls back to Auto');
    preferences.playbackProfile = 'balanced';
    preferences.quality = '800';
    latestHls.emit('manifest');
    console.log(
      'Passed: manual quality, buffer preservation, automatic caps, resolution restoration, invalid selections and fixed-quality manifests.',
    );
    latestHls.emit('audio');
    assert.equal(latestHls.audioTrack, 1, 'restore preferred audio language');
    video.currentTime = 123;
    latestHls.emit('error', { fatal: true, type: 'other' });
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 123, 'source failover retains position');
    latestHls.emit('error', { fatal: true, type: 'other' });
    await new Promise((resolve) => setImmediate(resolve));
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 123, 'provider failover retains position');
    assert.deepEqual(
      resolveCalls[1],
      ['miner', 'valkyrie', 'bowler'],
      'all exhausted providers excluded',
    );

    get('seek-forward').click();
    assert.equal(video.currentTime, 133);
    context.FxGetNext = () => ({
      season: 2,
      episode: 1,
      title: 'Nueva temporada',
      runtime: '22 min',
    });
    video.emit('ended');
    assert.equal(get('next-episode-title').textContent, 'Nueva temporada');
    assert.equal(get('next-episode-detail').textContent, 'Temporada 2 · Episodio 1 · 22 min');
    assert.equal(get('next-episode-prompt').hidden, false);
    assert.deepEqual(progress.at(-1), [200, 200]);
    context.DirectPlayer.stop();
    assert.equal(get('player-toolbar').hidden, true);
    assert.equal(get('next-episode-prompt').hidden, true);
    // Automatic subtitles prioritize latino; they survive source replacement.
    preferences.autoSubtitles = true;
    preferences.subtitle = 'es-419';
    context.OpenSubtitleSearch = {
      search: async () => ({
        candidates: [],
        title: { title: 'Prueba' },
        subtitles: [
          { url: 'https://sub.test/es', lang: 'es', label: 'Español' },
          { url: 'https://sub.test/lat', lang: 'es', label: 'Español latino' },
        ],
      }),
    };
    await context.DirectPlayer.play(
      { id: '1', type: 'movie', title: 'Prueba' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    await new Promise((resolve) => setImmediate(resolve));
    video = get('player').children[0];
    assert.equal(get('subtitle-select').value, '1');
    assert.equal(video.track.cues[0].text, 'Hola');
    video.currentTime = 30;
    get('source-select').value = '1';
    get('source-select').onchange();
    video = get('player').children[0];
    assert.equal(video.track.cues[0].text, 'Hola', 'captions retained on source switch');
    get('subtitle-offset').value = 2;
    get('subtitle-rate').value = 104;
    get('subtitle-rate').oninput();
    assert.equal(video.track.cues[0].startTime, 3.04, 'rate applies to original subtitle times');
    assert.equal(
      context.DirectPlayer.getDownloadState().subtitleCues()[0].start,
      3.04,
      'download uses the active subtitle timing',
    );
    get('subtitle-offset').value = 0;
    get('subtitle-rate').value = 100;
    get('subtitle-rate').oninput();
    assert.equal(video.track.cues[0].startTime, 1, 'reset does not accumulate timing changes');
    video.currentTime = 2;
    get('sync-mark').click();
    assert.match(get('sync-result').textContent, /Hola/);
    assert.equal(video.track.cues[0].startTime, 1);
    get('sync-apply').click();
    assert.equal(video.track.cues[0].startTime, 2);

    context.DirectPlayer.stop();
    // Playback freezes are detected even when the browser emits no waiting event.
    preferences.autoSubtitles = false;
    const startPlayback = async () => {
      await context.DirectPlayer.play(
        { id: '1', type: 'movie' },
        { season: 1, episode: 1 },
        100,
        () => {},
      );
      const v = get('player').children[0];
      v.duration = 500;
      v.emit('loadedmetadata');
      v.currentTime = 146;
      v.emit('playing');
      return v;
    };
    const tick = () => {
      for (const fn of [...intervals.values()]) fn();
    };
    video = await startPlayback();
    const stuck = video,
      stuckHls = latestHls;
    tick();
    clock += 11000;
    tick();
    assert.equal(stuckHls.restarts, 1, 'tries reconnecting a stalled HLS stream first');
    clock += 15000;
    tick();
    video = get('player').children[0];
    assert.notEqual(video, stuck, 'frozen playback changes source without waiting events');
    video.duration = 500;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 146, 'freeze failover keeps last position');
    // Late events from the previous source cannot clear timers or disturb playback.
    const timerCount = timers.size;
    stuck.emit('playing');
    stuck.emit('waiting');
    stuckHls.emit('error', { fatal: true, type: 'network' });
    assert.equal(timers.size, timerCount);
    assert.equal(get('player').children[0], video);
    context.DirectPlayer.stop();
    assert.equal(intervals.size, 0, 'stop cleans up the playback watchdog');
    for (const state of ['paused', 'seeking', 'hidden']) {
      video = await startPlayback();
      tick();
      if (state === 'hidden') context.document.hidden = true;
      else video[state] = true;
      clock += 60000;
      tick();
      assert.equal(get('player').children[0], video, state + ' must not trigger failover');
      context.document.hidden = false;
      video.paused = false;
      video.seeking = false;
      clock += 1000;
      tick();
      assert.equal(get('player').children[0], video, 'resuming gets a fresh stall budget');
      context.DirectPlayer.stop();
    }
    video = await startPlayback();
    tick();
    clock += 20000;
    video.currentTime += 1;
    tick();
    clock += 10000;
    tick();
    assert.equal(get('player').children[0], video, 'advancing playback resets the freeze deadline');
    context.DirectPlayer.stop();
    for (const error of [
      { fatal: false, type: 'network', response: { code: 403 } },
      { fatal: true, type: 'network', response: { code: 410 } },
      { fatal: true, type: 'network', details: 'manifestParsingError' },
    ]) {
      video = await startPlayback();
      const previous = video;
      latestHls.emit('error', error);
      video = get('player').children[0];
      assert.notEqual(
        video,
        previous,
        'rejected links and invalid manifests fail over immediately',
      );
      video.duration = 500;
      video.emit('loadedmetadata');
      assert.equal(video.currentTime, 146);
      context.DirectPlayer.stop();
    }
    video = await startPlayback();
    const retryHls = latestHls;
    latestHls.emit('error', { fatal: true, type: 'network', response: { code: 503 } });
    assert.equal(get('player').children[0], video, 'transient failures retain HLS recovery');
    assert.equal(latestHls, retryHls);
    context.DirectPlayer.stop();
    console.log(
      'Passed: silent freezes, reconnect before failover, resume position, stale events, pause/seek/background, progress, rejected links and invalid manifests.',
    );
    // A late source resolution must not resurrect a closed player.
    let finish;
    context.NativeSources.resolve = () => new Promise((r) => (finish = r));
    const pending = context.DirectPlayer.play(
      { id: '2', type: 'movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    context.DirectPlayer.stop();
    finish({ provider: 'bowler', sources: [{ url: 'https://video.test/late' }] });
    await pending;
    assert.equal(get('player-toolbar').hidden, true);
    context.NativeSources.resolve = async () => {
      throw Error('Las fuentes tardaron demasiado en responder. Elegí otro servidor o reintentá.');
    };
    await context.DirectPlayer.play(
      { id: '3', type: 'movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    assert.equal(
      get('player-status').textContent,
      'Las fuentes tardaron demasiado en responder. Elegí otro servidor o reintentá.',
    );
    assert.ok(get('player-status').classList.contains('error'));
    console.log(
      'Passed: source and provider failover, resume, quality/audio preferences, captions, next episode, stale-result cancellation and timeout message.',
    );
    // Every subtitle source uses one selector; searching never changes active captions.
    preferences.autoSubtitles = false;
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [
        { url: 'https://video.test/unified' },
        {
          url: 'https://video.test/backup',
          transports: [
            { kind: 'direct', url: 'https://video.test/backup' },
            { kind: 'signed', url: 'https://frangaflix.test/api/frame/direct?t=test' },
          ],
        },
      ],
      subtitles: [],
    });
    const catSrt = '1\n00:00:01,000 --> 00:00:04,000\nDesde Subtitle Cat';
    let catLoads = 0;
    context.SubtitleCatSearch = {
      search: async () => [{ path: '/subs/1/Prueba.html', title: 'Prueba 2026', confident: true }],
      load: async () => {
        catLoads++;
        return {
          text: catSrt,
          path: '/subs/1/Prueba-es-419.srt',
          version: 'Prueba-es-419.srt',
          lang: 'es-419',
        };
      },
    };
    await context.DirectPlayer.play(
      { id: '44', type: 'movie', title: 'Prueba' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    get('subtitle-search-source').value = 'subtitlecat';
    await get('subtitle-search').onclick();
    assert.equal(catLoads, 0, 'manual search only lists versions');
    assert.equal(get('subtitle-select').value, '');
    get('subtitle-select').value = '0';
    await get('subtitle-select').onchange();
    assert.equal(catLoads, 1);
    assert.equal(video.track.cues[0].text, 'Desde Subtitle Cat');
    assert.equal(get('subtitle-select').value, '0');
    assert.match(get('subtitle-active').textContent, /Activo: Subtitle Cat.*latino/);
    get('subtitle-search-source').value = 'opensubtitles';
    await get('subtitle-search').onclick();
    assert.equal(get('subtitle-select').value, '0', 'search preserves active Cat version');
    assert.equal(video.track.cues[0].text, 'Desde Subtitle Cat');
    get('subtitle-select').value = '1';
    await get('subtitle-select').onchange();
    assert.equal(video.track.cues[0].text, 'Hola');
    assert.doesNotMatch(get('subtitle-active').textContent, /Subtitle Cat/);
    get('subtitle-select').value = '0';
    await get('subtitle-select').onchange();
    assert.equal(catLoads, 1, 'cached Cat version can be selected again');
    assert.equal(video.track.cues[0].text, 'Desde Subtitle Cat');
    get('source-select').value = '1';
    get('source-select').onchange();
    video = get('player').children[0];
    video.currentTime = 83;
    assert.deepEqual(context.DirectPlayer.sourceChoices().sources[1].connections, [
      'direct',
      'signed',
    ]);
    assert.equal(context.DirectPlayer.chooseSourceConnection(1, 'signed'), true);
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 83);
    assert.equal(latestHls.url, 'https://frangaflix.test/api/frame/direct?t=test');
    assert.equal(video.track.cues[0].text, 'Desde Subtitle Cat');
    assert.equal(get('subtitle-select').value, '0');
    get('subtitle-select').value = '';
    await get('subtitle-select').onchange();
    assert.equal(video.track.cues.length, 0);
    assert.match(get('subtitle-active').textContent, /desactivados/);
    get('subtitle-file').files = [{ name: 'personal.srt', size: 100, text: async () => catSrt }];
    await get('subtitle-file').onchange();
    assert.match(get('subtitle-active').textContent, /Archivo.*personal.srt/);
    assert.notEqual(get('subtitle-select').value, '');
    get('subtitle-select').value = '';
    await get('subtitle-select').onchange();
    assert.equal(video.track.cues.length, 0, 'Off also disables local files');
    context.DirectPlayer.stop();
    assert.equal(
      get('subtitle-select').options.length,
      1,
      'new title starts without old subtitle versions',
    );
    console.log(
      'Passed unified subtitles: list without applying, Cat/OpenSubtitles/local selection, active status, cached versions, source failover, Off and title cleanup.',
    );
    // Automatic matching waits for real duration and compares parsed subtitle times before applying.
    preferences.autoSubtitles = true;
    preferences.subtitle = 'es-419';
    let subtitleDownloads = 0;
    const originalFetch = context.fetch;
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [
        { url: 'https://video.test/match', fileName: 'Movie.Extended-GROUP.mkv', fps: 23.976 },
      ],
      subtitles: [
        {
          url: 'https://sub.test/too-long',
          lang: 'es',
          label: 'Español latino · Movie.Extended-GROUP',
          fps: 23.976,
        },
        {
          url: 'https://sub.test/fits',
          lang: 'es',
          label: 'Español · Movie.Extended-GROUP',
          fps: 23.976,
        },
        {
          url: 'https://sub.test/wrong-cut',
          lang: 'es',
          label: 'Español latino · Movie.Theatrical-OTHER',
          fps: 25,
        },
      ],
    });
    context.fetch = async (address) => {
      if (!String(address).startsWith('https://sub.test/')) return originalFetch(address);
      subtitleDownloads++;
      const end = String(address).endsWith('too-long') ? '00:05:00,000' : '00:03:10,000';
      return {
        ok: true,
        arrayBuffer: async () =>
          new TextEncoder().encode('1\n00:00:05,000 --> ' + end + '\nVersión correcta').buffer,
      };
    };
    await context.DirectPlayer.play(
      { id: '55', type: 'movie', title: 'Movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    assert.equal(subtitleDownloads, 0, 'do not guess before metadata');
    video.duration = 200;
    video.emit('loadedmetadata');
    await new Promise((r) => setImmediate(r));
    assert.equal(get('subtitle-select').value, '1', 'compatible Spanish beats incompatible Latino');
    assert.equal(video.track.cues[0].startTime, 5);
    assert.equal(video.track.cues[0].endTime, 190);
    assert.equal(subtitleDownloads, 2, 'wrong cut rejected without download');
    assert.match(get('subtitle-status').textContent, /comparar versiones/);
    context.DirectPlayer.stop();
    await context.DirectPlayer.play(
      { id: '56', type: 'movie', title: 'Movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    get('subtitle-select').value = '';
    await get('subtitle-select').onchange();
    video.duration = 200;
    video.emit('loadedmetadata');
    await new Promise((r) => setImmediate(r));
    assert.equal(subtitleDownloads, 2, 'manual Off before metadata prevents late auto-start');
    context.DirectPlayer.stop();
    const pendingSubtitles = [];
    context.fetch = async (address) => {
      if (!String(address).startsWith('https://sub.test/')) return originalFetch(address);
      return new Promise((resolve) => pendingSubtitles.push(resolve));
    };
    await context.DirectPlayer.play(
      { id: '57', type: 'movie', title: 'Movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    await new Promise((r) => setImmediate(r));
    assert.equal(pendingSubtitles.length, 2);
    get('subtitle-select').value = '';
    await get('subtitle-select').onchange();
    for (const finish of pendingSubtitles)
      finish({
        ok: true,
        arrayBuffer: async () =>
          new TextEncoder().encode('1\n00:00:05,000 --> 00:03:10,000\nTardío').buffer,
      });
    await new Promise((r) => setImmediate(r));
    assert.equal(get('subtitle-select').value, '');
    assert.ok(
      !video.track || video.track.cues.length === 0,
      'late comparisons cannot override manual Off',
    );
    context.DirectPlayer.stop();
    context.fetch = originalFetch;
    console.log(
      'Passed automatic subtitle integration: real runtime before search, incompatible version rejected, Spanish fit over Latino mismatch, unchanged timing and manual cancellation.',
    );
    // Failed OpenSubtitles downloads must not crowd Subtitle Cat out of the bounded comparison.
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [{ url: 'https://video.test/cat-fallback' }],
      subtitles: [],
    });
    context.OpenSubtitleSearch = {
      search: async () => ({
        candidates: [],
        title: { title: 'Movie' },
        subtitles: Array.from({ length: 4 }, (_, i) => ({
          url: 'https://sub.test/fails-' + i,
          lang: 'es',
          label: 'Español ' + i,
          source: 'opensubtitles-v3-stremio',
        })),
      }),
    };
    let catComparisons = 0;
    context.SubtitleCatSearch = {
      search: async () => [
        { path: '/subs/1/too-long.html', title: 'Movie 2026', confident: true },
        { path: '/subs/1/fits.html', title: 'Movie 2026 alternate', confident: true },
      ],
      load: async (path) => {
        catComparisons++;
        const long = path.includes('too-long');
        return {
          text:
            '1\n00:00:05,000 --> ' + (long ? '00:05:00,000' : '00:03:10,000') + '\nSubtitle Cat',
          lang: 'es-419',
          path: path.replace('.html', '-es.srt'),
          version: 'Movie',
        };
      },
    };
    context.fetch = async (address) => {
      if (String(address).startsWith('https://sub.test/')) throw Error('unavailable');
      return originalFetch(address);
    };
    await context.DirectPlayer.play(
      { id: '58', type: 'movie', title: 'Movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    assert.equal(catComparisons, 2);
    assert.equal(video.track.cues[0].endTime, 190);
    assert.match(get('subtitle-active').textContent, /Subtitle Cat/);
    context.DirectPlayer.stop();
    context.fetch = originalFetch;
    console.log(
      'Passed subtitle fallback: failed OpenSubtitles does not block comparison of compatible Cat versions.',
    );
    // OpenSubtitles API errors must preserve Cat fallback and remain visible in a manual search.
    context.OpenSubtitleSearch = {
      search: async () => {
        throw Object.assign(Error('service unavailable'), { code: 'UPSTREAM_HTTP_503' });
      },
    };
    await context.DirectPlayer.play(
      { id: '59', type: 'movie', title: 'Movie' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    video.duration = 200;
    video.emit('loadedmetadata');
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    assert.match(
      get('subtitle-active').textContent,
      /Subtitle Cat/,
      'API outage must not stop automatic Cat fallback',
    );
    get('subtitle-search-source').value = 'opensubtitles';
    await get('subtitle-search').onclick();
    assert.match(
      get('subtitle-status').textContent,
      /UPSTREAM_HTTP_503/,
      'manual errors not hidden by cached Cat versions',
    );
    context.DirectPlayer.stop();
    console.log(
      'Passed subtitle errors: API failure still tries Cat and manual provider errors stay visible.',
    );
    // Spanish-only list by default; showing other languages is an explicit persisted choice.
    preferences.autoSubtitles = false;
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [{ url: 'https://video.test/languages' }],
      subtitles: [
        { url: 'https://sub.test/spanish', lang: 'es', label: 'Español' },
        { url: 'https://sub.test/latino', lang: 'es-419', label: 'Español latino' },
        { url: 'https://sub.test/english', lang: 'en', label: 'Inglés' },
        { url: 'https://sub.test/french', lang: 'fr', label: 'Francés' },
      ],
    });
    context.fetch = originalFetch;
    await context.DirectPlayer.play(
      { id: '60', type: 'movie', title: 'Idiomas' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    video = get('player').children[0];
    assert.equal(get('subtitle-show-other-languages').checked, false);
    assert.equal(get('subtitle-select').options.length, 3, 'Off plus Spanish and Latino only');
    assert.ok(
      !Array.from(get('subtitle-select').options).some((option) =>
        /Inglés|Francés/.test(option.textContent),
      ),
    );
    get('subtitle-show-other-languages').checked = true;
    get('subtitle-show-other-languages').onchange();
    assert.equal(get('subtitle-select').options.length, 5);
    assert.equal(preferences.showOtherSubtitleLanguages, true);
    assert.ok(
      Array.from(get('subtitle-preference').options).some((option) => option.value === 'en'),
    );
    get('subtitle-select').value = '2';
    await get('subtitle-select').onchange();
    assert.match(get('subtitle-active').textContent, /Inglés/);
    get('subtitle-preference').value = 'en';
    preferences.subtitle = 'en';
    get('subtitle-show-other-languages').checked = false;
    get('subtitle-show-other-languages').onchange();
    assert.equal(get('subtitle-select').value, '');
    assert.equal(
      video.track.cues.length,
      0,
      'hiding other languages also clears an active foreign track',
    );
    assert.equal(get('subtitle-select').options.length, 3);
    assert.equal(preferences.subtitle, 'es-419');
    assert.equal(preferences.showOtherSubtitleLanguages, false);
    assert.ok(
      !Array.from(get('subtitle-preference').options).some((option) => option.value === 'en'),
    );
    context.DirectPlayer.stop();
    console.log(
      'Passed Spanish subtitle filter: default list, opt-in others, persistence, original track IDs, foreign-track Off and Spanish preference reset.',
    );

    // Receiver failures reuse source/provider recovery while keeping the TV's minute.
    let castPayload;
    context.FxCast = {
      update(next) {
        castPayload = { ...castPayload, ...next };
      },
      clear() {
        castPayload = null;
      },
      isRemote: () => true,
    };
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [
        { url: 'https://video.test/1', type: 'hls' },
        { url: 'https://video.test/2', type: 'hls' },
      ],
      subtitles: [],
    });
    preferences.autoSubtitles = false;
    await context.DirectPlayer.play(
      { id: '901', type: 'movie', title: 'Cast recovery' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    latestHls.emit(Hls.Events.LEVEL_LOADED, {
      details: { fragments: [{ initSegment: { url: 'https://video.test/init.mp4' } }] },
    });
    assert.equal(
      castPayload.source.hlsSegmentFormat,
      'fmp4',
      'Cast gets actual fragmented-MP4 metadata from the local player',
    );
    latestHls.emit(Hls.Events.LEVEL_LOADED, {
      details: { fragments: [{ url: 'https://video.test/segment.ts' }] },
    });
    assert.equal(
      castPayload.source.hlsSegmentFormat,
      'ts',
      'TS playlists are not forced to fragmented MP4',
    );
    const beforeCastRecovery = castPayload;
    castPayload.video.currentTime = 7;
    assert.equal(await beforeCastRecovery.onSourceFailure(180, 'TV_START_TIMEOUT'), true);
    assert.equal(castPayload.source.url, 'https://video.test/2');
    assert.equal(castPayload.start, 180, 'receiver time wins over the paused local video');
    assert.equal(
      await beforeCastRecovery.onSourceFailure(99, 'TV_MEDIA_ERROR'),
      false,
      'a stale receiver failure cannot replace the current source',
    );
    context.DirectPlayer.stop();
    assert.equal(await castPayload?.onSourceFailure?.(100, 'TV_MEDIA_ERROR'), undefined);
    console.log(
      'Passed player Cast integration: source fallback at receiver time and stale-failure cancellation.',
    );

    // Quick provider selection preserves the live remote minute and synchronizes both existing selectors.
    const providerOption = create('option');
    providerOption.value = 'royal_champion';
    providerOption.textContent = 'Royal Champion I';
    get('provider-select').append(providerOption);
    get('control-provider-select').append(providerOption.cloneNode(true));
    context.FxCast.target = () => ({ currentTime: 231 });
    await context.DirectPlayer.play(
      { id: '902', type: 'movie', title: 'Provider switch' },
      { season: 1, episode: 1 },
      20,
      () => {},
    );
    assert.equal(await context.DirectPlayer.selectProvider('invalid/provider'), false);
    assert.equal(await context.DirectPlayer.selectProvider('royal_champion'), true);
    assert.equal(castPayload.start, 231);
    assert.equal(get('provider-select').value, 'royal_champion');
    assert.equal(get('control-provider-select').value, 'royal_champion');
    assert.equal(preferences.provider, 'royal_champion');
    context.DirectPlayer.stop();
    console.log(
      'Passed quick provider switch: remote position, preference and both settings selectors stay synchronized.',
    );

    // Restore a title's provider, explicit subtitles Off and appearance independently of global preferences.
    context.FxResume = createPlaybackState(context);
    let appearanceRestored;
    context.CaptionSettings.restore = (value) => (appearanceRestored = value);
    context.CaptionSettings.getAppearance = () => appearanceRestored || {};
    const providersUsed = [];
    context.NativeSources.resolve = async (m, e, p) => {
      providersUsed.push(p);
      return {
        provider: p || 'miner',
        sources: [
          { url: 'https://video.test/other', type: 'hls', sourceId: 'b'.repeat(32) },
          { url: 'https://video.test/resume', type: 'hls', sourceId: 'a'.repeat(32) },
        ],
        subtitles: [],
      };
    };
    const savedResume = {
      resumeSource: 'a'.repeat(32),
      provider: 'royal_champion',
      subtitle: { enabled: false },
      subtitlePreference: 'es',
      autoSubtitles: false,
      offset: 3,
      rate: 1.04,
      appearance: { size: 34, color: '#ffff00', vertical: 16, position: 'top' },
    };
    let savedState;
    await context.DirectPlayer.play(
      { id: '903', type: 'movie', title: 'Resume' },
      { season: 1, episode: 1 },
      222,
      () => {},
      { resume: savedResume, onSettings: (state) => (savedState = state) },
    );
    video = get('player').children[0];
    video.duration = 1000;
    video.emit('loadedmetadata');
    await new Promise((r) => setImmediate(r));
    assert.equal(video.currentTime, 222);
    assert.equal(providersUsed[0], 'royal_champion');
    assert.equal(savedState.resumeSource, 'a'.repeat(32));
    assert.equal(get('source-select').value, '1');
    assert.equal(get('subtitle-select').value, '');
    assert.equal(get('subtitle-offset').value, '3');
    assert.equal(get('subtitle-rate').value, '104');
    assert.equal(appearanceRestored.size, 34);
    assert.equal(savedState.subtitle.enabled, false);
    // Exact Cat restoration still applies when automatic subtitles are disabled.
    context.SubtitleCatSearch = {
      load: async () => ({
        path: '/subs/1/Chosen-es.srt',
        version: 'Elegida',
        text: '1\n00:00:01,000 --> 00:00:03,000\nRestaurado',
        language: 'es',
      }),
    };
    await context.DirectPlayer.play(
      { id: '904', type: 'movie', title: 'Cat resume' },
      { season: 1, episode: 1 },
      100,
      () => {},
      {
        resume: {
          ...savedResume,
          subtitle: {
            enabled: true,
            source: 'subtitlecat',
            path: '/subs/1/Chosen-es.srt',
            label: 'Cat elegida',
            lang: 'es',
          },
        },
      },
    );
    video = get('player').children[0];
    video.emit('loadedmetadata');
    await new Promise((r) => setImmediate(r));
    assert.match(get('subtitle-active').textContent, /Subtitle Cat/);
    assert.equal(video.track.cues[0].text, 'Restaurado');
    // Preferred provider failure falls back at the same minute instead of hanging.
    context.NativeSources.resolve = async (m, e, p) => {
      if (p === 'royal_champion') throw Error('sin fuente');
      return {
        provider: 'miner',
        sources: [{ url: 'https://video.test/fallback', type: 'hls' }],
        subtitles: [],
      };
    };
    await context.DirectPlayer.play(
      { id: '905', type: 'movie', title: 'Resume fallback' },
      { season: 1, episode: 1 },
      333,
      () => {},
      { resume: savedResume },
    );
    video = get('player').children[0];
    video.duration = 1000;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 333);
    assert.equal(context.DirectPlayer.getPlaybackState().provider, 'miner');
    context.DirectPlayer.stop();
    const retiredProviderLookups = [];
    context.NativeSources.resolve = async (m, e, p) => {
      retiredProviderLookups.push(p);
      return { provider: 'giant', sources: [{ url: 'https://video.test/retired-resume' }] };
    };
    await context.DirectPlayer.play(
      { id: '905', type: 'movie', title: 'Resume retired provider' },
      { season: 1, episode: 1 },
      334,
      () => {},
      { resume: { ...savedResume, provider: 'miner_xix' } },
    );
    video = get('player').children[0];
    video.duration = 1000;
    video.emit('loadedmetadata');
    assert.equal(video.currentTime, 334);
    assert.deepEqual(retiredProviderLookups, ['']);
    assert.equal(await context.DirectPlayer.selectProvider('miner'), false);
    assert.equal(preferences.provider, '');
    context.DirectPlayer.stop();
    console.log(
      'Passed resume integration: exact position/provider, subtitles Off, saved style/timing, manual Cat restoration and expired-provider fallback.',
    );

    // Restore the exact OpenSubtitles file even when search ordering changes.
    context.location = { origin: 'https://frangaflix.test' };
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [{ url: 'https://video.test/open-resume', type: 'hls' }],
      subtitles: [],
    });
    context.OpenSubtitleSearch = {
      search: async () => ({
        subtitles: ['111', '222'].map((id) => ({
          url:
            '/api/opensubtitles/load?url=' +
            encodeURIComponent('https://subs1.strem.io/file/' + id),
          label: 'Versión ' + id,
          lang: 'es',
          source: 'opensubtitles-v3-stremio',
        })),
      }),
    };
    await context.DirectPlayer.play(
      { id: '906', type: 'movie', title: 'Open resume', imdb: 'tt0133093' },
      { season: 1, episode: 1 },
      90,
      () => {},
      {
        resume: {
          ...savedResume,
          provider: 'miner',
          subtitle: {
            enabled: true,
            source: 'opensubtitles-v3-stremio',
            fileId: '222',
            imdb: 'tt0133093',
            lang: 'es',
            label: 'Versión 222',
          },
        },
      },
    );
    video = get('player').children[0];
    video.emit('loadedmetadata');
    for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
    assert.match(get('subtitle-active').textContent, /Versión 222/);
    assert.equal(context.DirectPlayer.getPlaybackState().subtitle.fileId, '222');
    context.DirectPlayer.stop();
    console.log(
      'Passed exact OpenSubtitles restoration despite reordered results and automatic subtitles disabled.',
    );

    // Rich next-episode prompt: verified episode, bounded countdown and cancellation.
    context.FxCast = null;
    preferences.autoNext = true;
    preferences.autoSubtitles = false;
    let nextClicks = 0;
    const endedOffers = [];
    get('next').onclick = () => nextClicks++;
    context.FxMetadata = {
      safeImage: (value) => (value?.startsWith('https://image.tmdb.org/') ? value : ''),
    };
    context.FxGetNext = () => ({
      season: 2,
      episode: 1,
      title: 'El regreso',
      image: 'https://image.tmdb.org/t/p/w500/test.jpg',
      runtime: '24 min',
    });
    async function endedEpisode(id) {
      await context.DirectPlayer.play(
        { id, type: 'tv', title: 'Serie' },
        { season: 1, episode: 10 },
        0,
        () => {},
        { onEpisodeEnded: (next) => endedOffers.push(next) },
      );
      const v = get('player').children[0];
      v.duration = 200;
      v.emit('ended');
      return v;
    }
    let ended = await endedEpisode('1001');
    assert.equal(endedOffers[0].episode, 1, 'ending a series offers the confirmed next episode');
    assert.equal(get('next-episode-title').textContent, 'El regreso');
    assert.equal(get('next-episode-image').hidden, false);
    assert.equal(get('next-episode-countdown').value, 10);
    const countdown = [...intervals.values()].at(-1);
    countdown();
    assert.equal(get('next-episode-countdown').value, 9);
    ended.emit('ended');
    assert.equal(
      get('next-episode-countdown').value,
      9,
      'duplicate ended cannot restart countdown',
    );
    get('next-episode-cancel').click();
    for (let i = 0; i < 12; i++) countdown();
    assert.equal(nextClicks, 0, 'cancellation prevents auto-advance');
    ended.emit('ended');
    assert.equal(
      get('next-episode-prompt').hidden,
      true,
      'duplicate Cast ended cannot reopen cancelled prompt',
    );
    ended = await endedEpisode('1002');
    const auto = [...intervals.values()].at(-1);
    for (let i = 0; i < 10; i++) auto();
    assert.equal(nextClicks, 1);
    get('next-episode-now').click();
    assert.equal(nextClicks, 1, 'advance is single-use');
    preferences.autoNext = false;
    await endedEpisode('1003');
    assert.equal(get('next-episode-countdown').hidden, true);
    get('next-episode-now').click();
    assert.equal(nextClicks, 2, 'manual next still works with autoplay off');
    preferences.autoNext = true;
    ended = await endedEpisode('1004');
    ended.emit('play');
    assert.equal(
      get('next-episode-prompt').hidden,
      true,
      'replaying current episode cancels the prompt',
    );
    await endedEpisode('1005');
    const stale = [...intervals.values()].at(-1);
    context.DirectPlayer.stop();
    for (let i = 0; i < 12; i++) stale();
    assert.equal(nextClicks, 2, 'leaving cancels countdown');
    get('fx-marathon').checked = true;
    get('fx-marathon').onchange();
    get('fx-sleep').value = 'episodes2';
    const firstMarathon = await endedEpisode('1101');
    assert.equal(get('next-episode-countdown').value, 3);
    assert.equal(get('fx-sleep').value, 'end');
    firstMarathon.emit('ended');
    assert.equal(get('fx-sleep').value, 'end');
    const fast = [...intervals.values()].at(-1);
    for (let i = 0; i < 3; i++) fast();
    assert.equal(nextClicks, 3);
    const lastMarathon = await endedEpisode('1102');
    lastMarathon.emit('ended');
    assert.equal(get('fx-sleep').value, '0');
    assert.equal(get('next-episode-prompt').hidden, true);
    get('fx-marathon').checked = false;
    get('fx-marathon').onchange();
    context.FxGetNext = () => null;
    await endedEpisode('1006');
    assert.equal(get('next-episode-prompt').hidden, true);
    assert.match(get('player-status').textContent, /último episodio/);
    context.DirectPlayer.stop();
    context.FxGetNext = () => undefined;
    await endedEpisode('1007');
    assert.equal(
      get('next-episode-prompt').hidden,
      true,
      'missing metadata cannot invent a next episode',
    );
    context.DirectPlayer.stop();
    console.log(
      'Passed next episode: title/image, season boundary, 10-second countdown, cancel, manual choice, replay, duplicate Cast events, cleanup and last/unknown episode.',
    );
    // A late OpenSubtitles search cannot abort or visually clear a manually selected Cat version.
    preferences.autoSubtitles = false;
    get('provider-select').value = '';
    context.NativeSources.resolve = async () => ({
      provider: 'miner',
      sources: [{ url: 'https://video.test/captions-race', type: 'hls' }],
      subtitles: [],
      additional: Promise.resolve([
        { url: 'https://video.test/captions-alternative', type: 'hls', quality: '720p' },
      ]),
    });
    let finishOpen, finishCat;
    context.OpenSubtitleSearch = { search: () => new Promise((r) => (finishOpen = r)) };
    context.SubtitleCatSearch = {
      search: async () => [
        { path: '/subs/1418/Harry.html', title: 'Harry Potter 2001', confident: true },
      ],
      load: () => new Promise((r) => (finishCat = r)),
    };
    await context.DirectPlayer.play(
      { id: '671', type: 'movie', title: 'Harry Potter', imdb: 'tt0241527' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      get('source-select').options.length,
      2,
      'una respuesta posterior agrega alternativas sin reiniciar el video',
    );
    video = get('player').children[0];
    get('subtitle-search-source').value = 'all';
    const pendingSearch = get('subtitle-search').onclick();
    await new Promise((r) => setImmediate(r));
    get('subtitle-select').value = '0';
    const pendingCaption = get('subtitle-select').onchange();
    get('subtitle-show-other-languages').checked = true;
    get('subtitle-show-other-languages').onchange();
    assert.equal(
      get('subtitle-select').value,
      '0',
      'refreshing language options keeps the downloading version selected',
    );
    finishOpen({
      candidates: [],
      title: { title: 'Harry Potter' },
      subtitles: [
        {
          url: 'https://sub.test/late',
          lang: 'es',
          label: 'Otra versión',
          source: 'opensubtitles-v3-stremio',
        },
      ],
    });
    await pendingSearch;
    assert.equal(
      get('subtitle-select').value,
      '0',
      'pending selection survives refresh of the list',
    );
    finishCat({
      path: '/subs/1418/Harry-es.srt',
      lang: 'es',
      version: 'Harry',
      text: '1\n00:00:01,000 --> 00:00:03,000\nHarry en español',
    });
    await pendingCaption;
    assert.equal(video.track.cues[0].text, 'Harry en español');
    assert.match(get('subtitle-active').textContent, /Subtitle Cat/);
    // Missing translated files report the real reason and keep the previous active captions.
    context.SubtitleCatSearch = {
      search: async () => [
        { path: '/subs/1418/Unavailable.html', title: 'Otra versión', confident: true },
      ],
      load: async () => {
        throw Object.assign(Error('No Spanish'), { code: 'CAT_NO_SPANISH' });
      },
    };
    get('subtitle-search-source').value = 'subtitlecat';
    await get('subtitle-search').onclick();
    const missing = Array.from(get('subtitle-select').options).find((o) =>
      /Otra versión/.test(o.textContent),
    );
    get('subtitle-select').value = missing.value;
    await get('subtitle-select').onchange();
    assert.match(get('subtitle-status').textContent, /todavía no tiene una descarga en español/);
    assert.equal(
      video.track.cues[0].text,
      'Harry en español',
      'failed versions retain working subtitles',
    );
    context.DirectPlayer.stop();
    console.log(
      'Passed subtitle races: late searches preserve manual Cat download and selection; missing Spanish translations preserve active captions with a precise error.',
    );
  });
});
