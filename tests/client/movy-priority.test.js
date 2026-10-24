// @ts-check
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';
import { createSourceHealth } from '../../src/client/features/player/health.js';

const media = { id: '603', type: 'movie' };
const episode = { season: 1, episode: 1 };
const response = (provider) => ({
  success: true,
  provider,
  sources: [{ provider, url: 'https://media.example.com/' + provider + '.m3u8', type: 'hls' }],
});
const waitForAbort = (signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
const delayed = (provider, signal, ms) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(response(provider)), ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

function harness({ local, remote, health } = {}) {
  const calls = [];
  const timeouts = [];
  const state = [];
  const sources = createSources(
    {
      browserEnrichment: true,
      sourceHealth: health,
      servers: { providerState: (provider, status) => state.push({ provider, status }) },
      extractors: {
        resolve: async (provider, _media, _episode, signal) => {
          calls.push({ via: 'navegador', provider });
          if (local) return local(provider, signal);
          if (provider !== 'movy') return null;
          throw Object.assign(Error('fixture seed'), { code: 'MOVY_SEED_FAILED' });
        },
      },
    },
    {
      location: new URL('https://frangaflix.test/'),
      AbortSignal: {
        any: (signals) => AbortSignal.any(signals),
        timeout: (ms) => {
          timeouts.push({ ms, at: Date.now() });
          const controller = new AbortController();
          setTimeout(
            () => controller.abort(new DOMException('fixture timeout', 'TimeoutError')),
            ms,
          );
          return controller.signal;
        },
      },
      fetch: async (value, { signal }) => {
        const provider = new URL(value, 'https://frangaflix.test/').searchParams.get('provider');
        calls.push({ via: 'pages', provider });
        const data = remote
          ? await remote(provider, signal)
          : provider === 'movy'
            ? { success: true, sources: [] }
            : response(provider);
        return Response.json(data);
      },
    },
  );
  sources.setBrowserQueryMode('browser-first');
  sources.setProviders(
    ['miner', 'movy', 'valkyrie'].map((id) => ({ id, category: 'movie_tv', status: 'available' })),
  );
  const query = (selected = '', parent = new AbortController().signal, excluded = new Set()) =>
    sources.resolve(media, episode, selected, parent, () => {}, excluded);
  return { sources, query, calls, state, timeouts };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Movy primero con plazo propio', () => {
  it('espera una fuente local de 30 segundos sin adelantar a otros por su historial', async () => {
    const health = { order: () => ['miner', 'valkyrie', 'movy'], recordQuery: vi.fn() };
    const { query, calls } = harness({
      local: (provider, signal) => delayed(provider, signal, 30000),
      health,
    });
    const pending = query();
    await vi.advanceTimersByTimeAsync(29999);
    expect(calls).toEqual([{ via: 'navegador', provider: 'movy' }]);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.provider).toBe('movy');
    expect(result.attemptedProviders).toEqual(['movy']);
    expect(calls).toHaveLength(1);
  });

  it('pasa a las alternativas al fallar Movy, sin esperar a agotar el plazo', async () => {
    const { query, calls } = harness();
    const started = Date.now();
    const result = await query();
    expect(result.provider).toBe('miner');
    expect(calls.slice(0, 2)).toEqual([
      { via: 'navegador', provider: 'movy' },
      { via: 'pages', provider: 'movy' },
    ]);
    expect(result.attemptedProviders[0]).toBe('movy');
    expect(result.exhaustedProviders).toContain('movy');
    expect(Date.now()).toBe(started);
  });

  it('reserva 90 segundos a Movy y un plazo nuevo de 60 para las alternativas', async () => {
    const { query, calls, state, timeouts } = harness({
      local: (provider, signal) => (provider === 'movy' ? waitForAbort(signal) : null),
      remote: (provider, signal) =>
        provider === 'movy' ? waitForAbort(signal) : delayed(provider, signal, 20000),
    });
    const started = Date.now();
    const settled = query().then(
      (data) => ({ data }),
      (error) => ({ error }),
    );
    await vi.advanceTimersByTimeAsync(89999);
    expect(calls.every((call) => call.provider === 'movy')).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.some((call) => call.provider === 'miner')).toBe(true);
    expect(timeouts).toContainEqual({ ms: 60000, at: started + 90000 });
    await vi.advanceTimersByTimeAsync(20000);
    const result = await settled;
    expect(result.error).toBeUndefined();
    expect(result.data.provider).toBe('miner');
    expect(result.data.exhaustedProviders).toContain('movy');
    expect(state.filter((entry) => entry.provider === 'movy').at(-1).status).toBe('failed');
  });

  it('cancelar Movy no inicia Pages ni los otros proveedores', async () => {
    const controller = new AbortController();
    const { query, calls } = harness({ local: (_provider, signal) => waitForAbort(signal) });
    const pending = query('', controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    await vi.advanceTimersByTimeAsync(150000);
    expect(calls).toEqual([{ via: 'navegador', provider: 'movy' }]);
  });

  it('no repite Movy cuando el reproductor lo excluye tras un fallo de video', async () => {
    const { query, calls } = harness();
    const result = await query('', new AbortController().signal, new Set(['movy']));
    expect(result.provider).toBe('miner');
    expect(calls.some((call) => call.provider === 'movy')).toBe(false);
  });

  it('respeta la elección manual de otro proveedor', async () => {
    const { query, calls } = harness();
    const result = await query('miner');
    expect(result.provider).toBe('miner');
    expect(calls.every((call) => call.provider === 'miner')).toBe(true);
  });

  it('registra consultas largas de Movy sin ampliar el límite de métricas de otros proveedores', () => {
    const entries = new Map();
    const health = createSourceHealth({
      localStorage: {
        getItem: (key) => entries.get(key) || null,
        setItem: (key, value) => entries.set(key, value),
      },
    });
    health.recordQuery('movy', { elapsedMs: 75000, sourceCount: 4 });
    health.recordQuery('miner', { elapsedMs: 75000, sourceCount: 4 });
    expect(health.read().movy.queryMs).toBe(75000);
    expect(health.read().miner).toBeUndefined();
  });
});
