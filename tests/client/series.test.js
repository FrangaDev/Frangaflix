// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createMetadata } from '../../src/client/features/catalog/metadata.js';
import { createSeries } from '../../src/client/features/series/index.js';

describe('series', () => {
  it('conserva los casos de regresión existentes', async () => {
    let missing = false,
      ambiguous = false;
    const storage = new Map(),
      show = {
        id: 82,
        name: 'Game of Thrones',
        premiered: '2011-04-17',
        language: 'English',
        genres: ['Drama'],
        externals: { imdb: 'tt0944947' },
        url: 'https://www.tvmaze.com/shows/82/game-of-thrones',
        averageRuntime: 61,
      };
    const rows = [
      {
        season: 1,
        number: 1,
        name: 'Piloto',
        runtime: 60,
        airdate: '2011-04-17',
        image: { medium: 'https://static.tvmaze.com/episode.jpg' },
      },
      { season: 1, number: 2, name: 'Segundo', runtime: 55, airdate: '2011-04-24' },
      { season: 2, number: 1, name: 'Nueva temporada', runtime: 53, airdate: '2012-04-01' },
      { season: 0, number: 1, name: 'Especial' },
      { season: 2, number: null, name: 'Sin número' },
      { season: 1, number: 2, name: 'Duplicado' },
    ];
    const context = {
      window: {},
      URL,
      URLSearchParams,
      AbortController,
      AbortSignal,
      Date,
      localStorage: {
        getItem: (k) => storage.get(k) || null,
        setItem: (k, v) => storage.set(k, v),
      },
      OpenSubtitleSearch: {
        identify: async () => ({
          match: null,
          candidates: [{ id: 'tt0944947', title: 'Game of Thrones', year: '2011' }],
        }),
      },
      fetch: async (address) => {
        if (missing) throw Error('sin red');
        const u = new URL(address);
        if (u.pathname === '/search/shows')
          return new Response(
            JSON.stringify(
              ambiguous
                ? [{ show }, { show: { ...show, id: 83, externals: { imdb: 'tt0000001' } } }]
                : [{ show }],
            ),
          );
        if (u.pathname === '/lookup/shows') return new Response(JSON.stringify(show));
        if (u.pathname.endsWith('/episodes')) return new Response(JSON.stringify(rows));
        if (u.pathname.endsWith('/seasons'))
          return new Response(
            JSON.stringify([
              { number: 1, episodeOrder: 2 },
              { number: 2, episodeOrder: 10 },
            ]),
          );
        if (u.pathname.includes('/meta/'))
          return new Response(
            JSON.stringify({ meta: { moviedb_id: 1399, cast: [], genres: ['Drama'], videos: [] } }),
          );
        throw Error('Unexpected URL ' + u);
      },
    };
    context.window = context;
    const dependencies = {
      get metadata() {
        return context.FxMetadata;
      },
      get series() {
        return context.FxSeries;
      },
      get openSubtitles() {
        return context.OpenSubtitleSearch;
      },
    };
    context.FxMetadata = createMetadata(dependencies, context);
    context.FxSeries = createSeries(dependencies, context);
    const signal = new AbortController().signal;
    let data = await context.FxMetadata.load(
      { id: '1399', type: 'tv', title: 'Juego de Tronos', year: '2012' },
      signal,
    );
    assert.equal(data.imdb, 'tt0944947', 'TMDB ID overrides translated title/year mismatch');
    assert.equal(data.episodes.length, 3, 'duplicates, specials and unnumbered rows excluded');
    assert.equal(data.seasons.length, 2);
    assert.equal(data.episodes[0].image, 'https://static.tvmaze.com/episode.jpg');
    assert.equal(data.episodes[0].runtime, '60 min');
    assert.equal(data.episodes[0].runtimeExact, true);
    assert.equal(data.seasons[1].announced, 10);
    assert.equal(data.seasons[1].listed, 1, 'announced count does not create fake episodes');
    assert.equal(context.FxMetadata.next(data.episodes, 1, 2).season, 2);
    missing = true;
    await assert.rejects(
      context.FxMetadata.load({ id: '300', type: 'tv', title: 'Otra', year: '2020' }, signal),
    );
    missing = false;
    ambiguous = true;
    context.OpenSubtitleSearch.identify = async () => ({ candidates: [] });
    context.FxMetadata.byIMDb = async () => {
      throw Error('Sin metadatos');
    };
    await assert.rejects(
      context.FxSeries.resolve(
        { id: '301', type: 'tv', title: 'Game of Thrones', year: '2011' },
        signal,
      ),
      (e) => e.candidates?.length === 2,
      'ambiguous identity requires choice',
    );
    console.log(
      'Passed: translated series identification, true episode rows, season counts, thumbnails, exact runtime, next season, outages and ambiguous titles.',
    );
    // Year-based TVmaze seasons must use the provider's actual season/episode identities.
    const animeRows = [
      { season: 2002, number: 1, name: 'Primer capítulo' },
      { season: 2002, number: 2, name: 'Segundo capítulo' },
      { season: 2003, number: 1, name: 'Tercer capítulo' },
    ];
    let brokenSeason = false,
      animeCalls = 0;
    context.FxMetadata.byIMDb = async () => ({
      moviedb_id: 46260,
      genres: ['Animation'],
      cast: [],
      videos: [],
      trailers: [],
    });
    context.fetch = async (address) => {
      const url = new URL(address, 'https://frangaflix.test');
      if (url.hostname === 'api.tvmaze.com') {
        if (url.pathname === '/lookup/shows')
          return Response.json({ ...show, id: 317, externals: { imdb: 'tt0409591' } });
        if (url.pathname.endsWith('/episodes')) return Response.json(animeRows);
        return Response.json([{ number: 2002 }, { number: 2003 }]);
      }
      assert.equal(url.pathname.startsWith('/api/frame/'), true);
      animeCalls++;
      if (url.pathname.endsWith('/details'))
        return Response.json({
          success: true,
          id: '46260',
          type: 'tv',
          seasons: [
            { season_number: 0, episode_count: 99 },
            { season_number: 1, episode_count: 2 },
            { season_number: 2, episode_count: 1 },
          ],
        });
      const season = Number(url.searchParams.get('season'));
      if (brokenSeason) return Response.json({ success: false });
      return Response.json({
        success: true,
        season_number: season,
        episodes: (season === 1 ? [1, 2] : [1]).map((n, i) => ({
          season_number: season,
          episode_number: n,
          name: season === 1 ? animeRows[i].name : animeRows[2].name,
          air_date: '2002-10-03',
          still: 'https://image.tmdb.org/t/p/w300/test.jpg',
        })),
      });
    };
    const anime = await context.FxSeries.resolve(
      { id: '46260', type: 'tv', title: 'Naruto', imdb: 'tt0409591' },
      signal,
    );
    assert.deepEqual(
      Array.from(anime.seasons, (s) => s.number),
      [1, 2],
    );
    assert.deepEqual(
      Array.from(anime.episodes, (e) => [e.season, e.episode]),
      [
        [1, 1],
        [1, 2],
        [2, 1],
      ],
    );
    assert.equal(anime.legacyEpisodeMap['2003:1'].season, 2);
    assert.equal(anime.totalEpisodes, 3);
    assert.equal(anime.seriesSource, 'Catálogo del proveedor');
    assert.equal(animeCalls, 3, 'one index plus actual lists; counts never generate episodes');
    assert.equal(context.FxMetadata.next(anime.episodes, 1, 2).season, 2);
    brokenSeason = true;
    await assert.rejects(
      context.FxSeries.resolve(
        { id: '46260', type: 'tv', title: 'Naruto', imdb: 'tt0409591' },
        signal,
      ),
      /confirmar la numeración/,
      'a failed canonical lookup cannot fall back to year-based seasons or guessed numbering',
    );
    console.log(
      'Passed anime seasons: verified provider numbering, special exclusion, real episode lists, legacy year mapping, season transition and safe failure without guessed numbers.',
    );
  });
});
