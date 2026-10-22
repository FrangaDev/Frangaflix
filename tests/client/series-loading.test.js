// @ts-check
import { describe, it, expect } from 'vitest';
import { createSeries } from '../../src/client/features/series/index.js';
import { createOpenSubtitles } from '../../src/client/features/subtitles/index.js';
import { createDetails } from '../../src/client/features/catalog/details.js';
import { browserFixture } from '../helpers/browser.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));
const show = { id: 82, externals: { imdb: 'tt0944947' }, genres: [] };
const media = { id: '1399', type: 'tv', title: 'Game of Thrones' };
function host(fetch) {
  return {
    fetch,
    URL,
    URLSearchParams,
    AbortSignal,
    AbortController,
    Date,
    localStorage: { getItem: () => null, setItem() {} },
  };
}
function mazeResponse(address) {
  const path = new URL(address).pathname;
  if (path === '/search/shows') return Response.json([{ show }]);
  if (path === '/lookup/shows') return Response.json(show);
  if (path.endsWith('/episodes')) return Response.json([{ season: 1, number: 1, name: 'Piloto' }]);
  return Response.json([{ number: 1 }]);
}

describe('carga de fichas de series', () => {
  it('consulta Cinemeta y TVmaze a la vez para una identidad conocida', async () => {
    let releaseMeta;
    let lookupCalls = 0;
    const series = createSeries(
      {
        metadata: {
          byIMDb: () =>
            new Promise((resolve) => {
              releaseMeta = resolve;
            }),
          safeImage: () => '',
        },
      },
      host(async (address) => {
        if (new URL(address).pathname === '/lookup/shows') lookupCalls++;
        return mazeResponse(address);
      }),
    );
    const pending = series.resolve(
      { ...media, imdb: show.externals.imdb },
      new AbortController().signal,
    );
    await tick();
    expect(lookupCalls).toBe(1);
    releaseMeta({ moviedb_id: 1399 });
    expect((await pending).episodes).toHaveLength(1);
  });

  it('una candidata confirmada por TMDB libera la ficha y cancela la candidata lenta', async () => {
    let cancelled = false;
    const series = createSeries(
      {
        openSubtitles: { identify: async () => ({ candidates: [{ id: 'tt0000001' }] }) },
        metadata: {
          safeImage: () => '',
          byIMDb: async (id, _type, signal) => {
            if (id === show.externals.imdb) return { moviedb_id: 1399 };
            return new Promise((_resolve, reject) =>
              signal.addEventListener(
                'abort',
                () => {
                  cancelled = true;
                  reject(signal.reason);
                },
                { once: true },
              ),
            );
          },
        },
      },
      host(async (address) => mazeResponse(address)),
    );
    let ready = false;
    const pending = series.resolve(media, new AbortController().signal).then((data) => {
      ready = true;
      return data;
    });
    await tick();
    expect(ready).toBe(true);
    expect(cancelled).toBe(true);
    expect((await pending).imdb).toBe(show.externals.imdb);
  });

  it('un lookup fallido no se repite antes de usar los episodios de Cinemeta', async () => {
    let lookups = 0;
    const series = createSeries(
      {
        metadata: {
          byIMDb: async () => ({ moviedb_id: 1399 }),
          safeImage: () => '',
          episodes: () => [{ season: 1, episode: 1 }],
        },
      },
      host(async () => {
        lookups++;
        return new Response('', { status: 404 });
      }),
    );
    const data = await series.resolve(
      { ...media, imdb: show.externals.imdb },
      new AbortController().signal,
    );
    expect(lookups).toBe(1);
    expect(data.seriesSource).toBe('Cinemeta');
  });

  it('la identificación compartida tampoco espera una candidata lenta ni acepta otro TMDB', async () => {
    let cancelled = false;
    let mismatch = false;
    const search = createOpenSubtitles(
      host(async (address, { signal }) => {
        if (String(address).includes('/catalog/'))
          return Response.json({
            metas: [
              { id: show.externals.imdb, name: media.title },
              { id: 'tt0000001', name: 'Otra' },
            ],
          });
        if (String(address).includes(show.externals.imdb))
          return Response.json({ meta: { moviedb_id: mismatch ? 999 : 1399 } });
        if (mismatch) return Response.json({ meta: { moviedb_id: 998 } });
        return new Promise((_resolve, reject) =>
          signal.addEventListener(
            'abort',
            () => {
              cancelled = true;
              reject(signal.reason);
            },
            { once: true },
          ),
        );
      }),
    );
    const result = await search.identify(media, new AbortController().signal);
    expect(result.match.id).toBe(show.externals.imdb);
    expect(cancelled).toBe(true);
    mismatch = true;
    const rejected = await search.identify({ ...media, id: '1400' }, new AbortController().signal);
    expect(rejected.match).toBeNull();
    expect(rejected.candidates).toEqual([]);
  });

  it('muestra reparto y sugerencias sin esperar los episodios y mantiene bloqueado Reproducir', async () => {
    const { document, get, window } = browserFixture();
    let rejectMetadata;
    const details = createDetails(
      {
        metadata: {
          load: () =>
            new Promise((_resolve, reject) => {
              rejectMetadata = reject;
            }),
          extras: async () => ({
            cast: [{ name: 'Actor', character: 'Personaje' }],
            suggestions: [{ id: '200', type: 'tv', title: 'Otra' }],
          }),
          castMembers: (items) => items,
        },
        media: { key: (item) => item.type + ':' + item.id },
        catalog: {
          card: (item, root) => {
            const card = document.createElement('span');
            card.textContent = item.title;
            root.append(card);
          },
        },
      },
      { document, window, navigator: {}, AbortController, Date },
    );
    const pending = details.loadDetail(media);
    await tick();
    expect(get('play').disabled).toBe(true);
    expect(get('cast-section').hidden).toBe(false);
    expect(get('cast-members').textContent).toContain('Actor');
    expect(get('related-titles').textContent).toBe('Otra');
    rejectMetadata(Error('Sin episodios'));
    await pending;
  });
});
