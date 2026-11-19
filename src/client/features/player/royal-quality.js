// @ts-check
const MAX_MANIFEST_BYTES = 256 * 1024;

/** Lee sólo la lista maestra. La reproducción valida la variante cuando se elige. */
export async function readRoyalLevels(source, environment, signal) {
  try {
    const layer = source.transports?.find(({ kind, url }) => {
      if (!['frame', 'signed'].includes(kind)) return false;
      const target = new environment.URL(url, environment.location.href);
      return (
        target.origin === environment.location.origin &&
        ['/api/frame/media', '/api/frame/direct'].includes(target.pathname)
      );
    });
    if (!layer) return [];
    const response = await environment.fetch(layer.url, {
      redirect: 'error',
      signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(5000)]),
    });
    if (!response.ok || Number(response.headers.get('Content-Length')) > MAX_MANIFEST_BYTES) {
      await response.body?.cancel();
      return [];
    }
    const reader = response.body?.getReader();
    if (!reader) return [];
    const decoder = new environment.TextDecoder();
    let text = '',
      bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_MANIFEST_BYTES) return [];
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      await reader.cancel();
    }
    text += decoder.decode();
    if (!text.trimStart().startsWith('#EXTM3U')) return [];
    return [
      ...text.matchAll(
        /^#EXT-X-STREAM-INF:(?:[^\r\n]*,)?RESOLUTION=([1-9]\d{1,4})x([1-9]\d{1,4})(?=,|\s|$)/gim,
      ),
    ].map(([, width, height]) => ({ width: Number(width), height: Number(height) }));
  } catch {
    // La consulta sólo amplía el menú y puede fallar independientemente del video activo.
    return [];
  }
}

export const royalResolution = ({ width, height }) => (width >= 3840 ? 2160 : height);
