// @ts-check
import { nuveMediaBody } from './nuve-media-body.js';

export function nuveChunkRange(range) {
  const match = /^bytes=(\d{1,15})-(\d{1,15})$/.exec(range || '');
  if (!match) return null;
  const start = Number(match[1]),
    end = Number(match[2]);
  return end >= start && end - start < 2 * 1048576 ? { start, end } : null;
}

async function readChunk(response, headers, requested) {
  const match = /^bytes (\d{1,15})-(\d{1,15})\/(\d{1,15})$/.exec(
    response.headers.get('Content-Range') || '',
  );
  const [start, end, total] = match ? match.slice(1).map(Number) : [];
  const encoding = response.headers.get('Content-Encoding')?.trim().toLowerCase();
  if (
    response.status !== 206 ||
    start !== requested.start ||
    total <= start ||
    end !== Math.min(total - 1, requested.end) ||
    (encoding && encoding !== 'identity')
  ) {
    await response.body?.cancel();
    throw Error('Rango de origen no válido');
  }
  const sample = await nuveMediaBody(response, headers, end - start + 1);
  const bytes = new Uint8Array(await sample.arrayBuffer());
  return { start, end, total, bytes };
}

export async function nuveBinaryChunk(response, headers, requested, partial = false) {
  const { start, end, total, bytes } = await readChunk(response, headers, requested);
  return new Response(bytes, {
    status: partial ? 206 : 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(bytes.length),
      [partial ? 'Content-Range' : 'X-Nuve-Range']: `bytes ${start}-${end}/${total}`,
      ...(partial ? { 'Accept-Ranges': 'bytes' } : {}),
      'Cache-Control': 'private, no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function nuveChunk(response, headers, requested) {
  const { start, end, total, bytes } = await readChunk(response, headers, requested);
  let encoded;
  if (typeof bytes.toBase64 === 'function') encoded = bytes.toBase64();
  else {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    encoded = btoa(binary);
  }
  const mime = headers.get('Content-Type')?.split(';')[0].toLowerCase();
  return {
    start,
    end,
    total,
    mime: ['video/x-matroska', 'video/webm', 'video/mp4'].includes(mime)
      ? mime
      : 'application/octet-stream',
    bytes: encoded,
  };
}
