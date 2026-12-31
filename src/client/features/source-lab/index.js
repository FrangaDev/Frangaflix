// @ts-check
import { featuredProviders } from '../../../shared/frame-providers.js';
import { browserEnvironment } from '../../core/environment.js';
import {
  aioStreamsProbeFailure,
  inspectNuveFile,
  nuvePlaybackFailure,
  nuveReadUnavailable,
  preferredNuveSubtitle,
  signedAddonFile,
} from '../../core/nuve-format.js';
import { MOVY_ERRORS, movyHttpStatus } from '../../../shared/movy-status.js';
import { movyHlsConfig } from '../../../shared/movy-hls.js';
import {
  aioStreamCounters,
  isPersonalAddon,
  visibleProvider,
  personalAddons,
  personalAddonErrors,
  usesTorBoxTransport,
  personalAddonLookupMessage,
  usesAddonRanges,
} from '../../../shared/personal-addons.js';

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
 * @param {{sources: any, fallback: any, loadNuve?: Function}} dependencies Resolutores independientes.
 * @param {any} host APIs de navegador o de prueba.
 * @returns {{ready: Function, unavailable: Function, destroy: Function, setConnectedAddons: Function}} Ciclo de vida.
 */
export function createSourceLab(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const get = (name) => environment.document.getElementById('lab-' + name);
  const video = get('video');
  const bindings = new environment.AbortController();
  const providers = [
    ...new Set([...dependencies.sources.providerList(), ...Object.keys(personalAddons)]),
  ].filter((id) => visibleProvider(id));
  let connectedAddons = null;
  let queryController,
    unsubscribe,
    playbackController,
    nuvePlayback,
    nuveCaptionTrack,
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
  function updateProvider() {
    const provider = get('provider').value;
    const personal = isPersonalAddon(provider);
    const imdb = get('imdb');
    get('imdb-field').hidden = !personal;
    imdb.disabled = !personal;
    get('mode').disabled = personal;
    if (personal) get('mode').value = 'pages';
    const note = get('addons-status');
    note.hidden = !personal;
    if (personal)
      note.textContent =
        connectedAddons && !connectedAddons.has(provider)
          ? 'Conectá ' +
            personalAddons[provider].name +
            ' en Tu cuenta → Administrar complementos y volvé al laboratorio.'
          : 'Se usa el complemento de tu cuenta desde Frangaflix. El informe omite el enlace personal.';
  }
  get('provider').replaceChildren(
    ...[...new Set([...featuredProviders, ...providers])].map((provider) =>
      option(
        provider,
        personalAddons[provider]?.name || dependencies.sources.providerName(provider),
      ),
    ),
  );
  get('provider').value = providers[0];
  on(get('provider'), 'change', updateProvider);
  updateProvider();
  function setConnectedAddons(ids) {
    connectedAddons = new Set(ids.filter(isPersonalAddon));
    updateProvider();
  }
  function report() {
    // Sólo campos propios y números: nunca serializar fuentes, errores HLS ni eventos externos.
    return JSON.stringify(
      {
        version:
          identity?.provider === 'latinobrid'
            ? 'FGX-113'
            : identity?.provider === 'aiostreams'
              ? 'FGX-112'
              : identity?.provider === 'movy'
                ? 'FGX-176'
                : 'FGX-106',
        consulta: identity,
        prueba: {
          ...attempt,
          ...(nuvePlayback?.rangeStats ? { rangosNuve: nuvePlayback.rangeStats() } : {}),
        },
        eventos: events,
      },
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
    if (preserve && finite(video.currentTime) > 0)
      get('start').value = String(Math.floor(video.currentTime));
    playbackController?.abort();
    playbackController = null;
    if (nuvePlayback?.rangeStats) attempt.rangosNuve = nuvePlayback.rangeStats();
    nuvePlayback?.dispose();
    nuvePlayback = null;
    get('tracks').hidden = true;
    for (const name of ['audio', 'subtitles']) {
      get(name).replaceChildren(option('', 'Detectando pistas…'));
      get(name).disabled = true;
    }
    get('subtitle-status').textContent = '';
    if (nuveCaptionTrack) {
      nuveCaptionTrack.mode = 'hidden';
      for (const cue of Array.from(nuveCaptionTrack.cues || [])) nuveCaptionTrack.removeCue(cue);
      nuveCaptionTrack.mode = 'disabled';
    }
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
    get('transport').replaceChildren(
      ...connections.map((item) => option(item.kind, CONNECTIONS[item.kind])),
    );
    get('transport').disabled = !connections.length;
    get('play').disabled = !connections.length || !hlsReady;
  }
  function addSources(batch, counts = null, via = '') {
    const seen = new Set(found.map((source) => source.url));
    for (const source of batch || []) {
      if (!source.url || seen.has(source.url)) continue;
      seen.add(source.url);
      found.push(source);
      get('source').append(
        option(
          found.length - 1,
          `${found.length}. ${source.server || 'Fuente'} · ${source.quality || 'Auto'} · ${source.type === 'hls' ? 'HLS' : source.type === 'mkv' ? (source.mime === 'video/webm' ? 'WebM' : 'MKV') : usesAddonRanges(source.provider) ? 'Archivo' : 'MP4'}`,
        ),
      );
    }
    get('source').disabled = !found.length;
    if (get('transport').disabled) connectionOptions();
    get('status').textContent =
      `${found.length} fuentes disponibles. Elegí una conexión y probala.`;
    const stats = aioStreamCounters(counts);
    if (stats?.disponibles1080 !== undefined)
      get('status').textContent +=
        ' 1080p · ' +
        stats.disponibles1080 +
        ' / 720p · ' +
        stats.disponibles720 +
        ' / Sin identificar · ' +
        stats.sinResolucion;
    record('fuentes_disponibles', {
      cantidad: found.length,
      ...(stats ? { fuentesAIOStreams: stats } : {}),
      ...(['cache', 'directa', 'browser_run', 'navegador'].includes(via) ? { via } : {}),
    });
  }
  async function query(event) {
    event.preventDefault();
    const id = get('id').value.trim();
    const type = get('type').value;
    const provider = get('provider').value;
    const personal = isPersonalAddon(provider);
    const imdb = personal ? get('imdb').value.trim() : '';
    const season = get('season').value;
    const episode = get('episode').value;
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
      modo: !personal && get('mode').value === 'fallback' ? 'fallback' : 'pages',
    };
    attempt = {};
    get('source').replaceChildren();
    get('source').disabled = true;
    connectionOptions();
    get('metrics').textContent = 'Todavía no hay una prueba de reproducción.';
    get('status').textContent = 'Consultando fuentes…';
    record('consulta_iniciada');
    if (personal && connectedAddons && !connectedAddons.has(provider)) {
      get('status').textContent =
        'Conectá este complemento desde Tu cuenta y volvé al laboratorio.';
      record('complemento_sin_conectar');
      return;
    }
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
      addSources(result.sources, result.aioStreams, provider === 'movy' ? result.movyVia : '');
      unsubscribe = result.subscribeAdditional?.((batch) => {
        if (!current.signal.aborted) addSources(batch);
      });
    } catch (error) {
      if (current.signal.aborted) return;
      const movyCode = Object.hasOwn(MOVY_ERRORS, error?.code || '') ? error.code : '';
      const addonCode =
        personal && Object.hasOwn(personalAddonErrors, error?.code || '') ? error.code : '';
      const aioStreams = usesTorBoxTransport(provider)
        ? aioStreamCounters(error?.aioStreams)
        : null;
      const status = movyHttpStatus(error?.status);
      get('status').textContent =
        MOVY_ERRORS[movyCode] ||
        (addonCode && personalAddonLookupMessage(error)) ||
        (personal && status === 403
          ? 'Conectá este complemento desde Tu cuenta y volvé al laboratorio.'
          : '') ||
        'No se pudieron obtener fuentes. Revisá tu sesión, la conexión o probá otro proveedor.';
      record('consulta_fallida', {
        http: status,
        ...(movyCode
          ? { codigo: movyCode, httpProveedor: movyHttpStatus(error.upstreamStatus) }
          : {}),
        ...(addonCode
          ? {
              codigo: addonCode,
              ...(error.upstreamStatus
                ? { httpProveedor: movyHttpStatus(error.upstreamStatus) }
                : {}),
            }
          : {}),
        ...(movyCode && ['preview', 'production'].includes(error.movyEnvironment)
          ? { entorno: error.movyEnvironment }
          : {}),
        ...(error?.attempts ? { intentos: error.attempts } : {}),
        ...(aioStreams ? { fuentesAIOStreams: aioStreams } : {}),
      });
    }
  }
  async function play() {
    const sourceIndex = Number(get('source').value);
    const source = found[sourceIndex];
    const transport = source?.transports?.find((item) => item.kind === get('transport').value);
    if (!transport || !hlsReady) return;
    const start = finite(get('start').value);
    const nuveFile = signedAddonFile(source, transport, environment);
    const addonName = personalAddons[source.provider]?.name || 'Nuve+';
    const aioStreams = usesTorBoxTransport(source.provider);
    let playbackURL = transport.url;
    let isHls = source.type === 'hls';
    let usesNuvePlayback = false;
    let hasPlayed = false;
    let emptyBuffer;
    let jump;
    stopPlayback(false);
    playbackController = new environment.AbortController();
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
      tipo:
        source.type === 'hls' || source.type === 'mkv' ? source.type : nuveFile ? 'archivo' : 'mp4',
      inicio: start,
    };
    record('prueba_iniciada', attempt);
    metrics();
    const listen = (event, handler) => video.addEventListener(event, handler, { signal });
    for (const event of ['playing', 'waiting', 'stalled', 'pause', 'ended', 'seeking', 'seeked'])
      listen(event, () => {
        const { segundoVideo, bufferSegundos } = snapshot();
        record(event, {
          segundoVideo,
          ...(usesNuvePlayback && event === 'waiting' ? { bufferSegundos } : {}),
        });
        if (usesNuvePlayback) {
          if (event === 'playing') {
            if (emptyBuffer)
              record('nuve_corte_bufer', {
                segundoVideo: emptyBuffer.position,
                ms: Math.round(environment.performance.now() - emptyBuffer.started),
              });
            hasPlayed = true;
            emptyBuffer = null;
          } else if (event === 'pause' || event === 'seeking' || event === 'ended') {
            emptyBuffer = null;
          } else if (
            event === 'waiting' &&
            hasPlayed &&
            !jump &&
            !video.paused &&
            !video.seeking &&
            bufferSegundos <= 0.2
          ) {
            emptyBuffer ??= { position: segundoVideo, started: environment.performance.now() };
          }
        }
        metrics();
      });
    listen('timeupdate', metrics);
    listen('loadedmetadata', () => {
      if (start > 0 && !usesNuvePlayback)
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
      const presented = (now, metadata) => {
        if (signal.aborted) return;
        frames++;
        if (frames === 1) {
          record('primer_cuadro_presentado');
          metrics();
        }
        const time = metadata?.mediaTime;
        if (jump && time >= jump.destino - 0.35 && Math.abs(time - video.currentTime) < 0.6) {
          const ranges = nuvePlayback?.rangeStats?.();
          if (!ranges) return;
          record('nuve_salto_primer_cuadro', {
            destino: jump.destino,
            modo: jump.modo,
            segundoVideo: Math.round(time * 10) / 10,
            ms: Math.max(0, Math.round(now - jump.started)),
            solicitudes: ranges.binario.solicitudes + ranges.bloques.solicitudes - jump.requests,
            bytes: ranges.binario.bytes + ranges.bloques.bytes - jump.bytes,
          });
          jump = null;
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
    if (nuveFile) {
      get('status').textContent = `Identificando el formato de la fuente de ${addonName}…`;
      const format = await inspectNuveFile(
        nuveFile,
        signal,
        environment,
        aioStreams ? 22000 : undefined,
      ).catch(() => null);
      if (!format || signal.aborted) return;
      attempt.tipo = format.format === 'desconocido' ? attempt.tipo : format.format;
      record('formato_nuve', {
        formato: format.format,
        bytes: format.bytes,
        http: format.http,
        httpProveedor: format.upstreamStatus,
        ...(format.rangeMode ? { rangos: format.rangeMode } : {}),
        ...(aioStreams && format.code ? { codigo: format.code } : {}),
        ...(format.failure ? { fallo: format.failure } : {}),
      });
      const probeFailure = aioStreams
        ? aioStreamsProbeFailure(format).replaceAll(
            'AIOStreams',
            personalAddons[source.provider].name,
          )
        : '';
      if (probeFailure) {
        get('status').textContent = probeFailure;
        stopPlayback();
        return;
      }
      if (format.format === 'html') {
        get('status').textContent =
          'El servidor devolvió una página en lugar del archivo de video.';
        stopPlayback();
        return;
      }
      if (format.upstreamStatus >= 400) {
        get('status').textContent =
          `El servidor de ${addonName} respondió HTTP ${format.upstreamStatus}.`;
        stopPlayback();
        return;
      }
      playbackURL = format.signedUrl || playbackURL;
      if (aioStreams && format.format === 'hls') isHls = true;
      usesNuvePlayback =
        (source.type === 'mkv' && !(aioStreams && ['mp4', 'hls'].includes(format.format))) ||
        ['mkv', 'webm'].includes(format.format);
      if (usesNuvePlayback && dependencies.loadNuve) {
        let subtitleReported = false;
        let subtitles = [];
        const audioSelect = get('audio');
        const subtitleSelect = get('subtitles');
        const subtitleStatus = get('subtitle-status');
        get('tracks').hidden = false;
        const selectSubtitle = (track) => {
          if (signal.aborted) return;
          subtitleReported = false;
          if (track) {
            record('subtitulo_nuve_elegido', { pista: track.number, idioma: track.lang });
          } else {
            subtitleStatus.textContent = '';
            record('subtitulo_nuve_desactivado');
          }
          nuvePlayback?.subtitle(track?.number ?? null);
        };
        audioSelect.addEventListener(
          'change',
          () => {
            if (audioSelect.value) nuvePlayback?.audio(Number(audioSelect.value));
          },
          { signal },
        );
        subtitleSelect.addEventListener(
          'change',
          () =>
            selectSubtitle(subtitles.find(({ number }) => String(number) === subtitleSelect.value)),
          { signal },
        );
        const failed = (stage) => {
          if (signal.aborted) return;
          const ranges = stage === 'lectura' ? nuvePlayback?.rangeStats?.() : null;
          const unavailable = ranges?.esperaServicio?.agotado;
          const position = jump?.destino ?? (video.currentTime || start);
          record('reproduccion_nuve_fallida', {
            etapa: stage,
            ...(unavailable
              ? {
                  http: 503,
                  fuente: sourceIndex + 1,
                  segundoVideo: Math.round(position * 10) / 10,
                  rango: ranges.ultimo503,
                }
              : {}),
          });
          get('status').textContent = unavailable
            ? nuveReadUnavailable(addonName, ranges.ultimo503)
            : nuvePlaybackFailure(stage, addonName);
          stopPlayback(!unavailable);
          if (unavailable) get('start').value = String(Math.floor(position));
        };
        try {
          const { mountNuve } = await dependencies.loadNuve();
          if (signal.aborted) return;
          nuvePlayback = mountNuve(video, playbackURL, start, {
            provider: source.provider,
            rangeMode: format.rangeMode,
            language: () => 'en',
            audioTracks(tracks, selected) {
              if (signal.aborted) return;
              audioSelect.replaceChildren(
                ...tracks.map(({ number, label }) => option(number, label || `Pista ${number}`)),
              );
              audioSelect.value = String(selected.number);
              audioSelect.disabled = tracks.length < 2;
              record('pistas_audio_nuve', {
                pistas: tracks.map(({ number, language }) => ({ pista: number, idioma: language })),
                pistaElegida: selected.number,
              });
            },
            diagnostic(event, values) {
              if (event === 'nuve_salto') {
                const ranges = nuvePlayback?.rangeStats?.();
                if (
                  ranges &&
                  jump?.destino === values.destino &&
                  jump.modo === 'esperar_conversion'
                ) {
                  jump.modo = values.modo;
                } else if (ranges) {
                  jump = {
                    ...values,
                    started: environment.performance.now(),
                    requests: ranges.binario.solicitudes + ranges.bloques.solicitudes,
                    bytes: ranges.binario.bytes + ranges.bloques.bytes,
                  };
                }
              }
              if (event === 'nuve_video_compatible')
                get('status').textContent = 'Convirtiendo el video HEVC para este navegador…';
              if (
                [
                  'nuve_codecs_entrada',
                  'nuve_video_compatible',
                  'nuve_formatos_salida',
                  'nuve_audio_preparado',
                  'nuve_audio_bufer_listo',
                  'nuve_audio_respaldo',
                  'nuve_salto',
                  'nuve_salto_cola',
                  'nuve_salto_fotograma',
                  'nuve_salto_primer_fragmento',
                  'nuve_salto_reserva',
                  'nuve_bufer_restante_tras_503',
                ].includes(event)
              ) {
                record(event, values);
              }
            },
            subtitleTracks(tracks) {
              if (signal.aborted) return;
              subtitles = tracks;
              subtitleSelect.replaceChildren(
                option('', tracks.length ? 'Desactivados' : 'Sin pistas integradas'),
                ...tracks.map(({ number, label, supported }) => {
                  const candidate = option(
                    number,
                    (label || `Pista ${number}`) + (supported ? '' : ' (sin soporte)'),
                  );
                  candidate.disabled = !supported;
                  return candidate;
                }),
              );
              subtitleSelect.disabled = !tracks.length;
              record('pistas_subtitulos_nuve', { cantidad: tracks.length });
              const track = preferredNuveSubtitle(tracks);
              if (track) {
                subtitleSelect.value = String(track.number);
                environment.queueMicrotask(() => selectSubtitle(track));
              }
            },
            subtitleStatus(message, failed) {
              subtitleStatus.textContent = message;
              if (failed) record('subtitulo_nuve_fallido');
            },
            replaceCues(cues) {
              if (signal.aborted || (!cues.length && !nuveCaptionTrack)) return;
              nuveCaptionTrack ??= video.addTextTrack('subtitles', addonName);
              nuveCaptionTrack.mode = 'hidden';
              for (const cue of Array.from(nuveCaptionTrack.cues || []))
                nuveCaptionTrack.removeCue(cue);
              for (const { start, end, text } of cues)
                nuveCaptionTrack.addCue(new environment.VTTCue(start, end, text));
              nuveCaptionTrack.mode = cues.length ? 'showing' : 'disabled';
              if (cues.length && !subtitleReported) {
                subtitleReported = true;
                record('primer_subtitulo_nuve_listo');
              }
            },
            preparing() {
              get('status').textContent = `Preparando video y audio de ${addonName}…`;
            },
            ready(autoplay) {
              get('status').textContent = `Video y audio de ${addonName} preparados.`;
              if (autoplay) void requestPlay();
            },
            failed,
          });
        } catch {
          failed('modulo');
        }
        return;
      }
      get('status').textContent = `Probando reproducción nativa de esta fuente de ${addonName}…`;
    }
    if (isHls && environment.Hls?.isSupported()) {
      const instance = new environment.Hls(
        movyHlsConfig(
          source,
          {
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
          },
          transport.kind === 'signed',
        ),
      );
      hls = instance;
      let waitingForManifest = source.provider === 'movy';
      const began = environment.performance.now();
      const manifestTime = () => Math.round(environment.performance.now() - began);
      signal.addEventListener(
        'abort',
        () => {
          if (waitingForManifest)
            record('manifiesto_interrumpido', {
              fuente: sourceIndex + 1,
              esperaMs: manifestTime(),
            });
        },
        { once: true },
      );
      instance.on(environment.Hls.Events.MANIFEST_PARSED, () => {
        if (signal.aborted) return;
        waitingForManifest = false;
        record('manifiesto_recibido', {
          ...(source.provider === 'movy'
            ? { fuente: sourceIndex + 1, esperaMs: manifestTime() }
            : {}),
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
        const details = data?.networkDetails;
        const header = (name) =>
          details?.getResponseHeader?.(name) ?? details?.headers?.get?.(name);
        const stage =
          source.provider === 'movy' && transport.kind === 'signed' && resource === 'lista'
            ? header('X-Movy-Stage')
            : null;
        const manifestFailure = waitingForManifest && resource === 'lista';
        if (data?.fatal) waitingForManifest = false;
        record('error_hls', {
          ...(manifestFailure ? { fuente: sourceIndex + 1, esperaMs: manifestTime() } : {}),
          ...([
            'conexion',
            'redireccion',
            'proveedor',
            'lectura',
            'formato',
            'referencias',
            'tiempo',
          ].includes(stage)
            ? { etapaMovy: stage, httpProveedor: movyHttpStatus(Number(header('X-Movy-Status'))) }
            : {}),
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
          get('status').textContent =
            stage === 'proveedor' && code === 403
              ? 'Movy rechazó el acceso a esta lista (HTTP 403). Probá otra fuente.'
              : 'Falló esta conexión. No se cambia automáticamente a otra.';
          stopPlayback();
        }
      });
      instance.loadSource(playbackURL);
      instance.attachMedia(video);
    } else if (!isHls || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = playbackURL;
      requestPlay();
    } else {
      get('status').textContent = 'Este navegador no tiene disponible un reproductor HLS.';
      record('hls_no_disponible');
      stopPlayback();
    }
  }
  on(get('query'), 'submit', query);
  on(get('play'), 'click', play);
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
    try {
      await environment.navigator.clipboard.writeText(report());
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
    setConnectedAddons,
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
