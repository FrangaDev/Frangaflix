// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { recoverProvider } from '../../src/server/lib/provider-recovery.js';

describe('provider-recovery', () => {
  it('conserva los casos de regresión existentes', async () => {
    const original = globalThis.fetch,
      signal = new AbortController().signal;
    const params = (p) =>
      new URLSearchParams({ provider: p, id: '603', type: 'tv', season: '2', episode: '3' });
    try {
      let calls = [];
      globalThis.fetch = async (url, options) => {
        calls.push([String(url), options]);
        if (String(url).includes('enc-vidlink'))
          return Response.json({ status: 200, result: 'encrypted' });
        return Response.json({
          stream: {
            playlist: 'https://media.example/master.m3u8',
            qualities: { 1080: { url: 'https://media.example/video.mp4' } },
            captions: [{ url: 'https://media.example/es.vtt', language: 'es' }],
          },
        });
      };
      let result = await recoverProvider(params('headhunter'), signal);
      assert.equal(result.sources.length, 2);
      assert.equal(result.subtitles[0].language, 'es');
      assert.match(calls[1][0], /\/tv\/encrypted\/2\/3/);
      assert.equal(calls[1][1].redirect, 'error');
      for (const provider of ['hog_rider', 'lavahound']) {
        let attempted = 0;
        globalThis.fetch = async (url, options) => {
          url = String(url);
          const origin = provider === 'hog_rider' ? 'https://vidup.to' : 'https://vidfast.vc';
          if (url.includes('/tv/')) return new Response('test \\"token\\":\\"content\\"');
          if (url.includes('stage=1'))
            return Response.json({
              status: 200,
              result: { stage1: origin + '/stage1', token: 'one' },
            });
          if (url.endsWith('/stage1')) {
            assert.equal(options.method, 'POST');
            assert.equal(options.headers['X-CSRF-Token'], 'one');
            return new Response('encrypted stage2');
          }
          if (url.includes('stage=2'))
            return Response.json({
              status: 200,
              result: { servers: origin + '/servers', stream: origin + '/stream', token: 'two' },
            });
          if (url.endsWith('/servers')) return new Response('servers');
          if (url.includes('/stream/')) return new Response(++attempted === 1 ? 'empty' : 'video');
          const text = JSON.parse(options.body).text;
          return Response.json({
            status: 200,
            result:
              text === 'servers'
                ? [{ data: 'first' }, { data: 'second' }]
                : text === 'empty'
                  ? {}
                  : { sources: [{ file: 'https://media.example/master.m3u8' }] },
          });
        };
        result = await recoverProvider(params(provider), signal);
        assert.equal(result.sources.length, 1);
        assert.equal(attempted, 2);
      }
      globalThis.fetch = async (url) =>
        String(url).includes('/tv/')
          ? new Response('"token":"content"')
          : Response.json({
              status: 200,
              result: { stage1: 'https://untrusted.example/steal', token: 'secret' },
            });
      await assert.rejects(recoverProvider(params('hog_rider'), signal), /Origen/);
      assert.equal(await recoverProvider(params('unknown'), signal), null);
      console.log(
        'Provider recovery: encrypted IDs, TV parameters, internal failover and fixed-origin protection passed',
      );
    } finally {
      globalThis.fetch = original;
    }
  });
});
