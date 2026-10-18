// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createRouter } from '../../src/client/core/router.js';
import { createOpenAnime } from '../../src/client/features/catalog/actions.js';
import { createStore } from '../../src/client/core/store.js';

describe('navigation', () => {
  it('conserva los casos de regresión existentes', async () => {
    const calls = [];
    class History {
      pushState(state, title, path) {
        assert.ok(this instanceof History, 'History methods require their native receiver');
        calls.push(['push', path]);
      }
      replaceState(state, title, path) {
        assert.ok(this instanceof History);
        calls.push(['replace', path]);
      }
    }
    const context = { History, history: new History(), read: () => ({}), TypeError };
    context.window = context;
    const push = context.history.pushState,
      replace = context.history.replaceState;
    context.history.pushState = (...args) => push.apply(context.history, args);
    context.history.replaceState = (...args) => replace.apply(context.history, args);
    context.setRoute = createRouter({}, context).setRoute;
    const store = createStore({ dom: { toast() {} } }, { localStorage: { getItem: () => null } });
    context.setRoute('/watch/2');
    context.setRoute('/title/movie/2', true);
    assert.deepEqual(calls, [
      ['push', '/watch/2'],
      ['replace', '/title/movie/2'],
    ]);
    assert.equal(
      context.history === context.window.history,
      true,
      'playback library must not shadow native History',
    );
    assert.deepEqual(Object.keys(store.playbackHistory), []);
    // A third-party wrapper can also have the wrong receiver independently of our variables.
    context.history.pushState = () => {
      throw new TypeError('Illegal invocation');
    };
    context.setRoute('/watch/3/1/2');
    assert.deepEqual(calls.at(-1), ['push', '/watch/3/1/2']);
    context.history.replaceState = () => {
      throw new TypeError('Illegal invocation');
    };
    context.setRoute('/', true);
    assert.deepEqual(calls.at(-1), ['replace', '/']);
    context.history.pushState = () => {
      const error = Error('Blocked navigation');
      error.name = 'SecurityError';
      throw error;
    };
    assert.throws(() => context.setRoute('/bad'), /Blocked navigation/);
    console.log(
      'Passed navigation: unshadowed global History, injected wrappers, Illegal invocation fallback, push/replace and real errors.',
    );
    // AniList IDs must never be treated as movie/TV IDs when opening Anime.
    let openedAnime = null,
      animeNotice = '';
    context.notice = (message) => (animeNotice = message);
    context.openDetail = (media) => (openedAnime = media);
    context.normalize = (media) => media;
    context.api = async () => ({
      results: [
        { id: '46260', type: 'tv', title: 'Naruto', year: '2002' },
        { id: '999', type: 'movie', title: 'Naruto', year: '2014' },
      ],
    });
    context.request = 0;
    context.openAnime = createOpenAnime(
      {
        get api() {
          return context.api;
        },
        media: { normalize: context.normalize },
        dom: { notice: context.notice },
        catalog: { openDetail: context.openDetail },
      },
      context,
    );
    await context.openAnime({ id: '20', type: 'anime', title: 'Naruto', year: '2002' });
    assert.equal(openedAnime.id, '46260');
    assert.equal(openedAnime.type, 'tv');
    openedAnime = null;
    context.api = async () => ({
      results: [
        { id: '1', type: 'tv', title: 'Naruto', year: '2002' },
        { id: '2', type: 'movie', title: 'Naruto', year: '2002' },
      ],
    });
    await context.openAnime({ id: '20', title: 'Naruto', year: '2002' });
    assert.equal(openedAnime, null);
    assert.match(animeNotice, /única/);
    console.log(
      'Passed Anime navigation: AniList identity resolves to matching title/year and ambiguous matches do not open the wrong title.',
    );
  });
});
