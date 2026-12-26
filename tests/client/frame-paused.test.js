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

it.each(['movie', 'tv'])(
  'Movy usa la ruta firmada de %s aunque quede un proxy antiguo',
  async (type) => {
    const url = 'https://sun1.warmsquare.top/fixture/master.m3u8';
    const fetch = vi.fn(async () =>
      Response.json({
        success: true,
        provider: 'movy',
        transport: { frameProxy: true },
        sources: [
          {
            url,
            type: 'hls',
            provider: 'movy',
            signedUrl: '/api/frame/direct?t=fixture',
            frameUrl: '/api/frame/media?path=old',
          },
        ],
      }),
    );
    const sources = createSources({}, { location: new URL('https://frangaflix.test/'), fetch });
    const result = await sources.resolve(
      { id: '603', type },
      { season: 1, episode: 2 },
      'movy',
      new AbortController().signal,
      () => {},
    );
    expect(result.sources[0].transports.map((t) => t.kind)).toEqual(['signed']);
  },
);
