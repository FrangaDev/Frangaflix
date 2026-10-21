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
  it('informa HTTP y código controlado cuando falla la consulta de Movy', async () => {
    const error = Object.assign(new Error('https://private.example/?token=secret'), {
      status: 502,
      code: 'MOVY_SEED_FAILED',
      upstreamStatus: 403,
    });
    resolver.resolve.mockRejectedValue(error);
    await query();
    const report = JSON.parse(get('report').textContent);
    expect(report.version).toBe('FGX-030');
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
    instances[0].emit('fragment', { frag: { stats: { loaded: 999 } } });
    expect(get('report').textContent).not.toContain('999');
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
