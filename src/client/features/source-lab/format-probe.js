// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { inspectMediaResponse, safeMediaInspection } from '../../../shared/media-inspection.js';
import { probeMediaXHR } from './xhr-probe.js';

/**
 * Inspección manual y acotada de la conexión elegida; nunca descarta fuentes.
 * @param {string} address Enlace ya resuelto para la conexión seleccionada.
 * @param {AbortSignal} parent Cancelación de la prueba.
 * @param {object} host APIs del navegador.
 * @param {boolean} serverInspection Incluye la medición interna de un pase exacto de Nuve+.
 * @returns {Promise<object>} HTTP, MIME y contenedor, sin URLs.
 */
export async function probeMediaFormat(
  address,
  parent,
  host = globalThis,
  serverInspection = false,
) {
  const environment = browserEnvironment(host);
  let result;
  try {
    const response = await environment.fetch(address, {
      headers: { Range: 'bytes=0-4095' },
      credentials: 'same-origin',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(12000)]),
    });
    result = await inspectMediaResponse(response);
  } catch (error) {
    if (!serverInspection) throw error;
    parent.throwIfAborted();
    result = {
      http: 0,
      mime: 'otro',
      formato: 'desconocido',
      bytesInspeccionados: 0,
      clienteNoDisponible: true,
    };
  }
  parent.throwIfAborted();
  if (result.http >= 200 && result.http < 300 && result.bytesInspeccionados === 0)
    result = { ...result, xhr: await probeMediaXHR(address, parent, environment) };
  parent.throwIfAborted();
  const target = new environment.URL(address, environment.location?.href);
  if (
    !serverInspection ||
    target.origin !== environment.location?.origin ||
    target.pathname !== '/api/frame/direct'
  )
    return result;
  target.searchParams.set('inspect', 'format');
  try {
    const inspected = await environment.fetch(target.href, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', Range: 'bytes=0-4095' },
      signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(15000)]),
    });
    if (!inspected.ok) return { ...result, inspeccionServidorHttp: inspected.status };
    const data = await inspected.json();
    parent.throwIfAborted();
    const server = safeMediaInspection(data.inspection);
    return server ? { ...result, servidor: server } : result;
  } catch {
    parent.throwIfAborted();
    return { ...result, inspeccionServidorNoDisponible: true };
  }
}
