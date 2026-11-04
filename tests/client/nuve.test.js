// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';

const location = new URL('https://frangaflix.test/');
const media = { id: '603', type: 'movie', title: 'The Matrix', year: '1999' };
const episode = { season: 1, episode: 1 };
const result = () =>
  Response.json({
    success: true,
    provider: 'nuve',
    sources: [
      {
        provider: 'nuve',
        url: 'https://video.example.com/fixture.mp4',
        type: 'mp4',
        quality: '1080p',
        language: 'en',
      },
      {
        provider: 'nuve',
        url: 'https://video.example.com/master.m3u8',
        type: 'hls',
        quality: '2160p',
        language: 'es',
      },
    ],
  });
const query = (sources, item = media, signal = new AbortController().signal) =>
  sources.resolve(item, episode, 'nuve', signal, () => {});

describe('Nuve+ en el reproductor propio', () => {
  it('aparece sólo al recibir disponibilidad del servidor y conserva el orden actual', () => {
    const sources = createSources({}, { location });
    expect(sources.providerList()).not.toContain('nuve');
    expect(sources.providerName('nuve')).toBe('Nuve+');
    sources.setProviders(
      ['miner', 'nuve', 'movy'].map((id) => ({ id, category: 'movie_tv', status: 'available' })),
    );
    expect(sources.providerList()).toEqual(['miner', 'movy', 'nuve']);
    sources.setProviders([{ id: 'movy', category: 'movie_tv', status: 'available' }]);
    expect(sources.providerList()).not.toContain('nuve');
  });

  it('envía IMDb y episodio por Pages sin extractores externos, conserva MP4/HLS e idioma', async () => {
    const fetch = vi.fn(async () => result()),
      resolve = vi.fn();
    const sources = createSources(
      { extractors: { resolve }, browserEnrichment: true },
      { location, fetch },
    );
    const data = await query(sources, { ...media, imdb: 'tt0133093' });
    await data.additional;
    expect(fetch).toHaveBeenCalledTimes(1);
    const target = new URL(fetch.mock.calls[0][0], location);
    expect(target.origin).toBe(location.origin);
    expect(target.pathname).toBe('/api/frame/api/stream');
    expect(target.searchParams.get('imdb')).toBe('tt0133093');
    expect(target.searchParams.get('provider')).toBe('nuve');
    expect(data.sources.map((source) => source.type)).toEqual(['mp4', 'hls']);
    expect(data.sources.map((source) => source.language)).toEqual(['en', 'es']);
    expect(data.sources[0].transports.map((t) => t.kind)).toEqual(['direct']);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('identifica IMDb una vez sólo si el servidor lo necesita', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ code: 'NUVE_ID_REQUIRED' }, { status: 422 }))
      .mockImplementation(async () => result());
    const identify = vi.fn(async () => ({ match: { id: 'tt0133093' } }));
    const sources = createSources({ identify }, { location, fetch });
    await query(sources);
    expect(identify).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(new URL(fetch.mock.calls[1][0], location).searchParams.get('imdb')).toBe('tt0133093');
  });

  it('no identifica si el addon puede usar TMDB y no inventa IMDb ante ambigüedad', async () => {
    const identify = vi.fn(async () => ({ match: null, candidates: [{ id: 'tt0133093' }] }));
    const fetch = vi.fn(async () => result());
    const sources = createSources({ identify }, { location, fetch });
    await query(sources);
    expect(identify).not.toHaveBeenCalled();
    fetch.mockImplementation(async () =>
      Response.json({ code: 'NUVE_ID_REQUIRED' }, { status: 422 }),
    );
    await expect(query(sources)).rejects.toMatchObject({ code: 'NUVE_ID_REQUIRED' });
    expect(identify).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([401, 422, 502, 503])(
    'no reintenta HTTP %s ni copia mensajes externos',
    async (status) => {
      const fetch = vi.fn(async () =>
        Response.json(
          { code: 'NUVE_STREAM_FAILED', error: 'https://secret.example.com/?token=private' },
          { status },
        ),
      );
      const resolve = vi.fn();
      const sources = createSources(
        { extractors: { resolve }, browserEnrichment: true },
        { location, fetch },
      );
      await expect(query(sources)).rejects.toMatchObject({
        status,
        code: 'NUVE_STREAM_FAILED',
        message: 'No se pudieron consultar las fuentes de Nuve+.',
      });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(resolve).not.toHaveBeenCalled();
    },
  );

  it('prueba primero la conexión firmada cuando Nuve+ requiere encabezados', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        success: true,
        sources: [
          {
            provider: 'nuve',
            url: 'https://video.example.com/fixture.mp4',
            type: 'mp4',
            headers: { Referer: 'https://addon.example.com/' },
            signedUrl: '/api/frame/direct?t=fixture',
          },
        ],
      }),
    );
    const sources = createSources({}, { location, fetch });
    const data = await query(sources);
    expect(data.sources[0].transports.map((t) => t.kind)).toEqual(['signed', 'direct']);
  });

  it('se cancela durante identificación sin iniciar una segunda consulta', async () => {
    const controller = new AbortController();
    const fetch = vi.fn(async () => Response.json({ code: 'NUVE_ID_REQUIRED' }, { status: 422 }));
    const identify = vi.fn(async () => {
      controller.abort();
      return { match: { id: 'tt0133093' } };
    });
    const sources = createSources({ identify }, { location, fetch });
    await expect(query(sources, media, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('conserva el diagnóstico propio si falla la identificación', async () => {
    const fetch = vi.fn(async () => Response.json({ code: 'NUVE_ID_REQUIRED' }, { status: 422 }));
    const identify = vi.fn(async () => {
      throw Error('https://secret.example.com/?token=private');
    });
    const sources = createSources({ identify }, { location, fetch });
    await expect(query(sources)).rejects.toMatchObject({
      code: 'NUVE_ID_REQUIRED',
      message: 'No pudimos confirmar el identificador IMDb de este título para Nuve+.',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
