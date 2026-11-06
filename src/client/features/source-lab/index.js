// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { MOVY_ERRORS, movyHttpStatus } from '../../../shared/movy-status.js';
import { movyHlsConfig } from '../../../shared/movy-hls.js';
import { NUVE_ERRORS } from '../../../shared/nuve-status.js';
import { probeMediaFormat } from './format-probe.js';

const CONNECTIONS = { direct: 'Directa', signed: 'Frangaflix firmada', frame: 'Respaldo FrameXTV' };
const MAX_EVENTS = 100;
const finite = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
const HLS_DETAILS = new Set([
  'manifestLoadError',
  'manifestLoadTimeOut',
  'manifestParsingError',
  'manifestIncompatibleCodecsError',
  'levelLoadError',
  'levelLoadTimeOut',
  'levelParsingError',
  'fragLoadError',
  'fragLoadTimeOut',
  'fragParsingError',
  'fragDecryptError',
  'fragGap',
  'keyLoadError',
  'keyLoadTimeOut',
  'bufferAddCodecError',
  'bufferAppendError',
  'bufferAppendingError',
  'bufferStalledError',
  'bufferFullError',
  'bufferSeekOverHole',
  'bufferNudgeOnStall',
  'remuxAllocError',
  'internalException',
  'aborted',
]);
const HLS_TYPES = new Set([
  'networkError',
  'mediaError',
  'muxError',
  'keySystemError',
  'otherError',
]);
const MOVY_SERVER =
  /^Movy · (Miami|Boise|Vegas|Reno|Oakland|Seattle|Phoenix|Atlanta|Portland|Austin|Dallas|Tampa|Orlando|Munich|Berlin|Paris|Delhi|Cancun)$/;
const safeCodec = (value) =>
  typeof value === 'string' &&
  /^(?:avc1|avc3|hvc1|hev1|av01|vp09|mp4a|ac-3|ec-3|opus)(?:\.[A-Za-z0-9]{1,12}){0,6}$/.test(value)
    ? value
    : '';

/**
 * Prueba fuentes sin escribir historial ni cambiar de conexión automáticamente.
 * @param {{sources: any, fallback: any}} dependencies Resolutores independientes.
 * @param {any} host APIs de navegador o de prueba.
 * @returns {{ready: Function, unavailable: Function, destroy: Function}} Ciclo de vida.
 */
export function createSourceLab(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const get = (name) => environment.document.getElementById('lab-' + name);
  const video = get('video');
  const bindings = new environment.AbortController();
  const providers = dependencies.sources.providerList();
  let queryController,
    probeController,
    unsubscribe,
    playbackController,
    playbackStarted,
    hls,
    frameCallback,
    hlsReady = false,
    found = [],
    events = [],
    identity = {},
    attempt = {},
    frames = 0,
    fragmentCount = 0,
    receivedBytes = 0;
  const on = (element, event, handler) =>
    element.addEventListener(event, handler, { signal: bindings.signal });
  function option(value, label) {
    const element = environment.document.createElement('option');
    element.value = String(value);
    element.textContent = label;
    return element;
  }
  get('provider').replaceChildren(
    ...providers.map((provider) => option(provider, dependencies.sources.providerName(provider))),
  );
  get('provider').value = providers.includes('miner') ? 'miner' : providers[0];
  const preset = new environment.URL(environment.location.href).searchParams;
  for (const [name, pattern] of Object.entries({
    id: /^\d{1,12}$/,
    imdb: /^tt\d{1,12}$/,
    type: /^(movie|tv)$/,
    season: /^[1-9]\d{0,3}$/,
    episode: /^[1-9]\d{0,3}$/,
  })) {
    if (pattern.test(preset.get(name) || '')) get(name).value = preset.get(name);
  }
  if (providers.includes(preset.get('provider'))) get('provider').value = preset.get('provider');
  if (preset.has('title')) get('title').value = preset.get('title').slice(0, 300);
  function report() {
    // Sólo campos propios y números: nunca serializar fuentes, errores HLS ni eventos externos.
    if (playbackController) attempt = { ...attempt, ...snapshot() };
    return JSON.stringify(
      { version: 'FGX-078.4', consulta: identity, prueba: attempt, eventos: events },
      null,
      2,
    );
  }
  function record(event, values = {}) {
    events.push({
      segundo: Math.round(environment.performance.now()) / 1000,
      evento: event,
      ...values,
    });
    events = events.slice(-MAX_EVENTS);
    get('report').textContent = report();
  }
  function snapshot() {
    let buffer = 0;
    for (let index = 0; index < video.buffered.length; index++) {
      if (
        video.buffered.start(index) <= video.currentTime &&
        video.buffered.end(index) > video.currentTime
      )
        buffer = video.buffered.end(index) - video.currentTime;
    }
    return {
      segundoVideo: Math.round(finite(video.currentTime) * 10) / 10,
      ancho: finite(video.videoWidth),
      alto: finite(video.videoHeight),
      bufferSegundos: Math.round(buffer * 10) / 10,
      cuadrosPresentados: frames,
      segmentosRecibidos: fragmentCount,
      bytesSegmentos: receivedBytes,
      transcurrido: Math.round(finite(environment.performance.now() - playbackStarted)) / 1000,
      estadoDatos: finite(video.readyState),
      estadoRed: finite(video.networkState),
      errorVideo: finite(video.error?.code),
      pausado: Boolean(video.paused),
      silenciado: Boolean(video.muted),
    };
  }
  function metrics() {
    const data = snapshot();
    attempt = { ...attempt, ...data };
    get('metrics').textContent =
      `${data.ancho} × ${data.alto} · ${data.segundoVideo} s · Buffer ${data.bufferSegundos} s · ` +
      (typeof video.requestVideoFrameCallback === 'function'
        ? `${frames} cuadros presentados desde el inicio de esta prueba`
        : 'Este navegador no informa cuadros presentados') +
      ` · ${fragmentCount} segmentos recibidos`;
    get('report').textContent = report();
  }
  function stopPlayback(preserve = true) {
    if (playbackController) attempt = { ...attempt, ...snapshot() };
    probeController?.abort();
    probeController = null;
    if (preserve && finite(video.currentTime) > 0)
      get('start').value = String(Math.floor(video.currentTime));
    playbackController?.abort();
    playbackController = null;
    if (frameCallback != null) video.cancelVideoFrameCallback?.(frameCallback);
    frameCallback = null;
    hls?.destroy();
    hls = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  function stopQuery() {
    queryController?.abort();
    unsubscribe?.();
    unsubscribe = null;
  }
  function connectionOptions() {
    const source = found[Number(get('source').value)];
    const connections = (source?.transports || []).filter((item) => CONNECTIONS[item.kind]);
    const selected = get('transport').value;
    get('transport').replaceChildren(
      ...connections.map((item) => option(item.kind, CONNECTIONS[item.kind])),
    );
    get('transport').value = connections.some((item) => item.kind === selected)
      ? selected
      : connections[0]?.kind || '';
    get('transport').disabled = !connections.length;
    get('play').disabled = !connections.length || !hlsReady;
    get('format').disabled = !connections.length || Boolean(probeController);
  }
  function addSources(batch) {
    const seen = new Set(found.map((source) => source.url));
    for (const source of batch || []) {
      if (!source.url || seen.has(source.url)) continue;
      seen.add(source.url);
      found.push(source);
      get('source').append(
        option(
          found.length - 1,
          `${found.length}. ${source.server || 'Fuente'} · ${source.quality || 'Auto'} · ${source.type === 'hls' ? 'HLS' : 'Archivo'}`,
        ),
      );
    }
    get('source').disabled = !found.length;
    if (get('transport').disabled) connectionOptions();
    get('status').textContent =
      `${found.length} fuentes disponibles. Elegí una conexión y probala.`;
    record('fuentes_disponibles', { cantidad: found.length });
  }
  async function query(event) {
    event.preventDefault();
    const id = get('id').value.trim();
    const type = get('type').value;
    const provider = get('provider').value;
    const season = get('season').value;
    const episode = get('episode').value;
    const imdb = get('imdb').value.trim();
    if (
      !/^\d{1,12}$/.test(id) ||
      !['movie', 'tv'].includes(type) ||
      !providers.includes(provider) ||
      (imdb && !/^tt\d{1,12}$/.test(imdb)) ||
      (type === 'tv' && ![season, episode].every((value) => /^[1-9]\d{0,3}$/.test(value)))
    ) {
      get('status').textContent = 'Revisá el ID, el tipo y el episodio.';
      return;
    }
    stopQuery();
    stopPlayback(false);
    queryController = new environment.AbortController();
    const current = queryController;
    found = [];
    events = [];
    identity = {
      id,
      type,
      provider,
      ...(type === 'tv' ? { season, episode } : {}),
      modo: get('mode').value === 'fallback' ? 'fallback' : 'pages',
    };
    attempt = {};
    get('source').replaceChildren();
    get('source').disabled = true;
    connectionOptions();
    get('metrics').textContent = 'Todavía no hay una prueba de reproducción.';
    get('status').textContent = 'Consultando fuentes…';
    record('consulta_iniciada');
    const resolver = identity.modo === 'fallback' ? dependencies.fallback : dependencies.sources;
    try {
      const result = await resolver.resolve(
        { id, type, title: get('title').value.slice(0, 300), ...(imdb ? { imdb } : {}) },
        { season, episode },
        provider,
        current.signal,
        () => {},
      );
      if (current.signal.aborted) return;
      if (!result?.sources?.length) {
        get('status').textContent =
          'El proveedor no devolvió fuentes. Probá otro proveedor o título.';
        record('sin_fuentes');
        return;
      }
      addSources(result.sources);
      unsubscribe = result.subscribeAdditional?.((batch) => {
        if (!current.signal.aborted) addSources(batch);
      });
    } catch (error) {
      if (current.signal.aborted) return;
      const code =
        Object.hasOwn(MOVY_ERRORS, error?.code || '') ||
        Object.hasOwn(NUVE_ERRORS, error?.code || '')
          ? error.code
          : '';
      get('status').textContent =
        MOVY_ERRORS[code] ||
        NUVE_ERRORS[code] ||
        'No se pudieron obtener fuentes. Revisá tu sesión, la conexión o probá otro proveedor.';
      record('consulta_fallida', {
        http: movyHttpStatus(error?.status),
        ...(code ? { codigo: code, httpProveedor: movyHttpStatus(error.upstreamStatus) } : {}),
        ...(error?.attempts ? { intentos: error.attempts } : {}),
      });
    }
  }
  async function inspectFormat() {
    const source = found[Number(get('source').value)];
    const transport = source?.transports?.find((item) => item.kind === get('transport').value);
    if (!transport) return;
    probeController?.abort();
    const controller = new environment.AbortController();
    probeController = controller;
    get('format').disabled = true;
    get('status').textContent = 'Inspeccionando los primeros bytes de esta conexión…';
    try {
      const result = await probeMediaFormat(
        transport.url,
        controller.signal,
        host,
        transport.kind === 'signed' && source.provider === 'nuve',
      );
      if (controller.signal.aborted) return;
      record('formato_inspeccionado', {
        ...result,
        conexion: transport.kind,
        fuente: Number(get('source').value) + 1,
      });
      if (result.formato === 'hls') {
        source.type = 'hls';
        get('status').textContent =
          'Se detectó HLS. Tocá Probar conexión para reproducirlo como HLS.';
      } else if (result.servidor?.bytesInspeccionados > 0 && !result.bytesInspeccionados) {
        get('status').textContent =
          'Frangaflix recibió datos, pero esta conexión no entregó bytes al navegador. Copiá el diagnóstico para comparar.';
      } else {
        get('status').textContent =
          `Formato observado: ${result.formato.toUpperCase()} · HTTP ${result.http}. El resultado está en el diagnóstico.`;
      }
    } catch {
      if (controller.signal.aborted) return;
      record('inspeccion_no_disponible');
      get('status').textContent =
        'No se pudo inspeccionar esta conexión. Probá la conexión firmada; las fuentes siguen disponibles.';
    } finally {
      if (probeController === controller) probeController = null;
      if (!probeController) connectionOptions();
    }
  }
  function play() {
    const sourceIndex = Number(get('source').value);
    const source = found[sourceIndex];
    const transport = source?.transports?.find((item) => item.kind === get('transport').value);
    if (!transport || !hlsReady) return;
    const start = finite(get('start').value);
    stopPlayback(false);
    playbackController = new environment.AbortController();
    playbackStarted = environment.performance.now();
    const signal = playbackController.signal;
    frames = 0;
    fragmentCount = 0;
    receivedBytes = 0;
    attempt = {
      fuente: sourceIndex + 1,
      ...(source.provider === 'movy' && MOVY_SERVER.test(source.server || '')
        ? { servidorMovy: source.server.match(MOVY_SERVER)[1].toLowerCase() }
        : {}),
      conexion: transport.kind,
      tipo: source.type === 'hls' ? 'hls' : 'mp4',
      inicio: start,
    };
    record('prueba_iniciada', attempt);
    metrics();
    const listen = (event, handler) => video.addEventListener(event, handler, { signal });
    for (const event of ['playing', 'waiting', 'stalled', 'pause', 'ended', 'seeking', 'seeked'])
      listen(event, () => {
        record(event, { segundoVideo: snapshot().segundoVideo });
        metrics();
      });
    listen('timeupdate', metrics);
    listen('loadedmetadata', () => {
      if (start > 0)
        video.currentTime = Number.isFinite(video.duration)
          ? Math.min(start, Math.max(0, video.duration - 0.1))
          : start;
      record('metadatos_recibidos', snapshot());
      metrics();
    });
    listen('error', () => {
      record('error_video', { codigo: finite(video.error?.code) });
      get('status').textContent = 'Falló esta conexión. Consultá el diagnóstico y probá otra.';
    });
    if (typeof video.requestVideoFrameCallback === 'function') {
      const presented = () => {
        if (signal.aborted) return;
        frames++;
        if (frames === 1) {
          record('primer_cuadro_presentado');
          metrics();
        }
        frameCallback = video.requestVideoFrameCallback(presented);
      };
      frameCallback = video.requestVideoFrameCallback(presented);
    }
    const requestPlay = async () => {
      try {
        await video.play();
      } catch {
        if (!signal.aborted) {
          record('play_rechazado');
          get('status').textContent =
            'El navegador no inició el video. Probá el botón de reproducción del video.';
        }
      }
    };
    if (source.type === 'hls' && environment.Hls?.isSupported()) {
      const instance = new environment.Hls(
        movyHlsConfig(source, {
          startPosition: start,
          // El banco tiene que medir la misma tolerancia de red que el reproductor.
          // Las listas de Movy pueden tardar varios segundos y un búfer de 20 s
          // convertía esa espera en un atasco artificial durante las búsquedas.
          maxBufferLength: 120,
          maxMaxBufferLength: 240,
          maxBufferSize: 128 * 1000 * 1000,
          abrBandWidthFactor: 0.75,
          abrBandWidthUpFactor: 0.55,
          abrEwmaDefaultEstimate: 2500000,
          maxStarvationDelay: 2,
          backBufferLength: 45,
          maxBufferHole: 0.5,
          highBufferWatchdogPeriod: 2,
          nudgeOffset: 0.1,
          nudgeMaxRetry: 4,
          lowLatencyMode: false,
          startFragPrefetch: true,
          enableWorker: true,
          useMediaCapabilities: true,
          capLevelOnFPSDrop: true,
          maxLoadingDelay: 4,
          fragLoadPolicy: {
            default: {
              maxTimeToFirstByteMs: 12000,
              maxLoadTimeMs: 120000,
              timeoutRetry: {
                maxNumRetry: 4,
                retryDelayMs: 500,
                maxRetryDelayMs: 8000,
                backoff: 'exponential',
              },
              errorRetry: {
                maxNumRetry: 6,
                retryDelayMs: 1000,
                maxRetryDelayMs: 8000,
                backoff: 'exponential',
              },
            },
          },
          playlistLoadPolicy: {
            default: {
              maxTimeToFirstByteMs: 12000,
              maxLoadTimeMs: 30000,
              timeoutRetry: {
                maxNumRetry: 3,
                retryDelayMs: 750,
                maxRetryDelayMs: 8000,
                backoff: 'exponential',
              },
              errorRetry: {
                maxNumRetry: 4,
                retryDelayMs: 1000,
                maxRetryDelayMs: 8000,
                backoff: 'exponential',
              },
            },
          },
          manifestLoadPolicy: {
            default: {
              maxTimeToFirstByteMs: 12000,
              maxLoadTimeMs: 30000,
              timeoutRetry: {
                maxNumRetry: 3,
                retryDelayMs: 750,
                maxRetryDelayMs: 8000,
                backoff: 'exponential',
              },
              errorRetry: {
                maxNumRetry: 3,
                retryDelayMs: 1000,
                maxRetryDelayMs: 8000,
                backoff: 'exponential',
              },
            },
          },
        }),
      );
      hls = instance;
      instance.on(environment.Hls.Events.MANIFEST_PARSED, () => {
        if (signal.aborted) return;
        record('manifiesto_recibido', {
          variantes: instance.levels?.length || 0,
          codecsVideo: [
            ...new Set(
              (instance.levels || []).map((level) => safeCodec(level.videoCodec)).filter(Boolean),
            ),
          ].slice(0, 8),
          codecsAudio: [
            ...new Set(
              (instance.levels || []).map((level) => safeCodec(level.audioCodec)).filter(Boolean),
            ),
          ].slice(0, 8),
        });
        requestPlay();
      });
      instance.on(environment.Hls.Events.FRAG_LOADED, (_, data) => {
        if (signal.aborted) return;
        fragmentCount++;
        // El payload puede haberse transferido al Worker. Usar también las estadísticas del loader.
        const bytes = Math.max(
          finite(data?.stats?.loaded),
          finite(data?.frag?.stats?.loaded),
          finite(data?.payload?.byteLength),
          finite(data?.stats?.total),
          finite(data?.frag?.stats?.total),
        );
        const loading = data?.frag?.stats?.loading || data?.stats?.loading;
        const loadMs = Number(loading?.end) - Number(loading?.start);
        const duration = Number(data?.frag?.duration);
        receivedBytes += bytes;
        record('segmento_recibido', {
          cantidad: fragmentCount,
          bytes: receivedBytes,
          bytesFragmento: bytes,
          ...(Number.isFinite(loadMs) && loadMs > 0 && loadMs < 120000
            ? { descargaMs: Math.round(loadMs) }
            : {}),
          ...(Number.isFinite(duration) && duration > 0 && duration < 60
            ? { duracionSegmento: Math.round(duration * 10) / 10 }
            : {}),
        });
        metrics();
      });
      instance.on(environment.Hls.Events.ERROR, (_, data) => {
        if (signal.aborted) return;
        const code = Number(data?.response?.code || data?.networkDetails?.status);
        const resource = /^frag/.test(data?.details || '')
          ? 'segmento'
          : /^(manifest|level)/.test(data?.details || '')
            ? 'lista'
            : 'otro';
        record('error_hls', {
          fatal: !!data?.fatal,
          recurso: resource,
          http: code >= 100 && code <= 599 ? code : 0,
          detalle: HLS_DETAILS.has(data?.details) ? data.details : 'otro',
          tipo: HLS_TYPES.has(data?.type) ? data.type : 'otro',
          segundoVideo: snapshot().segundoVideo,
          readyState: finite(video.readyState),
          codigoVideo: finite(video.error?.code),
        });
        if (data?.fatal) {
          get('status').textContent = 'Falló esta conexión. No se cambia automáticamente a otra.';
          stopPlayback();
        }
      });
      instance.loadSource(transport.url);
      instance.attachMedia(video);
    } else if (source.type !== 'hls' || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = transport.url;
      requestPlay();
    } else {
      get('status').textContent = 'Este navegador no tiene disponible un reproductor HLS.';
      record('hls_no_disponible');
      stopPlayback();
    }
  }
  on(get('query'), 'submit', query);
  on(get('play'), 'click', play);
  on(get('format'), 'click', inspectFormat);
  on(get('source'), 'change', () => {
    stopPlayback();
    connectionOptions();
  });
  on(get('transport'), 'change', () => stopPlayback());
  on(get('stop'), 'click', () => {
    stopQuery();
    stopPlayback();
    record('detenido');
    get('status').textContent = 'Consulta y reproducción detenidas.';
  });
  on(get('copy'), 'click', async () => {
    const current = report();
    get('report').textContent = current;
    try {
      await environment.navigator.clipboard.writeText(current);
      get('copy-status').textContent = 'Diagnóstico copiado.';
    } catch {
      get('copy-status').textContent =
        'No se pudo copiar. Podés seleccionar el informe y copiarlo manualmente.';
    }
  });
  const updateEpisode = () => {
    get('season').disabled = get('episode').disabled = get('type').value !== 'tv';
  };
  on(get('type'), 'change', updateEpisode);
  updateEpisode();
  return {
    ready() {
      hlsReady = true;
      connectionOptions();
    },
    unavailable() {
      // MP4 y HLS nativo siguen disponibles aunque falle el script vendorizado.
      hlsReady = true;
      record('biblioteca_hls_no_disponible');
      connectionOptions();
    },
    destroy() {
      stopQuery();
      stopPlayback(false);
      bindings.abort();
    },
  };
}
