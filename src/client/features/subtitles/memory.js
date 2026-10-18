// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de SubtitleMemory.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSubtitleMemory(host = globalThis) {
  const environment = browserEnvironment(host);

  const storage = 'frangaflix-subtitle-versions';
  const key = (m, e) =>
    m.type + ':' + m.id + (m.type === 'tv' ? ':' + e.season + ':' + e.episode : '');
  function read() {
    try {
      return JSON.parse(environment.localStorage.getItem(storage)) || {};
    } catch {
      return {};
    }
  }
  function get(m, e) {
    return m ? read()[key(m, e)] : null;
  }
  function remember(m, e, version) {
    if (!m) return;
    const data = read();
    data[key(m, e)] = {
      source: version.source || 'provider',
      label: String(version.label || '').slice(0, 220),
      path: version.path || '',
      lang: version.lang || '',
      imdb: version.imdb || '',
      updated: environment.Date.now(),
    };
    const entries = Object.entries(data)
      .sort((a, b) => b[1].updated - a[1].updated)
      .slice(0, 100);
    try {
      environment.localStorage.setItem(storage, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Conservar la selección durante la sesión si no se puede escribir la memoria local.
    }
  }
  return { get, remember };
}
