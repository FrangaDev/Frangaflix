// @ts-check
import { describe, it, expect } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';

const media = { id: '1083381', type: 'movie', title: 'Backrooms' };

describe('calidad declarada de fuentes', () => {
  it('reconoce 2K, QHD, 4K y dimensiones sin confundir etiquetas de servidor', () => {
    const sources = createSources({});
    expect(sources.quality({ quality: '2K' })).toBe(1440);
    expect(sources.quality({ quality: 'QHD' })).toBe(1440);
    expect(sources.quality({ quality: '4K' })).toBe(2160);
    expect(sources.quality({ quality: 'UHD' })).toBe(2160);
    expect(sources.quality({ resolution: '2560x1440' })).toBe(1440);
    expect(sources.quality({ resolution: '3840x1600' })).toBe(1600);
    expect(sources.quality({ quality: '1080p', server: 'Miner · Miami 4K' })).toBe(1080);
    expect(sources.quality({ quality: 'Auto', server: 'Miner · Miami 4K' })).toBe(2160);
    expect(sources.quality({ quality: 'Auto' })).toBe(0);
  });

  it('ordena 4K y 2K antes de 1080p, manteniendo la prioridad de inglés', async () => {
    const sources = createSources(
      {},
      {
        location: { href: 'https://frangaflix.test/', origin: 'https://frangaflix.test' },
        fetch: async () =>
          Response.json({
            success: true,
            sources: [
              { url: 'https://media.test/hd.m3u8', quality: '1080p', language: 'en' },
              { url: 'https://media.test/qhd.m3u8', quality: '2K', language: 'en' },
              { url: 'https://media.test/uhd.m3u8', quality: '4K', language: 'en' },
              { url: 'https://media.test/other.m3u8', quality: '4K', language: 'es' },
            ],
          }),
      },
    );
    const result = await sources.resolve(
      media,
      { season: 1, episode: 1 },
      'miner',
      new AbortController().signal,
      () => {},
    );
    expect(result.sources.map((source) => new URL(source.url).pathname)).toEqual([
      '/uhd.m3u8',
      '/qhd.m3u8',
      '/hd.m3u8',
      '/other.m3u8',
    ]);
  });
});
