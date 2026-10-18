// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Downloads.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createDownloads(host = globalThis) {
  const environment = browserEnvironment(host);

  function choices(state) {
    if (!state?.media) return [];
    const seen = new Set(),
      title =
        (state.media.title || 'Video') +
        (state.media.type === 'tv'
          ? ' - T' + state.episode.season + ' E' + state.episode.episode
          : '');
    return (state.sources || [])
      .filter((source) => source.type === 'mp4')
      .flatMap((source) => {
        try {
          const url = new environment.URL(source.url, environment.location.href);
          if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href))
            return [];
          seen.add(url.href);
          let path;
          if (url.origin === environment.location.origin && url.pathname === '/api/frame/media')
            path = url.searchParams.get('path');
          else if (url.origin === 'https://api.framextv.tech' && url.pathname === '/api/proxy')
            path = url.pathname + url.search;
          else path = '/api/proxy?' + new environment.URLSearchParams({ url: url.href });
          if (!path) return [];
          const filename =
            (title + ' - ' + (source.quality || 'Original'))
              .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
              .trim()
              .slice(0, 170) + '.mp4';
          return [
            {
              label: source.quality || 'Original',
              filename,
              url:
                '/api/frame/media?' + new environment.URLSearchParams({ path, download: filename }),
            },
          ];
        } catch {
          return [];
        }
      });
  }
  function render(container, state) {
    const list = choices(state);
    container.replaceChildren();
    const hint = environment.document.createElement('p');
    hint.className = 'quality-hint';
    hint.textContent = list.length
      ? 'Elegí la calidad para guardar el archivo en tu dispositivo. La descarga depende del proveedor y puede pesar varios GB. Los subtítulos externos no están incluidos.'
      : 'Esta fuente no ofrece un archivo MP4 para descargar. Probá otro servidor; las fuentes HLS solo están disponibles para reproducción.';
    container.append(hint);
    for (const item of list) {
      const link = environment.document.createElement('a');
      link.className = 'download-choice';
      link.textContent = '↓ ' + item.label;
      link.href = item.url;
      link.download = item.filename;
      link.target = '_blank';
      link.rel = 'noopener';
      container.append(link);
    }
  }
  return { choices, render };
}
