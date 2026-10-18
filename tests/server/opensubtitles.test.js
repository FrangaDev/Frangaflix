// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { onRequest } from '../../functions/api/opensubtitles/[[path]].js';

describe('opensubtitles', () => {
  it('conserva los casos de regresión existentes', async () => {
    const handler = (request) => onRequest({ request });
    const original = globalThis.fetch,
      calls = [];
    let mode = 'ok';
    const remote = 'https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/23792';
    const srt = '1\n00:00:01,000 --> 00:00:03,000\nHola, película.\n';
    const request = (path) => new Request('https://frangaflix.pages.dev/api/opensubtitles/' + path);
    globalThis.fetch = async (address, options) => {
      const url = new URL(address);
      calls.push(url);
      assert.equal(options.redirect, 'manual');
      if (url.hostname === 'opensubtitles-v3.strem.io') {
        if (mode === 'outage') return new Response('down', { status: 503 });
        if (mode === 'invalid') return Response.json({});
        return Response.json({
          subtitles: [
            { url: remote, lang: 'spa', subtitleFileName: 'Version.srt' },
            { url: 'https://evil.test/file', lang: 'spa' },
          ],
        });
      }
      assert.equal(url.hostname, 'subs5.strem.io');
      if (mode === 'redirect')
        return new Response(null, {
          status: 302,
          headers: { Location: 'http://127.0.0.1/private' },
        });
      if (mode === 'large') return new Response('x'.repeat(3000001));
      return new Response(srt);
    };
    try {
      const response = await onRequest({
        request: request('search?type=series&id=tt0944947%3A1%3A2'),
      });
      assert.equal(response.status, 200);
      assert.match(calls[0].pathname, /series\/tt0944947%3A1%3A2.json$/);
      const data = await response.json();
      assert.equal(data.subtitles.length, 1);
      assert.match(data.subtitles[0].url, /^\/api\/opensubtitles\/load\?/);
      const loaded = await handler(
        new Request('https://frangaflix.pages.dev' + data.subtitles[0].url),
      );
      assert.equal(loaded.status, 200);
      assert.equal(await loaded.text(), srt);
      assert.equal(loaded.headers.get('cache-control'), 'private, no-store');
      const ctx = {
        window: {},
        URL,
        URLSearchParams,
        AbortSignal,
        fetch: async (address) => {
          assert.match(address, /^\/api\/opensubtitles\/search\?/);
          return Response.json(data);
        },
      };
      ctx.window = ctx;
      vm.createContext(ctx);
      vm.runInContext(
        await readFile(new FileURL('../../web/subtitles.js', import.meta.url), 'utf8'),
        ctx,
      );
      const found = await ctx.OpenSubtitleSearch.search(
        { type: 'tv', imdb: 'tt0944947', title: 'Prueba' },
        { season: 1, episode: 2 },
        new AbortController().signal,
      );
      assert.equal(found.subtitles.length, 1);
      assert.equal(found.subtitles[0].lang, 'es');
      assert.equal(found.subtitles[0].url, data.subtitles[0].url);
      const count = calls.length;
      for (const bad of [
        'http://127.0.0.1/private',
        'https://subs5.strem.io.evil.test/en/download/subencoding-stremio-utf8/src-api/file/1',
        'https://subs5.strem.io/other',
        'https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/1?url=evil',
      ])
        assert.equal(
          (await handler(request('load?' + new URLSearchParams({ url: bad })))).status,
          400,
        );
      assert.equal((await handler(request('search?type=series&id=tt0944947:0:2'))).status, 400);
      assert.equal(calls.length, count);
      assert.equal(
        (
          await handler(
            new Request(request('search?type=movie&id=tt0133093'), {
              headers: { Origin: 'https://evil.test' },
            }),
          )
        ).status,
        403,
      );
      assert.equal((await handler(new Request(request('load'), { method: 'POST' }))).status, 405);
      for (const failure of ['redirect', 'large']) {
        mode = failure;
        assert.equal(
          (await handler(request('load?' + new URLSearchParams({ url: remote })))).status,
          502,
        );
      }
      for (const failure of ['outage', 'invalid']) {
        mode = failure;
        assert.equal((await handler(request('search?type=movie&id=tt0133093'))).status, 502);
      }
    } finally {
      globalThis.fetch = original;
    }
    console.log(
      'Passed OpenSubtitles: search → normalized same-origin URL → SRT download, Cloudflare/Netlify, language, episode identity, URL/redirect restrictions, size limits and upstream errors.',
    );
    // Obsession's search year differs from its detail year; TMDB identity must beat a wrong 2026 namesake.
    const identities = { window: {}, URL, URLSearchParams, AbortSignal };
    identities.window = identities;
    let lookups = 0;
    identities.fetch = async (address) => {
      if (address.includes('/catalog/'))
        return Response.json({
          metas: [
            { id: 'tt37287335', name: 'Obsession', releaseInfo: '2025' },
            { id: 'tt39060004', name: 'Obsession', releaseInfo: '2026' },
          ],
        });
      lookups++;
      if (address.includes('tt37287335'))
        return Response.json({
          meta: { name: 'Obsession', releaseInfo: '2026', moviedb_id: 1339713 },
        });
      return Response.json({
        meta: { name: 'Obsession', releaseInfo: '2026', moviedb_id: 9999999 },
      });
    };
    vm.createContext(identities);
    vm.runInContext(
      await readFile(new FileURL('../../web/subtitles.js', import.meta.url), 'utf8'),
      identities,
    );
    const media = { id: '1339713', type: 'movie', title: 'Obsession', year: '2026' },
      signal = new AbortController().signal;
    const correct = await identities.OpenSubtitleSearch.identify(media, signal);
    assert.equal(correct.match.id, 'tt37287335');
    assert.equal(correct.match.year, '2026');
    const count = lookups;
    await identities.OpenSubtitleSearch.identify(media, signal);
    assert.equal(lookups, count, 'verified TMDB match cached');
    const unknown = await identities.OpenSubtitleSearch.identify(
      { ...media, id: '1234567' },
      signal,
    );
    assert.equal(unknown.match, null, 'known TMDB mismatches never chosen by year alone');
    const manual = await identities.OpenSubtitleSearch.identify(media, signal, 'tt0074991');
    assert.equal(manual.match.id, 'tt0074991', 'explicit IMDb selection remains available');
    console.log(
      'Passed OpenSubtitles identity: Obsession year discrepancy, TMDB disambiguation, mismatches, cache and explicit IMDb override.',
    );
    // Harry Potter uses a localized title alias; catalog AND identity lookup stay same-origin.
    const savedFetch = globalThis.fetch;
    let identityCalls = 0;
    globalThis.fetch = async (address) => {
      const u = new URL(address);
      if (u.hostname === 'v3-cinemeta.strem.io') {
        identityCalls++;
        if (u.pathname.includes('/catalog/'))
          return Response.json({
            metas: [
              {
                id: 'tt0241527',
                name: "Harry Potter and the Sorcerer's Stone",
                releaseInfo: '2001',
              },
            ],
          });
        return Response.json({
          meta: {
            moviedb_id: 671,
            name: "Harry Potter and the Sorcerer's Stone",
            releaseInfo: '2001',
          },
        });
      }
      assert.equal(u.hostname, 'opensubtitles-v3.strem.io');
      return Response.json({
        subtitles: [{ url: remote, lang: 'spa', subtitleFileName: 'Harry.Potter.2001.srt' }],
      });
    };
    try {
      const browser = {
        window: {},
        URL,
        URLSearchParams,
        AbortSignal,
        fetch: (address) => {
          assert.ok(
            address.startsWith('/api/opensubtitles/'),
            'no third-party identity fetch from the browser',
          );
          return onRequest({ request: new Request('https://frangaflix.test' + address) });
        },
      };
      browser.window = browser;
      vm.createContext(browser);
      vm.runInContext(
        await readFile(new FileURL('../../web/subtitles.js', import.meta.url), 'utf8'),
        browser,
      );
      const found = await browser.OpenSubtitleSearch.search(
        {
          id: '671',
          type: 'movie',
          title: "Harry Potter and the Philosopher's Stone",
          year: '2001',
        },
        { season: 1, episode: 1 },
        new AbortController().signal,
      );
      assert.equal(found.title.id, 'tt0241527');
      assert.equal(found.subtitles[0].lang, 'es');
      assert.equal(identityCalls, 2);
      for (const path of [
        'catalog/movie/top/search=%ZZ.json',
        'meta/movie/not-imdb.json',
        'catalog/movie/top/search=' + encodeURIComponent('x'.repeat(201)) + '.json',
      ])
        assert.equal(
          (
            await onRequest({
              request: new Request('https://frangaflix.test/api/opensubtitles/' + path),
            })
          ).status,
          400,
        );
    } finally {
      globalThis.fetch = savedFetch;
    }
    console.log(
      'Passed Harry Potter: localized alias confirmed with TMDB 671, same-origin catalog/meta/search and bounded fixed proxy paths.',
    );
  });
});
