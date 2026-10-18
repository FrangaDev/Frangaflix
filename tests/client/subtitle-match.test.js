// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

describe('subtitle-match', () => {
  it('conserva los casos de regresión existentes', async () => {
    const ctx = { URL, AbortController };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(
      await readFile(new FileURL('../../web/subtitle-match.js', import.meta.url), 'utf8'),
      ctx,
    );
    const match = ctx.FxSubtitleMatch;
    const context = {
      preference: 'es-419',
      media: { type: 'movie', title: 'Movie Title' },
      source: { fileName: 'Movie.Title.2020.Extended.BluRay.x264-GROUP.mkv', fps: 23.976 },
      duration: 7200,
    };
    const exact = { lang: 'es', label: 'Movie.Title.2020.Extended.BluRay.x264-GROUP', fps: 23.976 },
      wrong = { lang: 'es-419', label: 'Movie.Title.2020.Theatrical.WEB-DL-OTHER', fps: 25 };
    const cues = (end) => [
      { start: 20, end: 25, text: 'Hola' },
      { start: end - 2, end, text: 'Final' },
    ];
    assert.equal(match.assess(exact, context, cues(6900)).eligible, true);
    assert.equal(
      match.assess(
        exact,
        { ...context, source: { fileName: 'Movie.Extended.Remastered-GROUP.mkv' } },
        cues(6900),
      ).eligible,
      true,
      'missing remaster label is not a contradictory cut',
    );
    assert.equal(
      match.assess(wrong, context, cues(7000)).eligible,
      false,
      'known cut mismatch overrides Latino preference',
    );
    assert.equal(
      match.assess(exact, context, cues(7600)).eligible,
      false,
      'cues extending beyond video rejected',
    );
    assert.equal(
      match.assess({ ...exact, fps: 24 }, context, cues(6900)).reasons.includes('FPS compatibles'),
      true,
      '23.976 vs 24 is not assumed to need retiming',
    );
    const noMetadata = {
      preference: 'es',
      media: { type: 'movie', title: 'Movie Title' },
      source: { url: 'https://cdn.test/video.m3u8?token=private' },
      duration: 7200,
    };
    assert.equal(
      match.assess({ lang: 'es', label: 'Movie Title' }, noMetadata, cues(6900)).label,
      'Coincidencia aproximada',
      'duration alone never means exact synchronization',
    );
    const similarEnd = match.assess({ lang: 'es', label: 'Movie Title' }, noMetadata, cues(7190));
    assert.equal(
      similarEnd.score,
      match.assess({ lang: 'es', label: 'Movie Title' }, noMetadata, cues(6500)).score,
      'last cue need not coincide with runtime',
    );
    assert.equal(
      match.assess(
        { lang: 'es', label: 'Movie Title English' },
        { ...noMetadata, preference: 'en' },
      ).eligible,
      false,
      'release filename cannot override explicit Spanish language',
    );
    assert.equal(
      match.assess(
        { lang: 'es', label: 'Movie Title S02E03' },
        { ...noMetadata, media: { type: 'tv' }, episode: { season: 2, episode: 4 } },
      ).eligible,
      false,
    );
    assert.equal(
      match.assess(
        { lang: 'es', label: 'Version', season: 1, episode: 8 },
        { ...noMetadata, media: { type: 'tv' }, episode: { season: 1, episode: 7 } },
      ).eligible,
      false,
    );
    assert.equal(
      match.assess(
        { lang: 'es', label: 'Version' },
        noMetadata,
        Array.from({ length: 80 }, (_, i) => ({ start: i * 20, end: i * 20 + 2, text: 'Texto' })),
      ).eligible,
      false,
      'clearly incomplete full-film subtitle rejected',
    );
    assert.equal(
      match.assess({ lang: 'es', label: 'Version' }, noMetadata, cues(6900)).eligible,
      true,
      'credits and normal silent endings allowed',
    );
    assert.equal(
      match.assess(exact, { ...context, duration: Infinity }, cues(6900)).timingChecked,
      false,
    );
    assert.equal(match.assess(exact, { ...context, duration: NaN }).timingChecked, false);
    assert.equal(
      match.assess(
        { lang: 'es', source: 'subtitlecat', label: 'Wrong title', confident: false },
        noMetadata,
      ).eligible,
      false,
      'unconfirmed Cat search hits remain manual',
    );
    assert.equal(
      match.rank(
        [
          { lang: 'es', label: 'Español' },
          { lang: 'es', label: 'Español latino' },
        ],
        { preference: 'es-419' },
      )[0].index,
      1,
    );
    const controller = new AbortController();
    let active = 0,
      maxActive = 0,
      downloads = 0;
    const subs = [
      { lang: 'es', label: 'Español largo', end: 8000 },
      { lang: 'es', label: 'Español bueno', end: 6900 },
      { lang: 'es', label: 'Español falla', fail: true },
      { lang: 'es', label: 'Español otro', end: 6800 },
      { lang: 'es', label: 'Español extra', end: 6500 },
    ];
    const choice = await match.select(
      subs,
      noMetadata,
      async (sub) => {
        downloads++;
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setImmediate(r));
        active--;
        if (sub.fail) throw Error('offline');
        return cues(sub.end);
      },
      { signal: controller.signal },
    );
    assert.equal(choice.sub.label, 'Español bueno');
    assert.equal(downloads, 4);
    assert.equal(maxActive, 2);
    controller.abort();
    await assert.rejects(
      match.select(subs, noMetadata, async () => cues(6900), { signal: controller.signal }),
    );
    const original = cues(6900);
    await match.select([exact], context, async () => original);
    assert.equal(original[0].start, 20, 'selection never stretches or shifts timestamps');
    console.log(
      'Passed subtitle matching: editions/FPS, language, episodes, time bounds, incomplete files, credits, unknown metadata, bounded concurrency, failures, cancellation and untouched timing.',
    );

    const proxied =
      'https://frangaflix.pages.dev/api/frame/media?' +
      new URLSearchParams({
        path:
          '/api/proxy?' +
          new URLSearchParams({ url: 'https://cdn.test/Movie.Extended-GROUP.mp4?token=private' }),
      });
    assert.ok(
      match
        .assess(exact, { ...context, source: { url: proxied } }, cues(6900))
        .reasons.includes('Misma edición'),
      'extract release filename through proxy without using its token',
    );
    assert.equal(match.assess(exact, context, []).compatible, false);
    for (const lang of [
      'es',
      'es-419',
      'es_MX',
      'spa',
      'spl',
      'Spanish',
      'Español',
      'Español latino',
      'Castellano',
      'Latino',
      'Latam',
    ])
      assert.equal(match.isSpanish({ lang }), true, lang);
    assert.equal(match.isSpanish({ lang: 'en', label: 'Movie.Spanish.Release' }), false);
    assert.equal(match.isSpanish({ lang: 'und', label: 'OpenSubtitles · Español' }), true);
    assert.equal(match.isSpanish({ lang: 'fr' }), false);
  });
});
