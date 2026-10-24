// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';

const media = { id: '603', type: 'movie' };
const episode = { season: 1, episode: 1 };
const url = 'https://moon.zenoak.top/fixture/master.m3u8';
const data = () => ({
  success: true,
  provider: 'movy',
  sources: [{ provider: 'movy', url, type: 'hls' }],
});
const signed = () =>
  Response.json({ sources: [{ url, directUrl: url, signedUrl: '/api/frame/direct?t=fixture' }] });
function harness(resolve, fetch, extra = {}) {
  const sources = createSources(
    { extractors: { resolve }, browserEnrichment: true },
    { location: new URL('https://frangaflix.test/'), fetch, ...extra },
  );
  sources.setBrowserQueryMode('browser-first');
  return sources;
}
const query = (sources, signal = new AbortController().signal) =>
  sources.resolve(media, episode, 'movy', signal, () => {});

describe('Movy desde el navegador antes de Pages', () => {
  it('obtiene y firma fuentes sin consultar el navegador remoto', async () => {
    const events = [];
    const resolve = vi.fn(async () => {
      events.push('navegador');
      return data();
    });
    const fetch = vi.fn(async (value) => {
      events.push(String(value));
      expect(String(value)).toBe('/api/frame/attach');
      return signed();
    });
    const result = await query(harness(resolve, fetch));
    expect(events).toEqual(['navegador', '/api/frame/attach']);
    expect(result.sourceResolution).toBe('navegador');
    expect(result.sourceFallback).toBe(false);
    expect(result.sources[0].transports.map((entry) => entry.kind)).toEqual(['signed']);
  });

  it('espera el fallo local antes de iniciar Pages y no repite el intento local', async () => {
    let fail;
    const resolve = vi.fn(
      () =>
        new Promise((_done, reject) => {
          fail = reject;
        }),
    );
    const fetch = vi.fn(async () => Response.json(data()));
    const pending = query(harness(resolve, fetch));
    expect(fetch).not.toHaveBeenCalled();
    fail(Object.assign(new Error('fixture failure'), { code: 'MOVY_SEED_FAILED' }));
    const result = await pending;
    expect(result.sourceResolution).toBe('pages');
    expect(result.sourceFallback).toBe(true);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toContain('/api/stream?');
  });

  it('pasa a Pages cuando el intento local termina sin fuentes', async () => {
    const resolve = vi.fn(async () => ({ success: true, sources: [] }));
    const fetch = vi.fn(async () => Response.json(data()));
    await expect(query(harness(resolve, fetch))).resolves.toMatchObject({
      sourceResolution: 'pages',
      sourceFallback: true,
    });
  });

  it('una cancelación impide iniciar el respaldo', async () => {
    const controller = new AbortController();
    const resolve = vi.fn(async (_provider, _media, _episode, signal) => {
      controller.abort();
      signal.throwIfAborted();
    });
    const fetch = vi.fn();
    await expect(query(harness(resolve, fetch), controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('conserva ambos fallos en orden y elimina los mensajes externos', async () => {
    const resolve = vi.fn(async () => {
      throw Object.assign(new Error('https://private.test/?secret=fixture'), {
        code: 'MOVY_SEED_FAILED',
        upstreamStatus: 403,
      });
    });
    const fetch = vi.fn(async () =>
      Response.json({ code: 'MOVY_BROWSER_LIMITED', upstreamStatus: 429 }, { status: 502 }),
    );
    let failure;
    try {
      await query(harness(resolve, fetch));
    } catch (error) {
      failure = error;
    }
    expect(failure).toMatchObject({
      code: 'MOVY_BROWSER_LIMITED',
      status: 502,
      upstreamStatus: 429,
      attempts: [
        { via: 'navegador', http: 0, codigo: 'MOVY_SEED_FAILED', httpProveedor: 403 },
        { via: 'pages', http: 502, codigo: 'MOVY_BROWSER_LIMITED', httpProveedor: 429 },
      ],
    });
    expect(failure.message).not.toMatch(/private|secret/);
  });

  it('al agotar el plazo local cancela ese intento y deja tiempo para Pages', async () => {
    const timeout = new AbortController();
    const deadlines = [];
    const resolve = vi.fn(
      (_provider, _media, _episode, signal) =>
        new Promise((_done, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const fetch = vi.fn(async () => Response.json(data()));
    const sources = harness(resolve, fetch, {
      AbortSignal: {
        any: (signals) => AbortSignal.any(signals),
        timeout: (ms) => {
          deadlines.push(ms);
          return ms === 45000 && deadlines.filter((value) => value === 45000).length === 1
            ? timeout.signal
            : AbortSignal.timeout(ms);
        },
      },
    });
    const pending = query(sources);
    expect(fetch).not.toHaveBeenCalled();
    expect(deadlines.filter((ms) => ms === 45000)).toHaveLength(1);
    timeout.abort(new DOMException('fixture timeout', 'TimeoutError'));
    await expect(pending).resolves.toMatchObject({ sourceResolution: 'pages' });
    expect(deadlines.filter((ms) => ms === 45000)).toHaveLength(2);
    expect(resolve.mock.calls[0][3].aborted).toBe(true);
  });

  it('el modo Pages conserva el orden anterior y no inicia extracción local', async () => {
    const resolve = vi.fn();
    const fetch = vi.fn(async () => Response.json(data()));
    const sources = harness(resolve, fetch);
    sources.setBrowserQueryMode('pages');
    await expect(query(sources)).resolves.toMatchObject({ provider: 'movy' });
    expect(resolve).not.toHaveBeenCalled();
  });
  it('conserva el enriquecimiento del orden anterior para otros proveedores', async () => {
    const response = {
      success: true,
      provider: 'miner',
      sources: [{ url: 'https://media.example.com/fixture.m3u8', type: 'hls' }],
    };
    const resolve = vi.fn(async () => response);
    const fetch = vi.fn(async () => Response.json(response));
    const sources = harness(resolve, fetch);
    const result = await sources.resolve(
      media,
      episode,
      'miner',
      new AbortController().signal,
      () => {},
    );
    await result.additional;
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.provider).toBe('miner');
  });
});
