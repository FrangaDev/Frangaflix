// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';

describe('Movy en el reproductor', () => {
  it('expone Movy por defecto y reproduce con pase firmado sin consultas externas ni embed', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        success: true,
        provider: 'movy',
        transport: { frameProxy: false },
        sources: [
          {
            provider: 'movy',
            url: 'https://media.example.com/low.mp4',
            signedUrl: '/api/frame/direct?t=low',
            quality: '720p',
            language: 'en',
            type: 'mp4',
          },
          {
            provider: 'movy',
            url: 'https://media.example.com/high.m3u8',
            signedUrl: '/api/frame/direct?t=high',
            quality: '2160p',
            language: 'en',
            type: 'hls',
          },
          {
            provider: 'movy',
            url: 'https://media.example.com/es.m3u8',
            signedUrl: '/api/frame/direct?t=es',
            quality: '1080p',
            language: 'es',
            type: 'hls',
          },
        ],
      }),
    );
    const extractor = vi.fn(() => {
      throw Error('Sin extracción externa desde el navegador');
    });
    const sources = createSources(
      { extractors: { resolve: extractor }, browserEnrichment: true },
      { location: new URL('https://frangaflix.test/'), fetch },
    );
    expect(sources.providerList()).toContain('movy');
    expect(sources.providerName('movy')).toBe('Movy');
    const result = await sources.resolve(
      { id: '603', type: 'movie' },
      { season: 1, episode: 1 },
      'movy',
      new AbortController().signal,
      () => {},
    );
    await result.additional;
    expect(result.sources.map((s) => s.quality)).toEqual(['2160p', '720p', '1080p']);
    expect(result.sources[0].transports.map((t) => t.kind)).toEqual(['signed', 'direct']);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain('/api/frame/api/stream?');
    expect(fetch.mock.calls[0][0]).toContain('provider=movy');
    expect(extractor).not.toHaveBeenCalled();
  });
});
