// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { onRequest as frame } from '../../functions/api/frame/[[path]].js';
import { onRequest as subtitle } from '../../functions/api/subtitlecat/[[path]].js';

describe('cloudflare', () => {
  it('conserva los casos de regresión existentes', async () => {
    const saved = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (address) => {
      const url = new URL(address);
      calls.push(url);
      if (url.origin === 'https://www.subtitlecat.com')
        return new Response('<a href="/subs/1/Example.html">Example</a>');
      assert.equal(url.origin, 'https://api.framextv.tech');
      return Response.json({
        success: true,
        sources: [
          { url: 'https://api.framextv.tech/api/proxy?url=https%3A%2F%2Fmedia.test%2Fmaster.m3u8' },
        ],
      });
    };
    try {
      for (const path of ['/api/frame/stream', '/api/frame/api/stream']) {
        const response = await frame({
          request: new Request(
            'https://frangaflix.pages.dev' + path + '?id=1&type=movie&provider=miner',
          ),
        });
        assert.equal(response.status, 200);
        assert.match(
          (await response.json()).sources[0].url,
          /^https:\/\/frangaflix.pages.dev\/api\/frame\/media\?/,
        );
      }
      const response = await subtitle({
        request: new Request('https://frangaflix.pages.dev/api/subtitlecat/search?q=Example'),
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).results[0].path, '/subs/1/Example.html');
      const count = calls.length;
      assert.equal(
        (
          await frame({
            request: new Request('https://frangaflix.pages.dev/api/frame/providers', {
              headers: { Origin: 'https://evil.test' },
            }),
          })
        ).status,
        403,
      );
      assert.equal(calls.length, count);
    } finally {
      globalThis.fetch = saved;
    }
    console.log(
      'Passed Cloudflare Pages: API adapters, proxy URL origin, legacy paths, subtitles, origin validation.',
    );
  });
});
