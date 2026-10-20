// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { createProviderExtractors } from '../../../shared/provider-extractors.js';

/**
 * Crea los extractores con APIs del navegador, conservando la instancia privada.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} Extractores de proveedores.
 */
export function createExtractors(host = globalThis) {
  return createProviderExtractors(browserEnvironment(host));
}
