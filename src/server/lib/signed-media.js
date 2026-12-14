// @ts-check
import { redirectMediaTarget } from './media-pass.js';
import { aioStreamsMediaTarget } from './aiostreams-media.js';

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/**
 * Sólo un pase ligado a la URL exacta permite seguir hasta tres saltos de Nuve+.
 * @param {URL} target Destino ya verificado contra el pase de sesión.
 * @param {object} options Encabezados propios, señal y alcance verificado.
 * @returns {Promise<{response: Response, target: URL, headers: object}>} Respuesta y base final de HLS.
 */
export async function fetchSignedMedia(target, { headers, signal, pass }) {
  const maximum = pass.redirects === 3 ? 3 : 0;
  const validate = pass.aioOrigin
    ? (value) => aioStreamsMediaTarget(value, pass.aioOrigin)
    : redirectMediaTarget;
  if (maximum) target = validate(target.href);
  for (let hop = 0; ; hop++) {
    const response = await fetch(target, { headers, signal, redirect: 'manual' });
    if (!maximum || !REDIRECTS.has(response.status)) return { response, target, headers };
    await response.body?.cancel();
    const location = response.headers.get('Location');
    if (hop >= maximum || !location) throw Error('Redirección multimedia no permitida');
    const next = validate(new URL(location, target).href);
    if (next.origin !== target.origin) {
      headers = { ...headers };
      delete headers.Referer;
      delete headers.Origin;
      delete headers['User-Agent'];
      delete headers['Accept-Language'];
      headers.Accept = '*/*';
    }
    target = next;
  }
}
