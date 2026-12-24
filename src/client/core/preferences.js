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
    quality: 'auto',
    aspectRatio: 'auto',
    playbackProfile: 'balanced',
    audio: '',
    subtitle: 'es-419',
    autoSubtitles: true,
    showOtherSubtitleLanguages: false,
    autoNext: true,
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
  const scoped = new Set(['audio', 'subtitle', 'autoSubtitles', 'showOtherSubtitleLanguages']);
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
  function set(name, value) {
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
  return { get: (name) => storage(name).data[name], set, snapshot, restore };
}
