import '../fixtures/frame-enabled.js';
import { it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';
import { createSourceHealth } from '../../src/client/features/player/health.js';

function setup(slow, coolingDown = () => false) {
  const fetch = vi.fn(async (url) => {
    const provider = new URL(url, 'https://demo.test').searchParams.get('provider');
    if (provider === 'latinobrid') await slow;
    return Response.json({
      success: true,
      sources: [
        {
          provider,
          url: 'https://media.test/' + provider + '.m3u8',
          type: 'hls',
          language: 'en',
          quality: '1080p',
        },
      ],
    });
  });
  const sources = createSources(
    { sourceHealth: { order: (ids) => ids, coolingDown, record: vi.fn(), recordQuery: vi.fn() } },
    { location: new URL('https://demo.test'), fetch },
  );
  sources.setProviders(
    ['royal_champion', 'aiostreams', 'latinobrid'].map((id) => ({
      id,
      category: 'movie_tv',
      status: 'available',
    })),
  );
  const resolve = (selected = '') =>
    sources.resolve(
      { type: 'movie', id: '603', imdb: 'tt0133093' },
      { season: 1, episode: 1 },
      selected,
      new AbortController().signal,
      () => {},
    );
  return { resolve, fetch };
}
it('espera al preferido dentro del margen', async () => {
  const { resolve } = setup(new Promise((r) => setTimeout(r, 30)));
  expect((await resolve()).provider).toBe('latinobrid');
});
it('respeta la selección manual', async () => {
  const { resolve, fetch } = setup();
  expect((await resolve('royal_champion')).provider).toBe('royal_champion');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('deja de esperar a LatinoBrid y conserva AIOStreams', async () => {
  vi.useFakeTimers();
  try {
    const { resolve } = setup(new Promise(() => {}));
    const result = resolve();
    await vi.advanceTimersByTimeAsync(25001);
    expect((await result).provider).toBe('aiostreams');
  } finally {
    vi.useRealTimers();
  }
});
it('respeta el orden de complementos incluso después de un fallo', async () => {
  expect((await setup(undefined, (id) => id === 'latinobrid').resolve()).provider).toBe(
    'latinobrid',
  );
});
it('distingue archivos privados aun cuando cambian los pases', () => {
  const health = createSourceHealth();
  const key = (id, url) => health.sourceKey('latinobrid', { sourceId: id.repeat(32), url });
  expect(key('a', '/uno')).toBe(key('a', '/dos'));
  expect(key('a', '/uno')).not.toBe(key('b', '/uno'));
});
