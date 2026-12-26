import '../fixtures/frame-enabled.js';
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
      'barbarian',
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

  it('agrega una fuente 4K firmada del navegador aunque Pages ya devolvió 1080p', async () => {
    const target = 'https://moon.zenoak.top/backrooms/miami.m3u8';
    const wrapped = 'https://api.framextv.tech/api/proxy?url=' + encodeURIComponent(target);
    const calls = [];
    const sources = createSources(
      {
        browserEnrichment: true,
        extractors: {
          async resolve(provider) {
            expect(provider).toBe('barbarian');
            return {
              success: true,
              sources: [{ url: wrapped, server: 'Miner · Miami', quality: '4K', type: 'hls' }],
            };
          },
        },
      },
      {
        location: { href: 'https://frangaflix.test/', origin: 'https://frangaflix.test' },
        fetch: async (address, options) => {
          calls.push(String(address));
          if (String(address).endsWith('/attach')) {
            expect(JSON.parse(options.body).sources[0].url).toBe(wrapped);
            return Response.json({
              sources: [{ url: wrapped, signedUrl: '/api/frame/direct?t=test&u=miami' }],
            });
          }
          return Response.json({
            success: true,
            sources: [{ url: 'https://media.test/backrooms-hd.m3u8', quality: '1080p' }],
          });
        },
      },
    );
    const result = await sources.resolve(
      media,
      { season: 1, episode: 1 },
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    expect(result.sources).toHaveLength(1);
    const arrivals = [];
    result.subscribeAdditional((batch) => arrivals.push(...batch));
    await result.additional;
    expect(arrivals).toHaveLength(1);
    expect(arrivals[0].quality).toBe('4K');
    expect(arrivals[0].transports.some((layer) => layer.kind === 'signed')).toBe(true);
    expect(calls.some((address) => address.endsWith('/attach'))).toBe(true);
  });

  it('la consulta desde Frangaflix omite el extractor del navegador', async () => {
    let extractorCalls = 0;
    const sources = createSources(
      {
        browserEnrichment: true,
        extractors: {
          async resolve() {
            extractorCalls++;
            throw Error('No se debe consultar');
          },
        },
      },
      {
        location: { href: 'https://frangaflix.test/', origin: 'https://frangaflix.test' },
        fetch: async () =>
          Response.json({
            success: true,
            sources: [{ url: 'https://media.test/backrooms-hd.m3u8', quality: '1080p' }],
          }),
      },
    );
    expect(sources.setBrowserQueryMode('pages')).toBe('pages');
    const result = await sources.resolve(
      media,
      { season: 1, episode: 1 },
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    await result.additional;
    expect(extractorCalls).toBe(0);
    expect(result.sources).toHaveLength(1);
  });
});
