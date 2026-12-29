// @ts-check
import { describe, expect, it } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import {
  createPlay,
  createStop,
  createQueueNextEpisode,
  createRecordProgress,
  createResumeWatching,
} from '../../src/client/features/catalog/actions.js';
import { createCard, createRender } from '../../src/client/features/catalog/view.js';

describe('seguir viendo después de terminar un episodio', () => {
  it('ofrece el próximo episodio sin avance y lo abre desde el inicio', () => {
    const { window, document, get } = browserFixture();
    window.scrollTo = () => {};
    const media = { id: '1', type: 'tv', title: 'Rick y Morty', year: '2013' },
      finished = { season: 1, episode: 5 },
      history = {
        'tv:1': {
          ...media,
          ...finished,
          time: 590,
          duration: 600,
          completed: false,
          dismissed: false,
          updated: 1,
        },
        'movie:2': {
          id: '2',
          type: 'movie',
          title: 'Terminada',
          time: 600,
          duration: 600,
          completed: true,
          updated: 2,
        },
      },
      watched = {},
      saves = [],
      routes = [],
      opens = [];
    const store = {
      playbackHistory: history,
      watched,
      save: (name) => saves.push(name),
    };
    const mediaApi = {
      key: (item) => `${item.type}:${item.id}`,
      episodeKey: (item, nums) => `${item.type}:${item.id}:${nums.season}:${nums.episode}`,
    };
    const catalogState = { lastSaved: 0, view: 'home', searchTerm: '', catalog: null };
    const catalog = {
      allCatalogItems: () => [],
      syncNewEpisodes() {},
      renderEpisodes() {},
      openDetail: (item, options) => opens.push([item, options]),
    };
    const deps = {
      store,
      media: mediaApi,
      catalog,
      dom: { $: get, esc: (value) => String(value) },
      filters: { years() {} },
      router: {
        watchURL: (item, nums) => `/watch/${item.id}/${nums.season}/${nums.episode}`,
        setRoute: (url) => routes.push(url),
      },
    };
    catalog.card = createCard(deps, catalogState, { window, document });
    catalog.render = createRender(deps, catalogState, { window, document });
    catalog.resumeWatching = createResumeWatching(deps, catalogState, { window, document });
    const progress = createRecordProgress(deps, catalogState, { window, document });
    const queue = createQueueNextEpisode(deps, { window, document });
    progress(media, finished, 600, 600);
    expect(history['tv:1'].completed).toBe(true);
    expect(watched['tv:1:1:5'].episode).toBe(5);
    queue(media, finished, { season: 1, episode: 6 });
    expect(history['tv:1']).toMatchObject({
      season: 1,
      episode: 6,
      time: 0,
      duration: 0,
      completed: false,
      upNext: true,
    });
    progress(media, finished, 600, 600);
    expect(history['tv:1'].completed).toBe(false);
    catalog.render();
    expect(get('resume-section').hidden).toBe(false);
    expect(get('resume').querySelectorAll('.card').length).toBe(1);
    expect(get('resume').textContent).toContain('T1 E6 · Siguiente episodio');
    expect(get('resume').querySelector('progress')).toBe(null);
    expect(get('resume').querySelector('.card').getAttribute('aria-label')).toContain(
      'Empezar siguiente episodio',
    );
    get('resume').querySelector('.card').click();
    expect(routes).toEqual(['/watch/1/1/6']);
    expect(opens[0][1]).toMatchObject({ watch: true, season: 1, episode: 6 });
    expect(saves).toContain('fran-cinema-history');
    for (let i = 3; i < 18; i++)
      history['movie:' + i] = {
        id: String(i),
        type: 'movie',
        title: 'Otra ' + i,
        time: 65,
        duration: 365,
        updated: i,
      };
    catalog.render();
    const rail = get('resume');
    expect(rail.querySelectorAll('.card')).toHaveLength(12);
    expect(rail.textContent).toContain('Quedan 5 min');
    expect(rail.querySelectorAll('.card')[1].title).toContain('1:05');
    rail.querySelector('.resume-more').click();
    expect(rail.querySelectorAll('.card')).toHaveLength(16);
    expect(rail.querySelector('.resume-more')).toBeNull();
    expect(rail.textContent).not.toContain('Terminada');
    queue(media, { season: 1, episode: 6 }, null);
    expect(history['tv:1'].upNext).toBe(true);
  });
});

it('protege el avance ante aperturas fallidas, cambios de episodio y eventos atrasados', () => {
  const { window, document, get } = browserFixture();
  get('playback-mode').value = 'direct';
  const media = { id: '9', type: 'tv', title: 'Serie' };
  const state = { selected: media, lastSaved: 0 };
  const saved = { ...media, season: 1, episode: 2, time: 257, duration: 600 };
  const store = { playbackHistory: { 'tv:9': saved }, watched: {}, save: () => {} };
  let episode = 3;
  const attempts = [],
    viewings = [];
  const deps = {
    store,
    account: {
      mode: 'account',
      user: { id: 'test' },
      recordViewing: (session, m, nums, completed) => viewings.push([nums.episode, completed]),
    },
    dom: { $: get },
    media: { key: () => 'tv:9', episodeKey: () => 'tv:9:1:4' },
    catalog: { episodeNumbers: () => ({ season: 1, episode }), renderEpisodes() {} },
    player: {
      stop() {},
      play(_m, _n, _s, progress, options) {
        attempts.push({ progress, options });
      },
    },
  };
  deps.catalog.stop = createStop(deps, state, { window, document });
  deps.catalog.recordProgress = createRecordProgress(deps, state, { window, document });
  const play = createPlay(deps, state, { window, document });
  saved.playback = { provider: 'latinobrid', resumeSource: 'a'.repeat(32) };
  episode = 2;
  play(false);
  expect(attempts.pop().options.resume).toEqual(saved.playback);
  episode = 3;
  play(false);
  expect(attempts[0].options.resume).not.toHaveProperty('resumeSource');
  expect(attempts[0].options.resume).not.toHaveProperty('provider');
  attempts[0].progress(0, 0);
  attempts[0].options.onSettings({ audio: 'en' });
  expect(store.playbackHistory['tv:9']).toBe(saved);
  episode = 4;
  play(false);
  attempts[0].progress(10, 600);
  expect(store.playbackHistory['tv:9']).toBe(saved);
  attempts[1].options.onSettings({ audio: 'es-419' });
  attempts[1].progress(4, 20);
  attempts[1].progress(0, 0);
  attempts[1].progress(9, 0);
  expect(store.playbackHistory['tv:9']).toMatchObject({
    episode: 4,
    time: 9,
    duration: 20,
    completed: false,
    playback: { audio: 'es-419' },
  });
  attempts[1].progress(20, 20);
  expect(store.playbackHistory['tv:9'].completed).toBe(true);
  deps.catalog.stop();
  attempts[1].progress(1, 20);
  expect(store.playbackHistory['tv:9'].time).toBe(20);
  expect(viewings).toEqual([
    [4, false],
    [4, true],
  ]);
});
