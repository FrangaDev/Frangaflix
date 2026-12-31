import '../fixtures/frame-enabled.js';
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
    providerList: () => ['movy', 'barbarian'],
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
  it('lista complementos personales y fuerza Pages al consultar el IMDb', async () => {
    const browserFallback = { ...resolver, resolve: vi.fn() };
    lab.destroy();
    lab = createSourceLab({ sources: resolver, fallback: browserFallback }, host);
    lab.ready();
    lab.setConnectedAddons(['nuve', 'addon_latam', 'lat_add', 'latinobrid', 'aiostreams']);
    expect([...get('provider').options].map((option) => option.textContent)).toEqual([
      'LatinoBrid',
      'AIOStreams',
      'movy',
      'barbarian',
      'Addon Latam',
    ]);
    for (const provider of ['addon_latam', 'latinobrid', 'aiostreams']) {
      get('mode').value = 'fallback';
      get('provider').value = provider;
      get('provider').dispatchEvent(new Event('change'));
      expect(get('mode').disabled).toBe(true);
      expect(get('imdb-field').hidden).toBe(false);
      get('imdb').value = 'tt0133093';
      await query();
      expect(resolver.resolve.mock.lastCall[0].imdb).toBe('tt0133093');
      expect(resolver.resolve.mock.lastCall[2]).toBe(provider);
      expect(JSON.parse(get('report').textContent).consulta.modo).toBe('pages');
    }
    expect(browserFallback.resolve).not.toHaveBeenCalled();
  });

  const rangedAddons = ['latinobrid', 'aiostreams'];
  it.each(rangedAddons)('permite elegir las pistas de %s', async (provider) => {
    lab.destroy();
    let now = 0;
    host.performance = { now: () => now };
    const address = 'https://frangaflix.test/api/frame/direct?n=private-ticket';
    host.fetch = vi.fn(async () =>
      Response.json({ format: 'mkv', bytes: 4096, upstreamStatus: 206 }),
    );
    const dispose = vi.fn();
    const audio = vi.fn();
    const subtitle = vi.fn();
    const mountNuve = vi.fn((_video, _address, _start, callbacks) => {
      callbacks.audioTracks(
        [
          { number: 1, language: 'en', label: 'Inglés' },
          { number: 2, language: 'es-419', label: 'Español latino' },
        ],
        { number: 1 },
      );
      callbacks.subtitleTracks([
        { number: 3, lang: 'es-419', label: 'Español latino', supported: true },
        { number: 4, lang: 'en', label: 'Inglés', supported: true },
        { number: 5, lang: 'en', label: 'Inglés (PGS)', supported: false },
      ]);
      return { audio, subtitle, dispose };
    });
    resolver.resolve.mockResolvedValue({
      sources: [
        {
          url: address,
          provider,
          type: 'mp4',
          transports: [{ kind: 'signed', url: address }],
        },
      ],
    });
    lab = createSourceLab(
      {
        sources: resolver,
        fallback: resolver,
        loadNuve: async () => ({ mountNuve }),
      },
      host,
    );
    lab.ready();
    get('provider').value = provider;
    await query();
    get('play').click();
    await vi.waitFor(() => expect(mountNuve).toHaveBeenCalledOnce());
    expect(String(host.fetch.mock.lastCall[0])).toBe(address + '&inspect=prefix');
    const report = JSON.parse(get('report').textContent);
    expect(report.consulta.provider).toBe(provider);
    expect(report.prueba.tipo).toBe('mkv');
    expect(get('tracks').hidden).toBe(false);
    expect([...get('audio').options].map((item) => item.textContent)).toEqual([
      'Inglés',
      'Español latino',
    ]);
    expect(get('audio').value).toBe('1');
    get('audio').value = '2';
    get('audio').dispatchEvent(new Event('change'));
    expect(audio).toHaveBeenCalledWith(2);
    expect(get('subtitles').value).toBe('3');
    expect(subtitle).toHaveBeenNthCalledWith(1, 3);
    expect(get('subtitles').options[3].disabled).toBe(true);
    get('subtitles').value = '4';
    get('subtitles').dispatchEvent(new Event('change'));
    expect(subtitle).toHaveBeenNthCalledWith(2, 4);
    get('subtitles').value = '';
    get('subtitles').dispatchEvent(new Event('change'));
    expect(subtitle).toHaveBeenNthCalledWith(3, null);
    expect(report.eventos).toContainEqual(
      expect.objectContaining({
        evento: 'formato_nuve',
        formato: 'mkv',
        bytes: 4096,
        httpProveedor: 206,
      }),
    );
    expect(JSON.stringify(report)).not.toContain('private-ticket');
    const video = get('video');
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    video.dispatchEvent(new Event('waiting'));
    video.dispatchEvent(new Event('playing'));
    expect(get('report').textContent).not.toContain('nuve_corte_bufer');
    video.currentTime = 12;
    video.dispatchEvent(new Event('waiting'));
    now = 1800;
    video.dispatchEvent(new Event('playing'));
    expect(JSON.parse(get('report').textContent).eventos).toContainEqual({
      segundo: 1.8,
      evento: 'nuve_corte_bufer',
      segundoVideo: 12,
      ms: 1800,
    });
    get('stop').click();
    expect(dispose).toHaveBeenCalledOnce();
    expect(get('tracks').hidden).toBe(true);
    expect(get('audio').disabled).toBe(true);
    expect(get('subtitles').disabled).toBe(true);
  });

  it('explica una conexión faltante y conserva sólo códigos seguros en el diagnóstico', async () => {
    get('provider').value = 'addon_latam';
    get('provider').dispatchEvent(new Event('change'));
    lab.setConnectedAddons([]);
    await query();
    expect(get('status').textContent).toContain('Conectá este complemento');
    expect(resolver.resolve).not.toHaveBeenCalled();
    lab.setConnectedAddons(['addon_latam']);
    resolver.resolve.mockRejectedValueOnce(
      Object.assign(Error('https://private.test/?token=secret'), {
        code: 'ADDON_NETWORK',
        status: 502,
      }),
    );
    await query();
    expect(get('status').textContent).toContain('Frangaflix no pudo conectarse');
    expect(JSON.parse(get('report').textContent).eventos.at(-1)).toMatchObject({
      codigo: 'ADDON_NETWORK',
      http: 502,
    });
    expect(get('report').textContent).not.toMatch(/private|token|secret/);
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

  it('informa una prueba Movy cancelada antes de recibir la lista', async () => {
    resolver.resolve.mockResolvedValue({ sources: [{ ...source, provider: 'movy' }] });
    await query();
    get('play').click();
    get('source').dispatchEvent(new Event('change'));
    expect(JSON.parse(get('report').textContent).eventos).toContainEqual(
      expect.objectContaining({
        evento: 'manifiesto_interrumpido',
        fuente: 1,
        esperaMs: expect.any(Number),
      }),
    );
  });
  it('informa la etapa y el estado de la lista firmada de Movy', async () => {
    resolver.resolve.mockResolvedValue({
      sources: [
        {
          ...source,
          provider: 'movy',
          transports: source.transports.filter((t) => t.kind === 'signed'),
        },
      ],
    });
    await query();
    get('play').click();
    instances[0].emit('error', {
      details: 'manifestLoadError',
      fatal: true,
      response: { code: 403 },
      networkDetails: {
        headers: new Headers({ 'X-Movy-Stage': 'proveedor', 'X-Movy-Status': '403' }),
      },
    });
    expect(JSON.parse(get('report').textContent).eventos).toContainEqual(
      expect.objectContaining({ evento: 'error_hls', etapaMovy: 'proveedor', httpProveedor: 403 }),
    );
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
    get('provider').value = 'movy';
    resolver.resolve.mockResolvedValue({
      movyVia: 'cache',
      sources: [{ ...source, provider: 'movy', server: 'Movy · Phoenix' }],
    });
    await query();
    get('play').click();
    expect(JSON.parse(get('report').textContent).prueba.servidorMovy).toBe('phoenix');
    expect(JSON.parse(get('report').textContent).eventos).toContainEqual(
      expect.objectContaining({ evento: 'fuentes_disponibles', via: 'cache' }),
    );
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
    expect(report.version).toBe('FGX-176');
    expect(report.eventos.at(-1)).toMatchObject({
      evento: 'consulta_fallida',
      http: 502,
      codigo: 'MOVY_SEED_FAILED',
      httpProveedor: 403,
    });
    expect(get('status').textContent).toBe('Movy no pudo iniciar la consulta de fuentes.');
    expect(get('report').textContent).not.toMatch(/private|secret|token/);
  });
  it('conserva los motivos de descarte de AIOStreams sin exponer enlaces', async () => {
    lab.destroy();
    host.fetch = vi.fn(async () =>
      Response.json(
        {
          success: false,
          code: 'AIOSTREAMS_UNSUPPORTED_STREAMS',
          upstreamStatus: 200,
          aioStreams: {
            total: 3,
            revisadas: 3,
            avisos: 1,
            destino: 2,
            url: 'https://private.example/?token=secret',
          },
        },
        { status: 422 },
      ),
    );
    lab = createSourceLab({ sources: createSources({}, host), fallback: resolver }, host);
    lab.ready();
    lab.setConnectedAddons(['aiostreams']);
    get('provider').value = 'aiostreams';
    get('id').value = '969681';
    await query();

    const report = JSON.parse(get('report').textContent);
    expect(report.eventos.at(-1)).toMatchObject({
      evento: 'consulta_fallida',
      http: 422,
      httpProveedor: 200,
      codigo: 'AIOSTREAMS_UNSUPPORTED_STREAMS',
      fuentesAIOStreams: { total: 3, revisadas: 3, avisos: 1, destino: 2 },
    });
    expect(get('report').textContent).not.toMatch(/private|secret|token/);
  });
  it('detiene la reproducción de AIOStreams al fallar la redirección inicial', async () => {
    lab.destroy();
    const address = 'https://frangaflix.test/api/frame/direct?n=private-ticket';
    resolver.resolve.mockResolvedValue({
      sources: [
        {
          url: address,
          provider: 'aiostreams',
          type: 'mkv',
          transports: [{ kind: 'signed', url: address }],
        },
      ],
    });
    host.fetch = vi.fn(async () =>
      Response.json(
        {
          code: 'AIOSTREAMS_MEDIA_REDIRECT_DESTINATION',
          upstreamStatus: 307,
          url: 'https://private.example',
        },
        { status: 502 },
      ),
    );
    const loadNuve = vi.fn();
    lab = createSourceLab({ sources: resolver, fallback: resolver, loadNuve }, host);
    lab.ready();
    get('provider').value = 'aiostreams';
    await query();
    get('play').click();

    await vi.waitFor(() => expect(get('status').textContent).toContain('redirigió'));
    expect(host.fetch).toHaveBeenCalledOnce();
    expect(loadNuve).not.toHaveBeenCalled();
    const report = JSON.parse(get('report').textContent);
    expect(report.eventos.at(-1)).toMatchObject({
      evento: 'formato_nuve',
      http: 502,
      httpProveedor: 307,
      codigo: 'AIOSTREAMS_MEDIA_REDIRECT_DESTINATION',
    });
    expect(get('report').textContent).not.toMatch(/private|secret|token/);
  });
  it('conserva el rango fallido y el minuto del salto al cambiar de fuente de AIOStreams', async () => {
    lab.destroy();
    const sources = ['first', 'second'].map((ticket) => {
      const url = `https://frangaflix.test/api/frame/direct?n=${ticket}`;
      return { url, provider: 'aiostreams', type: 'mkv', transports: [{ kind: 'signed', url }] };
    });
    resolver.resolve.mockResolvedValue({ sources });
    host.fetch = vi.fn(async () => Response.json({ format: 'mkv', upstreamStatus: 206 }));
    const range = {
      inicio: 799277056,
      bytes: 1048576,
      archivoBytes: 14465594299,
      lectura: 'audio_video',
      transporte: 'bloques',
      reintento: true,
      esperaMs: 1000,
    };
    const mountNuve = vi.fn(() => ({
      dispose() {},
      rangeStats: () => ({
        binario: { solicitudes: 1, bytes: 0 },
        bloques: { solicitudes: 5, bytes: 1536955 },
        esperaServicio: { agotado: true },
        ultimo503: range,
      }),
    }));
    lab = createSourceLab(
      { sources: resolver, fallback: resolver, loadNuve: async () => ({ mountNuve }) },
      host,
    );
    lab.ready();
    get('provider').value = 'aiostreams';
    await query();
    get('play').click();
    await vi.waitFor(() => expect(mountNuve).toHaveBeenCalledOnce());
    const callbacks = mountNuve.mock.lastCall[3];
    callbacks.diagnostic('nuve_salto', { destino: 533.5, modo: 'reiniciar_conversion' });
    callbacks.failed('lectura');
    expect(get('start').value).toBe('533');
    get('source').value = '1';
    get('source').dispatchEvent(new Event('change'));
    get('play').click();
    await vi.waitFor(() => expect(mountNuve).toHaveBeenCalledTimes(2));
    expect(mountNuve.mock.lastCall[2]).toBe(533);
    const report = JSON.parse(get('report').textContent);
    expect(report.eventos).toContainEqual(
      expect.objectContaining({
        evento: 'reproduccion_nuve_fallida',
        http: 503,
        fuente: 1,
        segundoVideo: 533.5,
        rango: range,
      }),
    );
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
    sources.setProviders([
      { id: 'miner', category: 'movie_tv', status: 'available' },
      { id: 'valkyrie', category: 'movie_tv', status: 'down' },
    ]);
    lab = createSourceLab({ sources, fallback: sources }, host);
    lab.ready();
    const ids = [...get('provider').options].map((option) => option.value);
    expect(ids).toContain('movy');
    expect(ids).not.toContain('nuve');
    expect(ids).not.toContain('lat_add');
    expect(ids).toContain('addon_latam');
    expect(ids).not.toContain('miner');
    expect(ids).not.toContain('valkyrie');
    expect(get('provider').value).toBe('royal_champion');
    get('provider').value = 'movy';
    await query();
    expect(host.fetch.mock.calls[0][0]).toContain('/api/frame/api/stream?');
    expect(host.fetch.mock.calls[0][0]).toContain('provider=movy');
    await vi.waitFor(() => expect(get('source').options.length).toBe(1));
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
