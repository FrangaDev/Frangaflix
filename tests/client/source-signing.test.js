import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createSources } from '../../src/client/features/player/sources.js';
const ORIGIN = 'https://frangaflix.test';
const proxied = (name) =>
  'https://api.framextv.tech/api/proxy?' +
  new URLSearchParams({ url: 'https://moon.zenoak.top/hls/' + name + '.m3u8' });
const source = (name, quality) => ({ url: proxied(name), quality, type: 'hls', language: 'en' });
function harness({ additional, attachStatus = 200, pending = false } = {}) {
  const calls = [];
  let attachSignal, started;
  const onStarted = new Promise((resolve) => {
    started = resolve;
  });
  const host = {
    location: new URL(ORIGIN + '/'),
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal,
    setTimeout,
    clearTimeout,
    Date,
    fetch: async (address, options = {}) => {
      if (!String(address).endsWith('/attach'))
        return Response.json({ success: false }, { status: 502 });
      const body = JSON.parse(options.body);
      calls.push(body);
      attachSignal = options.signal;
      started();
      if (pending)
        return new Promise((resolve, reject) =>
          options.signal.addEventListener('abort', () => reject(options.signal.reason), {
            once: true,
          }),
        );
      return Response.json(
        {
          success: true,
          sources: body.sources.map((s, i) => ({
            ...s,
            signedUrl: '/api/frame/direct?t=synthetic&u=' + i,
          })),
        },
        { status: attachStatus },
      );
    },
  };
  const sources = createSources(
    {
      extractors: {
        resolve: async () => ({
          success: true,
          sources: [source('uhd', '2160p'), { url: 'https://other.test/hd.m3u8', quality: '720p' }],
          subtitles: [],
          additional,
        }),
      },
    },
    host,
  );
  sources.setProviders([{ id: 'barbarian', category: 'movie_tv', status: 'available' }]);
  const controller = new AbortController();
  const resolve = () =>
    sources.resolve(
      { id: '1', type: 'movie' },
      { season: 1, episode: 1 },
      'barbarian',
      controller.signal,
      () => {},
    );
  return {
    resolve,
    calls,
    controller,
    onStarted,
    get signal() {
      return attachSignal;
    },
  };
}
describe('transporte del extractor de respaldo', () => {
  it('FIR-H02 firma UHD y conserva fuentes ajenas cuando la API falla', async () => {
    const h = harness();
    const result = await h.resolve();
    const uhd = result.sources.find((s) => s.quality === '2160p');
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].provider, 'barbarian');
    assert.deepEqual(Object.keys(h.calls[0].sources[0]), ['url']);
    assert.equal(uhd.transports[0].kind, 'signed');
    assert.equal(result.sources.length, 2);
    assert.equal(result.sources.find((s) => s.quality === '720p').transports[0].kind, 'direct');
  });
  it('FIR-S01 firma la ciudad tardía sin perder subtítulos', async () => {
    let finish;
    const additional = new Promise((resolve) => {
      finish = resolve;
    });
    const h = harness({ additional });
    const result = await h.resolve();
    const updates = [];
    result.subscribeAdditional((items, subtitles) => updates.push({ items, subtitles }));
    finish([
      {
        sources: [source('late', '1080p')],
        subtitles: [{ url: 'https://sub.test/en.vtt', language: 'en' }],
      },
    ]);
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(h.calls.length, 2);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].items[0].transports[0].kind, 'signed');
    assert.equal(updates[0].subtitles[0].url, 'https://sub.test/en.vtt');
  });
  it('FIR-N04 si falla la firma conserva las fuentes y sus capas anteriores', async () => {
    const h = harness({ attachStatus: 503 });
    const result = await h.resolve();
    assert.equal(result.sources.length, 2);
    assert.deepEqual(
      result.sources.find((s) => s.quality === '2160p').transports.map((t) => t.kind),
      ['direct', 'frame'],
    );
  });
  it('FIR-S02 cancelar aborta la firma y evita entregar resultados viejos', async () => {
    const h = harness({ pending: true });
    const result = h.resolve();
    await h.onStarted;
    h.controller.abort(new DOMException('Cancelado', 'AbortError'));
    await assert.rejects(result);
    assert.equal(h.signal.aborted, true);
  });
});
