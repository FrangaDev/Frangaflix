// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

describe('headhunter', () => {
  it('conserva los casos de regresión existentes', async () => {
    let calls = [],
      mode = 'ok';
    const context = {
      window: {},
      URL,
      URLSearchParams,
      AbortSignal,
      Uint8Array,
      TextDecoder,
      fetch: async (raw, options) => {
        const url = new URL(raw);
        calls.push({ url, options });
        if (url.hostname === 'enc-dec.app')
          return Response.json({ status: 200, result: 'encrypted/id' });
        assert.equal(url.origin, 'https://spatula.hybrows.workers.dev');
        assert.equal(url.searchParams.get('xpe'), 'hls');
        assert.equal(url.searchParams.get('origin'), 'https://vidlink.pro');
        return Response.json(
          mode === 'empty'
            ? { stream: {} }
            : {
                stream: {
                  qualities: {
                    1080: { url: 'https://video.example/movie.mp4' },
                    unsafe: { url: 'javascript:alert(1)' },
                  },
                  captions: [{ url: 'https://video.example/es.vtt', language: 'Spanish' }],
                },
              },
        );
      },
    };
    vm.runInNewContext(
      await readFile(new FileURL('../../web/provider-extractors.js', import.meta.url), 'utf8'),
      context,
    );
    const resolve = (type = 'tv') =>
      context.window.FxProviderExtractors.resolve(
        'headhunter',
        { id: 4686, type },
        { season: 1, episode: 1 },
        new AbortController().signal,
      );
    let result = await resolve();
    assert.equal(result.sources.length, 1);
    assert.equal(result.subtitles.length, 1);
    assert.equal(
      calls[1].url.searchParams.get('url'),
      'https://vidlink.pro/api/b/tv/encrypted%2Fid/1/1?multiLang=0',
    );
    assert.equal(new URL(result.sources[0].url).searchParams.get('ref'), 'https://vidlink.pro/');
    calls = [];
    await resolve('movie');
    assert.match(calls[1].url.searchParams.get('url'), /\/movie\/encrypted%2Fid\?multiLang=0$/);
    mode = 'empty';
    await assert.rejects(resolve(), /no devolvió fuentes/);
    console.log(
      'Headhunter browser: proxy transport, movie/episode paths, captions, unsafe URL rejection and empty response passed',
    );
  });
});
