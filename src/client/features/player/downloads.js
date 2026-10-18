// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { createHlsDownloader, subtitleFile } from './hls-download.js';

/**
 * Crea una instancia aislada de Downloads.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createDownloads(host = globalThis) {
  const environment = browserEnvironment(host);
  const hls = createHlsDownloader(host);
  let job = null,
    mounted = null,
    signature = '',
    panel = null,
    status = null,
    progress = null,
    save = null,
    cancel = null;
  const busy = () =>
    !!job && ['preparing', 'ready', 'choosing', 'downloading', 'finishing'].includes(job.stage);
  const size = (bytes) => (bytes / 1024 / 1024).toFixed(1) + ' MB';
  const release = () => {
    if (job?.url) environment.URL.revokeObjectURL(job.url);
  };
  const message = (error) =>
    error?.code === 'HLS_DOWNLOAD'
      ? error.message
      : 'No pudimos completar la descarga. Probá otra fuente.';

  function choices(state) {
    if (!state?.media) return [];
    const seen = new Set(),
      title =
        (state.media.title || 'Video') +
        (state.media.type === 'tv'
          ? ' - T' + state.episode.season + ' E' + state.episode.episode
          : '');
    return (state.sources || [])
      .filter((source) => ['mp4', 'hls'].includes(source.type))
      .flatMap((source) => {
        try {
          const url = new environment.URL(source.url, environment.location.href);
          if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href))
            return [];
          seen.add(url.href);
          const filenameBase = (title + ' - ' + (source.quality || 'Original'))
            .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
            .trim()
            .slice(0, 170);
          if (source.type === 'hls')
            return [
              {
                kind: 'hls',
                label:
                  (source.quality || 'Original') + (source.server ? ' · ' + source.server : ''),
                source: { ...source, url: url.href },
                filename: filenameBase,
              },
            ];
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
              kind: 'mp4',
              label: (source.quality || 'Original') + (source.server ? ' · ' + source.server : ''),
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
  function refresh() {
    if (!mounted || !status) return;
    for (const button of mounted.querySelectorAll('[data-hls-download]')) button.disabled = busy();
    panel.hidden = !job;
    if (!job) return;
    status.textContent = job.item.filename + ' · ' + job.message;
    progress.hidden = !['downloading', 'finishing'].includes(job.stage);
    progress.max = job.total || 1;
    progress.value = job.completed || 0;
    save.hidden = job.stage !== 'ready';
    save.textContent = 'Guardar archivo ' + (job.plan?.extension || '').toUpperCase();
    cancel.hidden = !busy() || job.stage === 'finishing';
    const existing = panel.querySelector('[data-download-file]');
    if (existing && existing.getAttribute('href') !== job.url) existing.remove();
    if (job.url && !panel.querySelector('[data-download-file]')) {
      const link = environment.document.createElement('a');
      link.dataset.downloadFile = '';
      link.className = 'download-choice';
      link.textContent = '↓ Guardar archivo preparado';
      link.href = job.url;
      link.download = job.filename;
      link.onclick = () => {
        const current = job;
        environment.setTimeout(() => {
          if (job === current) {
            release();
            job.url = '';
            job.message = 'Archivo entregado al navegador.';
            refresh();
          }
        }, 60000);
      };
      panel.append(link);
    }
  }
  async function prepare(item) {
    if (busy()) return;
    release();
    const current = {
      stage: 'preparing',
      message: 'Consultando la descarga de ' + item.label + '…',
      controller: new environment.AbortController(),
      item,
    };
    job = current;
    refresh();
    try {
      current.plan = await hls.prepare(item.source, current.controller.signal);
      if (job !== current || current.controller.signal.aborted) return;
      current.filename = item.filename + '.' + current.plan.extension;
      current.stage = 'ready';
      current.message =
        current.plan.segments.length +
        ' fragmentos listos. Elegí dónde guardar el video. Mantené esta pestaña abierta.' +
        (current.plan.extension === 'ts'
          ? ' El archivo TS se puede abrir con un reproductor como VLC.'
          : '');
    } catch (error) {
      if (job !== current) return;
      current.stage = current.controller.signal.aborted ? 'cancelled' : 'error';
      current.message = current.controller.signal.aborted ? 'Descarga cancelada.' : message(error);
    }
    refresh();
  }
  async function start() {
    const current = job;
    if (current?.stage !== 'ready') return;
    let writer;
    try {
      if (typeof environment.window.showSaveFilePicker === 'function') {
        current.stage = 'choosing';
        current.message = 'Elegí el archivo de destino…';
        refresh();
        const handle = await environment.window.showSaveFilePicker({
          suggestedName: current.filename,
          types: [
            {
              description: 'Video',
              accept: { [current.plan.mime]: ['.' + current.plan.extension] },
            },
          ],
        });
        if (current.controller.signal.aborted) return;
        writer = await handle.createWritable();
      }
      current.stage = 'downloading';
      current.message = 'Iniciando descarga…';
      refresh();
      const result = await hls.transfer(current.plan, {
        writer,
        signal: current.controller.signal,
        onProgress(value) {
          Object.assign(current, value);
          if (value.completed === value.total) current.stage = 'finishing';
          current.message =
            value.completed + ' de ' + value.total + ' fragmentos · ' + size(value.bytes);
          if (job === current) refresh();
        },
      });
      if (job !== current) return;
      current.stage = 'done';
      current.plan = null;
      current.message = writer
        ? 'Archivo guardado · ' + size(result.bytes)
        : 'Archivo preparado · ' + size(result.bytes) + '. Tocá Guardar para descargarlo.';
      if (result.blob) current.url = environment.URL.createObjectURL(result.blob);
    } catch (error) {
      if (job !== current) return;
      if (error?.name === 'AbortError' && !current.controller.signal.aborted) {
        current.stage = 'ready';
        current.message = 'Guardado cancelado. Podés elegir el destino nuevamente.';
      } else {
        current.plan = null;
        current.stage = current.controller.signal.aborted ? 'cancelled' : 'error';
        current.message = current.controller.signal.aborted
          ? 'Descarga cancelada. No se guardó un archivo parcial.'
          : message(error);
      }
    }
    refresh();
  }
  function render(container, state) {
    const list = choices(state);
    const nextSignature = JSON.stringify([
      state?.media?.id,
      state?.media?.title,
      state?.episode,
      list.map((item) => [item.kind, item.url || item.source.url, item.label]),
      !!state?.subtitleCues,
    ]);
    if (mounted === container && signature === nextSignature) {
      refresh();
      return;
    }
    mounted = container;
    signature = nextSignature;
    container.replaceChildren();
    const hint = environment.document.createElement('p');
    hint.className = 'quality-hint';
    hint.textContent = list.length
      ? 'Elegí una calidad para descargar. Mantené esta pestaña abierta. Sin selector de archivo, el límite es 256 MB. Los subtítulos se guardan por separado.'
      : 'Esta fuente no ofrece una descarga compatible. Probá otro servidor.';
    container.append(hint);
    for (const item of list) {
      const link = environment.document.createElement(item.kind === 'hls' ? 'button' : 'a');
      link.className = 'download-choice';
      link.textContent =
        '↓ ' + item.label + (item.kind === 'hls' ? ' · Preparar descarga' : ' · MP4');
      if (item.kind === 'hls') {
        link.type = 'button';
        link.dataset.hlsDownload = '';
        link.onclick = () => prepare(item);
      } else {
        link.href = item.url;
        link.download = item.filename;
        link.target = '_blank';
        link.rel = 'noopener';
      }
      container.append(link);
    }
    if (state?.subtitleCues) {
      const button = environment.document.createElement('button');
      button.type = 'button';
      button.className = 'download-choice';
      button.textContent = '↓ Subtítulos activos (.vtt)';
      button.onclick = () => {
        try {
          const text = subtitleFile(state.subtitleCues());
          const url = environment.URL.createObjectURL(
            new environment.Blob([text], { type: 'text/vtt;charset=utf-8' }),
          );
          const link = environment.document.createElement('a');
          link.href = url;
          link.download = (list[0]?.filename || 'Subtitulos').replace(/\.mp4$/, '') + '.vtt';
          container.append(link);
          link.click();
          link.remove();
          environment.setTimeout(() => environment.URL.revokeObjectURL(url), 60000);
        } catch (error) {
          status.textContent = message(error);
          panel.hidden = false;
        }
      };
      container.append(button);
    }
    panel = environment.document.createElement('div');
    panel.className = 'download-job';
    status = environment.document.createElement('p');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    progress = environment.document.createElement('progress');
    progress.setAttribute('aria-label', 'Progreso de descarga');
    save = environment.document.createElement('button');
    save.type = 'button';
    save.onclick = start;
    cancel = environment.document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancelar descarga';
    cancel.onclick = () => {
      if (!job) return;
      job.controller.abort();
      release();
      job.url = '';
      job.plan = null;
      job.stage = 'cancelled';
      job.message = 'Descarga cancelada.';
      refresh();
    };
    panel.append(status, progress, save, cancel);
    container.append(panel);
    refresh();
  }
  environment.window.addEventListener?.('pagehide', () => {
    if (busy()) job.controller.abort();
    release();
  });
  return { choices, render };
}
