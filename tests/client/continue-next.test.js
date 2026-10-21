// @ts-check
import { describe, expect, it } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import {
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
    queue(media, { season: 1, episode: 6 }, null);
    expect(history['tv:1'].upNext).toBe(true);
  });
});
