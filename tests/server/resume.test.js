// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { sanitizePlaybackState } from '../../src/server/lib/resume-state.js';

describe('resume', () => {
  it('conserva los casos de regresión existentes', async () => {
    const code = await readFile(new FileURL('../../web/resume-state.js', import.meta.url), 'utf8'),
      context = { window: {}, URL, location: { origin: 'https://test' } };
    context.window = context;
    vm.createContext(context);
    vm.runInContext(code, context);
    const raw = {
      provider: 'miner',
      subtitle: {
        enabled: true,
        source: 'opensubtitles-v3-stremio',
        fileId: '12345',
        imdb: 'tt0133093',
        url: 'https://temporary.test/?secret=1',
        label: 'Español',
      },
      appearance: { size: 32, color: '#ffff00', position: 'top', vertical: 16 },
      offset: -2.5,
      rate: 1.04,
      subtitlePreference: 'es-419',
      autoSubtitles: false,
      url: 'https://video.test/token',
    };
    const clean = sanitizePlaybackState(raw);
    assert.deepEqual(JSON.parse(JSON.stringify(context.FxResume.sanitize(raw))), clean);
    assert.equal(JSON.stringify(clean).includes('secret'), false);
    assert.equal(JSON.stringify(clean).includes('http'), false);
    assert.equal(clean.appearance.size, 32);
    assert.equal(clean.subtitle.fileId, '12345');
    const malformed = sanitizePlaybackState({
      provider: '../x',
      subtitle: { path: 'https://bad.test/sub.srt', fileId: 'x' },
      appearance: { color: 'red', size: 999 },
      offset: 9999,
      rate: 9,
    });
    assert.equal(malformed.provider, '');
    assert.equal(malformed.subtitle.path, '');
    assert.equal(malformed.appearance.size, 64);
    assert.equal(malformed.offset, 600);
    assert.equal(malformed.rate, 1.15);
    const descriptor = context.FxResume.subtitle(
      {
        source: 'opensubtitles-v3-stremio',
        url:
          '/api/opensubtitles/load?url=' +
          encodeURIComponent(
            'https://subs1.strem.io/en/download/subencoding-stremio-utf8/src-api/file/12345',
          ),
        lang: 'es',
        label: 'Versión',
      },
      'tt0133093',
    );
    assert.equal(descriptor.fileId, '12345');
    assert.equal(JSON.stringify(descriptor).includes('http'), false);
    // Continue-watching opens the watch route and restores the exact saved episode.
    const app = await readFile(new FileURL('../../web/app.js', import.meta.url), 'utf8'),
      resume = app.slice(app.indexOf('function resumeWatching('), app.indexOf('function card('));
    const calls = [],
      nodes = { 'playback-mode': {} };
    const navigation = {
      playbackHistory: { 'tv:4686': { season: 2, episode: 7, time: 330 } },
      key: (m) => m.type + ':' + m.id,
      $: (id) => nodes[id],
      FxPreferences: { set() {} },
      setRoute: (p) => calls.push(p),
      watchURL: (m, e) => '/watch/' + m.id + '/' + e.season + '/' + e.episode,
      openDetail: (m, o) => calls.push(o),
      window: { scrollTo() {} },
    };
    vm.createContext(navigation);
    vm.runInContext(resume, navigation);
    navigation.resumeWatching({ id: '4686', type: 'tv' });
    assert.equal(calls[0], '/watch/4686/2/7');
    assert.equal(calls[1].watch, true);
    assert.equal(calls[1].episode, 7);
    assert.equal(calls[1].route, false);
    console.log(
      'Passed resume state: safe client/server parity, no temporary links, exact subtitle identity and direct episode continuation.',
    );
  });
});
