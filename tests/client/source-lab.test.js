// @ts-check
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createSourceLab } from '../../src/client/features/source-lab/index.js';
import { createSources } from '../../src/client/features/player/sources.js';

const html = readFileSync(
  new FileURL('../../src/client/laboratorio/index.html', import.meta.url),
  'utf8',
);
const source = {
  url: 'https://cdn.test/video.m3u8?secret=private',
  server: '<img src=x onerror=alert(1)>',
  quality: '2160p',
  type: 'hls',
  transports: [
    { kind: 'signed', url: 'https://frangaflix.test/api/frame/direct?t=private&u=video' },
    { kind: 'direct', url: 'https://cdn.test/video.m3u8?secret=private' },
  ],
};
const tick = async () => {
  for (let count = 0; count < 10; count++) await Promise.resolve();
};
let lab, get, resolver, instances, frame, host;
beforeEach(() => {
  document.documentElement.innerHTML = html;
  get = (id) => document.getElementById('lab-' + id);
  instances = [];
  class Hls {
    static Events = { MANIFEST_PARSED: 'manifest', FRAG_LOADED: 'fragment', ERROR: 'error' };
    static isSupported = () => true;
    constructor(config) {
      this.config = config;
      this.listeners = {};
      this.levels = [];
      instances.push(this);
    }
    on(event, handler) {
      this.listeners[event] = handler;
    }
    emit(event, data) {
      this.listeners[event]?.(event, data);
    }
    loadSource(url) {
      this.url = url;
    }
    attachMedia() {}
    destroy = vi.fn();
  }
  Object.defineProperties(get('video'), {
    play: { configurable: true, value: vi.fn(async () => {}) },
    pause: { configurable: true, value: vi.fn() },
    load: { configurable: true, value: vi.fn() },
    requestVideoFrameCallback: {
      configurable: true,
      value: vi.fn((callback) => {
        frame = callback;
        return 1;
      }),
    },
    cancelVideoFrameCallback: { configurable: true, value: vi.fn() },
  });
  resolver = {
    providerList: () => ['miner', 'valkyrie'],
    providerName: (id) => id,
    resolve: vi.fn(async () => ({ sources: [source] })),
  };
  host = {
    document,
    Hls,
    location: new URL('https://frangaflix.test/laboratorio/'),
    navigator: { clipboard: { writeText: vi.fn(async () => {}) } },
  };
  lab = createSourceLab({ sources: resolver, fallback: resolver }, host);
  lab.ready();
  get('id').value = '1083381';
});
afterEach(() => lab.destroy());
const query = async () => {
  get('query').dispatchEvent(new Event('submit', { cancelable: true }));
  await tick();
};

describe('Laboratorio experimental de fuentes', () => {
  it('copia el estado actual aunque el video no emita eventos y lo conserva al detener', async () => {
    let now = 1000;
    host.performance = { now: () => now };
    await query();
    get('play').click();
    now = 47000;
    Object.defineProperties(get('video'), {
      readyState: { configurable: true, value: 0 },
      networkState: { configurable: true, value: 2 },
      error: { configurable: true, value: { code: 4, message: 'https://private.test/' } },
    });
    get('video').muted = true;
    get('copy').click();
    await tick();
    const copied = JSON.parse(host.navigator.clipboard.writeText.mock.calls.at(-1)[0]);
    expect(copied.prueba).toMatchObject({
      transcurrido: 46,
      estadoDatos: 0,
      estadoRed: 2,
      errorVideo: 4,
      silenciado: true,
    });
    expect(JSON.parse(get('report').textContent)).toEqual(copied);
    expect(JSON.stringify(copied)).not.toContain('private');
    get('stop').click();
    now = 80000;
    get('video').currentTime = 0;
    get('copy').click();
    expect(JSON.parse(host.navigator.clipboard.writeText.mock.calls.at(-1)[0]).prueba).toEqual(
      copied.prueba,
    );
  });

  it('inspecciona sin pausar el video ni cambiar la conexión elegida', async () => {
    host.fetch = vi.fn(async () => new Response('#EXTM3U\n'));
    await query();
    get('transport').value = 'direct';
    get('transport').dispatchEvent(new Event('change'));
    get('play').click();
    const active = instances.at(-1);
    get('video').pause.mockClear();
    get('video').load.mockClear();
    get('format').click();
    await vi.waitFor(() => expect(get('status').textContent).toContain('Se detectó HLS'));
    expect(active.destroy).not.toHaveBeenCalled();
    expect(get('video').pause).not.toHaveBeenCalled();
    expect(get('video').load).not.toHaveBeenCalled();
    expect(get('transport').value).toBe('direct');
    get('video').currentTime = 12;
    get('video').dispatchEvent(new Event('timeupdate'));
    expect(JSON.parse(get('report').textContent).prueba.segundoVideo).toBe(12);
  });

  it('detiene la inspección pendiente y permite repetirla al tocar Detener', async () => {
    let complete;
    host.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await query();
    get('play').click();
    get('format').click();
    const signal = host.fetch.mock.calls[0][1].signal;
    get('stop').click();
    expect(signal.aborted).toBe(true);
    complete(new Response('#EXTM3U\n'));
    await vi.waitFor(() => expect(get('format').disabled).toBe(false));
    expect(get('report').textContent).not.toContain('formato_inspeccionado');
    expect(instances[0].destroy).toHaveBeenCalledOnce();
  });
  it('envía IMDb opcional a Nuve+ y conserva su diagnóstico controlado', async () => {
    lab.destroy();
    resolver.providerList = () => ['nuve'];
    lab = createSourceLab({ sources: resolver, fallback: resolver }, host);
    lab.ready();
    get('imdb').value = 'tt0760437';
    get('type').value = 'tv';
    await query();
    expect(resolver.resolve.mock.calls.at(-1)[0].imdb).toBe('tt0760437');
    resolver.resolve.mockRejectedValue(
      Object.assign(new Error('secret'), { code: 'NUVE_ID_REQUIRED', status: 422 }),
    );
    await query();
    expect(JSON.parse(get('report').textContent).eventos.at(-1).codigo).toBe('NUVE_ID_REQUIRED');
    expect(get('status').textContent).toContain('IMDb');
    expect(get('report').textContent).not.toContain('secret');
  });

  it('inspecciona una fuente opaca y permite probarla como HLS sin cambiar de conexión', async () => {
    resolver.resolve.mockResolvedValue({
      sources: [{ ...source, type: 'mp4', url: 'https://cdn.test/opaque' }],
    });
    host.fetch = vi.fn(
      async () =>
        new Response('#EXTM3U\n', { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } }),
    );
    await query();
    get('format').click();
    await vi.waitFor(() => expect(get('status').textContent).toContain('Se detectó HLS'));
    get('play').click();
    expect(instances).toHaveLength(1);
    expect(JSON.parse(get('report').textContent).prueba.tipo).toBe('hls');
    expect(get('report').textContent).not.toContain('opaque');
  });

  it('usa una política de carga y búfer equivalente al reproductor', async () => {
    await query();
    get('play').click();
    expect(instances[0].config).toMatchObject({
      maxBufferLength: 120,
      maxMaxBufferLength: 240,
      maxBufferSize: 128000000,
      fragLoadPolicy: {
        default: { maxTimeToFirstByteMs: 12000, maxLoadTimeMs: 120000 },
      },
      playlistLoadPolicy: {
        default: { maxTimeToFirstByteMs: 12000, maxLoadTimeMs: 30000 },
      },
    });
  });

  it('protege el búfer UHD de Movy y espera las listas grandes sin cambiar los fragmentos', async () => {
    resolver.resolve.mockResolvedValue({
      sources: [{ ...source, provider: 'movy', server: 'Movy · Miami' }],
    });
    await query();
    get('play').click();
    expect(instances[0].config).toMatchObject({
      maxBufferLength: 36,
      maxMaxBufferLength: 48,
      maxBufferSize: 64000000,
      backBufferLength: 10,
      startFragPrefetch: false,
      fragLoadPolicy: { default: { maxTimeToFirstByteMs: 12000 } },
      playlistLoadPolicy: { default: { maxTimeToFirstByteMs: 30000, maxLoadTimeMs: 60000 } },
    });
  });

  it('identifica servidores conocidos de Movy sin exportar etiquetas arbitrarias', async () => {
    resolver.resolve.mockResolvedValue({
      sources: [{ ...source, provider: 'movy', server: 'Movy · Phoenix' }],
    });
    await query();
    get('play').click();
    expect(JSON.parse(get('report').textContent).prueba.servidorMovy).toBe('phoenix');
    resolver.resolve.mockResolvedValue({
      sources: [
        { ...source, provider: 'movy', server: 'Movy · https://secret.test/?token=private' },
      ],
    });
    await query();
    get('play').click();
    expect(JSON.parse(get('report').textContent).prueba.servidorMovy).toBeUndefined();
    expect(get('report').textContent).not.toMatch(/secret|private|token/);
  });
  it('distingue fallos de análisis y de búfer sin inventar un rechazo HTTP', async () => {
    await query();
    get('play').click();
    instances[0].emit('error', {
      details: 'fragParsingError',
      type: 'muxError',
      fatal: false,
      error: Error('https://private.test/?token=secret'),
    });
    instances[0].emit('error', { details: 'bufferStalledError', type: 'mediaError', fatal: false });
    const events = JSON.parse(get('report').textContent).eventos.filter(
      (e) => e.evento === 'error_hls',
    );
    expect(events[0]).toMatchObject({ detalle: 'fragParsingError', tipo: 'muxError', http: 0 });
    expect(events[1]).toMatchObject({ detalle: 'bufferStalledError', tipo: 'mediaError', http: 0 });
    expect(get('report').textContent).not.toMatch(/private|secret|token/);
  });

  it('cuenta payload y estadísticas alternativas cuando frag.stats.loaded no está disponible', async () => {
    await query();
    get('play').click();
    instances[0].emit('fragment', { payload: new ArrayBuffer(64), frag: { stats: { loaded: 0 } } });
    instances[0].emit('fragment', {
      payload: new ArrayBuffer(0),
      stats: { loaded: 80, total: 80 },
      frag: { duration: 6.006, stats: { loading: { start: 100, end: 950 } } },
    });
    instances[0].emit('fragment', { stats: { loaded: 0, total: 24 } });
    const events = JSON.parse(get('report').textContent).eventos.filter(
      (e) => e.evento === 'segmento_recibido',
    );
    expect(events.map((e) => e.bytesFragmento)).toEqual([64, 80, 24]);
    expect(events.at(-1).bytes).toBe(168);
    expect(events[1]).toMatchObject({ descargaMs: 850, duracionSegmento: 6 });
    expect(events[0]).not.toHaveProperty('descargaMs');
  });

  it('conserva códecs declarados y búsquedas de tiempo sin exportar campos externos', async () => {
    await query();
    get('play').click();
    instances[0].levels = [
      { videoCodec: 'hvc1.1.6.L153.B0', audioCodec: 'mp4a.40.2' },
      { videoCodec: 'https://secret.test/?token=private', audioCodec: '<img onerror=bad>' },
    ];
    instances[0].emit('manifest');
    get('video').currentTime = 231;
    get('video').dispatchEvent(new Event('seeking'));
    get('video').dispatchEvent(new Event('seeked'));
    const events = JSON.parse(get('report').textContent).eventos;
    expect(events.find((e) => e.evento === 'manifiesto_recibido')).toMatchObject({
      codecsVideo: ['hvc1.1.6.L153.B0'],
      codecsAudio: ['mp4a.40.2'],
    });
    expect(events.find((e) => e.evento === 'seeking').segundoVideo).toBe(231);
    expect(get('report').textContent).not.toMatch(/secret|private|onerror/);
  });

  it('omite tipos y detalles arbitrarios y lee el HTTP de networkDetails', async () => {
    await query();
    get('play').click();
    instances[0].emit('error', {
      details: 'https://secret.test/?token=private',
      type: 'private',
      networkDetails: { status: 403 },
    });
    const event = JSON.parse(get('report').textContent).eventos.at(-1);
    expect(event).toMatchObject({ detalle: 'otro', tipo: 'otro', http: 403 });
    expect(get('report').textContent).not.toMatch(/secret|private|token/);
  });
  it('informa HTTP y código controlado cuando falla la consulta de Movy', async () => {
    const error = Object.assign(new Error('https://private.example/?token=secret'), {
      status: 502,
      code: 'MOVY_SEED_FAILED',
      upstreamStatus: 403,
    });
    resolver.resolve.mockRejectedValue(error);
    await query();
    const report = JSON.parse(get('report').textContent);
    expect(report.version).toBe('FGX-078.4');
    expect(report.eventos.at(-1)).toMatchObject({
      evento: 'consulta_fallida',
      http: 502,
      codigo: 'MOVY_SEED_FAILED',
      httpProveedor: 403,
    });
    expect(get('status').textContent).toBe('Movy no pudo iniciar la consulta de fuentes.');
    expect(get('report').textContent).not.toMatch(/private|secret|token/);
  });
  it('usa la resolución existente y ofrece transportes sin guardar progreso', async () => {
    lab.destroy();
    host.fetch = vi.fn(async () =>
      Response.json({
        success: true,
        sources: [{ url: 'https://cdn.test/a.mp4', type: 'mp4', quality: '720p' }],
      }),
    );
    const sources = createSources({ extractors: null, servers: null, sourceHealth: null }, host);
    lab = createSourceLab({ sources, fallback: sources }, host);
    lab.ready();
    await query();
    expect(host.fetch.mock.calls[0][0]).toContain('/api/frame/api/stream?');
    expect(host.fetch.mock.calls[0][0]).toContain('provider=miner');
    expect(get('source').options).toHaveLength(1);
    expect(get('transport').value).toBe('direct');
    expect(get('play').disabled).toBe(false);
  });
  it('descarta respuestas antiguas y cancela al cambiar de consulta o detener', async () => {
    let finish;
    resolver.resolve.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await query();
    const firstSignal = resolver.resolve.mock.calls[0][3];
    get('id').value = '550';
    await query();
    finish({ sources: [{ ...source, url: 'https://old.test/video', server: 'ANTIGUA' }] });
    await tick();
    expect(firstSignal.aborted).toBe(true);
    expect(get('source').textContent).not.toContain('ANTIGUA');
    get('stop').click();
    expect(resolver.resolve.mock.calls[1][3].aborted).toBe(true);
    expect(get('status').textContent).toContain('detenidas');
  });
  it('agrega fuentes tardías sin cambiar la conexión en prueba', async () => {
    let publish;
    const unsubscribe = vi.fn();
    resolver.resolve.mockResolvedValue({
      sources: [source],
      subscribeAdditional: (fn) => {
        publish = fn;
        return unsubscribe;
      },
    });
    await query();
    get('play').click();
    publish([{ ...source, url: 'https://new.test/a.m3u8' }]);
    expect(get('source').options).toHaveLength(2);
    expect(instances).toHaveLength(1);
    expect(instances[0].destroy).not.toHaveBeenCalled();
    get('stop').click();
    publish([{ ...source, url: 'https://late.test/a.m3u8' }]);
    expect(get('source').options).toHaveLength(2);
    expect(unsubscribe).toHaveBeenCalled();
  });
  it('distingue manifiesto de cuadros presentados y conserva el segundo entre conexiones', async () => {
    await query();
    get('start').value = '1797';
    get('play').click();
    expect(instances[0].config.startPosition).toBe(1797);
    instances[0].emit('manifest');
    expect(get('report').textContent).toContain('manifiesto_recibido');
    expect(get('report').textContent).not.toContain('primer_cuadro_presentado');
    frame();
    expect(get('report').textContent).toContain('primer_cuadro_presentado');
    get('video').currentTime = 1802;
    get('transport').value = 'direct';
    get('transport').dispatchEvent(new Event('change'));
    expect(get('start').value).toBe('1802');
    get('play').click();
    expect(instances[1].config.startPosition).toBe(1802);
    const before = JSON.parse(get('report').textContent);
    instances[0].emit('fragment', { frag: { stats: { loaded: 999 } } });
    expect(JSON.parse(get('report').textContent)).toEqual(before);
  });
  it('frena el error fatal sin cambiar de fuente ni copiar URLs o mensajes externos', async () => {
    await query();
    expect(get('source').querySelector('img')).toBeNull();
    get('play').click();
    instances[0].emit('error', {
      fatal: true,
      details: 'fragLoadError',
      response: { code: 403 },
      error: Error(source.url),
    });
    expect(instances).toHaveLength(1);
    expect(instances[0].destroy).toHaveBeenCalledOnce();
    expect(get('status').textContent).toContain('No se cambia automáticamente');
    get('copy').click();
    await tick();
    const copied = host.navigator.clipboard.writeText.mock.calls[0][0];
    expect(copied).toContain('"http": 403');
    expect(copied).not.toMatch(/https|private|secret|onerror/);
  });
  it('muestra fallos de sesión o red sin exponer errores internos', async () => {
    resolver.resolve.mockRejectedValue(Error('https://secret.test/?token=private'));
    await query();
    expect(get('status').textContent).toContain('Revisá tu sesión');
    expect(get('play').disabled).toBe(true);
    expect(get('report').textContent).not.toMatch(/secret|token|private/);
  });
  it('no consulta IDs inválidos y distingue respuesta vacía', async () => {
    get('id').value = '../private';
    await query();
    expect(resolver.resolve).not.toHaveBeenCalled();
    get('id').value = '550';
    resolver.resolve.mockResolvedValue({ sources: [] });
    await query();
    expect(get('status').textContent).toContain('no devolvió fuentes');
  });
});
