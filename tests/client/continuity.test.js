import { it, expect } from 'vitest';
import { createPreferences } from '../../src/client/core/preferences.js';
import { createSourceHealth } from '../../src/client/features/player/health.js';
import { describeSources } from '../../src/client/features/player/source-cards.js';
import {
  identity,
  prioritize,
  viableSources,
  closestDialogue,
  syncMonitor,
} from '../../src/client/features/player/continuity.js';
const provider = 'latinobrid',
  a = {
    url: 'https://example.com/private?ticket=secret',
    sourceId: 'a'.repeat(32),
    quality: '1080p',
  },
  b = { ...a, sourceId: 'b'.repeat(32), quality: '720p' };
function setup() {
  const map = new Map();
  const host = {
    window: {},
    Date,
    URL,
    localStorage: { getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v) },
  };
  const health = createSourceHealth(host);
  const previous = identity(a, describeSources([a], provider, health, host)[0]);
  return { host, map, health, previous };
}
it('recuerda la fuente por cuenta y serie sin guardar direcciones', () => {
  const { host, map, previous } = setup();
  let owner = 'a';
  const prefs = createPreferences(host, () => owner);
  const m = { type: 'tv', id: 3 };
  prefs.seriesSource(m, provider, previous);
  expect(prefs.seriesSource(m, provider)).toEqual(previous);
  expect([...map.values()].join()).not.toMatch(/private|secret|https/);
  expect(prefs.seriesSource(m, 'aiostreams')).toBeUndefined();
  owner = 'b';
  expect(prefs.seriesSource(m, provider)).toBeUndefined();
});
it('prioriza identidad o perfil entre episodios pero no un fallo tardío reciente', () => {
  const { host, health, previous } = setup();
  const order = (list) => prioritize(list, provider, health, host, previous);
  expect(order([b, a])[0]).toBe(a);
  const next = { ...a, sourceId: 'c'.repeat(32) };
  expect(order([b, next])[0]).toBe(next);
  health.recordSource(provider, a, { ok: true });
  health.recordSource(provider, a, { ok: false, correctSuccess: true });
  expect(order([a, b])[0]).toBe(b);
  expect(health.readSources()[health.sourceKey(provider, a)]).toMatchObject({
    success: 0,
    runs: 1,
    failure: 1,
  });
});
it('descarta documentos y conexiones vacías antes del montaje', () => {
  expect(
    viableSources([a, { ...b, mime: 'text/html; charset=utf8' }, { ...b, transports: [] }]),
  ).toEqual([a]);
});
it('requiere desfase persistente y omite silencios y saltos', () => {
  const check = syncMonitor(),
    cues = [{ startTime: 1, endTime: 2 }];
  expect([3, 3.25, 3.5, 3.75].map((t) => check(t, cues))).toEqual([false, false, false, true]);
  expect(check(50, cues)).toBe(false);
  expect(check(51, [])).toBe(false);
});
it('propone la corrección con el signo adecuado sin elegir frases lejanas', () => {
  const cues = [
    { startTime: 2, text: 'Hola' },
    { startTime: 10, text: 'Chau' },
  ];
  expect(closestDialogue(cues, 9)).toEqual({ text: 'Chau', delta: -1 });
  expect(closestDialogue(cues, 3.5).delta).toBe(1.5);
  expect(closestDialogue(cues, 30)).toBeNull();
});
