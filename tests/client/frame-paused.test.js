import { it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';
it('descarta inventarios antiguos y evita consultas de FrameXTV incluso con selección manual', async () => {
  const resolve = vi.fn();
  const sources = createSources({ extractors: { resolve } });
  expect(sources.providerList()).toEqual(['movy']);
  expect(
    sources.setProviders(
      ['movy', 'royal_champion', 'giant', 'aiostreams', 'latinobrid', 'nuevo', 'addon_latam'].map(
        (id) => ({ id, category: 'movie_tv' }),
      ),
    ),
  ).toEqual(['latinobrid', 'aiostreams', 'addon_latam', 'movy']);
  expect(sources.setProviders([])).toEqual(['movy']);
  await expect(sources.resolve({}, null, 'giant', new AbortController().signal)).rejects.toThrow(
    'desactivada',
  );
  expect(resolve).not.toHaveBeenCalled();
});

it.each([
  [['addon_latam', 'latinobrid', 'aiostreams'], 'addon_latam', ['addon_latam']],
  [['addon_latam', 'latinobrid', 'aiostreams'], 'latinobrid', ['addon_latam', 'latinobrid']],
  [
    ['addon_latam', 'latinobrid', 'aiostreams'],
    'aiostreams',
    ['addon_latam', 'latinobrid', 'aiostreams'],
  ],
  [['addon_latam', 'aiostreams'], 'aiostreams', ['addon_latam', 'aiostreams']],
  [['latinobrid'], 'latinobrid', ['latinobrid']],
])(
  'consulta en orden solo los complementos habilitados %j hasta %s',
  async (ids, winner, expected) => {
    const calls = [];
    const sources = createSources(
      {},
      {
        location: new URL('https://demo.test'),
        fetch: async (path) => {
          const provider = new URL(path, 'https://demo.test').searchParams.get('provider');
          calls.push(provider);
          return Response.json({
            success: true,
            sources:
              provider === winner
                ? [{ provider, url: 'https://media.test/serie.m3u8', type: 'hls' }]
                : [],
          });
        },
      },
    );
    sources.setProviders(
      ['movy', ...ids.slice().reverse()].map((id) => ({ id, category: 'movie_tv' })),
    );
    const result = await sources.resolve(
      { id: '603', type: 'tv', imdb: 'tt0133093' },
      { season: 1, episode: 3 },
      '',
      new AbortController().signal,
      () => {},
    );
    expect(result.provider).toBe(winner);
    expect(calls).toEqual(expected);
  },
);
