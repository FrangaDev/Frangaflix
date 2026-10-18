// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  createSearch,
  createApplyRoute,
  createRefreshLibrary,
} from '../../src/client/features/catalog/actions.js';
import { createSearchMatch } from '../../src/client/features/catalog/search-match.js';
import { browserFixture } from '../helpers/browser.js';

describe('search', () => {
  it('conserva los casos de regresión existentes', async () => {
    const searchPorts = (context) => ({
      get api() {
        return context.api;
      },
      get searchMatch() {
        return context.FxSearchMatch;
      },
      dom: { $: context.$, notice: context.notice },
      store: {
        get favorites() {
          return context.favorites;
        },
      },
      media: { normalize: context.normalize, key: context.key },
      router: {
        get routeState() {
          return context.routeState;
        },
        get setRoute() {
          return context.setRoute;
        },
      },
      catalog: {
        get applyRoute() {
          return context.applyRoute;
        },
        get render() {
          return context.render;
        },
        get searchCandidates() {
          return context.searchCandidates;
        },
      },
    });
    for (const origin of ['detail', 'watch']) {
      let route = origin,
        navigations = 0,
        closed = 0,
        scrolled = 0,
        complete;
      const { get } = browserFixture();
      const nodes = {
        query: get('query'),
        more: get('more'),
        content: get('content'),
        heading: get('heading'),
      };
      nodes.query.value = 'Matrix';
      const context = {
        request: 0,
        searchTerm: '',
        page: 1,
        totalPages: 1,
        results: [],
        view: 'home',
        favorites: {},
        $: (id) => nodes[id],
        routeState: () => ({ kind: route }),
        setRoute: (path) => {
          assert.equal(path, '/');
          route = 'home';
          navigations++;
        },
        applyRoute: () => {
          closed++;
        },
        window: { scrollTo: () => scrolled++ },
        notice() {},
        render() {
          assert.equal(route, 'home');
        },
        normalize: (m) => m,
        key: (m) => m.id,
        api: () => new Promise((r) => (complete = r)),
      };
      context.search = createSearch(searchPorts(context), context, context);
      const pending = context.search();
      assert.equal(navigations, 1);
      assert.equal(closed, 1, 'leave detail/watch before awaiting results');
      assert.equal(scrolled, 1);
      complete({ results: [{ id: '1', title: 'Matrix' }], totalPages: 2 });
      await pending;
      assert.equal(context.results[0].title, 'Matrix');
      assert.equal(nodes.more.disabled, false);
      context.api = async () => ({ results: [{ id: '2', title: 'Matrix 2' }], totalPages: 2 });
      await context.search(true);
      assert.equal(navigations, 1, 'pagination does not close/reset again');
      assert.equal(context.results.length, 2);
      route = origin;
      context.api = async () => {
        throw Error('offline');
      };
      await context.search();
      assert.equal(route, 'home', 'errors remain visible outside hidden detail route');
      assert.match(nodes.heading.textContent, /Matrix/);
      route = origin;
      context.render = () => {};
      nodes.query.value = ' ';
      await context.search();
      assert.equal(route, origin, 'empty query does not exit playback');
    }
    console.log(
      'Passed: search leaves title/playback routes before loading, pagination, visible errors and empty queries.',
    );

    // A delayed deep-link lookup must not reopen a title after navigating to search.
    let resolveLookup,
      opened = 0;
    const routeContext = {
      routeGeneration: 0,
      routeState: () => ({ kind: 'detail', type: 'movie', id: '1' }),
      knownMedia: () => null,
      api: () => new Promise((resolve) => (resolveLookup = resolve)),
      normalize: (item) => item,
      openDetail: () => opened++,
      routeClasses() {},
      notice() {},
      setRoute() {},
      document: browserFixture().document,
    };
    routeContext.applyRoute = createApplyRoute(
      {
        get api() {
          return routeContext.api;
        },
        router: {
          advance: () => ++routeContext.routeGeneration,
          get generation() {
            return routeContext.routeGeneration;
          },
          routeState: routeContext.routeState,
          routeClasses: routeContext.routeClasses,
          setRoute: routeContext.setRoute,
        },
        media: { normalize: routeContext.normalize },
        dom: { notice: routeContext.notice },
        catalog: { knownMedia: routeContext.knownMedia, openDetail: routeContext.openDetail },
      },
      routeContext,
      routeContext,
    );
    const lookup = routeContext.applyRoute();
    routeContext.routeGeneration++;
    resolveLookup({ results: [{ id: '1', type: 'movie' }] });
    await lookup;
    assert.equal(opened, 0, 'stale route lookup cannot hide search results');

    // Signing in while a watch URL is open must start playback once; ordinary sync must not restart it.
    let starts = 0;
    const { get: control } = browserFixture();
    control('player-shell').hidden = true;
    const playbackContext = {
      window: { FxAccount: { mode: 'account' } },
      libraryMode: 'locked',
      selected: { type: 'movie' },
      read: () => ({}),
      render() {},
      favoriteLabel() {},
      renderEpisodes() {},
      stop() {
        control('player-shell').hidden = true;
      },
      $: control,
      routeState: () => ({ kind: 'watch' }),
      play() {
        starts++;
        control('player-shell').hidden = false;
      },
    };
    playbackContext.refreshLibrary = createRefreshLibrary(
      {
        account: playbackContext.window.FxAccount,
        store: { read: playbackContext.read },
        dom: { $: control },
        router: { routeState: playbackContext.routeState },
        catalog: {
          render: playbackContext.render,
          favoriteLabel: playbackContext.favoriteLabel,
          renderEpisodes: playbackContext.renderEpisodes,
          stop: playbackContext.stop,
          play: playbackContext.play,
        },
      },
      playbackContext,
    );
    playbackContext.refreshLibrary();
    assert.equal(starts, 1);
    playbackContext.refreshLibrary();
    assert.equal(starts, 1, 'routine synchronization does not restart video');
    playbackContext.window.FxAccount.mode = 'locked';
    playbackContext.refreshLibrary();
    assert.equal(control('player-shell').hidden, true);
    assert.equal(control('play').disabled, true);
    playbackContext.window.FxAccount.mode = 'account';
    playbackContext.refreshLibrary();
    assert.equal(starts, 2, 'sign-in restores a previously locked watch URL');

    // Local spelling tolerance is bounded; do not rewrite queries or mix media types.
    const match = createSearchMatch();
    const titles = [
      { id: '1', type: 'movie', title: 'The Matrix' },
      { id: '2', type: 'movie', title: 'Obsession' },
      { id: '3', type: 'tv', title: 'Harry Potter y la piedra filosofal' },
      { id: '4', type: 'tv', title: 'Spider-Man' },
      { id: '5', type: 'movie', title: 'El señor de los anillos' },
    ];
    for (const [query, id] of [
      ['Matrxi', '1'],
      ['obssesion', '2'],
      ['harry poter', '3'],
      ['spiderman', '4'],
      ['SENOR', '5'],
    ])
      assert.equal(match.rank(query, titles)[0]?.id, id, query);
    assert.equal(match.rank('zzzz', titles).length, 0);
    assert.equal(match.rank('xy', titles).length, 0);
    assert.equal(match.rank('matrix', [titles[0], titles[0]]).length, 1);
    const tolerant = {
      request: 0,
      searchTerm: '',
      page: 1,
      totalPages: 1,
      results: [],
      view: 'home',
      favorites: {},
      $: (() => {
        const { get } = browserFixture();
        get('query').value = 'Matrxi';
        return get;
      })(),
      routeState: () => ({ kind: 'home' }),
      window: { FxSearchMatch: match },
      FxSearchMatch: match,
      searchCandidates: () => titles,
      notice() {},
      render() {},
      normalize: (m) => m,
      key: (m) => m.type + ':' + m.id,
      api: async () => ({ results: [], totalPages: 1 }),
    };
    tolerant.search = createSearch(searchPorts(tolerant), tolerant, tolerant);
    await tolerant.search();
    assert.equal(tolerant.results[0].title, 'The Matrix');
    assert.equal(
      tolerant.searchTerm,
      'Matrxi',
      'show original query instead of silently changing it',
    );
    assert.equal(tolerant.totalPages, 1);
    console.log(
      'Passed tolerant search: accents, spacing, transpositions, bounded typos, deduplication and explicit fallback with original query.',
    );
  });
});
