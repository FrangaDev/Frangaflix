// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

describe('sagas', () => {
  it('conserva los casos de regresión existentes', async () => {
    const source = await readFile(new FileURL('../../web/sagas.js', import.meta.url), 'utf8'),
      ctx = { window: {}, document: { getElementById: () => null } };
    vm.createContext(ctx);
    vm.runInContext(source, ctx);
    const { find, groups } = ctx.window.FxSagas;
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
    class Node {
      constructor() {
        this.children = [];
        this.hidden = false;
        this.textContent = '';
        this.className = '';
        this.attrs = {};
        this.classList = { add: (c) => (this.className += ' ' + c) };
      }
      append(...nodes) {
        this.children.push(...nodes);
      }
      replaceChildren() {
        this.children = [];
      }
      get lastElementChild() {
        return this.children.at(-1);
      }
      querySelector(selector) {
        return this.children.find((n) => n.className === selector.slice(1));
      }
      setAttribute(k, v) {
        this.attrs[k] = v;
      }
    }
    const nodes = new Map(),
      el = (id) => {
        if (!nodes.has(id)) nodes.set(id, new Node());
        return nodes.get(id);
      };
    let calls = 0,
      inflight = 0,
      max = 0;
    const ui = {
      window: {},
      document: {
        getElementById: el,
        querySelector: () => new Node(),
        createElement: () => new Node(),
      },
      watched: { 'movie:672': {} },
      playbackHistory: {},
      AbortController,
      AbortSignal,
      URLSearchParams,
      FxMetadata: { safeImage: (value) => value || '' },
      card: (media, target) => {
        const wrap = new Node(),
          button = new Node(),
          meta = new Node();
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
    vm.createContext(ui);
    vm.runInContext(source, ui);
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
    ui.FxSagas.clear();
    assert.equal(el('saga-section').hidden, true);
    await ui.FxSagas.load({ id: '99999', type: 'movie' });
    assert.equal(el('saga-section').hidden, true);
    console.log(
      'Passed sagas: ID-based membership, Harry Potter order/count, Middle-earth series links, no title guesses, watched/current markers, metadata cache and bounded loading.',
    );
  });
});
