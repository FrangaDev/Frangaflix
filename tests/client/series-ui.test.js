// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createDetails } from '../../src/client/features/catalog/details.js';
import { browserFixture } from '../helpers/browser.js';

describe('series-ui', () => {
  it('conserva los casos de regresión existentes', async () => {
    const { document, get: el, create } = browserFixture();
    let failure = false;
    const counts = [10, 10, 10, 10, 10, 10, 7, 6],
      episodes = counts.flatMap((count, index) =>
        Array.from({ length: count }, (_, i) => ({
          season: index + 1,
          episode: i + 1,
          title: 'Episodio ' + (i + 1),
          image: 'https://static.tvmaze.com/miniatura.jpg',
          runtime: '60 min',
          runtimeExact: true,
          released: '2011-01-01',
        })),
      );
    const data = {
      imdb: 'tt0944947',
      runtime: '61 min',
      genres: ['Drama'],
      cast: [],
      trailers: ['abcdefghijk'],
      episodes,
      seasons: counts.map((listed, i) => ({ number: i + 1, listed })),
      seriesSource: 'TVmaze',
      seriesSourceURL: 'https://www.tvmaze.com/shows/82/game-of-thrones',
    };
    const context = {
      window: {},
      document,
      navigator: {},
      AbortController,
      Event,
      Date,
      watched: {},
      episodeKey: (m, e) => m.type + ':' + m.id + ':' + e.season + ':' + e.episode,
      render() {},
      allCatalogItems: () => [],
      FxMetadata: {
        load: async () => {
          if (failure) throw Error('sin red');
          return data;
        },
        genreName: (g) => g,
        related: async () => [],
        next: (list, s, e) => {
          const i = list.findIndex((x) => x.season === s && x.episode === e);
          return list[i + 1] || null;
        },
      },
      play() {},
      card() {},
    };
    context.window = context;
    context.addEventListener = () => {};
    context.renderEpisodes = () => context.FxExperience.renderEpisodes();
    el('season').value = 8;
    el('episode').value = 99;
    context.FxExperience = createDetails(
      {
        get metadata() {
          return context.FxMetadata;
        },
        store: {
          get watched() {
            return context.watched;
          },
          get playbackHistory() {
            return context.playbackHistory;
          },
        },
        media: {
          get episodeKey() {
            return context.episodeKey;
          },
          get key() {
            return context.key;
          },
        },
        catalog: {
          get render() {
            return context.render;
          },
          get allCatalogItems() {
            return context.allCatalogItems;
          },
          get renderEpisodes() {
            return context.renderEpisodes;
          },
          get play() {
            return context.play;
          },
          get card() {
            return context.card;
          },
        },
      },
      context,
    );
    context.FxGetNext = context.FxExperience.getNext;
    await context.FxExperience.loadDetail({ id: '1399', type: 'tv', title: 'Game of Thrones' });
    assert.equal(
      el('series-summary').textContent,
      '8 temporadas · 73 episodios numerados registrados',
    );
    assert.equal(el('detail-trailer').previousElementSibling, el('favorite'));
    assert.equal(el('detail-trailer').hidden, false);
    assert.equal(el('detail-trailer').href, 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.equal(document.getElementById('episode-history'), null);
    assert.equal(el('season-picker').children.length, 8);
    assert.equal(el('season-picker').children[7].textContent, 'Temporada 8 · 6 episodios');
    assert.equal(
      el('season-picker').children[7].querySelector('.season-count').textContent,
      '6 episodios',
    );
    assert.equal(el('manual-episode-inputs').hidden, true);
    assert.equal(el('episode').value, '1', 'invalid saved episode normalized');
    assert.equal(el('episode-list').children.length, 6);
    assert.equal(
      el('episode-list').children[0].children[0].children[0].children[1].src,
      'https://static.tvmaze.com/miniatura.jpg',
    );
    assert.equal(el('play').disabled, false);
    el('season-picker').value = '1';
    el('season-picker').onchange();
    assert.equal(el('episode-list').children.length, 10);
    el('episode').value = 10;
    context.renderEpisodes();
    assert.equal(context.FxGetNext().season, 2);
    assert.equal(
      context.FxGetNext(1, 2).episode,
      3,
      'the playing episode takes priority over the selector',
    );
    failure = true;
    await context.FxExperience.loadDetail({ id: '2000', type: 'tv', title: 'Otra' });
    assert.equal(el('series-recovery').hidden, false);
    assert.equal(el('play').disabled, false);
    assert.match(el('play').textContent, /Reintentar/);
    assert.equal(el('detail-trailer').hidden, true);
    assert.equal(el('detail-trailer').hasAttribute('href'), false);
    assert.equal(el('season-picker-label').hidden, true);
    console.log(
      'Passed: visible season/episode counts, thumbnails, hidden number inputs, invalid history correction, next season and retry state.',
    );

    // A failed or pending series must not leave the next movie's Play button disabled.
    await context.FxExperience.loadDetail({ id: '3000', type: 'movie', title: 'Película' });
    assert.equal(el('play').disabled, false);
    assert.match(el('play').textContent, /Reproducir/);
    assert.equal(context.FxExperience.retryDetail(), false);
    let finish;
    const load = context.FxMetadata.load;
    context.FxMetadata.load = () => new Promise((resolve) => (finish = resolve));
    const pending = context.FxExperience.loadDetail({ id: '4000', type: 'tv', title: 'Lenta' });
    assert.equal(el('play').disabled, true);
    assert.match(el('play').textContent, /Cargando/);
    context.FxMetadata.load = load;
    await context.FxExperience.loadDetail({ id: '5000', type: 'movie', title: 'Otra película' });
    assert.equal(el('play').disabled, false);
    finish(data);
    await pending;
    assert.match(
      el('play').textContent,
      /Reproducir/,
      'stale series response cannot disable movie',
    );
    await context.FxExperience.loadDetail({ id: '6000', type: 'tv', title: 'Reintentar' });
    failure = false;
    assert.equal(context.FxExperience.retryDetail(), true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(el('play').disabled, false);
    assert.match(el('play').textContent, /Reproducir/);
    assert.equal(context.FxExperience.retryDetail(), false);
    console.log(
      'Passed Play button: failed/pending series → movie, stale results, visible loading and retry recovery.',
    );

    // Cast portraits and characters plus provider suggestions work even if episode metadata fails.
    context.key = (m) => m.type + ':' + m.id;
    context.card = (media, root) => {
      const button = create('button');
      button.media = media;
      root.append(button);
    };
    context.FxMetadata.castMembers = (items) =>
      items.map((item) =>
        typeof item === 'string' ? { name: item, character: '', image: '' } : item,
      );
    context.FxMetadata.extras = async () => ({
      cast: [
        {
          name: 'Actor',
          character: 'Personaje',
          image: 'https://image.tmdb.org/t/p/w185/person.jpg',
        },
      ],
      suggestions: [
        { id: '702', type: 'movie', title: 'Sugerida' },
        { id: '702', type: 'movie', title: 'Duplicada' },
        { id: '701', type: 'movie', title: 'Actual' },
      ],
    });
    failure = true;
    await context.FxExperience.loadDetail({ id: '701', type: 'movie', title: 'Actual' });
    assert.equal(el('cast-section').hidden, false);
    assert.equal(el('cast-members').children[0].children[1].textContent, 'Actor');
    assert.equal(el('cast-members').children[0].children[2].textContent, 'Personaje');
    assert.equal(el('related-titles').children.length, 1);
    assert.equal(el('related-titles').children[0].media.id, '702');
    assert.equal(el('related-count').textContent, '1 título');
    context.FxMetadata.moviePortraits = async () => [
      { name: 'Actor', image: '', character: '' },
      {
        name: 'Nueva',
        image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Foto.jpg?width=250',
        character: '',
      },
    ];
    await context.FxExperience.loadDetail({ id: '701', type: 'movie', title: 'Actual' });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(el('cast-members').children.length, 2);
    assert.equal(el('cast-members').children[0].children[2].textContent, 'Personaje');
    const photo = el('cast-members').querySelector('a img');
    assert.ok(photo.src.includes('Foto.jpg'));
    photo.dispatchEvent(new document.defaultView.Event('error'));
    assert.equal(el('cast-members').querySelectorAll('img').length, 1);
    delete context.FxMetadata.moviePortraits;
    let resolveExtras;
    context.FxMetadata.extras = () => new Promise((resolve) => (resolveExtras = resolve));
    const oldDetail = context.FxExperience.loadDetail({
      id: '703',
      type: 'movie',
      title: 'Anterior',
    });
    await new Promise((resolve) => setImmediate(resolve));
    context.FxMetadata.extras = async () => {
      throw Error('sin red');
    };
    await context.FxExperience.loadDetail({ id: '704', type: 'movie', title: 'Nueva' });
    assert.equal(el('cast-section').hidden, true);
    assert.equal(el('related-section').hidden, true);
    resolveExtras({
      cast: [{ name: 'Viejo', character: 'Anterior', image: '' }],
      suggestions: [{ id: '705', type: 'movie', title: 'Vieja recomendación' }],
    });
    await oldDetail;
    assert.equal(el('cast-section').hidden, true, 'stale discovery cannot populate another title');
    assert.equal(el('related-titles').children.length, 0);
    console.log(
      'Passed discovery UI: portraits, character names, deduplicated links, metadata outages, empty sections and stale-request cancellation.',
    );
    // Old year-based links are reconciled only through a verified episode mapping.
    context.FxMetadata.extras = async () => ({ cast: [], suggestions: [] });
    context.FxMetadata.load = async () => ({
      ...data,
      episodes: [
        { season: 1, episode: 1, title: 'Primero' },
        { season: 2, episode: 1, title: 'Tercero' },
      ],
      seasons: [
        { number: 1, listed: 1 },
        { number: 2, listed: 1 },
      ],
      legacyEpisodeMap: { '2003:1': { season: 2, episode: 1 } },
    });
    el('season').value = 2003;
    el('episode').value = 1;
    await context.FxExperience.loadDetail({ id: '46260', type: 'tv', title: 'Naruto' });
    assert.equal(el('season').value, '2');
    assert.equal(el('episode').value, '1');
    assert.equal(el('play').disabled, false);
    assert.equal(context.FxExperience.playState(), 'ready');
    console.log(
      'Passed legacy anime UI: verified old-year links become valid season/episode selections before playback.',
    );
    // Playback readiness is delivered after episode normalization, without waiting for recommendations.
    let finishRecommendations,
      readyCalled = false;
    context.FxMetadata.extras = () => new Promise((resolve) => (finishRecommendations = resolve));
    el('season').value = 2003;
    el('episode').value = 1;
    const readyLoad = context.FxExperience.loadDetail(
      { id: '46260', type: 'tv', title: 'Naruto' },
      () => {
        readyCalled = true;
        assert.equal(el('season').value, '2');
        assert.equal(context.FxExperience.playState(), 'ready');
      },
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(readyCalled, true);
    finishRecommendations({ cast: [], suggestions: [] });
    await readyLoad;
  });
});
