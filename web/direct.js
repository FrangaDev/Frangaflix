'use strict';
window.DirectPlayer = (() => {
  let nextOffer = '',
    nextEpisode = null;
  let requestedStart = 0,
    settingsCallback = null,
    subtitleChoice = null,
    restoringChoice = false,
    resumeProvider = false;
  let generation = 0,
    hls = null,
    video = null,
    abort = null,
    sources = [],
    subtitles = [],
    captionAbort = null,
    sourceGeneration = 0,
    captionTrack = null,
    captionCues = [],
    subtitleSearchAbort = null,
    activeMedia = null,
    activeEpisode = null,
    catAbort = null,
    activeSubtitle = null,
    pendingSubtitle = null;
  let triedSources = new Set(),
    triedProviders = new Set(),
    resolving = false,
    stallTimer = null,
    loadTimer = null,
    watchdogTimer = null,
    nextTimer = null,
    nextSeconds = 0,
    progressCallback = null,
    automaticStarted = false,
    captionFlow = 0,
    currentProvider = '',
    healthyProviders = new Set(),
    failedProviders = new Set(),
    playingSince = 0,
    recoveryCause = '';
  const el = (id) => document.getElementById(id);
  function getPlaybackState() {
    if (!activeMedia) return null;
    return (
      window.FxResume?.sanitize({
        provider: currentProvider || el('provider-select').value,
        subtitle: subtitleChoice,
        subtitlePreference: FxPreferences.get('subtitle'),
        autoSubtitles: FxPreferences.get('autoSubtitles'),
        showOtherSubtitleLanguages: FxPreferences.get('showOtherSubtitleLanguages'),
        offset: Number(el('subtitle-offset').value),
        rate: (Number(el('subtitle-rate').value) || 100) / 100,
        appearance: window.CaptionSettings.getAppearance?.(),
      }) || null
    );
  }
  function notifySettings() {
    if (activeMedia && settingsCallback) settingsCallback(getPlaybackState());
  }
  function restoreSettings(state) {
    if (!state) return;
    for (const [key, value] of Object.entries({
      subtitle: state.subtitlePreference,
      autoSubtitles: state.autoSubtitles,
      showOtherSubtitleLanguages: state.showOtherSubtitleLanguages,
      provider: state.provider,
    }))
      FxPreferences.set(key, value);
    if (![...el('provider-select').options].some((o) => o.value === state.provider)) {
      const option = document.createElement('option');
      option.value = state.provider;
      option.textContent = window.NativeSources.providerName?.(state.provider) || state.provider;
      el('provider-select').append(option);
    }
    el('provider-select').value = state.provider;
    el('control-provider-select').value = state.provider;
    el('auto-subtitles').checked = state.autoSubtitles;
    el('subtitle-preference').value = state.subtitlePreference;
    el('subtitle-show-other-languages').checked = state.showOtherSubtitleLanguages;
    subtitleLanguageOptions();
    window.CaptionSettings.restore?.(state.appearance);
    el('subtitle-offset').value = state.offset;
    el('subtitle-rate').value = state.rate * 100;
    window.CaptionSettings.rememberOffset(activeMedia, activeEpisode, state.offset);
    window.CaptionSettings.rememberRate?.(activeMedia, activeEpisode, state.rate);
    window.CaptionSettings.describeOffset();
  }
  function status(message, error = false) {
    window.FxServerMenu?.message?.(message, error);
    window.FxControls?.current?.setBusy(
      error ? '' : /^Reproduciendo|^Video listo|^Terminaste/.test(message) ? '' : message,
    );
    el('diagnostics').hidden = !error;
    el('diagnostic-message').textContent = error ? message : '';
    el('player-status').textContent = message;
    el('player-status').classList.toggle('error', error);
  }
  function subStatus(message, error = false) {
    window.FxSettingsMenu?.refresh?.();
    el('subtitle-status').textContent = message;
    el('subtitle-status').classList.toggle('error', error);
  }
  function safeURL(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
    } catch {
      return '';
    }
  }
  function options(select, items) {
    select.replaceChildren();
    for (const [value, label] of items) {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      select.append(o);
    }
  }
  function subtitleContext() {
    const target = window.FxCast?.target?.(video) || video,
      source = sources[Number(el('source-select').value)] || {},
      level = hls?.levels?.[hls.currentLevel] || hls?.levels?.[0];
    return {
      media: activeMedia,
      episode: activeEpisode,
      source,
      duration: target?.duration,
      fps: source.fps || source.frameRate || level?.frameRate,
      preference: FxPreferences.get('subtitle'),
      saved: window.FxSubtitleMemory?.get(activeMedia, activeEpisode),
    };
  }
  function subtitleOptions() {
    const ranked =
      window.FxSubtitleMatch?.rank(subtitles, subtitleContext()) ||
      subtitles.map((sub, index) => ({ sub, index }));
    options(el('subtitle-select'), [
      ['', 'Desactivados'],
      ...ranked
        .filter(
          ({ sub }) =>
            el('subtitle-show-other-languages').checked ||
            sub.source === 'local' ||
            window.FxSubtitleMatch?.isSpanish(sub),
        )
        .map(({ sub, index, label }) => [
          String(index),
          (sub.label || sub.language || sub.lang || 'Subtítulos') + (label ? ' · ' + label : ''),
        ]),
    ]);
    const selected = pendingSubtitle || activeSubtitle;
    el('subtitle-select').value = selected ? String(subtitles.indexOf(selected)) : '';
    window.FxSettingsMenu?.refresh?.();
  }
  function activateSubtitle(sub) {
    activeSubtitle = sub;
    if (sub && activeMedia) {
      subtitleChoice = window.FxResume?.subtitle(sub, activeMedia.imdb) || null;
      notifySettings();
    }
    el('subtitle-select').value = sub ? String(subtitles.indexOf(sub)) : '';
    window.FxCast?.update?.({
      source: sources[Number(el('source-select').value)],
      subtitles,
      selectedSubtitle: el('subtitle-select').value,
      media: activeMedia,
      episode: activeEpisode,
      video,
    });
    el('subtitle-active').textContent = sub
      ? 'Activo: ' + (sub.label || sub.language || sub.lang || 'Subtítulos de la fuente')
      : 'Subtítulos desactivados';
    window.FxSettingsMenu?.refresh?.();
  }
  function addSubtitleCat(result) {
    const url = 'subtitlecat:' + result.path;
    let sub = subtitles.find((item) => item.url === url);
    if (!sub) {
      sub = {
        url,
        source: 'subtitlecat',
        confident: !!result.confident,
        path: result.path,
        lang: result.lang || 'es',
      };
      subtitles.push(sub);
    }
    sub.label =
      'Subtitle Cat · ' +
      (result.lang === 'es-419' ? 'Español latino' : 'Español') +
      ' — ' +
      (result.version || result.label);
    if (result.text) sub.cues = parseSubtitles(result.text);
    subtitleOptions();
    return sub;
  }
  function playbackProfile() {
    const value = FxPreferences.get('playbackProfile');
    return ['stable', 'balanced', 'quality'].includes(value) ? value : 'balanced';
  }
  function profileLabel() {
    return { stable: 'Estable', balanced: 'Equilibrado', quality: 'Máxima calidad' }[
      playbackProfile()
    ];
  }
  function hlsConfig() {
    const mode = playbackProfile(),
      settings =
        mode === 'stable'
          ? {
              maxBufferLength: 150,
              maxMaxBufferLength: 300,
              maxBufferSize: 160 * 1000 * 1000,
              abrBandWidthFactor: 0.65,
              abrBandWidthUpFactor: 0.45,
              abrEwmaDefaultEstimate: 1500000,
              maxStarvationDelay: 1.5,
              capLevelToPlayerSize: true,
            }
          : mode === 'quality'
            ? {
                maxBufferLength: 90,
                maxMaxBufferLength: 180,
                maxBufferSize: 160 * 1000 * 1000,
                abrBandWidthFactor: 0.9,
                abrBandWidthUpFactor: 0.7,
                abrEwmaDefaultEstimate: 5000000,
                maxStarvationDelay: 3,
                capLevelToPlayerSize: false,
              }
            : {
                maxBufferLength: 120,
                maxMaxBufferLength: 240,
                maxBufferSize: 128 * 1000 * 1000,
                abrBandWidthFactor: 0.75,
                abrBandWidthUpFactor: 0.55,
                abrEwmaDefaultEstimate: 2500000,
                maxStarvationDelay: 2,
                capLevelToPlayerSize: true,
              };
    const retry = (maxNumRetry, retryDelayMs, maxRetryDelayMs = 8000) => ({
      maxNumRetry,
      retryDelayMs,
      maxRetryDelayMs,
      backoff: 'exponential',
    });
    return {
      ...settings,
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
          timeoutRetry: retry(4, 500),
          errorRetry: retry(6, 1000),
        },
      },
      playlistLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 12000,
          maxLoadTimeMs: 30000,
          timeoutRetry: retry(3, 750),
          errorRetry: retry(4, 1000),
        },
      },
      manifestLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 12000,
          maxLoadTimeMs: 30000,
          timeoutRetry: retry(3, 750),
          errorRetry: retry(3, 1000),
        },
      },
    };
  }
  function parseSubtitles(text) {
    text = text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!text || /^\s*</.test(text)) throw Error('Formato no válido');
    const cues = [];
    const clock = (s) => {
      const p = s.replace(',', '.').split(':').map(Number);
      return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
    };
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split('\n');
      const index = lines.findIndex((l) => /^\s*(?:\d+:)?\d{2}:\d{2}[,.]\d+\s*-->/.test(l));
      if (index < 0) continue;
      const m = lines[index].match(
        /^\s*((?:\d+:)?\d{2}:\d{2}[,.]\d+)\s*-->\s*((?:\d+:)?\d{2}:\d{2}[,.]\d+)/,
      );
      if (!m) continue;
      const start = clock(m[1]),
        end = clock(m[2]),
        payload = lines
          .slice(index + 1)
          .join('\n')
          .trim();
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && payload)
        cues.push({ start, end, text: payload });
    }
    if (!cues.length) throw Error('No hay subtítulos válidos');
    return cues;
  }
  function clearCaptions() {
    if (captionTrack) {
      captionTrack.mode = 'hidden';
      if (captionTrack.cues)
        for (const cue of Array.from(captionTrack.cues)) captionTrack.removeCue(cue);
      captionTrack.mode = 'disabled';
    }
    captionCues = [];
  }
  function installCues(cues, v) {
    if (v !== video) return;
    clearCaptions();
    captionCues = cues;
    if (!captionTrack) captionTrack = v.addTextTrack('subtitles', 'Subtítulos', 'es');
    const offset = Math.max(-600, Math.min(600, Number(el('subtitle-offset').value) || 0));
    for (const cue of cues) {
      const rate = Math.max(0.85, Math.min(1.15, (Number(el('subtitle-rate').value) || 100) / 100));
      const mapped =
        window.FxTiming?.map(cue, offset, rate) ||
        (!window.FxTiming
          ? { start: Math.max(0, cue.start + offset), end: cue.end + offset, text: cue.text }
          : null);
      if (mapped && mapped.end > mapped.start)
        captionTrack.addCue(new VTTCue(mapped.start, mapped.end, mapped.text));
    }
    captionTrack.mode = 'showing';
    window.FxControls?.current?.layoutCaptions();
  }
  function releaseMedia() {
    window.FxAspectRatio?.detach();
    window.FxControls?.unmount();
    catAbort?.abort();
    catAbort = null;
    for (const id of ['subtitle-search', 'subtitlecat-link']) el(id).disabled = false;
    captionAbort?.abort();
    captionAbort = null;
    clearCaptions();
    captionTrack = null;
    if (hls) {
      hls.destroy();
      hls = null;
    }
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
      video = null;
    }
  }
  function stop() {
    pendingSubtitle = null;
    nextOffer = '';
    nextEpisode = null;
    notifySettings();
    settingsCallback = null;
    subtitleChoice = null;
    restoringChoice = false;
    resumeProvider = false;
    window.FxServerMenu?.clear?.();
    recoveryCause = '';
    currentProvider = '';
    playingSince = 0;
    healthyProviders = new Set();
    failedProviders = new Set();
    captionFlow++;
    window.FxCast?.clear?.();
    clearTimeout(stallTimer);
    clearTimeout(loadTimer);
    clearInterval(watchdogTimer);
    watchdogTimer = null;
    clearInterval(nextTimer);
    nextTimer = null;
    el('next-episode-prompt').hidden = true;
    el('player-toolbar').hidden = true;
    el('player-settings-panel').hidden = true;
    el('player-settings').setAttribute('aria-expanded', 'false');
    el('diagnostics').hidden = true;
    triedSources = new Set();
    triedProviders = new Set();
    resolving = false;
    automaticStarted = false;
    catAbort?.abort();
    catAbort = null;
    el('subtitle-search').disabled = false;
    el('subtitlecat-link').disabled = false;
    subtitleSearchAbort?.abort();
    subtitleSearchAbort = null;
    activeMedia = null;
    activeEpisode = null;
    el('subtitle-match').hidden = true;
    el('subtitle-match-confirm').hidden = true;
    generation++;
    sourceGeneration++;
    abort?.abort();
    abort = null;
    releaseMedia();
    sources = [];
    subtitles = [];
    activateSubtitle(null);
    subtitleOptions();
    el('direct-controls').hidden = true;
    el('subtitle-tools').hidden = true;
    el('stream-info').textContent = '';
    subStatus('');
    el('player-status').classList.remove('error');
  }
  async function loadSubtitleCues(candidate, signal) {
    if (candidate.cues) return candidate.cues;
    if (candidate.source === 'subtitlecat') {
      const result = await SubtitleCatSearch.load(candidate.path, signal);
      signal?.throwIfAborted();
      candidate.cues = parseSubtitles(result.text);
      candidate.lang = result.lang;
      candidate.path = result.path;
      candidate.label =
        'Subtitle Cat · ' +
        (result.lang === 'es-419' ? 'Español latino' : 'Español') +
        ' — ' +
        result.version;
      return candidate.cues;
    }
    const response = await fetch(candidate.url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) {
      let code = 'SUBTITLE_HTTP_' + response.status;
      try {
        const data = await response.json();
        if (/^[A-Z0-9_]{1,40}$/.test(data.code || '')) code = data.code;
      } catch {
        // Conservar el código HTTP cuando el cuerpo no contiene un error JSON.
      }
      throw Object.assign(Error('No se pudo descargar esta versión'), { code });
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > 3000000) throw Error('Subtítulo demasiado grande');
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder(
        /macroman/i.test(candidate.encoding || '') ? 'macintosh' : 'windows-1252',
      ).decode(bytes);
    }
    signal?.throwIfAborted();
    candidate.cues = parseSubtitles(text);
    return candidate.cues;
  }
  async function captions(index, token, v, automatic = false, pool = subtitles) {
    captionAbort?.abort();
    captionAbort = null;
    pendingSubtitle = null;
    if (index === '') {
      clearCaptions();
      activateSubtitle(null);
      subStatus('Subtítulos desactivados.');
      return false;
    }
    const sub = subtitles[Number(index)];
    if (!sub) return false;
    const controller = new AbortController();
    captionAbort = controller;
    pendingSubtitle = sub;
    const valid = () => token === generation && v === video && !controller.signal.aborted;
    subStatus(
      automatic ? 'Comparando versiones de subtítulos con el video…' : 'Cargando subtítulos…',
    );
    try {
      let candidate = sub,
        cues,
        assessment;
      if (automatic && window.FxSubtitleMatch) {
        const result = await FxSubtitleMatch.select(
          pool,
          subtitleContext(),
          (candidate, signal) =>
            loadSubtitleCues(candidate, AbortSignal.any([signal, AbortSignal.timeout(10000)])),
          { signal: controller.signal, limit: 4 },
        );
        if (!valid()) return false;
        if (!result) {
          subStatus(
            'Las versiones comprobadas no coinciden con los tiempos o la edición del video. Buscando otra opción…',
          );
          return false;
        }
        candidate = result.sub;
        cues = result.cues;
        assessment = result;
      } else {
        cues = await loadSubtitleCues(candidate, controller.signal);
        assessment = window.FxSubtitleMatch?.assess(candidate, subtitleContext(), cues);
      }
      if (!valid()) return false;
      installCues(cues, v);
      activateSubtitle(candidate);
      subtitleOptions();
      window.FxSubtitleMemory?.remember(activeMedia, activeEpisode, {
        ...candidate,
        imdb: activeMedia?.imdb || '',
      });
      const note = assessment
        ? assessment.compatible
          ? assessment.label + '. No garantiza sincronización exacta.'
          : 'Posible versión distinta: ' +
            assessment.reasons.join(' · ') +
            '. Podés elegir otra versión.'
        : 'Si están desfasados, ajustá la sincronización.';
      subStatus(
        (automatic ? 'Subtítulo elegido tras comparar versiones. ' : 'Subtítulos cargados. ') +
          note,
      );
      return true;
    } catch (error) {
      if (valid()) {
        activateSubtitle(activeSubtitle);
        const detail = /^[A-Z0-9_]{1,40}$/.test(error?.code || '')
          ? ' Código: ' + error.code + '.'
          : '';
        const message =
          error?.code === 'CAT_NO_SPANISH'
            ? 'Esta versión de Subtitle Cat todavía no tiene una descarga en español. Elegí otra versión.'
            : sub.source === 'subtitlecat'
              ? 'Subtitle Cat no pudo descargar esta versión. Elegí otra versión o reintentá.'
              : 'No pudimos descargar esta versión. Probá otra o un archivo SRT / VTT.';
        subStatus(message + detail, true);
      }
      return false;
    } finally {
      if (captionAbort === controller) {
        pendingSubtitle = null;
        subtitleOptions();
      }
    }
  }

  function streamInfo() {
    if (!video) return;
    let ahead = 0;
    for (let i = 0; i < video.buffered.length; i++) {
      if (
        video.currentTime >= video.buffered.start(i) &&
        video.currentTime <= video.buffered.end(i)
      )
        ahead = video.buffered.end(i) - video.currentTime;
    }
    const dimensions = video.videoWidth
      ? `${video.videoWidth}×${video.videoHeight}`
      : 'Resolución pendiente';
    el('stream-info').textContent =
      `${dimensions} · Buffer: ${Math.floor(ahead)} s · ${profileLabel()} · ${el('quality-select').disabled ? el('quality-select').options[0]?.textContent || 'Calidad de la fuente' : el('quality-select').value === '-1' ? 'Calidad automática' : 'Calidad manual'}`;
  }
  function levelLabel(l) {
    const w = l.width || 0,
      h = l.height || 0;
    const group = w >= 3840 ? '4K' : w >= 1920 ? 'Full HD' : w >= 1280 ? 'HD' : '';
    return w && h
      ? (group ? group + ' · ' : '') + w + '×' + h
      : l.bitrate > 0
        ? Math.round(l.bitrate / 1000) + ' kbps'
        : 'Resolución no informada';
  }
  function mount(index, start, token, onProgress) {
    if (token !== generation) return;
    clearTimeout(stallTimer);
    clearTimeout(loadTimer);
    clearInterval(watchdogTimer);
    watchdogTimer = null;
    const preservedCues = [...captionCues];
    sourceGeneration++;
    const sourceTicket = sourceGeneration;
    playingSince = 0;
    releaseMedia();
    const source = sources[index];
    window.FxServerMenu?.mount?.(currentProvider, source);
    if (source && !source.provider) source.provider = currentProvider;
    if (!source) {
      status('No hay una fuente válida para reproducir.', true);
      return;
    }
    triedSources.add(source.url);
    el('player-toolbar').hidden = false;
    el('player-next').hidden = activeMedia?.type !== 'tv';
    el('player-shell').hidden = false;
    const v = document.createElement('video');
    video = v;
    v.controls = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.setAttribute('aria-label', 'Reproductor de Frangaflix');
    v.setAttribute('controlsList', 'nofullscreen');
    el('player').replaceChildren(v);
    window.FxAspectRatio?.attach(v);
    el('player').hidden = false;
    window.FxCast?.update?.({
      source,
      subtitles,
      selectedSubtitle: el('subtitle-select').value,
      media: activeMedia,
      episode: activeEpisode,
      video: v,
      start,
      onProgress,
      onEnded: episodeEnded,
      onSourceFailure: async (position, code) => {
        if (token !== generation || sourceTicket !== sourceGeneration || video !== v) return false;
        recoveryCause = 'La TV no pudo reproducir esta fuente (' + code + ').';
        return recover(index, Math.max(0, Number(position) || 0), token, onProgress, true);
      },
    });
    try {
      window.FxControls?.mount(v, activeMedia, activeEpisode, start);
    } catch {
      v.controls = true;
    }
    status('Cargando video desde la fuente elegida…');
    el('source-select').value = String(index);
    el('playback-profile').value = playbackProfile();
    options(el('quality-select'), [['-1', 'Automática · menos cortes']]);
    options(el('audio-select'), [['-1', 'Predeterminado']]);
    el('quality-select').disabled = true;
    el('audio-select').disabled = true;
    const current = () => token === generation && sourceTicket === sourceGeneration && video === v;
    notifySettings();
    let failed = false,
      lastPosition = start,
      lastMovementAt = Date.now(),
      lastObservedTime = null,
      connectionRestarted = false;
    const metric = {
      mountedAt: Date.now(),
      firstPlayingAt: 0,
      playStartedAt: 0,
      playMs: 0,
      waitingAt: 0,
      rebufferCount: 0,
      rebufferMs: 0,
      recorded: false,
    };
    const pauseMetric = () => {
      const now = Date.now();
      if (metric.playStartedAt) {
        metric.playMs += now - metric.playStartedAt;
        metric.playStartedAt = 0;
      }
      if (metric.waitingAt) {
        metric.rebufferMs += now - metric.waitingAt;
        metric.waitingAt = 0;
      }
    };
    const recordQoE = (ok) => {
      if (metric.recorded) return;
      pauseMetric();
      metric.recorded = true;
      window.FxSourceHealth?.recordSource(currentProvider, source, {
        ok,
        startupMs: metric.firstPlayingAt
          ? metric.firstPlayingAt - metric.mountedAt
          : Date.now() - metric.mountedAt,
        rebufferCount: metric.rebufferCount,
        rebufferMs: metric.rebufferMs,
        playMs: metric.playMs,
      });
    };
    const fail = (reason) => {
      if (!current() || failed || window.FxCast?.isRemote?.(v)) return;
      failed = true;
      clearInterval(watchdogTimer);
      watchdogTimer = null;
      recordQoE(false);
      const code = v.error?.code;
      recoveryCause =
        typeof reason === 'string'
          ? reason
          : code === 3
            ? 'La fuente falló al decodificar el video.'
            : code === 4
              ? 'El formato de esta fuente no es compatible.'
              : code === 2
                ? 'Falló la descarga de esta fuente.'
                : 'El servidor no respondió a tiempo.';
      status(recoveryCause + ' Probando otra fuente…');
      recover(index, lastPosition, token, onProgress);
    };
    loadTimer = setTimeout(() => {
      if (current() && v.readyState < 2) fail('La fuente no pudo cargar el video a tiempo.');
    }, 35000);
    // Observe playback itself, including freezes without a waiting/error event.
    watchdogTimer = setInterval(() => {
      if (!current() || failed || window.FxCast?.isRemote?.(v)) return;
      const now = Date.now(),
        time = v.currentTime;
      if (v.paused || v.seeking || v.ended || document.hidden) {
        lastMovementAt = now;
        lastObservedTime = null;
        connectionRestarted = false;
        return;
      }
      if (
        Number.isFinite(time) &&
        (lastObservedTime === null || Math.abs(time - lastObservedTime) > 0.25)
      ) {
        lastObservedTime = time;
        lastMovementAt = now;
        connectionRestarted = false;
        if (time > 0) lastPosition = time;
        return;
      }
      if (!metric.firstPlayingAt) return;
      const stalledFor = now - lastMovementAt;
      if (stalledFor >= 25000) {
        fail('La reproducción quedó detenida sin avanzar.');
        return;
      }
      if (stalledFor >= 10000 && !connectionRestarted && hls) {
        connectionRestarted = true;
        status('El video no avanza. Reanudando la conexión…');
        hls.startLoad(Number.isFinite(time) ? time : -1);
      }
    }, 2500);
    v.addEventListener('play', () => {
      if (current() && !el('next-episode-prompt').hidden) cancelNext();
    });
    v.addEventListener(
      'loadedmetadata',
      () => {
        if (!current()) return;
        if (start > 0 && Number.isFinite(v.duration))
          v.currentTime = Math.min(start, Math.max(0, v.duration - 1));
        (window.FxCast?.isRemote?.(v) ? Promise.resolve() : v.play()).catch(() => {
          if (current()) status('Video listo. Tocá ▶ en el reproductor para empezar.');
        });
      },
      { once: true },
    );
    v.addEventListener('playing', () => {
      if (window.FxCast?.isRemote?.(v)) {
        v.pause();
        return;
      }
      if (!current() || failed) return;
      window.FxServerMenu?.connected?.(currentProvider, source);
      const now = Date.now();
      playingSince = now;
      if (!metric.firstPlayingAt) metric.firstPlayingAt = now;
      if (metric.waitingAt) {
        metric.rebufferMs += now - metric.waitingAt;
        metric.waitingAt = 0;
      }
      metric.playStartedAt = now;
      clearTimeout(loadTimer);
      clearTimeout(stallTimer);
      if (current())
        status(
          el('quality-select').value === '-1'
            ? 'Reproduciendo. La calidad se adapta para evitar cortes.'
            : 'Reproduciendo con la calidad elegida.',
        );
    });
    v.addEventListener('waiting', () => {
      if (!current() || failed || window.FxCast?.isRemote?.(v)) return;
      if (metric.playStartedAt) {
        metric.playMs += Date.now() - metric.playStartedAt;
        metric.playStartedAt = 0;
      }
      if (metric.firstPlayingAt && !metric.waitingAt) {
        metric.waitingAt = Date.now();
        metric.rebufferCount++;
      }
      playingSince = 0;
      if (!current()) return;
      status(
        el('quality-select').value === '-1'
          ? 'Cargando buffer… Ajustando la calidad para continuar.'
          : 'Cargando buffer… Se mantiene la calidad elegida.',
      );
      if (hls) {
        const level = Number(hls.currentLevel);
        if (el('quality-select').value === '-1' && Number.isFinite(level) && level > 0)
          hls.nextAutoLevel = level - 1;
        const stalledAt = v.currentTime;
        clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          if (!current() || v.paused || Math.abs(v.currentTime - stalledAt) > 0.25) return;
          status('Reanudando la conexión sin cambiar de fuente…');
          hls.startLoad(Number.isFinite(v.currentTime) ? v.currentTime : -1);
          stallTimer = setTimeout(() => {
            if (current() && !v.paused && v.readyState < 3) fail();
          }, 15000);
        }, 10000);
        return;
      }
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (current() && !v.paused) fail();
      }, 30000);
    });
    v.addEventListener('error', fail);
    v.addEventListener('timeupdate', () => {
      if (window.FxCast?.isRemote?.(v)) return;
      if (current() && !failed && Number.isFinite(v.currentTime)) {
        if (!v.seeking) lastPosition = v.currentTime;
        if (v.readyState >= 2) clearTimeout(loadTimer);
        if (!v.seeking && v.readyState >= 3) clearTimeout(stallTimer);
        if (
          playingSince &&
          Date.now() - playingSince >= 45000 &&
          !healthyProviders.has(currentProvider)
        ) {
          healthyProviders.add(currentProvider);
          window.FxSourceHealth?.record(currentProvider, true);
          recordQoE(true);
        }
        onProgress(v.currentTime, v.duration);
        streamInfo();
      }
    });
    v.addEventListener('progress', () => {
      if (current()) streamInfo();
    });
    el('subtitle-select').onchange = () => {
      restoringChoice = false;
      if (el('subtitle-select').value === '') {
        subtitleChoice = { enabled: false };
        notifySettings();
      }
      automaticStarted = true;
      captionFlow++;
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      window.FxCast?.update?.({
        source,
        subtitles,
        selectedSubtitle: el('subtitle-select').value,
        media: activeMedia,
        episode: activeEpisode,
        video: v,
      });
      return captions(el('subtitle-select').value, token, v);
    };
    if (!preservedCues.length && subtitleChoice?.enabled && !activeSubtitle) {
      restoringChoice = true;
      automaticStarted = false;
    }
    if (preservedCues.length) installCues(preservedCues, v);
    else if (!automaticStarted) {
      const begin = () => {
        if (current() && !automaticStarted) {
          automaticStarted = true;
          resumeCaptions(token, v);
        }
      };
      if (v.readyState >= 1) begin();
      else v.addEventListener('loadedmetadata', begin, { once: true });
    } else captions(el('subtitle-select').value, token, v);
    v.addEventListener('ended', () => {
      if (current()) {
        recordQoE(true);
        episodeEnded();
      }
    });
    const isHLS = window.NativeSources.kind(source) === 'hls';
    if (isHLS && window.Hls?.isSupported()) {
      const instance = new Hls(hlsConfig());
      hls = instance;
      let mediaRecoveries = 0,
        networkRecoveries = 0;
      instance.on(Hls.Events.ERROR, (_, data) => {
        if (!current() || failed) return;
        const http = Number(data.response?.code || data.networkDetails?.status || 0);
        const unavailable = [401, 403, 404, 410].includes(http);
        const invalid = [
          'manifestParsingError',
          'manifestIncompatibleCodecsError',
          'levelParsingError',
        ].includes(data.details);
        if (unavailable || invalid) {
          fail(
            unavailable
              ? 'La fuente rechazó el enlace o ya no está disponible (HTTP ' + http + ').'
              : 'La fuente entregó una lista de video inválida o incompatible.',
          );
          return;
        }
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries++ < 2) {
          status('Recuperando reproducción…');
          instance.recoverMediaError();
          return;
        }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveries++ < 2) {
          status('Reintentando conexión con el servidor…');
          setTimeout(() => {
            if (current() && !failed)
              instance.startLoad(Number.isFinite(v.currentTime) ? v.currentTime : -1);
          }, networkRecoveries * 750);
          return;
        }
        fail(
          data.type === Hls.ErrorTypes.MEDIA_ERROR
            ? 'La fuente falló al decodificar el video.'
            : 'No se pudo recuperar la conexión con esta fuente.',
        );
      });
      const applyQuality = (level) => {
        if (!Number.isInteger(level) || level < -1 || level >= instance.levels.length) return false;
        const automatic = level === -1;
        // Manual selection must not inherit automatic resolution caps.
        instance.capLevelToPlayerSize = automatic && playbackProfile() !== 'quality';
        const candidates = instance.levels
          .map((l, i) => ({ l, i }))
          .filter(({ l }) => l.height > 0 && l.height <= 1080 && (!l.width || l.width <= 1920));
        const cap =
          candidates.sort(
            (a, b) => b.l.height - a.l.height || (b.l.bitrate || 0) - (a.l.bitrate || 0),
          )[0]?.i ?? -1;
        instance.autoLevelCapping = automatic && playbackProfile() === 'stable' ? cap : -1;
        instance.nextLevel = level;
        el('quality-select').value = String(level);
        window.FxSettingsMenu?.refresh();
        return true;
      };
      instance.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!current()) return;
        const levels = instance.levels;
        const fixed = levels.length === 1;
        options(
          el('quality-select'),
          levels.length
            ? [
                [
                  '-1',
                  fixed ? 'Calidad única · ' + levelLabel(levels[0]) : 'Automática · menos cortes',
                ],
                ...(!fixed
                  ? levels.map((l, i) => [
                      String(i),
                      levelLabel(l) +
                        (levels.filter(
                          (other) => other.width === l.width && other.height === l.height,
                        ).length > 1 && l.bitrate
                          ? ' · ' + Math.round(l.bitrate / 1000) + ' kbps'
                          : ''),
                    ])
                  : []),
              ]
            : [['-1', 'Calidad no disponible']],
        );
        el('quality-select').disabled = levels.length < 2;
        const wanted = FxPreferences.get('quality');
        const level = levels.findIndex(
          (l) =>
            wanted === String(l.width || 0) + 'x' + String(l.height || 0) ||
            wanted === String(l.height || l.width),
        );
        applyQuality(!fixed && wanted !== 'auto' && level >= 0 ? level : -1);
        status('Video encontrado. Preparando reproducción…');
        (window.FxCast?.isRemote?.(v) ? Promise.resolve() : v.play()).catch(() => {
          if (current()) status('Video listo. Tocá ▶ en el reproductor para empezar.');
        });
      });
      if (Hls.Events.LEVEL_LOADED)
        instance.on(Hls.Events.LEVEL_LOADED, (_, data) => {
          if (!current()) return;
          const fragments = data?.details?.fragments || [],
            fmp4 =
              !!data?.details?.fragmentHint?.initSegment ||
              fragments.some((fragment) => fragment.initSegment),
            ts =
              !fmp4 &&
              fragments.some((fragment) =>
                /\.ts(?:[?#]|$)/i.test(fragment.url || fragment.relurl || ''),
              );
          const format = fmp4 ? 'fmp4' : ts ? 'ts' : '';
          if (!format || source.hlsSegmentFormat === format) return;
          source.hlsSegmentFormat = format;
          window.FxCast?.update?.({
            source,
            subtitles,
            selectedSubtitle: el('subtitle-select').value,
            media: activeMedia,
            episode: activeEpisode,
            video: v,
          });
        });
      instance.on(Hls.Events.LEVEL_SWITCHED, () => {
        if (current()) streamInfo();
      });
      instance.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        if (!current() || window.FxCast?.isRemote?.(v)) return;
        options(
          el('audio-select'),
          instance.audioTracks.length
            ? instance.audioTracks.map((t, i) => [
                String(i),
                t.name || t.lang || 'Audio ' + (i + 1),
              ])
            : [['-1', 'Predeterminado']],
        );
        el('audio-select').disabled = instance.audioTracks.length < 2;
        const wanted = FxPreferences.get('audio');
        const match = instance.audioTracks.findIndex((t) => (t.lang || t.name) === wanted);
        if (wanted && match >= 0) instance.audioTrack = match;
        el('audio-select').value = String(instance.audioTrack);
      });
      el('quality-select').onchange = () => {
        if (window.FxCast?.isRemote?.(v)) return;
        if (current() && hls === instance) {
          const raw = el('quality-select').value;
          if (!/^-?\d+$/.test(raw)) return;
          const level = Number(raw);
          if (!applyQuality(level)) return;
          const selected = instance.levels[level];
          FxPreferences.set(
            'quality',
            level < 0 ? 'auto' : String(selected.width || 0) + 'x' + String(selected.height || 0),
          );
          streamInfo();
        }
      };
      el('audio-select').onchange = () => {
        if (window.FxCast?.isRemote?.(v)) {
          window.FxCast.setAudio(el('audio-select').value);
          return;
        }
        if (current() && hls === instance) {
          const index = Number(el('audio-select').value);
          instance.audioTrack = index;
          FxPreferences.set(
            'audio',
            instance.audioTracks[index]?.lang || instance.audioTracks[index]?.name || '',
          );
        }
      };
      instance.loadSource(source.url);
      instance.attachMedia(v);
    } else if (!isHLS || v.canPlayType('application/vnd.apple.mpegurl')) {
      options(el('quality-select'), [
        ['-1', isHLS ? 'Calidad administrada por el navegador' : 'Calidad fija de esta fuente'],
      ]);
      el('quality-select').disabled = true;
      window.FxSettingsMenu?.refresh();
      v.src = source.url;
      v.load();
    } else fail('Este navegador no admite el formato de esta fuente HLS.');
    el('playback-profile').onchange = () => {
      if (window.FxCast?.isRemote?.(v)) return;
      const value = el('playback-profile').value;
      if (!['stable', 'balanced', 'quality'].includes(value)) return;
      FxPreferences.set('playbackProfile', value);
      FxPreferences.set('quality', 'auto');
      const remoteVideo = window.FxCast?.target?.(v) || v;
      const time =
        Number.isFinite(remoteVideo.currentTime) && remoteVideo.currentTime > 0
          ? remoteVideo.currentTime
          : start;
      mount(index, time, token, onProgress);
    };
    el('source-select').onchange = () => {
      const remoteVideo = window.FxCast?.target?.(v) || v;
      const time =
        Number.isFinite(remoteVideo.currentTime) && remoteVideo.currentTime > 0
          ? remoteVideo.currentTime
          : start;
      mount(Number(el('source-select').value), time, token, onProgress);
    };
  }
  async function play(media, episode, start, onProgress, settings = {}) {
    const sameSubtitleContext =
      activeMedia?.id === media.id &&
      activeMedia?.type === media.type &&
      (media.type !== 'tv' ||
        (activeEpisode?.season === episode.season && activeEpisode?.episode === episode.episode));
    stop();
    if (!sameSubtitleContext) {
      el('subtitle-imdb').value = '';
      el('subtitlecat-url').value = '';
      el('subtitle-offset').value = window.CaptionSettings.getOffset(media, episode);
      el('subtitle-rate').value = (window.CaptionSettings.getRate?.(media, episode) || 1) * 100;
      window.CaptionSettings.describeOffset();
    }
    activeMedia = media;
    activeEpisode = episode;
    settingsCallback = settings.onSettings || null;
    const saved = window.FxResume?.sanitize(settings.resume);
    subtitleChoice = saved?.subtitle || null;
    restoringChoice = !!saved?.subtitle;
    resumeProvider = !!saved?.provider;
    restoreSettings(saved);
    requestedStart = Math.max(0, Number(start) || 0);
    progressCallback = onProgress;
    el('player-shell').hidden = false;
    el('player').hidden = false;
    window.FxServerMenu?.begin?.(media, episode);
    const token = generation;
    const controller = new AbortController();
    abort = controller;
    status('Consultando fuentes de video…');
    try {
      let data;
      try {
        data = await window.NativeSources.resolve(
          media,
          episode,
          el('provider-select').value,
          controller.signal,
          (message) => {
            if (token === generation) status(message);
          },
        );
      } catch (error) {
        if (!resumeProvider || controller.signal.aborted) throw error;
        const previous = el('provider-select').value;
        el('provider-select').value = '';
        el('control-provider-select').value = '';
        FxPreferences.set('provider', '');
        status('El proveedor guardado no respondió. Buscando una alternativa en el mismo minuto…');
        data = await window.NativeSources.resolve(
          media,
          episode,
          '',
          controller.signal,
          (message) => {
            if (token === generation) status(message);
          },
          new Set([previous]),
        );
      }
      if (token !== generation) return;
      for (const provider of data.attemptedProviders || [data.provider])
        triedProviders.add(provider);
      currentProvider = data.provider;
      const usable = (data.sources || [])
        .map((s) => ({ ...s, url: safeURL(s.url) }))
        .filter((s) => s.url)
        .sort((a, b) => Number(!!a.skipProxy) - Number(!!b.skipProxy));
      sources = window.FxSourceHealth?.orderSources(currentProvider, usable) || usable;
      if (!sources.length) throw Error('Sin fuentes compatibles');
      const seen = new Set();
      subtitles = (data.subtitles || [])
        .map((s) => ({ ...s, url: safeURL(s.url) }))
        .filter((s) => {
          if (!s.url || seen.has(s.url)) return false;
          seen.add(s.url);
          return true;
        })
        .sort((a, b) => {
          const rank = (s) =>
            /^(es|spa|spanish|español)/i.test(s.lang || s.language || s.label)
              ? 0
              : /^(en|eng|english)/i.test(s.lang || s.language || s.label)
                ? 1
                : 2;
          return rank(a) - rank(b);
        });
      options(
        el('source-select'),
        sources.map((s, i) => [
          String(i),
          (s.server || 'Fuente ' + (i + 1)) + (s.quality ? ' · ' + s.quality : ''),
        ]),
      );
      subtitleOptions();
      el('direct-controls').hidden = false;
      el('subtitle-tools').hidden = false;
      mount(0, start, token, onProgress);
    } catch {
      if (token !== generation || controller.signal.aborted) return;
      status(
        'No encontramos una fuente que entregue video. Probá Automático, otro título o el reproductor original. La red también puede bloquear los servidores.',
        true,
      );
    }
  }
  async function searchOpenSubtitles(manual = '', automatic = false) {
    if (!activeMedia || !video) {
      subStatus('Primero iniciá una película o episodio.', true);
      return;
    }
    subtitleSearchAbort?.abort();
    const controller = new AbortController();
    subtitleSearchAbort = controller;
    const token = generation,
      m = activeMedia,
      episode = activeEpisode,
      searchVideo = video,
      flow = captionFlow;
    el('subtitle-match').hidden = true;
    el('subtitle-match-confirm').hidden = true;
    subStatus('Buscando versiones en OpenSubtitles…');
    try {
      const result = await window.OpenSubtitleSearch.search(m, episode, controller.signal, manual);
      if (
        token !== generation ||
        searchVideo !== video ||
        controller.signal.aborted ||
        (automatic && flow !== captionFlow)
      )
        return false;
      if (result.candidates.length) {
        options(
          el('subtitle-match'),
          result.candidates.map((c) => [c.id, c.title + (c.year ? ' (' + c.year + ')' : '')]),
        );
        el('subtitle-match').hidden = false;
        el('subtitle-match-confirm').hidden = false;
        subStatus('Confirmá el título para buscar los subtítulos correctos.');
        return;
      }
      if (!result.title) {
        subStatus('No encontramos el título exacto. Podés indicar su enlace de IMDb.', true);
        return automatic
          ? false
          : { error: 'No encontramos el título exacto. Podés indicar su enlace de IMDb.' };
      }
      if (!result.subtitles.length) {
        subStatus('OpenSubtitles no devolvió versiones para este título o episodio.', true);
        return automatic
          ? false
          : { error: 'OpenSubtitles no devolvió versiones para este título o episodio.' };
      }
      const seen = new Set();
      subtitles = [
        ...subtitles,
        ...result.subtitles.map((sub) => ({
          ...sub,
          source: sub.source || 'opensubtitles-v3-stremio',
        })),
      ].filter((s) => {
        if (seen.has(s.url)) return false;
        seen.add(s.url);
        return true;
      });
      subtitleOptions();
      if (automatic) {
        const index = preferredSubtitle();
        if (index >= 0) {
          el('subtitle-select').value = String(index);
          return await captions(
            String(index),
            token,
            video,
            true,
            subtitles.filter((sub) => sub.source === 'opensubtitles-v3-stremio'),
          );
        }
        return false;
      }
      const spanish = result.subtitles.filter((sub) =>
        /^(es|spa|spl)(?:$|-)/.test(sub.lang || ''),
      ).length;
      subStatus(
        'OpenSubtitles: ' +
          spanish +
          ' versiones en español de ' +
          result.subtitles.length +
          ' disponibles. Elegí una en Subtítulos.',
      );
      return { count: result.subtitles.length, spanish };
    } catch (error) {
      if (token === generation && !controller.signal.aborted) {
        const message = /^[A-Z0-9_]{1,40}$/.test(error?.code || '')
          ? 'No pudimos consultar OpenSubtitles. Código: ' + error.code + '.'
          : 'No pudimos consultar OpenSubtitles. Reintentá o cargá un archivo SRT / VTT.';
        subStatus(message, true);
        return automatic ? false : { error: message };
      }
    }
  }

  el('subtitle-match-confirm').onclick = () => {
    automaticStarted = true;
    captionFlow++;
    return searchOpenSubtitles(el('subtitle-match').value);
  };
  async function fromSubtitleCat(mode) {
    if (!activeMedia || !video) {
      subStatus('Primero iniciá una película o episodio.', true);
      return;
    }
    catAbort?.abort();
    const controller = new AbortController();
    catAbort = controller;
    const token = generation,
      v = video,
      valid = () => token === generation && v === video && !controller.signal.aborted;
    try {
      if (mode === 'search' || mode === 'list') {
        const list = await SubtitleCatSearch.search(activeMedia, activeEpisode, controller.signal);
        if (!valid()) return;
        for (const item of list)
          addSubtitleCat({
            path: item.path,
            label: item.title,
            lang: 'es',
            confident: item.confident,
          });
        if (mode === 'list') return list.length;
        const choices = list.filter((item) => item.confident);
        if (!choices.length) return false;
        const index = subtitles.findIndex((sub) => sub.url === 'subtitlecat:' + choices[0].path);
        return await captions(
          String(index),
          token,
          v,
          true,
          subtitles.filter((sub) => sub.source === 'subtitlecat'),
        );
      }
      const data = await SubtitleCatSearch.load(el('subtitlecat-url').value, controller.signal);
      if (!valid()) return;
      const sub = addSubtitleCat(data);
      await captions(String(subtitles.indexOf(sub)), token, v);
      return captionCues.length > 0;
    } catch (error) {
      if (valid()) subStatus(error.message || 'No pudimos consultar Subtitle Cat.', true);
      return false;
    }
  }
  el('subtitlecat-link').onclick = () => {
    automaticStarted = true;
    captionFlow++;
    subtitleSearchAbort?.abort();
    captionAbort?.abort();
    return fromSubtitleCat('link');
  };
  el('subtitle-search').onclick = async () => {
    if (!video) {
      subStatus('Primero iniciá una película o episodio.', true);
      return;
    }
    automaticStarted = true;
    captionFlow++;
    catAbort?.abort();
    subtitleSearchAbort?.abort();
    captionAbort?.abort();
    const token = generation,
      source = el('subtitle-search-source').value;
    el('subtitle-match').hidden = true;
    el('subtitle-match-confirm').hidden = true;
    el('subtitle-search').disabled = true;
    subStatus('Buscando subtítulos…');
    try {
      let openResult;
      if (source !== 'opensubtitles') await fromSubtitleCat('list');
      if (token !== generation) return;
      if (source !== 'subtitlecat')
        openResult = await searchOpenSubtitles(el('subtitle-imdb').value);
      if (token !== generation) return;
      if (pendingSubtitle || !el('subtitle-match').hidden) return;
      if (openResult?.error) {
        subStatus(openResult.error, true);
        return;
      }
      if (openResult?.count) {
        subStatus(
          'OpenSubtitles: ' +
            openResult.spanish +
            ' versiones en español. Elegí una versión en Subtítulos para aplicarla.',
        );
        return;
      }
      subStatus(
        subtitles.length
          ? 'Elegí una versión en Subtítulos para aplicarla. Buscar no cambia los subtítulos activos.'
          : 'No encontramos versiones. Probá otra fuente, un enlace o un archivo.',
        !subtitles.length,
      );
    } finally {
      if (token === generation) el('subtitle-search').disabled = false;
    }
  };
  el('subtitle-rate').oninput = () => {
    const rate = Math.max(0.85, Math.min(1.15, (Number(el('subtitle-rate').value) || 100) / 100));
    window.CaptionSettings.rememberRate?.(activeMedia, activeEpisode, rate);
    if (video && captionCues.length) installCues([...captionCues], video);
  };
  el('subtitle-offset').oninput = () => {
    const seconds = Math.max(-600, Math.min(600, Number(el('subtitle-offset').value) || 0));
    window.CaptionSettings.rememberOffset(activeMedia, activeEpisode, seconds);
    if (video && captionCues.length) installCues([...captionCues], video);
  };
  el('subtitle-file').onchange = async () => {
    const file = el('subtitle-file').files[0],
      v = video,
      token = generation;
    if (!file || !v) return;
    automaticStarted = true;
    const flow = ++captionFlow;
    subtitleSearchAbort?.abort();
    catAbort?.abort();
    captionAbort?.abort();
    if (file.size > 3000000) {
      subStatus('El archivo de subtítulos debe pesar menos de 3 MB.', true);
      return;
    }
    try {
      const cues = parseSubtitles(await file.text());
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      if (v !== video || token !== generation || flow !== captionFlow) return;
      const sub = {
        source: 'local',
        url: 'local:' + file.name,
        label: 'Archivo · ' + file.name,
        cues,
      };
      subtitles.push(sub);
      subtitleOptions();
      installCues(cues, v);
      activateSubtitle(sub);
      window.FxSubtitleMemory?.remember(activeMedia, activeEpisode, {
        source: 'local',
        label: file.name,
      });
      subStatus('Subtítulos locales cargados: ' + file.name);
    } catch {
      if (v === video) subStatus('El archivo no contiene subtítulos SRT / VTT válidos.', true);
    } finally {
      el('subtitle-file').value = '';
    }
  };

  function restoreProvider() {
    const value = FxPreferences.get('provider');
    if ([...el('provider-select').options].some((o) => o.value === value))
      el('provider-select').value = value;
  }
  function preferredSubtitle() {
    if (window.FxSubtitleMatch)
      return (
        FxSubtitleMatch.rank(subtitles, subtitleContext()).find((item) => item.eligible)?.index ??
        -1
      );
    const pref = FxPreferences.get('subtitle');
    if (pref === 'off') return -1;
    return subtitles.findIndex((sub) =>
      pref === 'en'
        ? /\b(en|eng|english)\b/i.test(sub.lang || sub.language || '')
        : /\b(es|spa|spl|spanish|español)\b/i.test(sub.lang || sub.language || ''),
    );
  }

  async function resumeCaptions(token, v) {
    const choice = subtitleChoice;
    if (!restoringChoice || !choice) return autoCaptions(token, v);
    restoringChoice = false;
    if (!choice.enabled) {
      clearCaptions();
      activateSubtitle(null);
      subStatus('Subtítulos desactivados, como los dejaste.');
      return;
    }
    if (choice.source === 'local') {
      subStatus(
        'Volvé a cargar tu archivo local de subtítulos. Se restauraron la apariencia y el desfase.',
      );
      return;
    }
    const flow = ++captionFlow,
      controller = new AbortController();
    subtitleSearchAbort = controller;
    const valid = () =>
        token === generation && v === video && flow === captionFlow && !controller.signal.aborted,
      signal = AbortSignal.any([controller.signal, abort.signal]);
    subStatus('Restaurando tus subtítulos…');
    try {
      let candidates = subtitles;
      if (choice.source === 'subtitlecat' && choice.path) {
        const data = await SubtitleCatSearch.load(choice.path, signal);
        if (!valid()) return;
        candidates = [addSubtitleCat(data)];
      } else if (choice.source === 'opensubtitles-v3-stremio') {
        const result = await OpenSubtitleSearch.search(
          activeMedia,
          activeEpisode,
          signal,
          choice.imdb,
        );
        if (!valid()) return;
        for (const sub of result.subtitles || [])
          if (!subtitles.some((s) => s.url === sub.url)) subtitles.push(sub);
        candidates = subtitles.filter((s) => s.source === choice.source);
      }
      if (!valid()) return;
      const descriptor = (sub) => window.FxResume.subtitle(sub, activeMedia.imdb),
        chosen = candidates.find((sub) => {
          const d = descriptor(sub);
          return (
            d.source === choice.source &&
            (choice.fileId
              ? d.fileId === choice.fileId
              : choice.path
                ? d.path === choice.path
                : d.label === choice.label && d.lang === choice.lang)
          );
        });
      if (chosen) {
        subtitleOptions();
        if (await captions(String(subtitles.indexOf(chosen)), token, v, false)) {
          subStatus('Restaurados tus subtítulos, apariencia y sincronización.');
          return;
        }
      }
    } catch {
      if (!valid()) return;
    }
    if (valid())
      subStatus(
        'La versión de subtítulos guardada no está disponible. Elegí otra versión; se conservaron la apariencia y el desfase.',
        true,
      );
  }
  async function autoCaptions(token, v) {
    const flow = ++captionFlow;
    const valid = () =>
      flow === captionFlow &&
      token === generation &&
      v === video &&
      FxPreferences.get('autoSubtitles') &&
      FxPreferences.get('subtitle') !== 'off';
    if (!FxPreferences.get('autoSubtitles') || FxPreferences.get('subtitle') === 'off') return;
    subStatus('Buscando subtítulos automáticamente…');
    const saved = window.FxSubtitleMemory?.get(activeMedia, activeEpisode);
    if (saved?.source === 'subtitlecat' && saved.path) {
      try {
        const data = await SubtitleCatSearch.load(saved.path, abort.signal);
        if (!valid()) return;
        const sub = addSubtitleCat(data);
        const restored = await captions(String(subtitles.indexOf(sub)), token, v, true, [sub]);
        if (restored) {
          subStatus(
            'Restaurada tu versión de Subtitle Cat · coincidencia aproximada: ' + data.version,
          );
          return;
        }
      } catch {
        if (!valid()) return;
      }
    }
    if (saved?.source === 'opensubtitles-v3-stremio') {
      const restored = await searchOpenSubtitles(saved.imdb || '', true);
      if (!valid() || restored || captionCues.length) return;
    }
    const index = preferredSubtitle();
    if (index >= 0) {
      el('subtitle-select').value = String(index);
      await captions(String(index), token, v, true);
    }
    if (!valid() || captionCues.length) return;
    const loaded = await searchOpenSubtitles('', true);
    if (!valid() || loaded || captionCues.length) return;
    if (FxPreferences.get('subtitle') !== 'en') await fromSubtitleCat('search');
    if (valid() && !captionCues.length)
      subStatus(
        'No se pudo cargar una versión automática. Elegí una versión, pegá un enlace o cargá tu SRT / VTT.',
        true,
      );
  }
  async function recover(index, start, token, onProgress, castFailure = false) {
    if (token !== generation || resolving) return;
    clearTimeout(loadTimer);
    clearTimeout(stallTimer);
    const recoveringSource = sourceGeneration;
    const time = castFailure ? start : video?.currentTime > 0 ? video.currentTime : start;
    const next =
      sources
        .map((source, index) => ({ source, index }))
        .filter((item) => !triedSources.has(item.source.url))
        .sort((a, b) =>
          castFailure
            ? (window.FxCast?.compatibilityRank?.(a.source) || 0) -
              (window.FxCast?.compatibilityRank?.(b.source) || 0)
            : 0,
        )[0]?.index ?? -1;
    if (next >= 0) {
      status('Cambiando a otra fuente · retomando el mismo minuto…');
      mount(next, time, token, onProgress);
      return true;
    }
    if (!failedProviders.has(currentProvider)) {
      failedProviders.add(currentProvider);
      window.FxServerMenu?.providerState?.(currentProvider, 'failed');
      window.FxSourceHealth?.record(currentProvider, false);
    }
    if (el('provider-select').value && !resumeProvider) {
      status(
        (recoveryCause ? recoveryCause + ' ' : '') +
          'Las fuentes de este proveedor fallaron. Tocá Cambiar fuente para probar Automático.',
        true,
      );
      return false;
    }
    if (resumeProvider) {
      el('provider-select').value = '';
      el('control-provider-select').value = '';
      FxPreferences.set('provider', '');
    }
    resolving = true;
    video?.pause();
    status('Buscando otro proveedor · se conserva el minuto…');
    try {
      const data = await NativeSources.resolve(
        activeMedia,
        activeEpisode,
        '',
        abort.signal,
        (message) => {
          if (token === generation) status(message);
        },
        triedProviders,
      );
      if (token !== generation) return false;
      if (castFailure && (sourceGeneration !== recoveringSource || !window.FxCast?.isRemote?.())) {
        resolving = false;
        return false;
      }
      for (const provider of data.attemptedProviders || [data.provider])
        triedProviders.add(provider);
      currentProvider = data.provider;
      sources =
        window.FxSourceHealth?.orderSources(currentProvider, data.sources || []) ||
        data.sources ||
        [];
      options(
        el('source-select'),
        sources.map((s, i) => [
          String(i),
          (s.server || 'Fuente ' + (i + 1)) + (s.quality ? ' · ' + s.quality : ''),
        ]),
      );
      resolving = false;
      mount(0, time, token, onProgress);
      return true;
    } catch {
      if (castFailure && (sourceGeneration !== recoveringSource || !window.FxCast?.isRemote?.())) {
        if (token === generation) resolving = false;
        return false;
      }
      if (token === generation) {
        resolving = false;
        status(
          (recoveryCause ? recoveryCause + ' ' : '') +
            'No quedan fuentes que respondan con video. Reintentá más tarde o elegí otro proveedor.',
          true,
        );
      }
      return false;
    }
  }
  function seek(seconds) {
    if (!video) return;
    if (window.FxCast?.isRemote?.(video) && !window.FxControls?.current) {
      window.FxCast.target(video).currentTime += seconds;
      return;
    }
    if (window.FxControls?.current) {
      window.FxControls.current.seek(seconds);
      return;
    }
    const end = Number.isFinite(video.duration) ? video.duration : Infinity;
    video.currentTime = Math.max(0, Math.min(end, video.currentTime + seconds));
  }
  function updateNext() {
    const automatic = FxPreferences.get('autoNext') !== false;
    el('next-episode-message').textContent = automatic
      ? 'Empieza en ' + nextSeconds + ' s'
      : 'Episodio terminado. Continuá cuando quieras.';
    el('next-episode-countdown').hidden = !automatic;
    el('next-episode-countdown').value = nextSeconds;
  }
  function cancelNext() {
    clearInterval(nextTimer);
    nextTimer = null;
    nextEpisode = null;
    el('next-episode-prompt').hidden = true;
    if (
      document.activeElement === el('next-episode-now') ||
      document.activeElement === el('next-episode-cancel')
    )
      window.FxControls?.current?.focusRemote?.();
  }
  function startNext() {
    if (!nextEpisode || el('next-episode-prompt').hidden) return;
    const latest = window.FxGetNext?.(),
      matches =
        latest && latest.season === nextEpisode.season && latest.episode === nextEpisode.episode;
    cancelNext();
    if (matches) el('next').click();
    else status('La lista de episodios cambió. Elegí el siguiente desde la ficha.', true);
  }
  function countNext() {
    clearInterval(nextTimer);
    nextTimer = null;
    updateNext();
    if (FxPreferences.get('autoNext') === false) return;
    const ticket = generation;
    nextTimer = setInterval(() => {
      if (ticket !== generation || el('next-episode-prompt').hidden) {
        clearInterval(nextTimer);
        return;
      }
      nextSeconds--;
      updateNext();
      if (nextSeconds <= 0) startNext();
    }, 1000);
  }
  function episodeEnded() {
    if (!video) return;
    const target = window.FxCast?.target?.(video) || video;
    progressCallback?.(target.duration, target.duration);
    if (activeMedia?.type !== 'tv') return;
    const offer = generation + ':' + activeEpisode.season + ':' + activeEpisode.episode;
    if (nextOffer === offer) return;
    const next = window.FxGetNext?.();
    if (!next) {
      status(
        next === null
          ? 'Terminaste el último episodio estrenado de esta ficha.'
          : 'No pudimos confirmar el próximo episodio. Revisá la lista de capítulos.',
      );
      return;
    }
    nextOffer = offer;
    nextEpisode = next;
    nextSeconds = 10;
    el('next-episode-title').textContent = next.title || 'Episodio ' + next.episode;
    el('next-episode-detail').textContent =
      'Temporada ' +
      next.season +
      ' · Episodio ' +
      next.episode +
      (next.runtime ? ' · ' + next.runtime : '');
    const image = el('next-episode-image'),
      url = window.FxMetadata?.safeImage?.(next.image) || '';
    image.hidden = !url;
    image.onerror = () => {
      image.hidden = true;
    };
    if (url) image.src = url;
    else image.removeAttribute('src');
    el('player-settings-panel').hidden = true;
    el('next-episode-prompt').hidden = false;
    window.FxControls?.current?.show();
    countNext();
    if (document.body?.classList.contains('tv-mode')) el('next-episode-now').focus();
  }
  el('seek-back').onclick = () => seek(-10);
  el('seek-forward').onclick = () => seek(10);
  el('player-next').onclick = () => el('next').click();
  el('next-episode-now').onclick = startNext;
  el('next-episode-cancel').onclick = cancelNext;
  el('player-settings').onclick = () => {
    if (window.FxControls?.current) {
      if (el('player-settings-panel').hidden) window.FxControls.current.openSettings();
      else el('player-panel-close').click();
      return;
    }
    el('player-settings-panel').hidden = !el('player-settings-panel').hidden;
    el('player-settings').setAttribute(
      'aria-expanded',
      String(!el('player-settings-panel').hidden),
    );
  };
  el('player-fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (el('player-shell').requestFullscreen) await el('player-shell').requestFullscreen();
      else if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else
        status(
          'Este navegador no admite pantalla completa. Podés ampliar el video con sus controles.',
        );
    } catch {
      status('No pudimos abrir pantalla completa. Probá desde los controles del video.');
    }
  };
  document.addEventListener('fullscreenchange', () => {
    el('player-fullscreen').textContent = document.fullscreenElement
      ? '⛶ Salir'
      : '⛶ Pantalla completa';
  });
  el('diagnostic-retry').onclick = () => el('play').click();
  el('diagnostic-alternative').onclick = () => {
    if (!activeMedia) {
      el('provider-select').value = '';
      el('play').click();
      return;
    }
    if (el('provider-select').value) {
      el('provider-select').value = '';
      FxPreferences.set('provider', '');
      el('play').click();
    } else if (video)
      recover(Number(el('source-select').value), video.currentTime, generation, progressCallback);
    else el('play').click();
  };
  el('auto-next').checked = FxPreferences.get('autoNext') !== false;
  el('auto-next').onchange = () => {
    FxPreferences.set('autoNext', el('auto-next').checked);
    if (!el('next-episode-prompt').hidden && nextEpisode) {
      nextSeconds = 10;
      countNext();
    }
  };
  el('auto-subtitles').checked = FxPreferences.get('autoSubtitles') !== false;
  el('auto-subtitles').onchange = () => {
    captionFlow++;
    FxPreferences.set('autoSubtitles', el('auto-subtitles').checked);
    if (!el('auto-subtitles').checked) {
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      captionAbort?.abort();
    } else if (video) autoCaptions(generation, video);
  };
  function subtitleLanguageOptions() {
    const show = el('subtitle-show-other-languages').checked,
      current = el('subtitle-preference').value || FxPreferences.get('subtitle');
    options(el('subtitle-preference'), [
      ['es-419', 'Español latino'],
      ['es', 'Español'],
      ...(show ? [['en', 'Inglés']] : []),
      ['off', 'Desactivados'],
    ]);
    const value = current === 'en' && !show ? 'es-419' : current;
    el('subtitle-preference').value = ['es-419', 'es', 'en', 'off'].includes(value)
      ? value
      : 'es-419';
    if (current === 'en' && !show) FxPreferences.set('subtitle', 'es-419');
  }
  el('subtitle-show-other-languages').checked =
    FxPreferences.get('showOtherSubtitleLanguages') === true;
  el('subtitle-show-other-languages').onchange = () => {
    const show = el('subtitle-show-other-languages').checked;
    FxPreferences.set('showOtherSubtitleLanguages', show);
    subtitleLanguageOptions();
    if (!show) {
      captionFlow++;
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      captionAbort?.abort();
      if (
        activeSubtitle &&
        activeSubtitle.source !== 'local' &&
        !window.FxSubtitleMatch?.isSpanish(activeSubtitle)
      ) {
        subtitleChoice = { enabled: false };
        clearCaptions();
        activateSubtitle(null);
        subStatus('Otros idiomas ocultos. Elegí una versión en español.');
      }
    }
    subtitleOptions();
  };
  el('subtitle-preference').value = ['es-419', 'es', 'en', 'off'].includes(
    FxPreferences.get('subtitle'),
  )
    ? FxPreferences.get('subtitle')
    : 'es-419';
  el('subtitle-preference').onchange = () => {
    subtitleChoice = el('subtitle-preference').value === 'off' ? { enabled: false } : null;
    restoringChoice = false;
    captionFlow++;
    FxPreferences.set('subtitle', el('subtitle-preference').value);
    subtitleSearchAbort?.abort();
    catAbort?.abort();
    captionAbort?.abort();
    clearCaptions();
    activateSubtitle(null);
    if (video) autoCaptions(generation, video);
  };
  subtitleLanguageOptions();
  (async () => {
    const fallback = [
      'miner',
      'valkyrie',
      'headhunter',
      'barbarian',
      'super_barbarian',
      'electro_wizard',
      'super_pekka',
      'pekka',
      'golem',
      'lavahound',
      'super_dragon',
      'archer',
      'goblin',
      'wizard',
      'witch',
      'dragon',
      'mini_pekka',
      'giant',
      'wall_breaker',
      'yeti',
      'hog_rider',
      'ice_golem',
      'bowler',
    ];
    try {
      const response = await fetch('/api/frame/api/providers', {
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error('Sin proveedores');
      const data = await response.json(),
        ids = window.NativeSources.setProviders?.(data.providers || []) || fallback,
        byId = new Map((data.providers || []).map((p) => [p.id, p.name]));
      options(el('provider-select'), [
        ['', 'Automático'],
        ...ids.map((id) => [id, byId.get(id) || id.replaceAll('_', ' ')]),
      ]);
      restoreProvider();
      window.FxServerMenu?.refresh?.();
    } catch {
      const ids = window.NativeSources.providerList?.() || fallback;
      options(el('provider-select'), [
        ['', 'Automático'],
        ...ids.map((id) => [id, id.replaceAll('_', ' ')]),
      ]);
      restoreProvider();
    }
  })();
  async function selectProvider(provider) {
    if (
      provider !== '' &&
      ![...el('provider-select').options].some((option) => option.value === provider) &&
      !window.NativeSources.providerList?.().includes(provider)
    )
      return false;
    if (![...el('provider-select').options].some((option) => option.value === provider)) {
      const option = document.createElement('option');
      option.value = provider;
      option.textContent = window.NativeSources.providerName?.(provider) || provider;
      el('provider-select').append(option);
    }
    el('provider-select').value = provider;
    FxPreferences.set('provider', provider);
    const copy = el('control-provider-select');
    if (copy) copy.value = provider;
    if (!activeMedia) return false;
    const target = window.FxCast?.target?.(video) || video,
      time = Number.isFinite(target?.currentTime) ? target.currentTime : requestedStart;
    const state = getPlaybackState();
    if (state) state.provider = provider;
    await play(activeMedia, activeEpisode, time, progressCallback, {
      resume: state,
      onSettings: settingsCallback,
    });
    return true;
  }
  el('player-settings-panel').addEventListener('input', () => {
    if (activeMedia) queueMicrotask(notifySettings);
  });
  el('player-settings-panel').addEventListener('change', () => {
    if (activeMedia) queueMicrotask(notifySettings);
  });
  return {
    play,
    stop,
    selectProvider,
    getPlaybackState,
    parseSubtitles,
    recover,
    preferredSubtitle,
    getDownloadState: () => ({
      media: activeMedia,
      episode: activeEpisode,
      sources: sources.map((source) => ({ ...source })),
    }),
  };
})();
