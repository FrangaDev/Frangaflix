// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

describe('new-episodes', () => {
  it('conserva los casos de regresión existentes', async () => {
    const source = await readFile(
        new FileURL('../../web/new-episodes.js', import.meta.url),
        'utf8',
      ),
      context = { window: {}, document: { getElementById: () => null } };
    vm.createContext(context);
    vm.runInContext(source, context);
    const { unseen } = context.window.FxNewEpisodes;
    const now = Date.parse('2026-10-16T12:00:00Z'),
      media = { id: '123', type: 'tv' },
      day = 86400000;
    const episode = (season, number, days) => ({
      season,
      episode: number,
      title: 'Capítulo ' + number,
      released: new Date(now - days * day).toISOString(),
    });
    const list = [
      episode(1, 1, 31),
      episode(1, 2, 30),
      episode(1, 3, 2),
      episode(2, 1, 1),
      episode(2, 2, -1),
      { season: 2, episode: 3 },
      { season: 2, episode: 4, released: 'invalid' },
      episode(0, 1, 1),
      episode(2, 1, 1),
    ];
    assert.deepEqual(
      Array.from(unseen(media, list, {}, {}, now), (e) => [e.season, e.episode]),
      [
        [1, 2],
        [1, 3],
        [2, 1],
      ],
      'only released episodes in the 30-day window, without duplicates/specials',
    );
    assert.deepEqual(
      Array.from(
        unseen(
          media,
          list,
          { 'tv:123:1:2': {} },
          { 'tv:123': { season: 1, episode: 3, completed: true } },
          now,
        ),
        (e) => [e.season, e.episode],
      ),
      [[2, 1]],
    );
    assert.equal(
      unseen(
        media,
        [episode(1, 3, 1)],
        { 'tv:999:1:3': {} },
        { 'tv:123': { season: 1, episode: 3, completed: false } },
        now,
      ).length,
      1,
      'other series and partial progress cannot hide an episode',
    );
    const app = await readFile(new FileURL('../../web/app.js', import.meta.url), 'utf8');
    let route, opened;
    const player = { value: 'embed' },
      ctx = {
        window: { FxAccount: { mode: 'account' }, scrollTo() {} },
        $: () => player,
        FxPreferences: { set() {} },
        setRoute: (path) => (route = path),
        watchURL: (m, e) => '/watch/' + m.id + '/' + e.season + '/' + e.episode,
        openDetail: (m, options) => (opened = { m, options }),
      };
    ctx.FxAccount = ctx.window.FxAccount;
    vm.createContext(ctx);
    vm.runInContext(
      app.slice(app.indexOf('function watchEpisode('), app.indexOf('function syncNewEpisodes(')),
      ctx,
    );
    ctx.watchEpisode(media, { season: 2, episode: 1 });
    assert.equal(route, '/watch/123/2/1');
    assert.equal(opened.options.watch, true);
    assert.equal(opened.options.season, 2);
    assert.equal(player.value, 'direct');
    opened = null;
    ctx.FxAccount.mode = 'locked';
    ctx.watchEpisode(media, { season: 2, episode: 2 });
    assert.equal(opened, null);
    console.log(
      'Passed new episodes: verified release window, future/unknown dates, watched/progress filtering, season boundaries, deduplication and authenticated exact-episode playback.',
    );
    // Refresh must replace the shared episode cache so a newly released chapter can open.
    let resolved = 0;
    const metadata = {
      window: {},
      FxSeries: {
        resolve: async () => ({
          episodes: Array.from({ length: ++resolved }, (_, i) => ({ season: 1, episode: i + 1 })),
        }),
      },
    };
    metadata.window = metadata;
    vm.createContext(metadata);
    vm.runInContext(
      await readFile(new FileURL('../../web/metadata.js', import.meta.url), 'utf8'),
      metadata,
    );
    const m = { id: '123', type: 'tv' };
    assert.equal((await metadata.FxMetadata.load(m)).episodes.length, 1);
    assert.equal((await metadata.FxMetadata.load(m)).episodes.length, 1);
    assert.equal((await metadata.FxMetadata.load(m, undefined, true)).episodes.length, 2);
    assert.equal(
      (await metadata.FxMetadata.load(m)).episodes.length,
      2,
      'opening the card sees the refreshed episode list',
    );
  });
});
