// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * Crea una instancia aislada de Preferences.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createPreferences(host = globalThis) {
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
  function set(name, value) {
    if (!(name in defaults)) return;
    values[name] = value;
    try {
      environment.localStorage.setItem('frangaflix-preferences', JSON.stringify(values));
    } catch {
      // Mantener las preferencias en memoria si el almacenamiento está bloqueado.
    }
  }
  return { get: (name) => values[name], set };
}
