// @ts-check
import { resolveNuveSources } from '../src/server/lib/nuve-sources.js';
import { mediaTarget } from '../src/server/lib/media-pass.js';
import { NUVE_ERRORS } from '../src/shared/nuve-status.js';

const LIMIT = 4096;
const TIMEOUT_MS = 15000;
const MIME_TYPES = new Set([
  'video/mp4',
  'video/x-matroska',
  'video/webm',
  'application/octet-stream',
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'text/html',
  'application/json',
]);

/** Limita la prueba remota al entorno y título experimentales solicitados. */
export function shouldProbeNuve(env) {
  return (
    env.CF_PAGES === '1' &&
    env.CF_PAGES_BRANCH === 'experimental/nuve-plus' &&
    env.NUVE_BUILD_PROBE === 'ben10-s01e01'
  );
}

function publicTarget(value) {
  const target = mediaTarget(value);
  if (
    target.port ||
    /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)\.?$/i.test(target.hostname)
  )
    throw Error('Destino no público');
  return target;
}

async function prefix(response) {
  const bytes = new Uint8Array(LIMIT);
  const reader = response.body?.getReader();
  let size = 0;
  try {
    while (reader && size < LIMIT && response.ok) {
      const part = await reader.read();
      if (part.done) break;
      const length = Math.min(part.value.byteLength, LIMIT - size);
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
  return { bytes: size, formato: format };
}

async function probeConnection(source, range, signal) {
  let target = publicTarget(source.url);
  const steps = [];
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(target, {
      redirect: 'manual',
      signal,
      headers: { Accept: '*/*', ...(source.headers || {}), ...(range ? { Range: range } : {}) },
    });
    const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    const contentRange = response.headers.get('Content-Range') || '';
    const contentLength = response.headers.get('Content-Length') || '';
    const step = {
      http: response.status,
      mime: MIME_TYPES.has(mime) ? mime : 'otro',
      ...(/^bytes \d+-\d+\/\d+$/.test(contentRange) ? { rangoRespuesta: contentRange } : {}),
      ...(/^\d{1,15}$/.test(contentLength) ? { longitud: Number(contentLength) } : {}),
    };
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const next = publicTarget(new URL(response.headers.get('Location') || '', target).href);
      steps.push({ ...step, redireccion: true, cambioOrigen: next.origin !== target.origin });
      target = next;
      continue;
    }
    steps.push({ ...step, ...(await prefix(response)) });
    break;
  }
  return { rangoPedido: range || 'sin-rango', pasos: steps };
}

/**
 * Prueba de Ben 10 T1E1 usando el binding privado sólo dentro de la compilación.
 * @param {object} env Variables del entorno de prueba.
 * @returns {Promise<object>} Sólo enums, estados y números; nunca URLs o cuerpos.
 */
export async function probeNuve(env) {
  const params = new URLSearchParams({
    id: '4686',
    type: 'tv',
    imdb: 'tt0760437',
    season: '1',
    episode: '1',
  });
  try {
    const sources = await resolveNuveSources(params, AbortSignal.timeout(25000), env);
    const report = { prueba: 'ben10-s01e01', fuentes: sources.sources.length, conexiones: [] };
    const source = sources.sources[0];
    for (const range of ['bytes=0-4095', 'bytes=0-', '']) {
      try {
        const result = await probeConnection(source, range, AbortSignal.timeout(TIMEOUT_MS));
        report.conexiones.push(result);
        if (result.pasos.at(-1)?.bytes > 0) break;
      } catch {
        // El informe nunca propaga excepciones que puedan contener el enlace privado.
        report.conexiones.push({
          rangoPedido: range || 'sin-rango',
          codigo: 'PROBE_CONNECTION_FAILED',
        });
      }
    }
    return report;
  } catch (error) {
    return {
      prueba: 'ben10-s01e01',
      codigo: Object.hasOwn(NUVE_ERRORS, error?.code || '') ? error.code : 'PROBE_QUERY_FAILED',
    };
  }
}
