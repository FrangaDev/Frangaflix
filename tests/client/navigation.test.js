// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

describe('navigation', () => {
  it('conserva los casos de regresión existentes', async () => {
    const app = await readFile(new FileURL('../../web/app.js', import.meta.url), 'utf8');
    const declaration = app.match(/^let favorites\s*=[\s\S]*?;/m)[0];
    const route = app.slice(app.indexOf('function setRoute('), app.indexOf('function routeState('));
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
    vm.createContext(context);
    // Emulate an injected script that uses the global history name as its receiver.
    vm.runInContext(
      'const push=history.pushState,replace=history.replaceState;history.pushState=function(...args){return push.apply(history,args)};history.replaceState=function(...args){return replace.apply(history,args)}',
      context,
    );
    vm.runInContext(declaration + '\n' + route, context);
    context.setRoute('/watch/2');
    context.setRoute('/title/movie/2', true);
    assert.deepEqual(calls, [
      ['push', '/watch/2'],
      ['replace', '/title/movie/2'],
    ]);
    assert.equal(
      vm.runInContext('history===window.history', context),
      true,
      'playback library must not shadow native History',
    );
    assert.deepEqual(Object.keys(vm.runInContext('playbackHistory', context)), []);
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
    vm.runInContext(
      app.slice(app.indexOf('async function openAnime('), app.indexOf('function grid(')),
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
