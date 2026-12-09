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
