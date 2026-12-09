// @ts-check
export function mediaFormat(bytes, text = new TextDecoder().decode(bytes.subarray(0, 4096))) {
  if (text.trimStart().startsWith('#EXTM3U')) return 'hls';
  if (
    bytes.length >= 8 &&
    /^(ftyp|moov|moof|styp)$/.test(String.fromCharCode(...bytes.subarray(4, 8)))
  )
    return 'mp4';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    return text.includes('webm') ? 'webm' : 'mkv';
  if (/^\s*(?:<!doctype\s+html|<html)/i.test(text)) return 'html';
  return 'desconocido';
}

export const NUVE_PREFIX_BYTES = 4096;

/** Devuelve solamente la firma y el tamaño del inicio, incluso si el origen ignora Range. */
export async function inspectNuvePrefix(response) {
  const reader = response.body?.getReader();
  const prefix = new Uint8Array(NUVE_PREFIX_BYTES);
  let bytes = 0;
  try {
    while (reader && bytes < prefix.length) {
      const { value, done } = await reader.read();
      if (done) break;
      const part = value.subarray(0, prefix.length - bytes);
      prefix.set(part, bytes);
      bytes += part.length;
    }
  } finally {
    await reader?.cancel().catch(() => {});
    reader?.releaseLock();
  }
  return { format: mediaFormat(prefix.subarray(0, bytes)), bytes, upstreamStatus: response.status };
}
