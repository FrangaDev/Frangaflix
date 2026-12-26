import '../fixtures/frame-enabled.js';
// @ts-check
import { createDownloads } from '../../src/client/features/player/downloads.js';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { frameRoute } from '../../src/server/routes/frame.js';

describe('downloads', () => {
  it('conserva los casos de regresión existentes', async () => {
    const context = {
      window: {},
      location: { href: 'https://frangaflix.test/watch/1', origin: 'https://frangaflix.test' },
      URL,
      URLSearchParams,
    };
    const choices = createDownloads(context).choices;
    const available = choices({
      media: { title: 'Ben 10', type: 'tv' },
      episode: { season: 1, episode: 2 },
      sources: [
        { type: 'hls', url: 'https://cdn.example/master.m3u8' },
        { type: 'mp4', url: 'https://cdn.example/video.mp4', quality: '720p' },
        { type: 'mp4', url: 'javascript:alert(1)' },
        { type: 'mp4', url: 'https://cdn.example/video.mp4' },
      ],
    });
    assert.equal(available.length, 2);
    assert.equal(available.filter((item) => item.kind === 'hls').length, 1);
    const list = available.filter((item) => item.kind === 'mp4');
    assert.equal(list.length, 1);
    assert.equal(list[0].filename, 'Ben 10 - T1 E2 - 720p.mp4');
    assert.match(list[0].url, /^\/api\/frame\/media\?/);
    assert.equal(choices(null).length, 0);
    const oldFetch = globalThis.fetch;
    let type = 'video/mp4';
    globalThis.fetch = async () =>
      new Response(new Uint8Array([0, 1, 2]), { headers: { 'Content-Type': type } });
    try {
      let response = await frameRoute(new Request('https://frangaflix.test' + list[0].url));
      assert.equal(response.status, 200);
      assert.match(response.headers.get('Content-Disposition'), /^attachment;/);
      assert.match(response.headers.get('Content-Disposition'), /T1%20E2/);
      assert.equal((await response.arrayBuffer()).byteLength, 3);
      type = 'application/vnd.apple.mpegurl';
      response = await frameRoute(new Request('https://frangaflix.test' + list[0].url));
      assert.equal(response.status, 422);
      assert.equal(response.headers.get('Content-Disposition'), null);
      response = await frameRoute(
        new Request(
          'https://frangaflix.test/api/frame/media?' +
            new URLSearchParams({ path: '/api/proxy', download: 'bad\r\nname.mp4' }),
        ),
      );
      assert.equal(response.status, 400);
    } finally {
      globalThis.fetch = oldFetch;
    }
    console.log(
      'Downloads: MP4/HLS choices, episode filenames, URL safety, streamed attachment and HLS rejection passed',
    );
  });
});
