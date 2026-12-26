import { framePlaybackPaused } from '../../../shared/frame-providers.js';
// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Cast.
 * @param {{controls: any, servers: any, settings: any, sources: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createCast(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id),
    APP_ID = 'CC1AD845';
  let ready = false,
    context = null,
    payload = null,
    remote = null,
    controller = null,
    owned = false,
    loading = false,
    revision = 0,
    settingsTimer = null,
    lastSignature = '',
    finished = false,
    accessTicket = '',
    preparedSource = '',
    preparedCaption = '',
    preparedDirectURL = '',
    preparedURL = '',
    preparedAuthorizedURL = '',
    transportRetried = false,
    preparedUntil = 0,
    remotePlayed = false,
    audioBackup = null,
    audioSignature = '',
    loadQueue = Promise.resolve(),
    queueGeneration = 0,
    tvStartupTimer = null,
    startupTimedOut = false;
  const protectedControls = new Map(),
    failedTVSources = new Set();
  let captionlessSource = '',
    captionlessSelection = null,
    lastError = '',
    loadStartedAt = 0,
    loadStage = 'idle',
    failedRevision = -1,
    loadPosition = 0,
    loadPaused = false,
    remoteCaptionsMissing = false;
  function connectedSession() {
    const session = context?.getCurrentSession?.();
    return session &&
      ![
        'SESSION_ENDED',
        'SESSION_ENDING',
        'SESSION_START_FAILED',
        'SESSION_RESUME_FAILED',
      ].includes(session.getSessionState?.())
      ? session
      : null;
  }
  function currentMedia() {
    const media = context?.getCurrentSession()?.getMediaSession?.();
    if (!media || !remote?.isMediaLoaded || preparedSource !== payload?.source?.url) return false;
    const id = media.media?.contentId || remote.mediaInfo?.contentId;
    return !!id && id === preparedURL;
  }
  function recoverTV(code, expected = revision) {
    if (expected !== revision || failedRevision === expected || !owned || !payload) return;
    const selected = selectedSubtitle();
    if (selected && !remoteCaptionsMissing && captionlessSource !== payload.source.url) {
      environment.clearTimeout(tvStartupTimer);
      captionlessSource = payload.source.url;
      captionlessSelection = selected;
      lastError = 'TV_CAPTION_START_RETRY';
      status('La TV no inició. Probando el mismo video sin subtítulos…');
      load(loadPosition, loadPaused);
      return;
    }
    const alternative = alternativeTransport();
    if (alternative && !transportRetried && preparedSource === payload.source.url) {
      environment.clearTimeout(tvStartupTimer);
      transportRetried = true;
      preparedURL = alternative;
      status('La TV no inició. Probando el transporte alternativo…');
      load(loadPosition, loadPaused);
      return;
    }
    lastError = /^[A-Z0-9_.-]{1,40}$/i.test(code) ? code : 'TV_LOAD_FAILED';
    failedRevision = expected;
    environment.clearTimeout(tvStartupTimer);
    startupTimedOut = true;
    renderTVState();
    const next = payload,
      sameSource = () => payload?.video === next.video && payload?.source?.url === next.source.url,
      position =
        currentMedia() && Number.isFinite(remote.currentTime) ? remote.currentTime : loadPosition;
    failedTVSources.add(next.source.url);
    if (!next.onSourceFailure || failedTVSources.size >= 4) {
      status(
        'La TV no pudo iniciar el video. Elegí otra fuente desde Ajustes. Código: ' + code + '.',
      );
      return;
    }
    status(
      'La TV no pudo iniciar esta fuente. Probando otra sin desconectar… Código: ' + code + '.',
    );
    Promise.resolve()
      .then(() => {
        if (expected !== revision || !owned || !sameSource()) return;
        return next.onSourceFailure(position, code);
      })
      .then((recovered) => {
        if (expected === revision && sameSource() && recovered === false)
          status(
            'No quedan fuentes para transmitir este título. Probá otro proveedor. Código: ' +
              code +
              '.',
          );
      })
      .catch(() => {
        if (expected === revision)
          status(
            'No se pudo recuperar el video en la TV. Probá otro proveedor. Código: ' + code + '.',
          );
      });
  }
  const supportedSubtitle = (sub) =>
    /^https:\/\//i.test(String(sub?.url || '')) &&
    (/\.vtt(?:[?#]|$)/i.test(sub.url) ||
      /vtt/i.test(String(sub.format || sub.type || sub.mime || '')));
  const status = (message) => {
    if (el('player-status')) el('player-status').textContent = message;
  };
  const isRemote = (video) =>
    !!(owned && !!remote && connectedSession() && payload && (!video || payload.video === video));
  const selectedSubtitle = () =>
    payload?.selectedSubtitle !== '' && payload?.selectedSubtitle != null
      ? payload.subtitles?.[Number(payload.selectedSubtitle)]
      : null;
  function mediaType(source) {
    const kind = dependencies.sources?.kind?.(source);
    if (kind === 'hls') return 'application/x-mpegurl';
    if (kind === 'mp4' || /^(mp4|file)$/i.test(source?.type || '')) return 'video/mp4';
    return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(source?.mime || source?.type || '')
      ? source.mime || source.type
      : 'video/mp4';
  }
  function segmentFormat(source) {
    if (!source || !/mpegurl/i.test(mediaType(source))) return '';
    const explicit = String(source?.hlsSegmentFormat || '').toLowerCase();
    if (['fmp4', 'ts'].includes(explicit)) return explicit;
    let hint = [source?.url, source?.server, source?.provider].filter(Boolean).join(' ');
    try {
      hint = decodeURIComponent(hint);
    } catch {
      // Usar el indicio original cuando no admite decodificación URI.
    }
    return /fmp4|\.m4s(?:[?&# ]|$)|init\.mp4|zenith|movy|wecollege|moon\.zenoak\.top|ultramoss\.top|miner/i.test(
      hint,
    )
      ? 'fmp4'
      : '';
  }
  function compatibilityRank(source) {
    const description = [
        source?.codecs,
        source?.codec,
        source?.videoCodec,
        source?.audioCodec,
        source?.quality,
        source?.resolution,
        source?.name,
        source?.server,
      ]
        .filter(Boolean)
        .join(' '),
      height =
        Number(source?.height) ||
        Number(description.match(/(?:2160|1440|1080|720|480|360)/)?.[0]) ||
        0;
    return (
      (/hevc|h[ ._-]?265|hvc1|hev1|av01|av1|vp9/i.test(description) ? 20 : 0) +
      (/eac3|ec-3|dts|truehd/i.test(description) ? 8 : 0) +
      (height > 1080 ? 5 : height ? 0 : 1)
    );
  }
  function renderTVState() {
    const shell = el('player-shell');
    if (!shell) return;
    const playing = !loading && currentMedia() && remote.playerState === 'PLAYING';
    if (playing) startupTimedOut = false;
    const message = startupTimedOut
      ? 'La TV no inició el video · Probá otra fuente'
      : playing
        ? 'Reproduciendo en la TV · Usá estos controles'
        : currentMedia() && remote.isPaused
          ? 'Video pausado en la TV'
          : 'Conectado a la TV · Cargando video…';
    shell.setAttribute?.('data-cast-message', message);
    const connected = isRemote(),
      device = String(
        context?.getCurrentSession()?.getCastDevice?.()?.friendlyName || 'tu TV',
      ).slice(0, 100);
    const state = startupTimedOut
      ? 'error'
      : playing
        ? 'playing'
        : !loading && currentMedia() && remote.isPaused
          ? 'paused'
          : 'loading';
    const title =
      state === 'error'
        ? 'No se pudo iniciar en ' + device
        : state === 'playing'
          ? 'Transmitiendo a ' + device
          : state === 'paused'
            ? 'Pausado en ' + device
            : 'Conectando con ' + device + '…';
    const description =
      state === 'error'
        ? 'Esta fuente no inició. Podés elegir otra desde Ajustes.'
        : state === 'loading'
          ? 'La TV está preparando el video. Los controles se habilitan al cargar.'
          : 'Usá la barra de abajo para pausar, cambiar el volumen, avanzar y ajustar los subtítulos.' +
            (remoteCaptionsMissing ? ' Los subtítulos elegidos no se pudieron enviar.' : '');
    if (castTitle.textContent !== title) castTitle.textContent = title;
    if (castDescription.textContent !== description) castDescription.textContent = description;
    castPanel.hidden = !connected;
    castPanel.setAttribute?.('data-state', state);
    if (connected && el('player') && !el('player').contains?.(castPanel))
      el('player').append(castPanel);
  }
  function setButton() {
    for (const id of ['player-cast']) {
      const b = el(id);
      if (!b) continue;
      b.disabled = !ready || !payload;
      b.textContent = isRemote() ? '▣ En TV' : '▣ Transmitir';
      b.title = ready
        ? 'Transmitir a un dispositivo Google Cast'
        : 'Google Cast no está disponible en este navegador';
    }
  }
  function receiverAudio() {
    return (
      remote?.mediaInfo?.tracks ||
      context?.getCurrentSession()?.getMediaSession?.()?.media?.tracks ||
      []
    ).filter((track) => String(track.type).toUpperCase() === 'AUDIO');
  }
  function syncAudio() {
    const control = el('audio-select');
    if (!control) return;
    if (isRemote()) {
      if (!audioBackup)
        audioBackup = {
          options: [...(control.options || [])].map((option) => [option.value, option.textContent]),
          value: control.value,
          disabled: control.disabled,
          title: control.title,
        };
      const tracks = receiverAudio(),
        signature = JSON.stringify(
          tracks.map((track) => [track.trackId, track.name, track.language]),
        );
      if (signature !== audioSignature) {
        audioSignature = signature;
        control.replaceChildren();
        for (const track of tracks.length
          ? tracks
          : [{ trackId: '', name: 'Predeterminado · TV' }]) {
          const option = environment.document.createElement('option');
          option.value = 'cast:' + track.trackId;
          option.textContent = track.name || track.language || 'Audio ' + track.trackId;
          control.append(option);
        }
      }
      const active = context.getCurrentSession()?.getMediaSession?.()?.activeTrackIds || [];
      const selected = tracks.find((track) => active.includes(track.trackId));
      if (selected) control.value = 'cast:' + selected.trackId;
      control.disabled = tracks.length < 2;
      control.title =
        tracks.length < 2
          ? 'El receptor de la TV no ofrece otras pistas de audio.'
          : 'Cambiar audio en la TV';
    } else if (audioBackup) {
      control.replaceChildren();
      for (const [value, label] of audioBackup.options) {
        const option = environment.document.createElement('option');
        option.value = value;
        option.textContent = label;
        control.append(option);
      }
      control.value = audioBackup.value;
      control.disabled = audioBackup.disabled;
      control.title = audioBackup.title;
      audioBackup = null;
      audioSignature = '';
    }
  }
  function setAudio(value) {
    const id = Number(String(value).replace(/^cast:/, ''));
    if (!isRemote() || !receiverAudio().some((track) => track.trackId === id)) return;
    const media = context.getCurrentSession()?.getMediaSession?.();
    const audioIds = new Set(receiverAudio().map((track) => track.trackId));
    const ids = (media.activeTrackIds || []).filter((id) => !audioIds.has(id));
    ids.push(id);
    media.editTracksInfo(
      new environment.chrome.cast.media.EditTracksInfoRequest(ids),
      () => status('Audio actualizado en la TV.'),
      () => status('La TV no pudo cambiar a esta pista de audio.'),
    );
  }
  function protectSettings() {
    // These controls tune the local decoder/rendering; the default receiver chooses its own quality.
    for (const id of ['quality-select', 'playback-profile', 'caption-vertical']) {
      const control = el(id);
      if (!control) continue;
      if (isRemote()) {
        if (!protectedControls.has(control))
          protectedControls.set(control, { disabled: control.disabled, title: control.title });
        control.disabled = true;
        control.title = 'Este ajuste no está disponible con el receptor estándar de Chromecast.';
      } else if (protectedControls.has(control)) {
        Object.assign(control, protectedControls.get(control));
        protectedControls.delete(control);
      }
    }
    for (const button of environment.document.querySelectorAll?.('[data-caption-position]') || [])
      button.disabled = isRemote();
    const converted =
      ['subtitlecat', 'opensubtitles-v3-stremio'].includes(selectedSubtitle()?.source) ||
      !!providerSubtitle(selectedSubtitle());
    for (const id of [
      'subtitle-offset',
      'subtitle-rate',
      'caption-earlier',
      'caption-later',
      'caption-offset-reset',
      'subtitle-rate-reset',
    ]) {
      const control = el(id);
      if (!control) continue;
      if (isRemote() && !converted) {
        if (!protectedControls.has(control))
          protectedControls.set(control, { disabled: control.disabled, title: control.title });
        control.disabled = true;
        control.title =
          'Para sincronizar en TV, elegí un subtítulo del proveedor, Subtitle Cat u OpenSubtitles.';
      } else if (protectedControls.has(control)) {
        Object.assign(control, protectedControls.get(control));
        protectedControls.delete(control);
      }
    }
    dependencies.settings?.refresh?.();
  }
  function sync() {
    if (isRemote()) {
      if (
        currentMedia() &&
        (remote.playerState === 'PLAYING' || (loadPaused && remote.playerState === 'PAUSED'))
      ) {
        environment.clearTimeout(tvStartupTimer);
        dependencies.servers?.connected?.(payload.source.provider, payload.source);
      }
      payload.video?.pause?.();
      if (!loading && Number.isFinite(remote.currentTime) && currentMedia()) {
        loadPosition = remote.currentTime;
        payload.onProgress?.(remote.currentTime, remote.duration);
      }
      const media = context.getCurrentSession()?.getMediaSession?.();
      if (currentMedia() && ['PLAYING', 'PAUSED'].includes(remote.playerState) && !loading)
        remotePlayed = true;
      if (
        !loading &&
        remote.playerState === 'IDLE' &&
        media?.idleReason === 'ERROR' &&
        (!media.media?.contentId || media.media.contentId === preparedURL)
      )
        recoverTV('TV_MEDIA_ERROR');
      if (
        !loading &&
        remotePlayed &&
        remote.playerState === 'IDLE' &&
        media?.idleReason === 'FINISHED' &&
        !finished
      ) {
        finished = true;
        payload.onEnded?.();
      }
    }
    el('player-shell')?.classList.toggle('casting', isRemote());
    renderTVState();
    if (el('cast-disconnect')) el('cast-disconnect').hidden = !isRemote();
    protectSettings();
    syncAudio();
    setButton();
    dependencies.controls?.current?.update?.();
    dependencies.controls?.current?.updateVolume?.();
  }
  function initialize() {
    if (ready) return true;
    if (!environment.window.cast?.framework || !environment.window.chrome?.cast) return false;
    try {
      context = environment.window.cast.framework.CastContext.getInstance();
      context.setOptions({
        receiverApplicationId: APP_ID,
        autoJoinPolicy: environment.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
      });
      if (
        environment.window.cast.framework.RemotePlayer &&
        environment.window.cast.framework.RemotePlayerController
      ) {
        remote = new environment.window.cast.framework.RemotePlayer();
        controller = new environment.window.cast.framework.RemotePlayerController(remote);
        controller.addEventListener(
          environment.window.cast.framework.RemotePlayerEventType.ANY_CHANGE,
          () => {
            if (owned && !connectedSession()) {
              owned = false;
              revision++;
              const v = payload?.video;
              if (v && Number.isFinite(loadPosition)) v.currentTime = loadPosition;
              status('Transmisión desconectada. Podés continuar en este dispositivo.');
            }
            sync();
          },
        );
      }
      context.addEventListener(
        environment.window.cast.framework.CastContextEventType.CAST_STATE_CHANGED,
        sync,
      );
      ready = true;
      setButton();
      return true;
    } catch {
      return false;
    }
  }
  function language(sub) {
    const value = String(sub?.lang || sub?.language || 'es').toLowerCase();
    if (/^(es[-_]419|es[-_]mx|spl)$|latino|latam/.test(value)) return 'es-419';
    if (/^(es|spa|spanish|español|espanol|castellano)$/.test(value)) return 'es';
    if (/^(en|eng|english|inglés|ingles)$/.test(value)) return 'en';
    return /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value) ? value : 'und';
  }
  function captionStyle() {
    const style = new environment.chrome.cast.media.TextTrackStyle(),
      color = el('caption-color')?.value || '#ffffff',
      opacity = Math.max(0, Math.min(100, Number(el('caption-opacity')?.value) || 0));
    style.foregroundColor = color + 'ff';
    style.backgroundColor = el('caption-background')?.checked ? '#000000' : '#00000000';
    if (style.backgroundColor.length === 7)
      style.backgroundColor += Math.round(opacity * 2.55)
        .toString(16)
        .padStart(2, '0');
    style.edgeType = el('caption-shadow')?.checked ? 'DROP_SHADOW' : 'NONE';
    style.fontScale = Math.max(0.5, Math.min(2, Number(el('caption-size')?.value || 26) / 26));
    return style;
  }
  function providerSubtitle(sub) {
    return sub &&
      !['subtitlecat', 'opensubtitles-v3-stremio', 'local'].includes(sub.source) &&
      /^https:\/\//i.test(String(sub.url || ''))
      ? sub.url
      : '';
  }
  function subtitleURL(sub) {
    if (!sub) return '';
    if (sub.source === 'subtitlecat' && sub.path)
      return new environment.URL(
        '/api/cast/subtitle?' +
          new environment.URLSearchParams({
            ticket: accessTicket,
            source: 'subtitlecat',
            path: sub.path,
            offset: el('subtitle-offset')?.value || '0',
            rate: String((Number(el('subtitle-rate')?.value) || 100) / 100),
          }),
        environment.location.origin,
      ).href;
    if (sub.source === 'opensubtitles-v3-stremio') {
      try {
        const url = new environment.URL(sub.url, environment.location.origin),
          remoteURL = url.searchParams.get('url');
        if (url.pathname === '/api/opensubtitles/load' && remoteURL)
          return new environment.URL(
            '/api/cast/subtitle?' +
              new environment.URLSearchParams({
                ticket: accessTicket,
                source: 'opensubtitles',
                url: remoteURL,
                offset: el('subtitle-offset')?.value || '0',
                rate: String((Number(el('subtitle-rate')?.value) || 100) / 100),
              }),
            environment.location.origin,
          ).href;
      } catch {
        // Continuar con la ruta alternativa de subtítulos si no se pudo construir esta URL.
      }
    }
    const caption = providerSubtitle(sub);
    if (framePlaybackPaused && caption) {
      const address = new environment.URL(caption);
      if (address.hostname === 'api.framextv.tech') return '';
      if (
        address.origin !== environment.location.origin &&
        address.hostname !== 'spatula.hybrows.workers.dev'
      )
        return caption;
    }
    return caption
      ? new environment.URL(
          '/api/cast/subtitle?' +
            new environment.URLSearchParams({
              ticket: accessTicket,
              source: 'provider',
              offset: el('subtitle-offset')?.value || '0',
              rate: String((Number(el('subtitle-rate')?.value) || 100) / 100),
            }),
          environment.location.origin,
        ).href
      : '';
  }
  function alternativeTransport() {
    if (!preparedDirectURL) return '';
    return preparedURL === preparedDirectURL ? preparedAuthorizedURL : preparedDirectURL;
  }
  function transportName(address = preparedURL) {
    if (!address) return 'none';
    try {
      const url = new environment.URL(address);
      return url.origin === environment.location.origin && url.pathname === '/api/cast/media'
        ? 'authorized'
        : 'direct';
    } catch {
      return 'none';
    }
  }
  function signature() {
    return JSON.stringify([
      payload?.source?.url,
      providerSubtitle(selectedSubtitle()),
      subtitleURL(selectedSubtitle()),
      el('caption-size')?.value,
      el('caption-color')?.value,
      el('caption-background')?.checked,
      el('caption-opacity')?.value,
      el('caption-shadow')?.checked,
      segmentFormat(payload?.source),
    ]);
  }
  function load(position, paused) {
    const next = payload,
      generation = queueGeneration;
    loadQueue = loadQueue
      .catch(() => {})
      .then(() => {
        if (
          generation !== queueGeneration ||
          !payload ||
          payload.video !== next?.video ||
          payload.source.url !== next?.source.url
        )
          return;
        return performLoad(position, paused);
      });
    return loadQueue;
  }
  async function performLoad(position, paused) {
    const ticket = ++revision,
      session = context.getCurrentSession();
    let next = payload;
    if (!next || !session) return;
    loading = true;
    loadStartedAt = environment.Date.now();
    loadStage = 'authorize';
    lastError = '';
    remotePlayed = false;
    remoteCaptionsMissing = false;
    startupTimedOut = false;
    failedRevision = -1;
    loadPosition = Math.max(0, Number(position) || 0);
    loadPaused = !!paused;
    environment.clearTimeout(tvStartupTimer);
    sync();
    let applied = false,
      stage = 'authorize';
    try {
      if (
        preparedSource !== next.source.url ||
        preparedCaption !== providerSubtitle(selectedSubtitle()) ||
        preparedUntil < environment.Date.now() + 60000
      ) {
        const response = await environment.fetch('/api/cast/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: next.source.url,
            subtitle: providerSubtitle(selectedSubtitle()) || undefined,
          }),
          signal: environment.AbortSignal.timeout(15000),
        });
        if (!response.ok)
          throw Object.assign(Error('No se pudo autorizar la TV'), {
            code: 'HTTP_' + response.status,
          });
        const result = await response.json();
        if (
          ticket !== revision ||
          !payload ||
          payload.video !== next.video ||
          payload.source.url !== next.source.url
        )
          return;
        next = payload;
        // El proxy público ya es reproducible sin cookie. Evitar un puente extra al iniciar.
        // Al renovar subtítulos, conservar el transporte que ya funciona para esta fuente.
        const sameSource = preparedSource === next.source.url;
        const keepAuthorized = sameSource && transportName() === 'authorized';
        accessTicket = result.ticket;
        preparedAuthorizedURL = result.url;
        preparedDirectURL = result.fallbackUrl || '';
        preparedURL = keepAuthorized
          ? preparedAuthorizedURL
          : preparedDirectURL || preparedAuthorizedURL;
        if (!sameSource) transportRetried = false;
        preparedSource = next.source.url;
        preparedCaption = providerSubtitle(selectedSubtitle());
        preparedUntil = result.expires || environment.Date.now() + 5 * 3600000;
      }
      const sig = signature();
      const media = new environment.chrome.cast.media.MediaInfo(
        preparedURL,
        mediaType(next.source),
      );
      media.streamType = environment.chrome.cast.media.StreamType?.BUFFERED || 'BUFFERED';
      if (segmentFormat(next.source) === 'fmp4') {
        media.hlsSegmentFormat = environment.chrome.cast.media.HlsSegmentFormat?.FMP4 || 'fmp4';
        media.hlsVideoSegmentFormat =
          environment.chrome.cast.media.HlsVideoSegmentFormat?.FMP4 || 'fmp4';
      }
      const metadata = new environment.chrome.cast.media.GenericMediaMetadata();
      metadata.title = next.media?.title || 'Frangaflix';
      metadata.subtitle =
        next.media?.type === 'tv'
          ? `Temporada ${next.episode.season} · Episodio ${next.episode.episode}`
          : 'Frangaflix';
      if (next.media?.poster)
        metadata.images = [new environment.chrome.cast.Image(next.media.poster)];
      media.metadata = metadata;
      const sub = selectedSubtitle(),
        url = subtitleURL(sub),
        suppressCaptions = captionlessSource === next.source.url && captionlessSelection === sub;
      if (url && !suppressCaptions) {
        const track = new environment.chrome.cast.media.Track(
          1,
          environment.chrome.cast.media.TrackType.TEXT,
        );
        track.trackContentId = url;
        track.trackContentType =
          url === providerSubtitle(sub) && (sub.format === 'srt' || /\.srt(?:$|\?)/i.test(url))
            ? 'application/x-subrip'
            : 'text/vtt';
        track.subtype = environment.chrome.cast.media.TextTrackType.SUBTITLES;
        track.name = sub.label || 'Subtítulos';
        track.language = language(sub);
        media.tracks = [track];
        media.textTrackStyle = captionStyle();
      }
      const request = new environment.chrome.cast.media.LoadRequest(media);
      request.currentTime = Math.max(0, position || 0);
      request.autoplay = !paused;
      if (media.tracks) request.activeTrackIds = [1];
      stage = 'media';
      loadStage = 'media';
      status('Conectando el video con la TV…');
      const sendOnce = async () => {
        let waitTimer;
        try {
          await Promise.race([
            session.loadMedia(request),
            new Promise((resolve, reject) => {
              waitTimer = environment.setTimeout(
                () =>
                  reject(Object.assign(Error('La TV no respondió'), { code: 'CAST_LOAD_TIMEOUT' })),
                35000,
              );
            }),
          ]);
        } finally {
          environment.clearTimeout(waitTimer);
        }
      };
      const send = async () => {
        try {
          await sendOnce();
        } catch (error) {
          const alternative = alternativeTransport();
          if (
            !alternative ||
            transportRetried ||
            error?.code === 'CAST_LOAD_TIMEOUT' ||
            ticket !== revision
          )
            throw error;
          transportRetried = true;
          media.contentId = alternative;
          preparedURL = alternative;
          status('Reintentando el video por el transporte alternativo de la TV…');
          await sendOnce();
        }
      };
      let captionsDropped = suppressCaptions;
      try {
        await send();
      } catch (error) {
        if (!media.tracks?.length || error?.code === 'CAST_LOAD_TIMEOUT') throw error;
        if (
          ticket !== revision ||
          !payload ||
          payload.video !== next.video ||
          payload.source.url !== next.source.url
        )
          return;
        media.tracks = [];
        delete media.textTrackStyle;
        delete request.activeTrackIds;
        captionsDropped = true;
        status('La TV rechazó los subtítulos. Reintentando el video sin ellos…');
        await send();
      }
      if (
        ticket !== revision ||
        !payload ||
        payload.video !== next.video ||
        payload.source.url !== next.source.url
      )
        return;
      owned = true;
      applied = true;
      loadStage = 'receiver';
      remoteCaptionsMissing = captionsDropped || !!(sub && !url);
      lastSignature = sig;
      finished = false;
      next.video?.pause?.();
      tvStartupTimer = environment.setTimeout(() => {
        if (ticket !== revision || !isRemote()) return;
        const started =
          currentMedia() &&
          (remote.playerState === 'PLAYING' ||
            (loadPaused && remote.playerState === 'PAUSED') ||
            remote.currentTime > Math.max(0, Number(position) || 0) + 0.25);
        if (!started) recoverTV('TV_START_TIMEOUT', ticket);
      }, 25000);
      const receiver = session.getMediaSession?.();
      const speed = Number(el('playback-speed')?.value) || 1;
      receiver?.setPlaybackRate?.(
        speed,
        () => {},
        () => status('La TV no admitió esta velocidad.'),
      );
      status(
        captionsDropped
          ? 'Video enviado sin subtítulos para comprobar si la pista impedía iniciar. Podés elegir otra versión desde Ajustes.'
          : sub && !url
            ? 'Transmitiendo. Este subtítulo local o de proveedor no puede enviarse con el receptor estándar. Usá un subtítulo del proveedor, Subtitle Cat u OpenSubtitles para verlo en TV.'
            : 'Transmitiendo al televisor. Los controles manejan la TV.',
      );
      sync();
    } catch (error) {
      if (ticket === revision) {
        const raw = String(error?.code || ''),
          code = /^[a-zA-Z0-9_.-]{1,40}$/.test(raw) ? raw : 'TV_LOAD_FAILED';
        lastError = code;
        if (stage === 'authorize') {
          owned = false;
          sync();
          status(
            'No pudimos autorizar el acceso de la TV. Reintentá iniciar sesión. Código: ' +
              code +
              '.',
          );
        } else if (payload?.onSourceFailure) {
          recoverTV(code, ticket);
        } else {
          if (code === 'CAST_LOAD_TIMEOUT') {
            owned = false;
            context.endCurrentSession?.(true);
            sync();
          }
          status(
            'La TV no pudo cargar esta fuente. Probá otra desde Ajustes. Código: ' + code + '.',
          );
        }
      }
    } finally {
      if (ticket === revision) {
        loading = false;
        if (applied && owned) {
          if (signature() !== lastSignature) scheduleSettings();
          sync();
        }
      }
    }
  }
  function update(next) {
    const previous = payload;
    payload = next?.source?.url
      ? {
          ...next,
          onProgress: next.onProgress || previous?.onProgress,
          onEnded: next.onEnded || previous?.onEnded,
          onSourceFailure: next.onSourceFailure || previous?.onSourceFailure,
        }
      : null;
    if (captionlessSelection && selectedSubtitle() !== captionlessSelection) {
      captionlessSource = '';
      captionlessSelection = null;
    }
    setButton();
    if (owned && payload) {
      const changed = previous?.source?.url !== payload.source.url;
      const paused = currentMedia() ? remote.isPaused : loadPaused;
      if (changed)
        load(
          Number.isFinite(payload.start) ? payload.start : payload.video?.currentTime || 0,
          paused,
        );
      else if (signature() !== lastSignature) scheduleSettings();
      sync();
    }
  }
  function scheduleSettings() {
    environment.clearTimeout(settingsTimer);
    if (isRemote())
      settingsTimer = environment.setTimeout(() => {
        if (isRemote() && !loading && signature() !== lastSignature)
          load(
            currentMedia() ? remote.currentTime : loadPosition,
            currentMedia() ? remote.isPaused : loadPaused,
          );
      }, 350);
  }
  function clear() {
    transportRetried = false;
    captionlessSource = '';
    captionlessSelection = null;
    loadPosition = 0;
    loadPaused = false;
    failedTVSources.clear();
    failedRevision = -1;
    environment.clearTimeout(tvStartupTimer);
    queueGeneration++;
    revision++;
    loading = false;
    environment.clearTimeout(settingsTimer);
    payload = null;
    sync();
  }
  async function cast() {
    transportRetried = false;
    captionlessSource = '';
    captionlessSelection = null;
    if (!payload) {
      status('Elegí Frangaflix · propio y tocá Reproducir antes de transmitir.');
      return;
    }
    if (!initialize()) {
      status('Google Cast no está disponible en este navegador.');
      return;
    }
    try {
      if (!context.getCurrentSession()) await context.requestSession();
      if (!payload) return;
      const position = isRemote()
          ? currentMedia()
            ? remote.currentTime
            : loadPosition
          : payload.video?.currentTime || 0,
        paused = isRemote() && currentMedia() ? remote.isPaused : false;
      failedTVSources.clear();
      owned = true;
      payload.video?.pause?.();
      await load(position, paused);
    } catch (error) {
      if (
        error !== environment.chrome.cast.ErrorCode.CANCEL &&
        error?.code !== environment.chrome.cast.ErrorCode.CANCEL
      )
        status('No pudimos conectar con Chromecast. Revisá que esté disponible en la misma red.');
    }
  }
  const target = (video) => {
    if (!isRemote(video)) return video;
    return {
      get currentTime() {
        return currentMedia() ? remote.currentTime || 0 : loadPosition;
      },
      set currentTime(value) {
        remote.currentTime = Math.max(0, Math.min(remote.duration || Infinity, value));
        controller.seek();
      },
      get duration() {
        return currentMedia() ? remote.duration || 0 : 0;
      },
      get paused() {
        return !currentMedia() || remote.isPaused;
      },
      get ended() {
        return finished;
      },
      get volume() {
        return remote.volumeLevel;
      },
      set volume(value) {
        remote.volumeLevel = Math.max(0, Math.min(1, value));
        controller.setVolumeLevel();
      },
      get muted() {
        return remote.isMuted;
      },
      set muted(value) {
        if (!!value !== remote.isMuted) controller.muteOrUnmute();
      },
      get buffered() {
        return { length: 0 };
      },
      get playbackRate() {
        return Number(el('playback-speed')?.value) || 1;
      },
      set playbackRate(value) {
        context
          .getCurrentSession()
          ?.getMediaSession?.()
          ?.setPlaybackRate?.(
            value,
            () => {},
            () => status('La TV no admitió esta velocidad.'),
          );
      },
      play() {
        if (!currentMedia()) return load(loadPosition, false);
        if (remote.isPaused) controller.playOrPause();
        return Promise.resolve();
      },
      pause() {
        if (!remote.isPaused) controller.playOrPause();
      },
    };
  };
  function diagnostics() {
    const media = context?.getCurrentSession?.()?.getMediaSession?.();
    return {
      version: 'cast-3',
      session:
        connectedSession()?.getSessionState?.() || (connectedSession() ? 'CONNECTED' : 'NONE'),
      loading,
      waitingSeconds: loadStartedAt
        ? Math.max(0, Math.floor((environment.Date.now() - loadStartedAt) / 1000))
        : 0,
      stage: loadStage,
      error: lastError,
      mediaSession: !!media,
      matchingMedia: !!currentMedia(),
      receiverLoaded: !!remote?.isMediaLoaded,
      receiverConnected: !!remote?.isConnected,
      state: String(remote?.playerState || 'UNKNOWN'),
      idleReason: String(media?.idleReason || ''),
      provider: /^[a-z0-9_]{1,50}$/.test(payload?.source?.provider || '')
        ? payload.source.provider
        : 'unknown',
      format: payload?.source ? mediaType(payload.source) : '',
      segments: segmentFormat(payload?.source),
      codec: /^[a-zA-Z0-9 .,_-]{1,120}$/.test(
        payload?.source?.codec || payload?.source?.codecs || '',
      )
        ? String(payload.source.codec || payload.source.codecs)
        : 'unknown',
      route: transportName(),
      transportRetried,
      subtitles: !!selectedSubtitle(),
      captionsDropped: remoteCaptionsMissing,
      startupTimedOut,
    };
  }
  function disconnect() {
    failedTVSources.clear();
    environment.clearTimeout(tvStartupTimer);
    const video = payload?.video,
      time = currentMedia() ? remote.currentTime : loadPosition;
    owned = false;
    queueGeneration++;
    revision++;
    loading = false;
    context?.endCurrentSession?.(true);
    if (video && Number.isFinite(time)) video.currentTime = time;
    sync();
    status('Transmisión finalizada. Tocá reproducir para continuar acá.');
  }
  for (const id of ['player-cast']) el(id)?.addEventListener('click', cast);
  const castPanel = environment.document.createElement('div');
  castPanel.id = 'cast-panel';
  castPanel.className = 'cast-panel';
  castPanel.hidden = true;
  const castIcon = environment.document.createElement('span');
  castIcon.className = 'cast-panel-icon';
  castIcon.setAttribute?.('aria-hidden', 'true');
  castIcon.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V5h16v14h-5M3 11a10 10 0 0 1 10 10M3 16a5 5 0 0 1 5 5"/><circle cx="3.5" cy="20.5" r=".5" fill="currentColor" stroke="none"/></svg>';
  const castTitle = environment.document.createElement('strong');
  castTitle.id = 'cast-panel-title';
  castTitle.setAttribute?.('role', 'status');
  castTitle.setAttribute?.('aria-live', 'polite');
  const castDescription = environment.document.createElement('p');
  castDescription.className = 'cast-panel-description';
  const disconnectButton = environment.document.createElement('button');
  disconnectButton.type = 'button';
  disconnectButton.id = 'cast-disconnect';
  disconnectButton.textContent = 'Dejar de transmitir';
  disconnectButton.hidden = true;
  disconnectButton.addEventListener('click', disconnect);
  const diagnosticButton = environment.document.createElement('button');
  diagnosticButton.type = 'button';
  diagnosticButton.id = 'cast-diagnostic-copy';
  diagnosticButton.textContent = 'Copiar diagnóstico';
  diagnosticButton.addEventListener('click', async () => {
    const text = JSON.stringify(diagnostics());
    try {
      await environment.navigator.clipboard.writeText(text);
      status('Diagnóstico copiado. Podés pegarlo en el chat.');
    } catch {
      status('Diagnóstico: ' + text);
    }
  });
  castPanel.append(castIcon);
  castPanel.append(castTitle);
  castPanel.append(castDescription);
  castPanel.append(disconnectButton);
  castPanel.append(diagnosticButton);
  el('player-settings-panel')?.addEventListener('input', scheduleSettings);
  el('player-settings-panel')?.addEventListener('change', scheduleSettings);
  if (!environment.window.cast?.framework) {
    const sdk = environment.document.createElement('script');
    sdk.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    sdk.async = true;
    environment.document.head.append(sdk);
  }
  environment.setTimeout(initialize, 0);
  return {
    initialize,
    update,
    clear,
    cast,
    supportedSubtitle,
    isRemote,
    target,
    scheduleSettings,
    disconnect,
    sync,
    diagnostics,
    setAudio,
    mediaType,
    compatibilityRank,
    segmentFormat,
  };
}
