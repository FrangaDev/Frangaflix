import { it, expect } from 'vitest';
import { createPreferences } from '../../src/client/core/preferences.js';
import { matchingLanguage, nextEpisodeSettings } from '../../src/shared/track-preferences.js';
import { createPlaybackState } from '../../src/client/core/playback-state.js';
import { sanitizePlaybackState } from '../../src/server/lib/resume-state.js';

it('separa preferencias de pistas por usuario y conserva los ajustes del dispositivo', () => {
  const data = new Map();
  const host = {
    localStorage: {
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
    },
  };
  let owner = 'a';
  const load = () => createPreferences(host, () => owner);
  const prefs = load();
  prefs.set('audio', 'es-419');
  prefs.set('autoSubtitles', false);
  prefs.set('volume', 0.3);
  const backup = prefs.snapshot();
  owner = 'b';
  expect(prefs.get('audio')).toBe('');
  expect(prefs.get('autoSubtitles')).toBe(true);
  expect(prefs.get('volume')).toBe(0.3);
  prefs.set('audio', 'en');
  owner = 'a';
  expect(load().get('audio')).toBe('es-419');
  expect(load().get('autoSubtitles')).toBe(false);
  prefs.set('audio', 'en');
  prefs.restore(backup);
  expect(load().get('audio')).toBe('es-419');
  owner = 'b';
  expect(load().get('audio')).toBe('en');
});
it('prefiere la variante exacta y reconoce códigos alternativos', () => {
  expect(matchingLanguage(['es-es', 'spa', 'es-419'], 'es-419', (v) => v)).toBe('es-419');
  expect(matchingLanguage(['es-es', 'spa'], 'es-419', (v) => v)).toBe('spa');
  expect(matchingLanguage(['eng'], 'en', (v) => v)).toBe('eng');
});
it('sincroniza las pistas sin arrastrar un enlace ni el desfase de otro episodio', () => {
  const value = {
    audio: 'SPA',
    offset: 10,
    provider: 'latinobrid',
    subtitle: {
      enabled: true,
      source: 'embedded',
      lang: 'en',
      forced: true,
      number: 3,
      url: 'https://example.org/secret',
    },
  };
  const saved = sanitizePlaybackState(value);
  expect(createPlaybackState().sanitize(value)).toEqual(saved);
  expect(saved.audio).toBe('es');
  expect(saved.subtitle.forced).toBe(true);
  expect(JSON.stringify(saved)).not.toContain('secret');
  const next = nextEpisodeSettings(saved);
  expect(next.subtitle).toEqual(saved.subtitle);
  expect(next.offset).toBeUndefined();
  expect(next.provider).toBeUndefined();
  expect(nextEpisodeSettings({ subtitle: { enabled: true, source: 'local' } }).subtitle).toBeNull();
  expect(sanitizePlaybackState({ audio: 'https://example.org' }).audio).toBeUndefined();
});
it('recuerda solo el proveedor de cada serie y cuenta, incluso Automático', () => {
  const data = new Map();
  let owner = 'a';
  const prefs = createPreferences(
    { localStorage: { getItem: (key) => data.get(key), setItem: (key, v) => data.set(key, v) } },
    () => owner,
  );
  const series = { type: 'tv', id: 11 };
  prefs.seriesProvider(series, 'latinobrid');
  prefs.seriesProvider({ ...series, id: 12 }, 'aiostreams');
  expect(prefs.seriesProvider(series)).toBe('latinobrid');
  expect(prefs.seriesProvider({ ...series, type: 'movie' })).toBeUndefined();
  owner = 'b';
  expect(prefs.seriesProvider(series)).toBeUndefined();
  prefs.seriesProvider(series, '');
  expect(prefs.seriesProvider(series)).toBe('');
  owner = 'a';
  expect(prefs.seriesProvider(series)).toBe('latinobrid');
});
it('prioriza variantes latinoamericanas antes del español genérico', () => {
  expect(matchingLanguage(['es-es', 'spa', 'es_MX'], 'es-419', (v) => v)).toBe('es_MX');
});
it('separa idiomas por serie, película y usuario', () => {
  const data = new Map();
  let owner = 'a';
  const prefs = createPreferences(
    { localStorage: { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) } },
    () => owner,
  );
  const show = { type: 'tv', id: 33 };
  prefs.selectSeries(show);
  prefs.set('audio', 'en');
  prefs.set('subtitle', 'off');
  prefs.selectSeries({ type: 'tv', id: 34 });
  expect(prefs.get('audio')).toBe('');
  prefs.selectSeries(show);
  expect(prefs.get('subtitle')).toBe('off');
  owner = 'b';
  expect(prefs.get('subtitle')).toBe('es-419');
  owner = 'a';
  prefs.selectSeries(null);
  expect(prefs.get('audio')).toBe('');
});
