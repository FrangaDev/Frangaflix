// @ts-check
import { browserEnvironment } from '../core/environment.js';

/**
 * Comparte el catálogo autenticado con los dos modos de consulta del laboratorio.
 * @param {object[]} resolvers Instancias de Sources.
 * @param {object} host APIs del navegador.
 * @returns {Promise<boolean>} Si pudo cargar el catálogo actual.
 */
export async function loadLabProviders(resolvers, host = globalThis) {
  const environment = browserEnvironment(host);
  try {
    const response = await environment.fetch('/api/frame/api/providers', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: environment.AbortSignal.timeout(12000),
    });
    if (!response.ok) return false;
    const data = await response.json();
    if (!Array.isArray(data.providers)) return false;
    for (const resolver of resolvers) resolver.setProviders(data.providers);
    return true;
  } catch {
    // Los proveedores predeterminados siguen disponibles si falla el catálogo.
    return false;
  }
}
