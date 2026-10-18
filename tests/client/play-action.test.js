// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

describe('play-action', () => {
  it('conserva los casos de regresión existentes', async () => {
    const ctx = { window: {} };
    vm.createContext(ctx);
    vm.runInContext(
      await readFile(new FileURL('../../web/play-action.js', import.meta.url), 'utf8'),
      ctx,
    );
    const action = ctx.window.FxPlayAction;
    let result = action.describe(
      { type: 'tv' },
      { season: 2, episode: 3 },
      { season: 2, episode: 3, time: 893, duration: 3413 },
    );
    assert.match(result.label, /Continuar T2 · E3/);
    assert.equal(result.hint, 'Retomar en 14:53 · 42 min restantes');
    result = action.describe({ type: 'movie' }, {}, { time: 3701, duration: 7200 });
    assert.match(result.label, /Continuar película/);
    assert.equal(result.hint, 'Retomar en 1:01:41 · 59 min restantes');
    assert.equal(action.describe({ type: 'movie' }, {}, { time: 10 }).hint, 'Retomar en 0:10');
    assert.equal(
      action.describe({ type: 'movie' }, {}, { time: 10, duration: 50 }).hint,
      'Retomar en 0:10 · 1 min restante',
    );
    result = action.describe(
      { type: 'tv' },
      { season: 2, episode: 4 },
      { season: 2, episode: 3, time: 893, duration: 3413 },
    );
    assert.match(result.label, /Reproducir T2 · E4/);
    assert.equal(result.hint, '');
    assert.match(
      action.describe({ type: 'movie' }, {}, { time: 7200, duration: 7200, completed: true }).label,
      /Volver a ver/,
    );
    assert.equal(action.describe({ type: 'movie' }, {}, { time: NaN }).hint, '');
    assert.match(action.describe({ type: 'movie' }, {}).label, /Reproducir/);
    // Loading, errors and unavailable episodes keep their own button label and hide stale resume text.
    const app = await readFile(new FileURL('../../web/app.js', import.meta.url), 'utf8'),
      nodes = {
        play: document.createElement('button'),
        'play-resume-hint': document.createElement('small'),
      };
    let state = 'ready';
    const ui = {
      selected: { id: '1', type: 'movie' },
      window: { FxPlayAction: action, FxExperience: { playState: () => state } },
      FxPlayAction: action,
      $: (id) => nodes[id],
      key: () => 'movie:1',
      episodeNumbers: () => ({ season: 1, episode: 1 }),
      playbackHistory: { 'movie:1': { time: 60, duration: 120 } },
    };
    vm.createContext(ui);
    vm.runInContext(
      app.slice(app.indexOf('function updatePlayAction('), app.indexOf('function renderEpisodes(')),
      ui,
    );
    ui.updatePlayAction();
    assert.equal(nodes['play-resume-hint'].hidden, false);
    assert.equal(nodes.play.getAttribute('aria-describedby'), 'play-resume-hint');
    for (const next of ['loading', 'retry']) {
      state = next;
      nodes.play.textContent = next;
      ui.updatePlayAction();
      assert.equal(nodes.play.textContent, next);
      assert.equal(nodes['play-resume-hint'].hidden, true);
    }
    state = 'ready';
    nodes.play.disabled = true;
    nodes.play.textContent = 'Próximamente';
    ui.updatePlayAction();
    assert.equal(nodes.play.textContent, 'Próximamente');
    assert.equal(nodes['play-resume-hint'].hidden, true);
    console.log(
      'Passed Play action: exact series/movie resume, remaining time, unknown duration, changed episode, completed titles, fresh/error/loading states and accessible description.',
    );
    state = 'loading';
    ui.episodeNumbers = () => {
      throw Error('legacy year must not be validated while loading');
    };
    assert.doesNotThrow(
      () => ui.updatePlayAction(),
      'loading a legacy year-based series cannot show an invalid-season toast',
    );
  });
});
