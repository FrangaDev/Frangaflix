// @ts-check
import { mediaFormat } from './nuve-media-format.js';
const BUFFER_LIMIT = 65536;

/** Longitud del cuerpo sin comprimir, contrastada con el rango cuando existe. */
function bodyLength(response) {
  const raw = response.headers.get('Content-Length') || '';
  const length = /^\d{1,15}$/.test(raw) ? Number(raw) : null;
  if (response.status !== 206) return length;
  const range = /^bytes (\d{1,15})-(\d{1,15})\/(?:\d{1,15}|\*)$/.exec(
    response.headers.get('Content-Range') || '',
  );
  if (!range) throw Error('Rango de respuesta no válido');
  const size = Number(range[2]) - Number(range[1]) + 1;
  if (size <= 0 || (length !== null && length !== size))
    throw Error('Longitud de respuesta no válida');
  return size;
}

function setDetectedMime(response, headers, prefix) {
  if (response.status === 206 && !/^bytes 0-/.test(response.headers.get('Content-Range') || ''))
    return;
  if (!/^application\/octet-stream(?:;|$)/i.test(headers.get('Content-Type') || '')) return;
  const type = { mkv: 'video/x-matroska', webm: 'video/webm', mp4: 'video/mp4' }[
    mediaFormat(prefix)
  ];
  if (type) headers.set('Content-Type', type);
}

/**
 * Materializa rangos pequeños; para video grande lee un bloque antes de responder
 * y conserva contrapresión/cancelación. Nunca acumula el archivo entero.
 * @param {Response} response Respuesta binaria de Nuve+ sin transformar.
 * @param {Headers} headers Encabezados de salida propios.
 * @param {number} [bufferLimit] Límite para materializar un rango cerrado y validado.
 * @returns {Promise<Response>}
 */
export async function nuveMediaBody(response, headers, bufferLimit = BUFFER_LIMIT) {
  const encoding = response.headers.get('Content-Encoding')?.toLowerCase();
  headers.set('Cache-Control', 'private, no-store, no-transform');
  // El passthrough comprimido conserva la semántica de codificación de Workers.
  if (encoding && encoding !== 'identity')
    return new Response(response.body, { status: response.status, headers });
  headers.delete('Content-Encoding');
  if (response.status === 206) headers.set('Accept-Ranges', 'bytes');
  const reader = response.body?.getReader();
  if (!reader) throw Error('Respuesta multimedia vacía');
  let expected;
  let first;
  try {
    expected = bodyLength(response);
    do {
      first = await reader.read();
    } while (!first.done && !first.value.byteLength);
    if (first.done || expected === 0) throw Error('Respuesta multimedia vacía');
    if (expected !== null && first.value.byteLength > expected)
      throw Error('Respuesta multimedia excedida');
    if (expected !== null && expected <= bufferLimit) {
      const bytes = new Uint8Array(expected);
      bytes.set(first.value);
      setDetectedMime(response, headers, first.value);
      let size = first.value.byteLength;
      while (size < expected) {
        const part = await reader.read();
        if (part.done) throw Error('Respuesta multimedia incompleta');
        if (size + part.value.byteLength > expected) throw Error('Respuesta multimedia excedida');
        bytes.set(part.value, size);
        size += part.value.byteLength;
      }
      await reader.cancel();
      // TypedArray permite que Workers establezca la longitud real del cuerpo.
      headers.set('Content-Length', String(size));
      setDetectedMime(response, headers, bytes);
      return new Response(bytes, { status: response.status, headers });
    }
  } catch (error) {
    await reader.cancel();
    throw error;
  }
  setDetectedMime(response, headers, first.value);
  let size = first.value.byteLength;
  let initial = first.value;
  let stream = new ReadableStream(
    {
      async pull(controller) {
        try {
          if (initial) {
            controller.enqueue(initial);
            initial = null;
          } else {
            const part = await reader.read();
            if (part.done) {
              if (expected !== null && size !== expected)
                throw Error('Respuesta multimedia incompleta');
              controller.close();
              return;
            }
            size += part.value.byteLength;
            if (expected !== null && size > expected) throw Error('Respuesta multimedia excedida');
            controller.enqueue(part.value);
          }
          if (expected !== null && size === expected) {
            await reader.cancel();
            controller.close();
          }
        } catch (error) {
          await reader.cancel();
          controller.error(error);
        }
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    },
    { highWaterMark: 0 },
  );
  // Un stream común pierde la longitud conocida al pasar por el runtime de Workers.
  if (expected !== null && typeof globalThis.FixedLengthStream === 'function')
    stream = stream.pipeThrough(new globalThis.FixedLengthStream(expected));
  return new Response(stream, { status: response.status, headers });
}
