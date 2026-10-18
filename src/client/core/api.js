// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * @param {object} host Transporte y cancelación del navegador.
 * @returns {Function} Consulta JSON de catálogo con timeout y errores conservados.
 */
export function createApi(host = globalThis) {
  const environment = browserEnvironment(host);
  const API = '/api/frame';
  async function api(path) {
    const response = await environment.fetch(API + path, {
      signal: environment.AbortSignal.timeout(18000),
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
    const data = await response.json();
    if (data.success === false) throw Error(data.error || 'Sin respuesta');
    return data;
  }
  return api;
}
