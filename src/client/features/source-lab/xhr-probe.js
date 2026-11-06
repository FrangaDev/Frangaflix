// @ts-check
const PREFIX_LIMIT = 4096;
const TIMEOUT_MS = 6000;

/**
 * Contrasta un Fetch vacío mediante XHR. Sólo conserva cuerpos con longitud
 * declarada de hasta 4 KiB; no se utiliza para reproducir ni filtrar fuentes.
 * @param {string} address Conexión ya validada por el resolutor.
 * @param {AbortSignal} parent Cancelación de la inspección manual.
 * @param {object} environment APIs del navegador.
 * @returns {Promise<object>} Campos propios y números, nunca URLs ni cuerpos.
 */
export async function probeMediaXHR(address, parent, environment) {
  parent.throwIfAborted();
  if (typeof environment.XMLHttpRequest !== 'function') return { resultado: 'no_disponible' };
  return new Promise((resolve, reject) => {
    const request = new environment.XMLHttpRequest();
    let settled = false,
      limited = false,
      http = 0,
      loaded = 0;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      parent.removeEventListener('abort', abort);
      request.onreadystatechange =
        request.onprogress =
        request.onload =
        request.onerror =
        request.ontimeout =
        request.onabort =
          null;
      if (parent.aborted) {
        reject(parent.reason);
        return;
      }
      let bytes = new Uint8Array(0);
      if (result === 'cargado' && request.response) bytes = new Uint8Array(request.response);
      if (bytes.length > PREFIX_LIMIT) {
        bytes = new Uint8Array(0);
        result = 'limite';
      }
      const text = new TextDecoder().decode(bytes);
      const format =
        bytes[0] === 26 && bytes[1] === 69 && bytes[2] === 223 && bytes[3] === 163
          ? 'mkv'
          : text.trimStart().startsWith('#EXTM3U')
            ? 'hls'
            : bytes.length >= 8 && /^(ftyp|moov|moof|styp)$/.test(text.slice(4, 8))
              ? 'mp4'
              : 'desconocido';
      resolve({
        resultado: result,
        http,
        bytesInspeccionados: bytes.length,
        progresoBytes: loaded,
        formato: format,
      });
    };
    const abort = () => {
      request.abort();
      finish(limited ? 'limite' : 'abortado');
    };
    request.onreadystatechange = () => {
      if (request.readyState !== 2) return;
      http = request.status >= 100 && request.status <= 599 ? request.status : 0;
      const rawLength = request.getResponseHeader('Content-Length') || '';
      if (
        !/^\d{1,9}$/.test(rawLength) ||
        Number(rawLength) > PREFIX_LIMIT ||
        http < 200 ||
        http >= 300
      ) {
        limited = true;
        abort();
      }
    };
    request.onprogress = (event) => {
      if (Number.isFinite(event.loaded) && event.loaded >= 0)
        loaded = Math.min(event.loaded, 1000000000);
      if (loaded > PREFIX_LIMIT) {
        limited = true;
        abort();
      }
    };
    request.onload = () => finish('cargado');
    request.onerror = () => finish('error_red');
    request.ontimeout = () => finish('timeout');
    request.onabort = () => finish(limited ? 'limite' : 'abortado');
    parent.addEventListener('abort', abort, { once: true });
    try {
      const target = new environment.URL(address, environment.location?.href);
      request.open('GET', target.href, true);
      request.responseType = 'arraybuffer';
      request.timeout = TIMEOUT_MS;
      request.withCredentials = target.origin === environment.location?.origin;
      request.setRequestHeader('Range', 'bytes=0-4095');
      request.send();
    } catch {
      finish('error_red');
    }
  });
}
