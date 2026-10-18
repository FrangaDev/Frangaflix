// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/** Límites de trabajo local; el servidor no ensambla ni almacena videos. */
export const DOWNLOAD_LIMITS = Object.freeze({
  manifestBytes: 2 * 1024 * 1024,
  segmentBytes: 64 * 1024 * 1024,
  memoryBytes: 256 * 1024 * 1024,
  segments: 20000,
  depth: 4,
});
const invalid = (message) => Object.assign(new Error(message), { code: 'HLS_DOWNLOAD' });
const attributes = (line) =>
  Object.fromEntries(
    [...line.matchAll(/([A-Z0-9-]+)=(?:"([^"]*)"|([^,]*))/g)].map((match) => [
      match[1],
      match[2] ?? match[3].trim(),
    ]),
  );
function checkAbort(signal) {
  if (signal?.aborted) throw signal.reason || invalid('Descarga cancelada.');
}

function isTransportStream(data) {
  if (data.byteLength % 188 !== 0) return false;
  for (let offset = 0; offset < data.byteLength; offset += 188)
    if (data[offset] !== 0x47) return false;
  return true;
}

/**
 * Descarga listas VOD sin cifrar y con audio integrado, sin convertir el video.
 * @param {object} host APIs de navegador o fixture.
 * @param {typeof DOWNLOAD_LIMITS} limits Límites inyectables para pruebas de borde.
 * @returns {object} Preparación y transferencia al destino elegido.
 */
export function createHlsDownloader(host = globalThis, limits = DOWNLOAD_LIMITS) {
  const env = browserEnvironment(host);
  function safeURL(value, base = env.location.href) {
    const url = new env.URL(value, base);
    if (
      url.username ||
      url.password ||
      (url.protocol !== 'https:' &&
        !(url.origin === env.location.origin && url.protocol === 'http:'))
    )
      throw invalid('La fuente contiene un enlace no compatible.');
    return url;
  }
  function transport(value, parent) {
    const wrapper = safeURL(parent);
    let proxy,
      local = false;
    if (wrapper.origin === env.location.origin && wrapper.pathname === '/api/frame/media') {
      proxy = safeURL(wrapper.searchParams.get('path'), 'https://api.framextv.tech');
      if (proxy.origin !== 'https://api.framextv.tech' || proxy.pathname !== '/api/proxy')
        throw invalid('Proxy multimedia no compatible.');
      local = true;
    } else if (wrapper.origin === 'https://spatula.hybrows.workers.dev' && wrapper.pathname === '/')
      proxy = wrapper;
    else if (wrapper.origin === 'https://api.framextv.tech' && wrapper.pathname === '/api/proxy')
      proxy = wrapper;
    const resource = safeURL(value, proxy?.searchParams.get('url') || wrapper.href);
    if (
      !proxy ||
      (resource.origin === env.location.origin && resource.pathname === '/api/frame/media') ||
      resource.origin === 'https://spatula.hybrows.workers.dev' ||
      (resource.origin === 'https://api.framextv.tech' && resource.pathname === '/api/proxy')
    )
      return resource.href;
    const next = new env.URL(proxy);
    next.searchParams.set('url', resource.href);
    return local
      ? new env.URL(
          '/api/frame/media?' + new env.URLSearchParams({ path: next.pathname + next.search }),
          env.location.origin,
        ).href
      : next.href;
  }
  async function read(url, signal, maximum, range) {
    checkAbort(signal);
    const response = await env.fetch(url, {
      signal: env.AbortSignal.any([
        signal || new env.AbortController().signal,
        env.AbortSignal.timeout(45000),
      ]),
      credentials: 'same-origin',
      headers: range ? { Range: `bytes=${range.start}-${range.end}` } : {},
    });
    try {
      if (!response.ok)
        throw invalid(
          'El proveedor no pudo entregar una parte del video. Reintentá o elegí otra fuente.',
        );
      if (range && response.status !== 206)
        throw invalid('El proveedor no respeta los rangos necesarios para descargar este video.');
      const contentRange = response.headers.get('content-range');
      if (range && contentRange) {
        const match = /^bytes (\d+)-(\d+)\/(?:\d+|\*)$/.exec(contentRange);
        if (!match || Number(match[1]) !== range.start || Number(match[2]) !== range.end)
          throw invalid('El proveedor devolvió un rango distinto del solicitado.');
      }
      if (Number(response.headers.get('content-length')) > maximum)
        throw invalid('Una parte del video supera el tamaño admitido.');
      const reader = response.body?.getReader();
      if (!reader) throw invalid('La fuente devolvió una respuesta vacía.');
      const chunks = [];
      let bytes = 0;
      try {
        while (true) {
          checkAbort(signal);
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maximum) throw invalid('Una parte del video supera el tamaño admitido.');
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => {
          /* La respuesta puede haber finalizado. */
        });
        reader.releaseLock();
      }
      checkAbort(signal);
      if (!bytes || (range && bytes !== range.end - range.start + 1))
        throw invalid('La fuente devolvió una parte incompleta.');
      const result = new Uint8Array(bytes);
      let cursor = 0;
      for (const chunk of chunks) {
        result.set(chunk, cursor);
        cursor += chunk.byteLength;
      }
      return result;
    } finally {
      await response.body?.cancel().catch(() => {
        /* El lector ya liberó el cuerpo. */
      });
    }
  }
  function byteRange(value, previous, url) {
    if (!value) return null;
    const match = /^(\d+)(?:@(\d+))?$/.exec(value);
    if (!match || (!match[2] && previous?.url !== url))
      throw invalid('El rango de un fragmento no es válido.');
    const start = match[2] === undefined ? previous.end + 1 : Number(match[2]);
    const length = Number(match[1]),
      end = start + length - 1;
    if (!Number.isSafeInteger(end) || start < 0 || length < 1 || length > limits.segmentBytes)
      throw invalid('El rango de un fragmento no es válido.');
    return { start, end, url };
  }
  async function prepare(source, signal) {
    let address = safeURL(source.url).href;
    const visited = new Set();
    for (let depth = 0; depth < limits.depth; depth++) {
      checkAbort(signal);
      if (visited.has(address)) throw invalid('La fuente repite su lista de video.');
      visited.add(address);
      const text = new env.TextDecoder().decode(await read(address, signal, limits.manifestBytes));
      if (!text.trimStart().startsWith('#EXTM3U'))
        throw invalid('La fuente no devolvió una lista HLS válida.');
      const lines = text
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trim());
      if (
        lines.some(
          (line) => /^#EXT-X-(?:KEY|SESSION-KEY):/.test(line) && attributes(line).METHOD !== 'NONE',
        )
      )
        throw invalid('Esta descarga todavía no admite fuentes cifradas. Probá otro servidor.');
      if (lines.some((line) => /^#EXT-X-DISCONTINUITY(?:$|:)/.test(line)))
        throw invalid('Esta fuente cambia de formato durante el video. Probá otro servidor.');
      const variants = [];
      for (let i = 0; i < lines.length; i++)
        if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
          const attrs = attributes(lines[i]);
          const uri = lines[i + 1];
          if (!uri || uri.startsWith('#')) throw invalid('La lista de calidades está incompleta.');
          variants.push({
            attrs,
            url: transport(uri, address),
            height: Number(attrs.RESOLUTION?.split('x')[1]) || 0,
            bandwidth: Number(attrs.BANDWIDTH) || 0,
          });
        }
      if (variants.length) {
        const height = Number(String(source.quality || '').match(/\d{3,4}/)?.[0]);
        variants.sort((a, b) =>
          height
            ? Math.abs(a.height - height) - Math.abs(b.height - height) || b.bandwidth - a.bandwidth
            : b.height - a.height || b.bandwidth - a.bandwidth,
        );
        const selected = variants[0];
        if (
          lines.some((line) => {
            if (!line.startsWith('#EXT-X-MEDIA:')) return false;
            const attrs = attributes(line);
            return (
              attrs.TYPE === 'AUDIO' && attrs['GROUP-ID'] === selected.attrs.AUDIO && !!attrs.URI
            );
          })
        )
          throw invalid(
            'Esta fuente entrega el audio por separado. Probá otro servidor para descargar con sonido.',
          );
        address = selected.url;
        continue;
      }
      if (!lines.includes('#EXT-X-ENDLIST'))
        throw invalid(
          'La descarga está disponible para películas y episodios completos, no para transmisiones en vivo.',
        );
      const segments = [];
      let init = null,
        pendingRange = null,
        previous = null;
      for (const line of lines) {
        if (line.startsWith('#EXT-X-MAP:')) {
          const attrs = attributes(line);
          if (!attrs.URI || (!init && segments.length))
            throw invalid('La inicialización del video no es válida.');
          const url = transport(attrs.URI, address);
          const next = { url, range: byteRange(attrs.BYTERANGE, null, url) };
          if (init && JSON.stringify(init) !== JSON.stringify(next))
            throw invalid('La inicialización cambia durante el video. Probá otra fuente.');
          init = next;
        } else if (line.startsWith('#EXT-X-BYTERANGE:'))
          pendingRange = line.slice(line.indexOf(':') + 1);
        else if (line && !line.startsWith('#')) {
          const url = transport(line, address),
            range = byteRange(pendingRange, previous, url);
          segments.push({ url, range });
          previous = range;
          pendingRange = null;
          if (segments.length > limits.segments)
            throw invalid('La fuente tiene demasiados fragmentos para esta descarga.');
        }
      }
      if (!segments.length || pendingRange)
        throw invalid('La lista no contiene un video completo.');
      return {
        init,
        segments,
        extension: init ? 'mp4' : 'ts',
        mime: init ? 'video/mp4' : 'video/mp2t',
      };
    }
    throw invalid('La fuente encadena demasiadas listas de video.');
  }
  async function transfer(plan, { signal, writer, onProgress = () => {} } = {}) {
    const parts = [];
    let bytes = 0,
      completed = 0;
    try {
      for (const [index, item] of [...(plan.init ? [plan.init] : []), ...plan.segments].entries()) {
        const data = await read(item.url, signal, limits.segmentBytes, item.range);
        const box = String.fromCharCode(...data.slice(4, 8));
        const valid = plan.init
          ? index === 0
            ? ['ftyp', 'moov'].includes(box)
            : ['styp', 'moof', 'sidx', 'emsg'].includes(box)
          : isTransportStream(data);
        if (!valid)
          throw invalid(
            'La fuente no entregó video compatible. No se guardó un archivo incompleto.',
          );
        if (!writer && bytes + data.byteLength > limits.memoryBytes)
          throw invalid(
            'Este navegador admite hasta 256 MB por descarga. Usá Chrome o Edge de escritorio para guardar archivos más grandes.',
          );
        checkAbort(signal);
        if (writer) await writer.write(data);
        else parts.push(data);
        bytes += data.byteLength;
        if (!plan.init || index > 0) completed++;
        onProgress({ completed, total: plan.segments.length, bytes });
      }
      checkAbort(signal);
      if (writer) {
        await writer.close();
        return { bytes };
      }
      return { bytes, blob: new env.Blob(parts, { type: plan.mime }) };
    } catch (error) {
      if (writer) {
        try {
          await writer.abort(error);
        } catch {
          /* Mantener el error original si el destino ya se cerró. */
        }
      }
      throw error;
    }
  }
  return { prepare, transfer };
}

/**
 * Serializa los tiempos ya aplicados por el reproductor a un archivo WebVTT separado.
 * @param {Array<{start:number,end:number,text:string}>} cues Cues activos con desfase aplicado.
 * @returns {string} WebVTT válido.
 */
export function subtitleFile(cues) {
  const stamp = (seconds) => {
    const ms = Math.round(seconds * 1000);
    return (
      [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
        .map((value) => String(value).padStart(2, '0'))
        .join(':') +
      '.' +
      String(ms % 1000).padStart(3, '0')
    );
  };
  const valid = cues.filter(
    (cue) =>
      Number.isFinite(cue.start) &&
      Number.isFinite(cue.end) &&
      cue.start >= 0 &&
      cue.end > cue.start &&
      typeof cue.text === 'string',
  );
  if (!valid.length) throw invalid('Todavía no hay subtítulos cargados para descargar.');
  return (
    'WEBVTT\n\n' +
    valid
      .map(
        (cue) =>
          stamp(cue.start) + ' --> ' + stamp(cue.end) + '\n' + cue.text.replace(/\u0000/g, ''),
      )
      .join('\n\n') +
    '\n'
  );
}
