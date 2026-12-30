// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createSagas } from '../../src/client/features/catalog/sagas.js';
import { browserFixture } from '../helpers/browser.js';

describe('sagas', () => {
  it('conserva los casos de regresión existentes', async () => {
    const empty = browserFixture();
    empty.document.body.replaceChildren();
    const { find, groups } = createSagas({}, empty.window);
    const hp = find({ id: '671', type: 'movie' });
    assert.equal(hp.group.name, 'Harry Potter');
    assert.equal(hp.group.items.length, 8);
    assert.equal(hp.group.items.at(-1).id, '12445');
    const lotr = find({ id: '120', type: 'movie' });
    assert.equal(lotr.group.items.length, 3);
    assert.equal(lotr.universe, 'La Tierra Media');
    assert.equal(lotr.related.length, 4);
    assert.ok(lotr.related.some((m) => m.type === 'tv' && m.id === '84773'));
    assert.equal(find({ id: '84773', type: 'tv' }).group.items.length, 7);
    assert.equal(
      find({ id: '84773', type: 'movie' }),
      null,
      'numeric IDs from different media types must never match',
    );
    assert.equal(
      find({ id: '999999', type: 'movie', title: 'Harry Potter' }),
      null,
      'title words cannot invent franchise membership',
    );
    for (const group of groups) {
      const ids = group.items.map((m) => m.type + ':' + m.id);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(group.items.every((m) => /^\d+$/.test(m.id) && /^\d{4}-\d{2}-\d{2}$/.test(m.date)));
      assert.deepEqual(
        Array.from(group.items, (m) => m.date),
        Array.from(group.items, (m) => m.date).sort(),
      );
    }
    // Render real saga code with lightweight DOM nodes and the shared card interface.
    const { document, get: el, create } = browserFixture();
    let calls = 0,
      inflight = 0,
      max = 0;
    const ui = {
      window: {},
      document,
      watched: { 'movie:672': {} },
      playbackHistory: {},
      AbortController,
      AbortSignal,
      URLSearchParams,
      FxMetadata: { safeImage: (value) => value || '' },
      card: (media, target) => {
        const wrap = create('div'),
          button = create('div'),
          meta = create('div');
        button.className = 'card';
        button.media = media;
        meta.className = 'card-meta';
        wrap.append(button, meta);
        target.append(wrap);
      },
      fetch: async (address) => {
        calls++;
        inflight++;
        max = Math.max(max, inflight);
        await new Promise((r) => setImmediate(r));
        inflight--;
        const url = new URL(address, 'https://test');
        return Response.json({
          id: url.searchParams.get('id'),
          type: url.searchParams.get('type'),
          poster: 'https://image.tmdb.org/t/p/w500/test.jpg',
        });
      },
      addEventListener() {},
    };
    ui.window = ui;
    ui.FxSagas = createSagas(
      {
        metadata: ui.FxMetadata,
        store: { watched: ui.watched, playbackHistory: ui.playbackHistory },
        catalog: { card: ui.card },
      },
      ui,
    );
    await ui.FxSagas.load({ id: '671', type: 'movie' });
    assert.equal(el('saga-section').hidden, false);
    assert.equal(el('saga-titles').children.length, 8);
    assert.match(el('saga-position').textContent, /Película 1 de 8/);
    assert.equal(el('saga-titles').children[0].children[0].disabled, true);
    assert.match(el('saga-titles').children[1].querySelector('.card-meta').textContent, /Vista/);
    assert.ok(max <= 3);
    const count = calls;
    await ui.FxSagas.load({ id: '672', type: 'movie' });
    assert.equal(calls, count, 'repeat visits reuse public metadata');
    await ui.FxSagas.load({ id: '348', type: 'movie' });
    assert.equal(el('saga-order').hidden, false);
    el('saga-order').click();
    assert.equal(el('saga-titles').querySelector('.card').media.id, '70981');
    el('saga-order').click();
    assert.equal(el('saga-titles').querySelector('.card').media.id, '348');
    ui.FxSagas.clear();
    assert.equal(el('saga-section').hidden, true);
    await ui.FxSagas.load({ id: '99999', type: 'movie' });
    assert.equal(el('saga-section').hidden, true);
    console.log(
      'Passed sagas: ID-based membership, Harry Potter order/count, Middle-earth series links, no title guesses, watched/current markers, metadata cache and bounded loading.',
    );
  });
});

import { createCollections } from '../../src/client/features/catalog/collections.js';
import { createCard } from '../../src/client/features/catalog/view.js';

it('abre las fases del Infinito, cuenta vistas y vuelve al catálogo', () => {
  const { window, get } = browserFixture();
  const store = {
    watched: { 'movie:1726': {} },
    favorites: {},
    playbackHistory: { 'movie:1724': { completed: true } },
  };
  const deps = {
    store,
    dom: { $: get, esc: (v) => String(v) },
    media: { key: (m) => m.type + ':' + m.id },
    catalog: { allCatalogItems: () => [], openDetail: () => {}, toggleFavorite: () => false },
  };
  deps.sagas = createSagas(deps, window);
  deps.catalog.card = createCard(deps, {}, window);
  const collections = createCollections(deps, window);
  const root = get('content');
  deps.catalog.render = () => {
    root.replaceChildren();
    return collections.render();
  };
  assert.equal(deps.catalog.render(), false);
  assert.equal(root.querySelectorAll('[data-collection]').length, 17);
  root.querySelector('[data-collection="infinity"]').click();
  assert.match(root.querySelector('.collection-title small').textContent, /2 de 23 vistas/);
  assert.deepEqual(
    Array.from(root.querySelectorAll('.movie-collections .grid'), (row) => row.children.length),
    [6, 6, 11],
  );
  root.querySelector('[aria-label="Cerrar colección"]').click();
  assert.equal(root.querySelector('.collection-title'), null);
  root.querySelector('.collection-toggle').click();
  const search = root.querySelector('input');
  search.value = 'spiderman';
  search.dispatchEvent(new window.Event('input'));
  assert.ok(root.querySelector('[data-collection="tobey"]'));
  assert.equal(root.querySelector('[data-collection="lotr"]'), null);
  root.querySelector('[data-collection="tobey"]').click();
  let target;
  deps.catalog.watchEpisode = (m) => {
    target = m;
  };
  root.querySelector('.collection-play').click();
  assert.equal(target.id, '557');
  root.querySelector('.collection-title button').click();
  assert.equal(root.querySelector('input').value, 'spiderman');
});

it('mantiene colecciones únicas, cronologías completas y pertenencia múltiple', () => {
  const { window } = browserFixture();
  const { groups } = createSagas({}, window);
  assert.equal(groups.length, 177);
  assert.equal(new Set(groups.map((g) => g.id)).size, groups.length);
  for (const g of groups) {
    assert.ok(g.category && g.items.length >= 2, g.name);
    assert.ok(
      g.items.every((m) => /^tt\d+$/.test(m.imdb) && m.title && m.type === 'movie'),
      g.name,
    );
    if (g.chronology)
      assert.deepEqual(
        [...g.chronology].sort((a, b) => a - b),
        g.items.map((_, i) => i),
        g.name,
      );
  }
  const memberships = groups.filter((g) => g.items.some((m) => m.id === '299534')).map((g) => g.id);
  assert.deepEqual(memberships, ['infinity', 'avengers', 'mcu']);
  assert.equal(groups.find((g) => g.id === 'xmen').items.length, 13);
});
it('filtra colecciones por géneros de una misma película y muestra toda la saga al abrirla', () => {
  const { window, get } = browserFixture();
  const root = get('content');
  const deps = {
    dom: { $: get, esc: String },
    media: { key: (m) => m.type + ':' + m.id },
    store: { watched: {}, playbackHistory: {}, favorites: {} },
    catalog: { allCatalogItems: () => [] },
    sagas: createSagas({}, window),
  };
  const collections = createCollections(deps, window);
  const tags = new Set(['Action', 'Sci-Fi']);
  deps.catalog.card = createCard(deps, {}, window);
  deps.catalog.render = () => {
    root.replaceChildren();
    return collections.render(tags);
  };
  deps.catalog.render();
  const tiles = [...root.querySelectorAll('[data-collection]')];
  assert.ok(tiles.some((b) => b.dataset.collection === 'xmen'));
  assert.ok(!tiles.some((b) => b.dataset.collection === 'hang'));
  for (const b of tiles) {
    const group = deps.sagas.groups.find((g) => g.id === b.dataset.collection);
    assert.ok(group.items.some((m) => m.genres.includes('Action') && m.genres.includes('Sci-Fi')));
  }
  root.querySelector('[data-collection="xmen"]').click();
  assert.equal(root.querySelectorAll('.movie-collections .grid .card').length, 13);
});
