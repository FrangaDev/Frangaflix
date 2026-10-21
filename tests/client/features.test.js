// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createTiming, createSubtitleMemory } from '../../src/client/features/subtitles/index.js';
import { createSourceHealth } from '../../src/client/features/player/health.js';
import { createMetadata, createFilters } from '../../src/client/features/catalog/index.js';
import { createBackups } from '../../src/client/features/library/index.js';
import { browserFixture } from '../helpers/browser.js';

describe('features', () => {
  it('conserva los casos de regresión existentes', async () => {
    const values = new Map();
    const { document, get: el } = browserFixture();
    const context = {
      window: {},
      document,
      localStorage: {
        getItem: (k) => values.get(k) || null,
        setItem: (k, v) => values.set(k, v),
        removeItem: (k) => values.delete(k),
      },
      Event,
      dispatchEvent() {},
      AbortSignal,
      AbortController,
      URL,
      URLSearchParams,
      Date,
      console,
      setTimeout,
    };
    context.window = context;
    context.FxTiming = createTiming();
    let fit = context.FxTiming.fit(60, 62, 3600, 3650);
    assert.ok(Math.abs(3600 * fit.rate + fit.offset - 3650) < 0.000001);
    assert.throws(() => context.FxTiming.fit(50, 50, 50, 90));
    assert.throws(() => context.FxTiming.fit(0, 0, 10, 100));
    let cue = { start: 100, end: 102, text: 'Hola' };
    assert.equal(context.FxTiming.map(cue, 2, 1.04).start, 106);
    assert.equal(context.FxTiming.map(cue, 0, 1).start, 100);
    assert.equal(context.FxTiming.map(cue, -200, 1), null);
    context.FxSourceHealth = createSourceHealth(context);
    context.FxSourceHealth.record('bowler', true);
    assert.equal(context.FxSourceHealth.order()[0], 'bowler');
    context.FxSourceHealth.record('bowler', false);
    assert.notEqual(context.FxSourceHealth.order()[0], 'bowler');
    context.FxSourceHealth.recordQuery('miner', { elapsedMs: 600, sourceCount: 3 });
    context.FxSourceHealth.recordQuery('valkyrie', { elapsedMs: 14000, sourceCount: 2 });
    assert.equal(context.FxSourceHealth.order(['valkyrie', 'miner'])[0], 'miner');
    context.FxSourceHealth.recordQuery('miner', { elapsedMs: 10, sourceCount: 0 });
    assert.equal(context.FxSourceHealth.read().miner.queryRuns, 1, 'ignores empty responses');
    assert.equal(
      values.get('frangaflix-source-health-v4').includes('https://'),
      false,
      'query health stores only aggregate timing data',
    );
    const fast = { url: 'https://fast.example/video.m3u8?token=secret', server: 'Fast' },
      slow = { url: 'https://slow.example/video.m3u8?token=private', server: 'Slow' };
    context.FxSourceHealth.recordSource('miner', fast, {
      ok: true,
      startupMs: 900,
      rebufferCount: 0,
      rebufferMs: 0,
      playMs: 60000,
    });
    context.FxSourceHealth.recordSource('miner', slow, {
      ok: false,
      startupMs: 12000,
      rebufferCount: 4,
      rebufferMs: 20000,
      playMs: 30000,
    });
    assert.equal(context.FxSourceHealth.orderSources('miner', [slow, fast])[0].server, 'Fast');
    assert.equal(
      values.get('frangaflix-source-qoe-v1').includes('secret'),
      false,
      'never stores temporary media tokens',
    );
    context.FxSubtitleMemory = createSubtitleMemory(context);
    let m = { type: 'tv', id: '1' },
      ep = { season: 1, episode: 1 };
    context.FxSubtitleMemory.remember(m, ep, {
      source: 'subtitlecat',
      path: '/subs/1/Test-es.srt',
      label: 'Edición A',
    });
    assert.equal(context.FxSubtitleMemory.get(m, ep).label, 'Edición A');
    assert.equal(context.FxSubtitleMemory.get(m, { season: 1, episode: 2 }), undefined);
    assert.equal(JSON.stringify(context.FxSubtitleMemory.get(m, ep)).includes('url'), false);
    context.FxMetadata = createMetadata({}, context);
    let list = context.FxMetadata.episodes({
      runtime: '50 min',
      videos: [
        { season: 2, episode: 1, name: 'Temporada dos', released: '2020-01-01' },
        { season: 1, number: 2, name: 'Final temporada uno' },
        { season: 2, episode: 2, name: 'Futuro', released: '2099-01-01' },
      ],
    });
    assert.equal(list[0].episode, 2);
    assert.equal(context.FxMetadata.next(list, 1, 2).season, 2);
    assert.equal(context.FxMetadata.next(list, 2, 1), null);
    assert.equal(context.FxMetadata.safeImage('https://evil.test/image.jpg'), '');
    // Detailed discovery uses the selected TMDB identity, safe images and unique recommendations.
    let extraCalls = 0,
      wrongDetail = false;
    context.fetch = async () => {
      extraCalls++;
      return Response.json({
        success: true,
        id: wrongDetail ? '999' : '603',
        type: 'movie',
        cast: [
          {
            name: 'Keanu Reeves',
            character: 'Neo',
            profile: 'https://image.tmdb.org/t/p/w185/person.jpg',
          },
          { name: 'Keanu Reeves', character: 'Neo' },
          { name: 'Sin foto', profile: 'https://evil.test/person.jpg' },
        ],
        recommendations: [
          { id: '603', type: 'movie', title: 'La misma' },
          {
            id: '604',
            type: 'movie',
            title: 'The Matrix Reloaded',
            poster: 'https://image.tmdb.org/t/p/w500/poster.jpg',
          },
          { id: '604', type: 'movie', title: 'Duplicada' },
          { id: 'bad', title: 'Inválida' },
        ],
        similar: [{ id: '605', title: 'Revolutions', poster: 'javascript:alert(1)' }],
      });
    };
    const extras = await context.FxMetadata.extras(
      { id: '603', type: 'movie' },
      new AbortController().signal,
    );
    assert.equal(extras.cast.length, 2);
    assert.equal(extras.cast[0].character, 'Neo');
    assert.equal(extras.cast[1].image, '');
    assert.equal(extras.suggestions.length, 2);
    assert.equal(extras.suggestions[1].poster, '');
    await context.FxMetadata.extras({ id: '603', type: 'movie' }, new AbortController().signal);
    assert.equal(extraCalls, 1, 'successful discovery is cached by type and ID');
    wrongDetail = true;
    await assert.rejects(
      context.FxMetadata.extras({ id: '604', type: 'movie' }, new AbortController().signal),
      /no coincide/,
    );
    assert.equal(context.FxMetadata.castMembers(['Actor sin foto'])[0].name, 'Actor sin foto');
    context.CaptionSettings = { sanitize: (v) => ({ ...v }) };
    context.FxBackups = createBackups(
      {
        captions: context.CaptionSettings,
        metadata: context.FxMetadata,
        sourceHealth: context.FxSourceHealth,
      },
      context,
    );
    const backup = {
      app: 'frangaflix',
      version: 1,
      data: {
        'fran-cinema-history': {
          'movie:1': {
            id: '1',
            type: 'movie',
            title: 'Prueba',
            time: 50,
            duration: 100,
            poster: 'https://evil.test/x',
          },
          'tv:3': {
            id: '3',
            type: 'tv',
            title: 'Serie',
            season: 2,
            episode: 4,
            time: 0,
            upNext: true,
          },
        },
        'fran-cinema-caption-offsets': { 'movie:1': { seconds: 2, rate: 1.04 } },
        'frangaflix-subtitle-versions': {
          'movie:1': {
            source: 'subtitlecat',
            path: '/subs/1/Test-es.srt',
            url: 'https://temporary.test/token',
            label: 'Versión',
          },
        },
      },
    };
    let clean = context.FxBackups.sanitize(backup);
    assert.equal(clean['fran-cinema-history']['movie:1'].poster, '');
    assert.equal(clean['fran-cinema-history']['tv:3'].upNext, true);
    assert.equal(clean['fran-cinema-caption-offsets']['movie:1'].rate, 1.04);
    assert.equal('url' in clean['frangaflix-subtitle-versions']['movie:1'], false);
    const poisoned = JSON.parse(
      '{"app":"frangaflix","version":1,"data":{"fran-cinema-history":{"__proto__":{}}}}',
    );
    assert.throws(() => context.FxBackups.importData(poisoned));
    values.set(
      'fran-cinema-history',
      JSON.stringify({ 'movie:2': { id: '2', type: 'movie', title: 'Existente' } }),
    );
    context.FxBackups.importData(backup);
    assert.equal(Object.keys(JSON.parse(values.get('fran-cinema-history'))).length, 3);
    context.FxFilters = createFilters({ metadata: context.FxMetadata }, context);
    const year = document.createElement('option');
    year.value = '2020';
    el('filter-year').append(year);
    el('filter-year').value = '2020';
    el('filter-rating').value = '7';
    let items = [
      { id: '1', type: 'movie', title: 'A', year: '2020', rating: 8 },
      { id: '2', type: 'movie', title: 'B', year: '2021', rating: 9 },
    ];
    assert.equal(context.FxFilters.apply(items).length, 1);
    el('filter-year').value = '';
    el('filter-rating').value = '';
    el('filter-sort').value = 'rating';
    assert.equal(context.FxFilters.apply(items)[0].id, '2');
    console.log(
      'Passed: progressive timing, season transitions, source ordering, subtitle memory, backup validation/merge and filters.',
    );
  });
});
