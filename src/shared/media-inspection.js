// @ts-check
const MIME_TYPES = new Set([
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'audio/mpegurl',
  'video/mp4',
  'video/x-matroska',
  'video/webm',
  'text/html',
  'application/octet-stream',
  'application/json',
]);
const CODECS = [
  'V_MPEG4/ISO/AVC',
  'V_MPEGH/ISO/HEVC',
  'V_AV1',
  'V_VP9',
  'V_VP8',
  'A_AAC',
  'A_AC3',
  'A_EAC3',
  'A_OPUS',
  'A_VORBIS',
  'A_DTS',
  'A_FLAC',
];

/**
 * Consume sólo un prefijo y devuelve campos controlados, nunca bytes ni URLs.
 * @param {Response} response Respuesta de la conexión que se inspecciona manualmente.
 * @param {number} maximum Límite de bytes conservados, entre 1 y 65536.
 * @returns {Promise<object>} Formato, códecs observados y metadatos HTTP acotados.
 */
export async function inspectMediaResponse(response, maximum = 4096) {
  const limit = Math.max(1, Math.min(65536, Number(maximum) || 4096));
  const bytes = new Uint8Array(limit);
  const reader = response.body?.getReader();
  let size = 0;
  let reads = 0,
    ended = false;
  try {
    while (reader && size < limit && response.status >= 200 && response.status < 300) {
      const part = await reader.read();
      reads++;
      if (part.done) {
        ended = true;
        break;
      }
      const length = Math.min(part.value.byteLength, limit - size);
      bytes.set(part.value.subarray(0, length), size);
      size += length;
    }
  } finally {
    await reader?.cancel();
  }
  const text = new TextDecoder().decode(bytes.subarray(0, size));
  let format = 'desconocido';
  if (text.trimStart().startsWith('#EXTM3U')) format = 'hls';
  else if (size >= 8 && /^(ftyp|moov|moof|styp)$/.test(text.slice(4, 8))) format = 'mp4';
  else if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    format = text.includes('webm') ? 'webm' : 'mkv';
  else if (/^\s*(?:<!doctype\s+html|<html)/i.test(text)) format = 'html';
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const encoding = response.headers.get('Content-Encoding') || 'identity';
  const length = response.headers.get('Content-Length') || '';
  const range = response.headers.get('Content-Range') || '';
  const delivery = response.headers.get('X-Frangaflix-Media');
  const read = response.headers.get('X-Frangaflix-Bytes-Read') || '';
  return {
    http: response.status,
    mime: MIME_TYPES.has(mime) ? mime : 'otro',
    formato: format,
    bytesInspeccionados: size,
    cuerpoDisponible: Boolean(reader),
    httpCorrecto: response.ok === true,
    lecturas: reads,
    finLectura: ended,
    ...(delivery === 'nuve-bytes-v1'
      ? {
          entrega: delivery,
          ...(/^\d{1,15}$/.test(read) ? { bytesConfirmadosServidor: Number(read) } : {}),
        }
      : {}),
    codecs: CODECS.filter((codec) => text.includes(codec)),
    codificacion: ['identity', 'gzip', 'br', 'deflate'].includes(encoding) ? encoding : 'otra',
    ...(/^\d{1,15}$/.test(length) ? { longitudDeclarada: Number(length) } : {}),
    ...(/^bytes \d{1,15}-\d{1,15}\/(?:\d{1,15}|\*)$/.test(range) ? { rango: range } : {}),
  };
}

/** Acepta únicamente la forma del informe propio devuelto por la inspección firmada. */
export function safeMediaInspection(value) {
  if (
    !value ||
    !Number.isInteger(value.http) ||
    value.http < 100 ||
    value.http > 599 ||
    !Number.isInteger(value.bytesInspeccionados) ||
    value.bytesInspeccionados < 0 ||
    value.bytesInspeccionados > 65536
  )
    return null;
  return {
    http: value.http,
    mime: MIME_TYPES.has(value.mime) ? value.mime : 'otro',
    formato: ['hls', 'mp4', 'mkv', 'webm', 'html', 'desconocido'].includes(value.formato)
      ? value.formato
      : 'desconocido',
    bytesInspeccionados: value.bytesInspeccionados,
    ...(typeof value.httpCorrecto === 'boolean' ? { httpCorrecto: value.httpCorrecto } : {}),
    ...(Number.isInteger(value.lecturas) && value.lecturas >= 0 && value.lecturas <= 1000000
      ? { lecturas: value.lecturas }
      : {}),
    ...(typeof value.finLectura === 'boolean' ? { finLectura: value.finLectura } : {}),
    ...(typeof value.cuerpoDisponible === 'boolean'
      ? { cuerpoDisponible: value.cuerpoDisponible }
      : {}),
    codecs: Array.isArray(value.codecs)
      ? CODECS.filter((codec) => value.codecs.includes(codec))
      : [],
    codificacion: ['identity', 'gzip', 'br', 'deflate'].includes(value.codificacion)
      ? value.codificacion
      : 'otra',
    ...(Number.isSafeInteger(value.longitudDeclarada) && value.longitudDeclarada >= 0
      ? { longitudDeclarada: value.longitudDeclarada }
      : {}),
    ...(/^bytes \d{1,15}-\d{1,15}\/(?:\d{1,15}|\*)$/.test(value.rango || '')
      ? { rango: value.rango }
      : {}),
  };
}
