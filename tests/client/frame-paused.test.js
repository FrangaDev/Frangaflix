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
