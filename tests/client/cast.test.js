// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createCast } from '../../src/client/features/cast/index.js';
import { createSources } from '../../src/client/features/player/sources.js';
import { browserFixture } from '../helpers/browser.js';

function fixture(available = true, directFallback = false) {
  const { document, get: el } = browserFixture();
  const loads = [],
    commands = [],
    scripts = [],
    timers = new Map();
  let options = 0,
    requests = 0,
    current = null,
    timerId = 0,
    listener,
    receiver,
    failLoad = false,
    rejectOnce = false,
    hangLoad = false,
    mediaAvailable = true,
    rejectText = false;
  class RemotePlayer {
    constructor() {
      Object.assign(this, {
        isConnected: true,
        isMediaLoaded: true,
        currentTime: 123,
        duration: 500,
        isPaused: false,
        volumeLevel: 0.8,
        isMuted: false,
      });
      receiver = this;
    }
  }
  class RemotePlayerController {
    constructor(player) {
      this.player = player;
    }
    addEventListener(type, fn) {
      listener = fn;
    }
    seek() {
      commands.push(['seek', this.player.currentTime]);
    }
    setVolumeLevel() {
      commands.push(['volume', this.player.volumeLevel]);
    }
    muteOrUnmute() {
      this.player.isMuted = !this.player.isMuted;
      commands.push(['mute', this.player.isMuted]);
    }
    playOrPause() {
      this.player.isPaused = !this.player.isPaused;
      commands.push(['paused', this.player.isPaused]);
    }
  }
  const mediaSession = {
    activeTrackIds: [2],
    setPlaybackRate(value) {
      commands.push(['speed', value]);
    },
    editTracksInfo(request, ok) {
      commands.push(['tracks', request.activeTrackIds]);
      this.activeTrackIds = request.activeTrackIds;
      ok();
    },
  };
  const session = {
    loadMedia: async (request) => {
      loads.push(JSON.parse(JSON.stringify(request)));
      if (rejectOnce) {
        rejectOnce = false;
        throw { code: 'LOAD_MEDIA_FAILED' };
      }
      if (rejectText && request.media.tracks?.length) throw { code: 'TRACK_REJECTED' };
      if (failLoad) throw { code: 'LOAD_MEDIA_FAILED' };
      if (hangLoad) return new Promise(() => {});
      mediaSession.media = { contentId: request.media.contentId };
    },
    getMediaSession: () => (mediaAvailable ? mediaSession : null),
    getCastDevice: () => ({ friendlyName: 'Mi Box Xiaomi' }),
  };
  const castContext = {
    setOptions() {
      options++;
    },
    addEventListener() {},
    getCurrentSession: () => current,
    requestSession: async () => {
      requests++;
      current = session; /* Real CAF resolves void, not a CastSession. */
    },
    endCurrentSession() {
      current = null;
      commands.push(['disconnect']);
    },
  };
  class MediaInfo {
    constructor(url, type) {
      this.contentId = url;
      this.contentType = type;
    }
  }
  class LoadRequest {
    constructor(media) {
      this.media = media;
    }
  }
  const sdk = {
    cast: {
      framework: {
        CastContext: { getInstance: () => castContext },
        CastContextEventType: { CAST_STATE_CHANGED: 'state' },
        RemotePlayerEventType: { ANY_CHANGE: 'any' },
        RemotePlayer,
        RemotePlayerController,
      },
    },
    chrome: {
      cast: {
        AutoJoinPolicy: { ORIGIN_SCOPED: 'origin' },
        ErrorCode: { CANCEL: 'cancel' },
        media: {
          MediaInfo,
          LoadRequest,
          GenericMediaMetadata: class {},
          TextTrackStyle: class {},
          EditTracksInfoRequest: class {
            constructor(ids) {
              this.activeTrackIds = ids;
            }
          },
          Track: class {
            constructor(id, type) {
              this.trackId = id;
              this.type = type;
            }
          },
          TrackType: { TEXT: 'TEXT' },
          TextTrackType: { SUBTITLES: 'SUBTITLES' },
        },
      },
    },
  };
  const ctx = {
    AbortSignal,
    document,
    location: { origin: 'https://frangaflix.pages.dev' },
    URL,
    URLSearchParams,
    fetch: async (path, options) => {
      assert.equal(path, '/api/cast/prepare');
      assert.equal(options.method, 'POST');
      return Response.json({
        url: 'https://frangaflix.pages.dev/api/cast/media?ticket=signed',
        ticket: 'signed',
        ...(directFallback
          ? {
              fallbackUrl:
                'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
            }
          : {}),
      });
    },
    setTimeout: (fn) => {
      timers.set(++timerId, fn);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
    NativeSources: { kind: () => 'hls' },
  };
  ctx.window = ctx;
  if (available) Object.assign(ctx, sdk);
  document.head.append = (script) => scripts.push(script);
  ctx.FxCast = createCast(
    {
      get sources() {
        return ctx.NativeSources;
      },
      get controls() {
        return ctx.FxControls;
      },
      get servers() {
        return ctx.FxServerMenu;
      },
      get settings() {
        return ctx.FxSettingsMenu;
      },
    },
    ctx,
  );
  for (const [id, fn] of timers) {
    timers.delete(id);
    fn();
  }
  return {
    rejectTextTracks() {
      rejectText = true;
    },
    missingMedia() {
      mediaAvailable = false;
      Object.assign(receiver, { isMediaLoaded: false, isPaused: true, playerState: 'IDLE' });
    },
    acceptLoad() {
      failLoad = false;
    },
    loadedMedia() {
      mediaAvailable = true;
      Object.assign(receiver, { isMediaLoaded: true, isPaused: false, playerState: 'PLAYING' });
    },
    hangLoad() {
      hangLoad = true;
    },
    failLoad() {
      failLoad = true;
    },
    failNextLoad() {
      rejectOnce = true;
    },
    ctx,
    el,
    loads,
    commands,
    scripts,
    sdk,
    mediaSession,
    fire: () => listener?.(),
    async flush() {
      for (const [id, fn] of timers) {
        timers.delete(id);
        fn();
      }
      await new Promise((r) => setImmediate(r));
    },
    get receiver() {
      return receiver;
    },
    get options() {
      return options;
    },
    get requests() {
      return requests;
    },
  };
}

describe('cast', () => {
  it('CAST-H01 envía primero el proxy público con minuto y subtítulo', async () => {
    const f = fixture(true, true);
    const source = {
      url: 'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
    };
    f.ctx.FxCast.update({
      source,
      video: { currentTime: 87, pause() {} },
      subtitles: [{ source: 'subtitlecat', path: '/subs/1/Prueba-es.srt', lang: 'es' }],
      selectedSubtitle: '0',
    });
    await f.ctx.FxCast.cast();
    assert.equal(f.loads[0].media.contentId, source.url);
    assert.equal(f.loads[0].currentTime, 87);
    assert.equal(f.loads[0].autoplay, true);
    assert.equal(f.loads[0].media.tracks.length, 1);
    assert.equal(f.ctx.FxCast.diagnostics().route, 'direct');
    assert.equal(f.ctx.FxCast.diagnostics().transportRetried, false);
  });

  it('CAST-N01 conserva el pase de las fuentes internas protegidas', async () => {
    const f = fixture();
    f.ctx.FxCast.update({
      source: { url: 'https://frangaflix.pages.dev/api/frame/media?path=protected' },
      video: { currentTime: 41, pause() {} },
    });
    await f.ctx.FxCast.cast();
    assert.equal(f.loads.length, 1);
    assert.equal(
      f.loads[0].media.contentId,
      'https://frangaflix.pages.dev/api/cast/media?ticket=signed',
    );
    assert.equal(f.ctx.FxCast.diagnostics().route, 'authorized');
  });

  it('CAST-S03 agota dos transportes sin volver al primero', async () => {
    const f = fixture(true, true);
    f.failLoad();
    let failures = 0;
    f.ctx.FxCast.update({
      source: {
        url: 'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
      },
      video: { currentTime: 63, pause() {} },
      onSourceFailure: () => {
        failures++;
        return false;
      },
    });
    await f.ctx.FxCast.cast();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(f.loads.length, 2);
    assert.match(f.loads[0].media.contentId, /spatula/);
    assert.match(f.loads[1].media.contentId, /\/api\/cast\/media/);
    assert.equal(failures, 1);
    assert.equal(f.ctx.FxCast.diagnostics().transportRetried, true);
  });

  it('CAST-S04 renueva subtítulos conservando el puente que funcionó', async () => {
    const f = fixture(true, true);
    f.failNextLoad();
    let prepares = 0;
    f.ctx.fetch = async () =>
      Response.json({
        url: 'https://frangaflix.pages.dev/api/cast/media?ticket=signed-' + ++prepares,
        ticket: 'signed-' + prepares,
        fallbackUrl:
          'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
      });
    const payload = {
      source: {
        url: 'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
      },
      video: { currentTime: 42, pause() {} },
      subtitles: [{ url: 'https://sub.test/es.srt', lang: 'es' }],
      selectedSubtitle: '0',
    };
    f.ctx.FxCast.update(payload);
    await f.ctx.FxCast.cast();
    f.loadedMedia();
    f.fire();
    f.receiver.currentTime = 166;
    f.receiver.isPaused = true;
    f.receiver.playerState = 'PAUSED';
    f.ctx.FxCast.update({
      ...payload,
      subtitles: [{ url: 'https://sub.test/es-otra.srt', lang: 'es' }],
    });
    await f.flush();
    assert.equal(prepares, 2);
    assert.equal(f.loads.length, 3);
    assert.equal(
      f.loads[2].media.contentId,
      'https://frangaflix.pages.dev/api/cast/media?ticket=signed-2',
    );
    assert.equal(f.loads[2].currentTime, 166);
    assert.equal(f.loads[2].autoplay, false);
    assert.equal(f.loads[2].media.tracks.length, 1);
  });

  it('conserva los casos de regresión existentes', async () => {
    const f = fixture();
    let paused = 0,
      progress = [],
      ended = 0;
    const video = {
      currentTime: 123,
      paused: false,
      pause() {
        paused++;
      },
    };
    assert.equal(f.ctx.FxCast.initialize(), true);
    assert.equal(f.ctx.FxCast.initialize(), true);
    assert.equal(f.options, 1);
    f.ctx.FxCast.update({
      source: { url: 'https://example.test/movie.m3u8' },
      media: { title: 'Prueba' },
      episode: { season: 1, episode: 2 },
      video,
      onProgress: (...args) => progress.push(args),
      onEnded: () => ended++,
    });
    await f.ctx.FxCast.cast();
    assert.equal(f.requests, 1);
    assert.equal(f.loads.length, 1);
    assert.equal(f.loads[0].currentTime, 123);
    assert.match(f.loads[0].media.contentId, /api\/cast\/media/);
    assert.equal(f.loads[0].autoplay, true);
    assert.ok(paused);
    assert.equal(f.ctx.FxCast.isRemote(video), true);
    const target = f.ctx.FxCast.target(video);
    target.pause();
    assert.deepEqual(f.commands.at(-1), ['paused', true]);
    target.play();
    assert.deepEqual(f.commands.at(-1), ['paused', false]);
    target.currentTime = 180;
    assert.deepEqual(f.commands.at(-1), ['seek', 180]);
    target.volume = 0.4;
    assert.deepEqual(f.commands.at(-1), ['volume', 0.4]);
    target.muted = true;
    assert.deepEqual(f.commands.at(-1), ['mute', true]);
    target.playbackRate = 1.5;
    assert.deepEqual(f.commands.at(-1), ['speed', 1.5]);
    f.fire();
    assert.deepEqual(progress.at(-1), [180, 500]);
    assert.equal(f.el('quality-select').disabled, true);
    assert.equal(f.el('audio-select').disabled, true);
    f.ctx.FxCast.update({
      source: { url: 'https://example.test/movie.m3u8' },
      media: { title: 'Prueba' },
      video,
      subtitles: [
        { source: 'subtitlecat', path: '/subs/1/Prueba-es.srt', lang: 'es', label: 'Cat' },
      ],
      selectedSubtitle: '0',
    });
    await f.flush();
    assert.match(
      f.loads.at(-1).media.tracks[0].trackContentId,
      /api\/cast\/subtitle\?ticket=signed/,
    );
    assert.equal(f.loads.at(-1).currentTime, 180);
    assert.equal(f.loads.at(-1).autoplay, true);
    f.ctx.FxCast.update({
      source: { url: 'https://example.test/movie.m3u8' },
      media: { title: 'Prueba' },
      video,
      subtitles: [],
      selectedSubtitle: '',
    });
    await f.flush();
    assert.equal(f.loads.at(-1).media.tracks, undefined, 'Off removes remote subtitles');
    f.receiver.mediaInfo = {
      tracks: [
        { trackId: 2, type: 'AUDIO', name: 'Inglés' },
        { trackId: 3, type: 'AUDIO', name: 'Español' },
      ],
    };
    f.fire();
    assert.equal(f.el('audio-select').disabled, false);
    f.ctx.FxCast.setAudio('cast:3');
    assert.deepEqual(f.commands.at(-1), ['tracks', [3]]);
    f.receiver.playerState = 'PLAYING';
    f.fire();
    f.mediaSession.idleReason = 'FINISHED';
    f.receiver.playerState = 'IDLE';
    f.fire();
    f.fire();
    assert.equal(ended, 1, 'remote end fires once');
    f.ctx.FxCast.update({
      source: { url: 'https://example.test/next.m3u8' },
      media: { title: 'Next' },
      video,
      start: 0,
    });
    await f.flush();
    assert.equal(
      f.loads.at(-1).currentTime,
      0,
      'next episode does not inherit previous episode position',
    );

    f.failLoad();
    const beforeFailure = f.loads.length;
    f.ctx.FxCast.update({ source: { url: 'https://example.test/fail.m3u8' }, video });
    await f.flush();
    await f.flush();
    assert.equal(f.loads.length, beforeFailure + 1, 'receiver rejection must not loop forever');
    assert.match(f.el('player-status').textContent, /LOAD_MEDIA_FAILED/);
    f.ctx.FxCast.disconnect();
    assert.equal(f.ctx.FxCast.isRemote(video), false);
    assert.equal(video.currentTime, 180);
    assert.equal(f.el('quality-select').disabled, false);
    f.ctx.FxCast.clear();
    await f.ctx.FxCast.cast();
    assert.match(f.el('player-status').textContent, /Reproducir/);
    const late = fixture(false);
    assert.equal(late.scripts.length, 1);
    late.ctx.FxCast.update({ source: { url: 'https://example.test/movie.mp4' } });
    await late.ctx.FxCast.cast();
    assert.match(late.el('player-status').textContent, /no está disponible/);
    Object.assign(late.ctx, late.sdk);
    assert.equal(late.ctx.FxCast.initialize(), true);
    await late.ctx.FxCast.cast();
    assert.equal(late.loads.length, 1);
    console.log(
      'Passed Cast: void session request, authorized media, local pause, remote transport/volume/speed/progress, captions/Off, restricted settings, disconnect/resume and delayed SDK.',
    );

    const timeout = fixture();
    timeout.hangLoad();
    timeout.ctx.FxCast.update({
      source: { url: 'https://example.test/hanging.mp4' },
      video: { currentTime: 0, paused: false, pause() {} },
    });
    const waiting = timeout.ctx.FxCast.cast();
    await new Promise((r) => setImmediate(r));
    await timeout.flush();
    await waiting;
    assert.match(timeout.el('player-status').textContent, /CAST_LOAD_TIMEOUT/);
    assert.equal(timeout.ctx.FxCast.isRemote(), false);
    assert.deepEqual(timeout.commands.at(-1), ['disconnect']);
    console.log(
      'Passed Cast timeout: non-responsive receiver reports a code and disconnects instead of loading forever.',
    );
    // Use real source classification: providers normalize types to 'mp4'/'hls', not MIME strings.
    const formats = fixture();
    formats.ctx.NativeSources = createSources({}, formats.ctx);
    formats.ctx.FxCast.update({
      source: { url: 'https://example.test/file', type: 'mp4' },
      media: { title: 'MP4' },
      video: { currentTime: 0, paused: false, pause() {} },
    });
    await formats.ctx.FxCast.cast();
    assert.equal(formats.loads[0].media.contentType, 'video/mp4');
    assert.equal(formats.loads[0].media.streamType, 'BUFFERED');
    assert.equal(
      formats.ctx.FxCast.mediaType({ url: 'https://example.test/video', type: 'hls' }),
      'application/x-mpegurl',
    );
    formats.receiver.isMediaLoaded = false;
    formats.receiver.playerState = 'IDLE';
    formats.fire();
    assert.equal(
      formats.ctx.FxCast.target().paused,
      true,
      'unloaded receiver must not display playing',
    );
    console.log(
      'Passed Cast MIME: actual provider mp4/hls kinds mapped to MIME types; explicit buffered stream and unloaded receiver stays paused.',
    );

    // A connected receiver can have no media session and report isPaused=true indefinitely.
    const empty = fixture();
    empty.missingMedia();
    let emptyRecoveries = [];
    empty.ctx.FxCast.update({
      source: { url: 'https://example.test/empty.m3u8' },
      video: { currentTime: 64, pause() {} },
      onSourceFailure: (position, code) => {
        emptyRecoveries.push({ position, code });
        return false;
      },
    });
    await empty.ctx.FxCast.cast();
    await empty.flush();
    assert.equal(emptyRecoveries.length, 1);
    assert.equal(emptyRecoveries[0].position, 64);
    assert.equal(emptyRecoveries[0].code, 'TV_START_TIMEOUT');
    assert.equal(
      empty.commands.some((command) => command[0] === 'disconnect'),
      false,
      'startup recovery keeps the Cast session',
    );
    assert.equal(
      empty.ctx.FxCast.target().currentTime,
      64,
      'stale receiver time cannot replace the intended position',
    );
    const recovery = fixture();
    recovery.missingMedia();
    recovery.failLoad();
    let attempts = [];
    const recoverSource = (position, code) => {
      attempts.push({ position, code });
      recovery.acceptLoad();
      recovery.ctx.FxCast.update({
        source: { url: 'https://example.test/compatible.mp4' },
        video: { currentTime: 0, pause() {} },
        start: position,
        onSourceFailure: recoverSource,
      });
      return true;
    };
    recovery.ctx.FxCast.update({
      source: { url: 'https://example.test/rejected.m3u8' },
      video: { currentTime: 90, pause() {} },
      onSourceFailure: recoverSource,
    });
    await recovery.ctx.FxCast.cast();
    await new Promise((r) => setImmediate(r));
    assert.equal(attempts.length, 1);
    assert.equal(recovery.loads.length, 2);
    assert.equal(recovery.loads[1].currentTime, 90);
    assert.equal(
      recovery.loads[1].autoplay,
      true,
      'an unloaded receiver paused flag cannot pause the replacement source',
    );
    assert.equal(recovery.requests, 1);
    assert.equal(
      recovery.commands.some((command) => command[0] === 'disconnect'),
      false,
    );
    recovery.loadedMedia();
    recovery.fire();
    await recovery.flush();
    assert.equal(attempts.length, 1, 'a playing receiver does not trigger startup recovery');
    const bounded = fixture();
    bounded.missingMedia();
    bounded.failLoad();
    let retryCount = 0;
    const retry = (position) => {
      retryCount++;
      bounded.ctx.FxCast.update({
        source: { url: 'https://example.test/failure-' + retryCount + '.mp4' },
        video: { currentTime: 0, pause() {} },
        start: position,
        onSourceFailure: retry,
      });
      return true;
    };
    bounded.ctx.FxCast.update({
      source: { url: 'https://example.test/failure-0.mp4' },
      video: { currentTime: 12, pause() {} },
      onSourceFailure: retry,
    });
    await bounded.ctx.FxCast.cast();
    for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
    assert.equal(bounded.loads.length, 4, 'receiver failures cannot cycle through sources forever');
    assert.match(bounded.el('player-status').textContent, /Elegí otra fuente/);
    console.log(
      'Passed Cast recovery: missing/paused media session, preserved position/autoplay, connected-session fallback, playing receiver and bounded retries.',
    );

    assert.ok(
      f.ctx.FxCast.compatibilityRank({ quality: '1080p', codecs: 'avc1.640028,mp4a.40.2' }) <
        f.ctx.FxCast.compatibilityRank({ quality: '2160p', codecs: 'hvc1.1.6.L153.B0,ec-3' }),
      'recovery prioritizes common TV codecs and resolution without discarding other sources',
    );

    const fmp4 = fixture();
    fmp4.ctx.FxCast.update({
      source: { url: 'https://example.test/master.m3u8', server: 'Miner XIX' },
      video: { currentTime: 30, pause() {} },
    });
    await fmp4.ctx.FxCast.cast();
    assert.equal(fmp4.loads[0].media.hlsSegmentFormat, 'fmp4');
    assert.equal(fmp4.loads[0].media.hlsVideoSegmentFormat, 'fmp4');
    assert.equal(fmp4.loads[0].media.contentType, 'application/x-mpegurl');
    assert.equal(
      fmp4.ctx.FxCast.segmentFormat({
        url: 'https://example.test/list.m3u8',
        server: 'Miner XIX',
        hlsSegmentFormat: 'ts',
      }),
      'ts',
      'observed TS segments override the provider hint',
    );
    fmp4.receiver.playerState = 'PLAYING';
    fmp4.fire();
    const panel = fmp4.el('player').querySelector('#cast-panel');
    assert.equal(panel.children[1].textContent, 'Transmitiendo a Mi Box Xiaomi');
    fmp4.receiver.playerState = 'PAUSED';
    fmp4.receiver.isPaused = true;
    fmp4.fire();
    assert.equal(panel.children[1].textContent, 'Pausado en Mi Box Xiaomi');
    const captions = fixture();
    captions.rejectTextTracks();
    captions.ctx.FxCast.update({
      source: { url: 'https://example.test/stream.m3u8' },
      video: { currentTime: 76, pause() {} },
      subtitles: [{ source: 'subtitlecat', path: '/subs/1/Test-es.srt', lang: 'es' }],
      selectedSubtitle: '0',
    });
    await captions.ctx.FxCast.cast();
    assert.equal(captions.loads.length, 2, 'retry the same stream without rejected text tracks');
    assert.equal(captions.loads[1].currentTime, 76);
    assert.equal(captions.loads[1].media.tracks.length, 0);
    assert.match(captions.el('player-status').textContent, /sin subtítulos/);
    await captions.flush();
    assert.equal(captions.loads.length, 2, 'dropped captions must not cause a reload loop');
    console.log(
      'Passed Cast interoperability: fMP4 audio/video hints, TS override, device name/state and one stream-only retry for rejected subtitles.',
    );

    const native = fixture();
    native.el('subtitle-offset').value = '2';
    native.el('subtitle-rate').value = '104';
    native.el('caption-color').value = '#ffffff';
    const nativeVideo = { currentTime: 55, pause() {} };
    const nativePayload = (url) => ({
      source: { url: 'https://example.test/stream.m3u8' },
      video: nativeVideo,
      subtitles: [{ source: 'native', url, language: 'Spanish', format: 'srt' }],
      selectedSubtitle: '0',
    });
    native.ctx.FxCast.update(nativePayload('https://captions.test/first.srt'));
    await native.ctx.FxCast.cast();
    assert.equal(native.loads[0].media.tracks[0].trackContentId, 'https://captions.test/first.srt');
    assert.equal(native.loads[0].media.tracks[0].trackContentType, 'application/x-subrip');
    assert.equal(native.loads[0].media.tracks[0].language, 'es');
    assert.equal(native.loads[0].media.textTrackStyle.foregroundColor, '#ffffffff');
    assert.equal(native.el('subtitle-offset').disabled, false);
    native.ctx.FxCast.update(nativePayload('https://captions.test/second.srt'));
    await native.flush();
    assert.equal(
      native.loads.length,
      2,
      'changing native subtitle URL triggers a new authorized load',
    );
    assert.equal(native.loads[1].currentTime, 123);
    console.log(
      'Passed provider Cast captions: direct SRT URL, BCP-47 language, RGBA color and native subtitle change detection.',
    );

    const transport = fixture(true, true);
    transport.failLoad();
    transport.ctx.FxCast.update({
      source: {
        url: 'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
      },
      video: { currentTime: 66, pause() {} },
    });
    await transport.ctx.FxCast.cast();
    assert.equal(
      transport.loads.length,
      2,
      'public transport gets one authorized fallback before failing',
    );
    assert.match(transport.loads[1].media.contentId, /\/api\/cast\/media/);
    assert.equal(transport.loads[1].currentTime, 66);

    const pendingTransport = fixture(true, true);
    pendingTransport.missingMedia();
    pendingTransport.ctx.FxCast.update({
      source: {
        url: 'https://spatula.hybrows.workers.dev/?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8',
      },
      video: { currentTime: 44, pause() {} },
    });
    await pendingTransport.ctx.FxCast.cast();
    await pendingTransport.flush();
    assert.equal(
      pendingTransport.loads.length,
      2,
      'empty receiver session retries authorized transport on startup timeout',
    );
    assert.match(pendingTransport.loads[1].media.contentId, /\/api\/cast\/media/);
    assert.equal(pendingTransport.loads[1].currentTime, 44);

    // CAF can expose a live session before RemotePlayer reports its connection.
    const slowSdk = fixture();
    slowSdk.receiver.isConnected = false;
    let sdkRecovered = 0;
    slowSdk.ctx.FxCast.update({
      source: { url: 'https://example.test/slow-sdk.m3u8' },
      video: { currentTime: 28, pause() {} },
      onSourceFailure: () => {
        sdkRecovered++;
        return false;
      },
    });
    await slowSdk.ctx.FxCast.cast();
    slowSdk.fire();
    assert.equal(
      slowSdk.ctx.FxCast.isRemote(),
      true,
      'a lagging RemotePlayer flag must not abandon the connected session',
    );
    slowSdk.mediaSession.media = {};
    slowSdk.receiver.isMediaLoaded = true;
    slowSdk.receiver.playerState = 'PAUSED';
    slowSdk.fire();
    await slowSdk.flush();
    assert.equal(
      sdkRecovered,
      1,
      'a media session with no content ID cannot cancel startup recovery',
    );
    const stalePause = fixture();
    let pauseRecovered = 0;
    stalePause.ctx.FxCast.update({
      source: { url: 'https://example.test/stale-paused.m3u8' },
      video: { currentTime: 140, pause() {} },
      onSourceFailure: () => {
        pauseRecovered++;
        return false;
      },
    });
    await stalePause.ctx.FxCast.cast();
    stalePause.receiver.playerState = 'PAUSED';
    stalePause.receiver.isPaused = true;
    stalePause.fire();
    await stalePause.flush();
    assert.equal(
      pauseRecovered,
      1,
      'an unexpected paused state does not count as successful autoplay',
    );
    const diagnostic = JSON.stringify(slowSdk.ctx.FxCast.diagnostics());
    assert.ok(!diagnostic.includes('https://'));
    assert.ok(!diagnostic.includes('signed'));
    assert.match(diagnostic, /receiverConnected/);
    console.log(
      'Passed Cast startup races: live session before SDK flag, missing media ID, stale PAUSED state and redacted diagnostics.',
    );

    // Backrooms report: load resolves, connected receiver stays IDLE without a media session.
    const silentCaptions = fixture();
    silentCaptions.missingMedia();
    let silentFailures = 0;
    const silentVideo = { currentTime: 87, pause() {} };
    silentCaptions.ctx.FxCast.update({
      source: {
        url: 'https://example.test/backrooms.m3u8',
        provider: 'miner',
        hlsSegmentFormat: 'fmp4',
      },
      video: silentVideo,
      subtitles: [{ source: 'subtitlecat', path: '/subs/1/Backrooms-es.srt', lang: 'es' }],
      selectedSubtitle: '0',
      onSourceFailure: () => {
        silentFailures++;
        return false;
      },
    });
    await silentCaptions.ctx.FxCast.cast();
    assert.equal(silentCaptions.loads[0].media.tracks.length, 1);
    await silentCaptions.flush();
    assert.equal(
      silentCaptions.loads.length,
      2,
      'silent startup failure retries the same source without external captions',
    );
    assert.equal(silentCaptions.loads[1].media.tracks, undefined);
    assert.equal(silentCaptions.loads[1].currentTime, 87);
    assert.equal(silentCaptions.loads[1].autoplay, true);
    assert.equal(silentFailures, 0, 'captionless retry precedes source recovery');
    await silentCaptions.flush();
    assert.equal(silentFailures, 1, 'captionless retry is bounded if video still cannot start');
    assert.equal(silentCaptions.ctx.FxCast.diagnostics().captionsDropped, true);

    const pendingSettings = fixture();
    pendingSettings.missingMedia();
    pendingSettings.ctx.FxCast.update({
      source: { url: 'https://example.test/pending.m3u8' },
      video: { currentTime: 246, pause() {} },
    });
    await pendingSettings.ctx.FxCast.cast();
    pendingSettings.el('caption-size').value = '30';
    pendingSettings.ctx.FxCast.scheduleSettings();
    await pendingSettings.flush();
    assert.equal(
      pendingSettings.loads.at(-1).currentTime,
      246,
      'settings while receiver is empty retain intended start position',
    );
    assert.equal(
      pendingSettings.loads.at(-1).autoplay,
      true,
      'empty receiver paused flag cannot disable pending autoplay',
    );
    console.log(
      'Passed reported Backrooms state: silent caption retry, preserved position/autoplay, bounded recovery and pending settings.',
    );
  });
});
