// @ts-check
import { browserEnvironment } from '../../core/environment.js';

const MAX_BYTES = 4096;
const MIME_TYPES = new Set([
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'audio/mpegurl',
  'video/mp4',
  'video/x-matroska',
  'video/webm',
  'text/html',
  'application/octet-stream',
]);

/**
 * Inspección manual y acotada de la conexión elegida; nunca descarta fuentes.
 * @param {string} address Enlace ya resuelto para la conexión seleccionada.
 * @param {AbortSignal} parent Cancelación de la prueba.
 * @param {object} host APIs del navegador.
 * @returns {Promise<object>} Sólo HTTP, MIME conocido y contenedor observado, sin URLs.
 */
export async function probeMediaFormat(address, parent, host = globalThis) {
  const environment = browserEnvironment(host);
  const response = await environment.fetch(address, {
    headers: { Range: 'bytes=0-4095' },
    credentials: 'same-origin',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(12000)]),
  });
  const contentType = (response.headers.get('Content-Type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const mime = MIME_TYPES.has(contentType) ? contentType : 'otro';
  const reader = response.body?.getReader();
  const bytes = new Uint8Array(MAX_BYTES);
  let size = 0;
  try {
    while (reader && size < MAX_BYTES && response.ok) {
      const part = await reader.read();
      if (part.done) break;
      const take = Math.min(part.value.byteLength, MAX_BYTES - size);
      bytes.set(part.value.subarray(0, take), size);
      size += take;
    }
  } finally {
    await reader?.cancel();
  }
  parent.throwIfAborted();
  const text = new environment.TextDecoder().decode(bytes.subarray(0, size));
  let format = 'desconocido';
  if (text.trimStart().startsWith('#EXTM3U')) format = 'hls';
  else if (size >= 8 && /^(ftyp|moov|moof|styp)$/.test(text.slice(4, 8))) format = 'mp4';
  else if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    format = text.includes('webm') ? 'webm' : 'mkv';
  else if (/^\s*(?:<!doctype\s+html|<html)/i.test(text)) format = 'html';
  return { http: response.status, mime, formato: format, bytesInspeccionados: size };
}
