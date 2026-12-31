// @ts-check

/**
 * Las listas grandes llegan a Pages completas antes de poder reescribirse. Movy
 * necesita más margen para su primer byte, especialmente en variantes Phoenix.
 * Sus segmentos 2160p pueden superar 15 MB cada uno: el búfer genérico llega
 * a llenar SourceBuffer antes de que el video consuma los datos. La ventana
 * de 36 s amortigua pausas breves del CDN sin precargar minutos de video.
 * @param {{provider?: string, quality?: string}} source
 * @param {Record<string, any>} base
 * @param {boolean} [signed] Lista inicial a través de Pages.
 */
export function movyHlsConfig(source, base, signed = false) {
  if (source?.provider !== 'movy') return base;
  const config = {
    ...base,
    playlistLoadPolicy: {
      default: {
        ...base.playlistLoadPolicy?.default,
        maxTimeToFirstByteMs: 30000,
        maxLoadTimeMs: 60000,
      },
    },
  };
  if (signed)
    config.manifestLoadPolicy = {
      default: {
        maxTimeToFirstByteMs: 30000,
        maxLoadTimeMs: 35000,
        timeoutRetry: null,
        errorRetry: null,
      },
    };
  if (/\b(?:2160p?|4k|uhd)\b/i.test(String(source.quality || '')))
    Object.assign(config, {
      maxBufferLength: 36,
      maxMaxBufferLength: 48,
      maxBufferSize: 64 * 1000 * 1000,
      backBufferLength: 10,
      startFragPrefetch: false,
    });
  return config;
}
