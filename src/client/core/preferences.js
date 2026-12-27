// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * Crea una instancia aislada de Preferences.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createPreferences(host = globalThis, owner = () => null) {
  const environment = browserEnvironment(host);

  const defaults = {
    shortcuts: [],
    quality: 'auto',
    aspectRatio: 'auto',
    playbackProfile: 'balanced',
    audio: '',
    subtitle: 'es-419',
    autoSubtitles: true,
    showOtherSubtitleLanguages: false,
    autoNext: true,
    marathon: false,
    mode: 'direct',
    provider: '',
    speed: 1,
    volume: 1,
    muted: false,
  };
  let values;
  try {
    values = {
      ...defaults,
      ...JSON.parse(environment.localStorage.getItem('frangaflix-preferences') || '{}'),
    };
  } catch {
    values = { ...defaults };
  }
  const scoped = new Set([
    'shortcuts',
    'provider',
    'audio',
    'subtitle',
    'autoSubtitles',
    'showOtherSubtitleLanguages',
  ]);
  const accounts = new Map();
  function storage(name) {
    const id = scoped.has(name) && owner();
    const key = 'frangaflix-preferences';
    if (!id) return { key, data: values };
    const personal = key + ':tracks:' + id;
    if (!accounts.has(personal)) {
      let saved;
      try {
        saved = JSON.parse(environment.localStorage.getItem(personal) || '{}');
      } catch {
        // Usar los valores iniciales si el navegador bloquea el acceso.
      }
      accounts.set(
        personal,
        Object.fromEntries([...scoped].map((k) => [k, saved?.[k] ?? defaults[k]])),
      );
    }
    return { key: personal, data: accounts.get(personal) };
  }
  let series = null;
  const languages = ['audio', 'subtitle', 'autoSubtitles', 'showOtherSubtitleLanguages'];
  function selectSeries(media) {
    series = null;
    if (media?.type !== 'tv' || !/^\d+$/.test(String(media.id))) return;
    const key = 'frangaflix-series-languages:' + (owner() || 'local'),
      id = String(media.id);
    try {
      const rows = JSON.parse(environment.localStorage.getItem(key) || '[]');
      const data = rows.find((row) => row?.[0] === id)?.[1] || {};
      series = { key, id, data, owner: owner() };
    } catch {
      /* Usar los ajustes de la cuenta. */
    }
  }
  function set(name, value) {
    if (series && series.owner === owner() && languages.includes(name)) {
      series.data[name] = value;
      try {
        const rows = JSON.parse(environment.localStorage.getItem(series.key) || '[]');
        environment.localStorage.setItem(
          series.key,
          JSON.stringify(
            [[series.id, series.data], ...rows.filter((row) => row?.[0] !== series.id)].slice(
              0,
              100,
            ),
          ),
        );
      } catch {
        /* La elección sigue activa durante esta reproducción. */
      }
      return;
    }
    if (!(name in defaults)) return;
    const { key, data } = storage(name);
    data[name] = value;
    try {
      environment.localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Mantener las preferencias en memoria si el almacenamiento está bloqueado.
    }
  }
  function snapshot() {
    return Object.fromEntries(
      Object.keys(defaults).map((name) => [name, storage(name).data[name]]),
    );
  }
  function restore(data) {
    const personal = storage('audio');
    const global = { ...data };
    if (personal.data !== values) {
      const tracks = {};
      for (const name of scoped) {
        tracks[name] = data[name] ?? defaults[name];
        delete global[name];
      }
      environment.localStorage.setItem(personal.key, JSON.stringify(tracks));
      Object.assign(personal.data, tracks);
    }
    environment.localStorage.setItem('frangaflix-preferences', JSON.stringify(global));
    Object.assign(values, global);
  }
  function seriesProvider(media, value) {
    if (media?.type !== 'tv' || !/^\d+$/.test(String(media.id))) return;
    const key = 'frangaflix-series-provider:' + (owner() || 'local');
    try {
      const stored = JSON.parse(environment.localStorage.getItem(key) || '[]');
      const rows = Array.isArray(stored)
        ? stored.filter(
            (r) => Array.isArray(r) && typeof r[1] === 'string' && /^[a-z0-9_]{0,50}$/.test(r[1]),
          )
        : [];
      const id = String(media.id);
      if (value === undefined) return rows.find((r) => r[0] === id)?.[1];
      if (typeof value === 'string' && /^[a-z0-9_]{0,50}$/.test(value))
        environment.localStorage.setItem(
          key,
          JSON.stringify([[id, value], ...rows.filter((r) => r[0] !== id)].slice(0, 100)),
        );
    } catch {
      /* Si el almacenamiento está bloqueado sigue vigente la selección manual. */
    }
  }
  function seriesSource(media, provider, value) {
    if (
      media?.type !== 'tv' ||
      !/^\d+$/.test(String(media.id)) ||
      !/^[a-z0-9_]{1,50}$/.test(provider || '')
    )
      return;
    const key = 'frangaflix-series-source:' + (owner() || 'local');
    const id = media.id + ':' + provider;
    try {
      const rows = JSON.parse(environment.localStorage.getItem(key) || '[]');
      if (!Array.isArray(rows)) return;
      if (value === undefined) return rows.find((row) => row?.[0] === id)?.[1];
      const next = rows.filter((row) => row?.[0] !== id);
      if (value) next.unshift([id, value]);
      environment.localStorage.setItem(key, JSON.stringify(next.slice(0, 100)));
    } catch {
      /* La memoria local es opcional. */
    }
  }
  return {
    seriesSource,
    seriesProvider,
    selectSeries,
    get: (name) =>
      (series && series.owner === owner() && languages.includes(name)
        ? series.data[name]
        : undefined) ?? storage(name).data[name],
    set,
    snapshot,
    restore,
  };
}
