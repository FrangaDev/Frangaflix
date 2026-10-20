// @ts-check
import { recoverProvider } from './provider-recovery.js';
import { extractionText } from './extracted-sources.js';

/**
 * Consulta API y extracción desde Pages sin hacer depender una de la otra.
 * @param {URL} target Ruta fija de la API de stream.
 * @param {AbortSignal} parent Señal del request autenticado.
 * @returns {Promise<any>} Primera respuesta con fuentes.
 */
export async function resolveServerStream(target, parent) {
  if (parent.aborted) throw parent.reason;
  const apiController = new AbortController(),
    extractionController = new AbortController();
  const apiSignal = AbortSignal.any([parent, apiController.signal, AbortSignal.timeout(22000)]);
  const extractionSignal = AbortSignal.any([parent, extractionController.signal]);
  let timer;
  const api = (async () => {
    const response = await fetch(target, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: apiSignal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error('API sin fuentes');
    }
    const data = JSON.parse(await extractionText(response, 5_000_000));
    if (!data.success || !Array.isArray(data.sources) || !data.sources.length)
      throw Error('API sin fuentes');
    return data;
  })();
  try {
    const early = await Promise.race([
      api.then(
        (data) => ({ data }),
        () => ({ failed: true }),
      ),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ pending: true }), 800);
      }),
    ]);
    if (parent.aborted) throw parent.reason;
    if (early.data) return early.data;
    const recovery = recoverProvider(target.searchParams, extractionSignal).then((data) => {
      if (!data?.sources?.length) throw Error('Extracción sin fuentes');
      return data;
    });
    return await Promise.any([api, recovery]);
  } finally {
    clearTimeout(timer);
    apiController.abort();
    extractionController.abort();
  }
}
