// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createPlayer } from '../../src/client/features/player/index.js';
import { createSources } from '../../src/client/features/player/sources.js';
import { createTiming, createSubtitleMatch } from '../../src/client/features/subtitles/index.js';
import { browserFixture } from '../helpers/browser.js';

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

function harness(playlist) {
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
  let timerId = 0;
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
    Date,
    setTimeout: (fn, ms) => {
      timers.set(++timerId, { fn, ms });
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
        resolve: async () => ({
          provider: 'miner',
          attemptedProviders: ['miner'],
          sources: playlist.map((source) => ({ ...source })),
          subtitles: [],
        }),
      },
      servers: { message: (text) => messages.push(text) },
      timing,
      subtitleMatch,
    },
    host,
  );
  const video = () => get('player').querySelector('video');
  return {
    player,
    instances,
    video,
    messages,
    get,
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
    sources.setProviders([{ id: 'miner', category: 'movie_tv', status: 'available' }]);
    return sources.resolve(
      { id: '1', type: 'movie' },
      { season: 1, episode: 1 },
      'miner',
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

  it('PERF-H10 arma directa, firmada y FrameXTV para una fuente del proxy', async () => {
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
      ['direct', 'signed', 'frame'],
    );
    assert.equal(result.sources[0].url, framed('https://cdn.test/a.m3u8'));
  });

  it('PERF-N08 con FrameXTV desactivado no ofrece esa capa', async () => {
    const result = await resolveWith({
      success: true,
      transport: { frameProxy: false },
      sources: [{ url: framed('https://cdn.test/a.m3u8'), signedUrl: '/api/frame/direct?t=x' }],
    });
    assert.deepEqual(
      result.sources[0].transports.map((layer) => layer.kind),
      ['direct', 'signed'],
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
      ['direct', 'signed', 'frame'],
    );
  });
});
