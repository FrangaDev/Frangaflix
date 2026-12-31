export function balancedBuffer(nav) {
  const net = nav?.connection;
  if (net?.saveData || nav?.deviceMemory <= 4)
    return { maxBufferLength: 45, maxMaxBufferLength: 90, maxBufferSize: 48e6 };
  if (net?.downlink > 0 && net.downlink < 5)
    return {
      maxBufferLength: 150,
      maxMaxBufferLength: 240,
      abrEwmaDefaultEstimate: Math.max(250000, net.downlink * 750000),
    };
  if (net?.downlink >= 10)
    return { maxBufferLength: 75, maxMaxBufferLength: 150, maxBufferSize: 96e6 };
  return {};
}
import { identity, prioritize, viableSources, syncMonitor, closestDialogue } from './continuity.js';
import { trackUsage } from './usage.js';
// @ts-check
import { resumeSourceKey } from '../../../shared/track-preferences.js';
import { pausedProvider } from '../../../shared/frame-playback.js';
import {
  aioStreamsProbeFailure,
  inspectNuveFile,
  nuvePlaybackFailure,
  nuveReadUnavailable,
  preferredNuveSubtitle,
  signedAddonFile,
} from '../../core/nuve-format.js';
import { unknownQuality } from '../../../shared/source-details.js';
import { describeSources } from './source-cards.js';
import { audioLanguages, videoFormat, audioFormat } from '../../../shared/source-details.js';
import { matchingLanguage, languageTag } from '../../../shared/track-preferences.js';
import { browserEnvironment } from '../../core/environment.js';
import { captionLineLimit, wrapCaptionText } from './caption-wrap.js';
import {
  compareFrameProviderDisplay,
  fallbackFrameProviders,
  isRetiredFrameProvider,
} from '../../../shared/frame-providers.js';
import { movyPage } from '../../../shared/movy-site.js';
import { MOVY_ERRORS } from '../../../shared/movy-status.js';
import { movyHlsConfig } from '../../../shared/movy-hls.js';
import {
  personalAddonErrors,
  usesTorBoxTransport,
  personalAddonLookupMessage,
  personalAddons,
  usesAddonRanges,
} from '../../../shared/personal-addons.js';
import { createPortablePlayback, portableTrack } from './portable.js';
import { readRoyalLevels, royalResolution } from './royal-quality.js';

/**
 * Crea una instancia aislada de Player.
 * @param {{aspectRatio: any, captions: any, cast: any, controls: any, getNext: any, metadata: any, openSubtitles: any, preferences: any, resume: any, servers: any, settings: any, sourceHealth: any, sources: any, subtitleCat: any, subtitleMatch: any, subtitleMemory: any, timing: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createPlayer(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const portableAttempts = [];

  let nextOffer = '',
    nextEpisode = null;
  let requestedStart = 0,
    settingsCallback = null,
    endedCallback = null,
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
    nativePlayback = null,
    nuvePlayback = null,
    nuveProbe = null,
    pinnedAddon = '',
    addonRefreshed = false,
    serviceRetries = 0,
    serviceTimer = null,
    addonFailureTime = null,
    addonRetryAt = 0,
    aioStreamsRangeUnavailable = false,
    nuveSubtitles = [],
    nuveSubtitle = '',
    pendingTrack = null,
    captionCues = [],
    subtitleSearchAbort = null,
    activeMedia = null,
    activeEpisode = null,
    catAbort = null,
    activeSubtitle = null,
    pendingSubtitle = null;
  // Solo en memoria y durante la vida máxima de la caché de Movy.
  const deniedMovy = new Map();
  function deniedMovySource(source) {
    return source.provider === 'movy' && (deniedMovy.get(source.url) || 0) > environment.Date.now();
  }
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
    currentLayer = 0,
    currentTransport = '',
    recoveryCause = '',
    lastSourceFailure = '',
    sourceLookup = 0,
    manualSourceChoice = false;
  const workingTransports = new Map();
  const royalManifests = new Map();
  // La capa directa falla rápido para pasar enseguida al respaldo de la misma fuente.
  const DIRECT_LOAD_TIMEOUT_MS = 8000;
  const SOURCE_LOAD_TIMEOUT_MS = 15000;
  const MAX_STARTUP_MS = 45000;
  const NUVE_SEEK_TIMEOUT_MS = 90000;
  const LAYER_NAMES = {
    direct: 'directa',
    signed: 'Frangaflix',
    frame: 'FrameXTV',
  };
  const el = (id) => environment.document.getElementById(id);
  const keptAddon = () =>
    pinnedAddon || (manualSourceChoice && usesAddonRanges(currentProvider) ? currentProvider : '');
  const nextAioStreamsSource = () =>
    aioStreamsRangeUnavailable && usesTorBoxTransport(keptAddon())
      ? sources.findIndex(
          (source) =>
            (source.provider || currentProvider) === keptAddon() &&
            source.quality !== unknownQuality &&
            !triedSources.has(source.url),
        )
      : -1;
  const announceSources = () =>
    environment.window.dispatchEvent?.(new environment.Event('frangaflix:player-sources'));
  function sourceChoices() {
    return {
      active: !!activeMedia && !el('player-shell').hidden,
      provider: currentProvider || el('provider-select').value,
      selectedIndex: sources.length ? Number(el('source-select').value) : -1,
      connection: currentTransport,
      sources: sources.map((source) => ({
        server: source.server || 'Fuente',
        quality: source.quality || 'Auto',
        type: source.type || 'hls',
        connections: (source.transports || []).map((item) => item.kind),
      })),
    };
  }
  function sourceCards() {
    return {
      provider: currentProvider,
      name: dependencies.sources.providerName?.(currentProvider) || currentProvider,
      selectedIndex: el('source-select').selectedIndex,
      items: describeSources(sources, currentProvider, dependencies.sourceHealth, environment),
    };
  }
  function switchTime() {
    const target = dependencies.cast?.target?.(video) || video;
    return (
      addonFailureTime ??
      (Number.isFinite(target?.currentTime) && target.currentTime > 0
        ? target.currentTime
        : requestedStart)
    );
  }
  function selectSource(index) {
    if (!activeMedia || !Number.isInteger(index) || !sources[index] || resolving) return false;
    if (addonRetryAt > environment.Date.now()) {
      status(
        'El proveedor pidió esperar ' +
          Math.ceil((addonRetryAt - environment.Date.now()) / 1000) +
          ' s antes de cambiar de fuente.',
        true,
      );
      return false;
    }
    manualSourceChoice = true;
    const selected = sources[index];
    if (selected.provider === 'movy' && dependencies.sources.quality)
      dependencies.preferences.set('quality', 'movy:' + dependencies.sources.quality(selected));
    mount(index, switchTime(), generation, progressCallback);
    return true;
  }
  function chooseSourceConnection(index, kind) {
    if (!activeMedia || !Number.isInteger(index) || index < 0 || index >= sources.length)
      return false;
    const layers = sources[index].transports || [];
    const selected = layers.find((item) => item.kind === kind);
    if (!selected) return false;
    const target = dependencies.cast?.target?.(video) || video;
    const time =
      Number.isFinite(target?.currentTime) && target.currentTime > 0
        ? target.currentTime
        : requestedStart;
    manualSourceChoice = true;
    mount(index, time, generation, progressCallback, 0, [
      selected,
      ...layers.filter((item) => item !== selected),
    ]);
    return true;
  }
  function getPlaybackState() {
    if (!activeMedia) return null;
    return (
      dependencies.resume?.sanitize({
        resumeSource: resumeSourceKey(sources[Number(el('source-select').value)], sources),
        provider:
          sources[Number(el('source-select').value)]?.provider ||
          currentProvider ||
          el('provider-select').value,
        audio: dependencies.preferences.get('audio'),
        subtitle: subtitleChoice,
        subtitlePreference: dependencies.preferences.get('subtitle'),
        autoSubtitles: dependencies.preferences.get('autoSubtitles'),
        showOtherSubtitleLanguages: dependencies.preferences.get('showOtherSubtitleLanguages'),
        offset: Number(el('subtitle-offset').value),
        rate: (Number(el('subtitle-rate').value) || 100) / 100,
        appearance: dependencies.captions.getAppearance?.(),
      }) || null
    );
  }
  function notifySettings() {
    if (activeMedia && settingsCallback) settingsCallback(getPlaybackState());
  }
  function restoreSettings(state) {
    if (!state) {
      el('auto-subtitles').checked = dependencies.preferences.get('autoSubtitles') !== false;
      el('subtitle-show-other-languages').checked =
        dependencies.preferences.get('showOtherSubtitleLanguages') === true;
      el('subtitle-preference').value = '';
      subtitleLanguageOptions();
      return;
    }
    if (state.audio) dependencies.preferences.set('audio', state.audio);
    for (const [key, value] of Object.entries({
      subtitle: state.subtitlePreference,
      autoSubtitles: state.autoSubtitles,
      showOtherSubtitleLanguages: state.showOtherSubtitleLanguages,
      provider: state.provider,
    }))
      dependencies.preferences.set(key, value);
    el('provider-select').value = state.provider;
    el('control-provider-select').value = state.provider;
    el('auto-subtitles').checked = state.autoSubtitles;
    el('subtitle-preference').value = '';
    el('subtitle-show-other-languages').checked = state.showOtherSubtitleLanguages;
    subtitleLanguageOptions();
    dependencies.captions.restore?.(state.appearance);
    el('subtitle-offset').value = state.offset;
    el('subtitle-rate').value = state.rate * 100;
    dependencies.captions.rememberOffset(activeMedia, activeEpisode, state.offset);
    dependencies.captions.rememberRate?.(activeMedia, activeEpisode, state.rate);
    dependencies.captions.describeOffset();
  }
  function status(
    message,
    error = false,
    provider = currentProvider || el('provider-select').value,
  ) {
    dependencies.servers?.message?.(message, error);
    dependencies.controls?.current?.setBusy(
      error ? '' : /^Reproduciendo|^Video listo|^Terminaste/.test(message) ? '' : message,
    );
    el('diagnostics').hidden = !error;
    const link = el('movy-external');
    if (link) {
      const page = error && provider === 'movy' ? movyPage(activeMedia) : '';
      link.hidden = !page;
      if (el('vidy-fallback')) el('vidy-fallback').hidden = !page;
      if (page) link.href = page;
      else link.removeAttribute('href');
    }
    el('diagnostic-message').textContent = error ? message : '';
    el('diagnostic-alternative').textContent =
      error && nextAioStreamsSource() >= 0
        ? `Otra fuente de ${personalAddons[keptAddon()].name}`
        : 'Cambiar fuente';
    el('player-status').textContent = message;
    el('player-status').classList.toggle('error', error);
  }
  function subStatus(message, error = false) {
    dependencies.settings?.refresh?.();
    el('subtitle-status').textContent = message;
    el('subtitle-status').classList.toggle('error', error);
  }
  function safeURL(value) {
    if (dependencies.sources.normalizeUrl) return dependencies.sources.normalizeUrl(value);
    try {
      const u = new environment.URL(value);
      return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
    } catch {
      return '';
    }
  }
  function appendSources(additional, token, provider, lookup, additionalSubtitles = []) {
    if (
      lookup !== sourceLookup ||
      provider !== currentProvider ||
      token !== generation ||
      !Array.isArray(additional)
    )
      return;
    const knownSubtitles = new Set(subtitles.map((item) => item.url));
    const newSubtitles = additionalSubtitles
      .map((item) => ({ ...item, url: safeURL(item.url) }))
      .filter((item) => item.url && !knownSubtitles.has(item.url) && knownSubtitles.add(item.url));
    if (newSubtitles.length) {
      subtitles.push(...newSubtitles);
      subtitleOptions();
    }
    const known = new Set(sources.map((source) => source.url)),
      added = viableSources(additional)
        .map((source) => ({ ...source, url: safeURL(source.url) }))
        .filter((source) => source.url && !known.has(source.url) && known.add(source.url));
    if (!added.length) return;
    const first = sources.length;
    sources.push(...added);
    for (const [index, source] of added.entries()) {
      const option = environment.document.createElement('option');
      option.value = String(first + index);
      option.textContent =
        (source.server || 'Fuente ' + (first + index + 1)) +
        (source.quality ? ' · ' + source.quality : '');
      el('source-select').append(option);
    }
    dependencies.settings?.refresh?.();
    const active = sources[Number(el('source-select').value)];
    if (active?.provider === 'movy' && hls) renderMovyQuality(active, hls);
    upgradeQuality(added, first, token);
    announceSources();
  }
  function bySize(list) {
    return [...list].sort(
      (a, b) => (a.details?.bytes || Infinity) - (b.details?.bytes || Infinity),
    );
  }
  function rankPlaybackSources(provider, list) {
    const viable = viableSources(list);
    const manual = viable.filter((s) => s.quality === unknownQuality);
    return [
      ...rankAutomatic(
        provider,
        viable.filter((s) => s.quality !== unknownQuality),
      ),
      ...manual,
    ];
  }
  function rankAutomatic(provider, list) {
    const ranked = rankBase(provider, list);
    if (playbackProfile() === 'saving') return bySize(ranked);
    const previous =
      playbackProfile() !== 'quality' &&
      (!dependencies.preferences.get('quality') ||
        dependencies.preferences.get('quality') === 'auto')
        ? dependencies.preferences.seriesSource?.(activeMedia, provider)
        : null;
    return prioritize(ranked, provider, dependencies.sourceHealth, environment, previous);
  }
  function rankBase(provider, list) {
    let ordered = dependencies.sourceHealth?.orderSources(provider, list) || list;
    if (usesTorBoxTransport(provider) && ordered.length > 1) {
      ordered = describeSources(ordered, provider, dependencies.sourceHealth, environment)
        .sort((a, b) => b.score - a.score)
        .map((row) => ordered[row.index]);
    }
    const quality = dependencies.sources.quality;
    const languageRank = dependencies.sources.languageRank;
    const selected = dependencies.preferences.get('quality');
    if (
      usesTorBoxTransport(provider) ||
      playbackProfile() !== 'quality' ||
      (selected && selected !== 'auto' && !(provider !== 'movy' && /^movy:\d+$/.test(selected))) ||
      !quality ||
      !languageRank
    )
      return ordered;
    return [...ordered].sort(
      (a, b) => languageRank(a) - languageRank(b) || quality(b) - quality(a),
    );
  }
  function movyVariants(source) {
    if (source?.provider !== 'movy' || source.type !== 'hls') return [];
    const quality = dependencies.sources.quality;
    if (!quality) return [];
    const seen = new Set();
    return sources
      .map((item, index) => ({ item, index, height: quality(item) }))
      .filter(
        ({ item, height }) =>
          item.provider === 'movy' &&
          item.type === 'hls' &&
          item.server === source.server &&
          item.language === source.language &&
          height > 0 &&
          !seen.has(height) &&
          seen.add(height),
      )
      .sort((a, b) => b.height - a.height);
  }
  function renderMovyQuality(source, instance) {
    if (instance.levels.length !== 1) return false;
    const variants = movyVariants(source);
    if (variants.length < 2) return false;
    options(el('quality-select'), [
      ['-1', 'Automática · según conexión'],
      ...variants.map(({ item, index }) => ['source:' + index, 'Fija · ' + item.quality]),
    ]);
    el('quality-select').disabled = false;
    const wanted = dependencies.preferences.get('quality');
    const fixed = variants.find(({ height }) => wanted === 'movy:' + height);
    el('quality-select').value = fixed ? 'source:' + fixed.index : '-1';
    dependencies.settings?.refresh?.();
    return true;
  }
  function upgradeQuality(added, first, token) {
    if (
      playbackProfile() !== 'quality' ||
      manualSourceChoice ||
      dependencies.cast?.isRemote?.(video)
    )
      return;
    if (video?.paused && video.readyState >= 2) return;
    const selectedQuality = dependencies.preferences.get('quality');
    if (
      selectedQuality &&
      selectedQuality !== 'auto' &&
      !(currentProvider !== 'movy' && /^movy:\d+$/.test(selectedQuality))
    )
      return;
    const quality = dependencies.sources.quality;
    const languageRank = dependencies.sources.languageRank;
    if (!quality || !languageRank) return;
    const active = sources[Number(el('source-select').value)];
    if (!active) return;
    const currentQuality = video?.videoHeight || quality(active);
    const candidate = added
      .map((source, index) => ({ source, index: first + index }))
      .filter(
        ({ source }) =>
          source.quality !== unknownQuality &&
          !triedSources.has(source.url) &&
          languageRank(source) <= languageRank(active) &&
          quality(source) > currentQuality,
      )
      .sort(
        (a, b) =>
          languageRank(a.source) - languageRank(b.source) || quality(b.source) - quality(a.source),
      )[0];
    if (!candidate) return;
    const time = video?.currentTime > 0 ? video.currentTime : requestedStart;
    // Si la mejora falla, la fuente que ya reproducía sigue siendo un respaldo válido.
    if (playingSince) triedSources.delete(active.url);
    mount(candidate.index, time, token, progressCallback);
  }

  function listenAdditional(data, token, lookup) {
    const append = (items, subtitles) =>
      appendSources(items, token, data.provider, lookup, subtitles);
    if (data.subscribeAdditional) data.subscribeAdditional(append);
    else data.additional?.then(append);
  }
  function options(select, items) {
    select.replaceChildren();
    for (const [value, label] of items) {
      const o = environment.document.createElement('option');
      o.value = value;
      o.textContent = label;
      select.append(o);
    }
  }
  function subtitleContext() {
    const target = dependencies.cast?.target?.(video) || video,
      source = sources[Number(el('source-select').value)] || {},
      level = hls?.levels?.[hls.currentLevel] || hls?.levels?.[0];
    return {
      media: activeMedia,
      episode: activeEpisode,
      source,
      duration: target?.duration,
      fps: source.fps || source.frameRate || level?.frameRate,
      preference: dependencies.preferences.get('subtitle'),
      saved: dependencies.subtitleMemory?.get(activeMedia, activeEpisode),
    };
  }
  function subtitleOptions() {
    const ranked =
      dependencies.subtitleMatch?.rank(subtitles, subtitleContext()) ||
      subtitles.map((sub, index) => ({ sub, index }));
    options(el('subtitle-select'), [
      ['', 'Desactivados'],
      ...nuveSubtitles.map(({ number, label, supported }) => [
        'nuve:' + number,
        label + ' · Integrado' + (supported ? '' : ' (sin soporte)'),
      ]),
      ...ranked
        .filter(
          ({ sub }) =>
            el('subtitle-show-other-languages').checked ||
            sub.source === 'local' ||
            dependencies.subtitleMatch?.isSpanish(sub),
        )
        .map(({ sub, index, label }) => [
          String(index),
          (sub.label || sub.language || sub.lang || 'Subtítulos') + (label ? ' · ' + label : ''),
        ]),
    ]);
    const selected = pendingSubtitle || activeSubtitle;
    el('subtitle-select').value =
      nuveSubtitle || (selected ? String(subtitles.indexOf(selected)) : '');
    dependencies.settings?.refresh?.();
  }
  function activateSubtitle(sub) {
    activeSubtitle = sub;
    if (sub && activeMedia) {
      subtitleChoice = dependencies.resume?.subtitle(sub, activeMedia.imdb) || null;
      notifySettings();
    }
    el('subtitle-select').value = sub ? String(subtitles.indexOf(sub)) : '';
    dependencies.cast?.update?.({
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
    dependencies.settings?.refresh?.();
  }
  function selectNuveSubtitle(track) {
    automaticStarted = true;
    restoringChoice = false;
    captionFlow++;
    subtitleSearchAbort?.abort();
    captionAbort?.abort();
    captionAbort = null;
    pendingSubtitle = null;
    catAbort?.abort();
    activateSubtitle(null);
    nuveSubtitle = 'nuve:' + track.number;
    el('subtitle-select').value = nuveSubtitle;
    el('subtitle-active').textContent = track.label + ' · Integrado';
    if (nativePlayback) clearCaptions();
    nuvePlayback?.subtitle(track.number);
  }
  function autoNuveSubtitles() {
    if (!nuvePlayback || !dependencies.preferences.get('autoSubtitles')) return false;
    const track = preferredNuveSubtitle(nuveSubtitles, dependencies.preferences.get('subtitle'));
    if (!track) return false;
    if (nuveSubtitle !== 'nuve:' + track.number) selectNuveSubtitle(track);
    return true;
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
    const value = dependencies.preferences.get('playbackProfile');
    return ['stable', 'saving', 'balanced', 'quality'].includes(value) ? value : 'balanced';
  }
  function profileLabel() {
    return {
      saving: 'Ahorro de datos',
      stable: 'Estable',
      balanced: 'Equilibrado',
      quality: 'Máxima calidad',
    }[playbackProfile()];
  }
  function hlsConfig(direct = false) {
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
    // En la capa directa un rechazo (CORS, 403) se informa sin reintentos largos.
    const loadPolicy = (timeToFirstByte, timeout, errors) =>
      direct
        ? {
            maxTimeToFirstByteMs: 6000,
            maxLoadTimeMs: timeout,
            timeoutRetry: retry(0, 0),
            errorRetry: retry(1, 500, 1000),
          }
        : {
            maxTimeToFirstByteMs: timeToFirstByte,
            maxLoadTimeMs: timeout,
            timeoutRetry: retry(errors[0], errors[1]),
            errorRetry: retry(errors[2], 1000),
          };
    return {
      ...settings,
      ...(mode === 'balanced' ? balancedBuffer(environment.navigator) : {}),
      backBufferLength: environment.navigator?.deviceMemory <= 4 ? 20 : 45,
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
      fragLoadPolicy: { default: loadPolicy(12000, 120000, [4, 500, 6]) },
      playlistLoadPolicy: { default: loadPolicy(12000, 30000, [3, 750, 4]) },
      manifestLoadPolicy: { default: loadPolicy(12000, 30000, [3, 750, 3]) },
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
    if (nativePlayback) {
      nativePlayback.cues(cues);
      return;
    }
    if (!captionTrack) captionTrack = v.addTextTrack('subtitles', 'Subtítulos', 'es');
    const offset = Math.max(-600, Math.min(600, Number(el('subtitle-offset').value) || 0));
    const width =
      v.getBoundingClientRect().width ||
      el('player').getBoundingClientRect().width ||
      environment.window.innerWidth;
    const size = Number(dependencies.captions?.getAppearance?.()?.size) || 26;
    const lineLimit = captionLineLimit(width, size);
    for (const cue of cues) {
      const rate = Math.max(0.85, Math.min(1.15, (Number(el('subtitle-rate').value) || 100) / 100));
      const mapped =
        dependencies.timing?.map(cue, offset, rate) ||
        (!dependencies.timing
          ? { start: Math.max(0, cue.start + offset), end: cue.end + offset, text: cue.text }
          : null);
      if (mapped && mapped.end > mapped.start)
        captionTrack.addCue(
          new environment.VTTCue(mapped.start, mapped.end, wrapCaptionText(mapped.text, lineLimit)),
        );
    }
    captionTrack.mode = 'showing';
    dependencies.controls?.current?.layoutCaptions();
  }
  function releaseMedia() {
    nativePlayback = null;
    const directButton = el('portable-torbox');
    directButton.hidden = true;
    directButton.onclick = null;
    const diagnosticButton = el('portable-diagnostic');
    diagnosticButton.hidden = true;
    diagnosticButton.onclick = null;
    el('player-shell').classList.remove('portable-player');
    nuveProbe?.abort();
    nuveProbe = null;
    nuvePlayback?.dispose();
    nuvePlayback = null;
    nuveSubtitles = [];
    nuveSubtitle = '';
    dependencies.aspectRatio?.detach();
    dependencies.controls?.unmount();
    catAbort?.abort();
    catAbort = null;
    for (const id of ['subtitle-search', 'subtitlecat-link']) el(id).disabled = false;
    captionAbort?.abort();
    captionAbort = null;
    clearCaptions();
    captionTrack = null;
    if (el('sync-warning')) el('sync-warning').hidden = true;
    if (el('sync-result')) el('sync-result').textContent = '';
    if (el('sync-apply')) el('sync-apply').hidden = true;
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
  let finishUsage, usageId;
  function stop() {
    finishUsage?.();
    portableAttempts.length = 0;
    pendingSubtitle = null;
    nextOffer = '';
    nextEpisode = null;
    notifySettings();
    settingsCallback = null;
    endedCallback = null;
    subtitleChoice = null;
    restoringChoice = false;
    resumeProvider = false;
    pinnedAddon = '';
    addonRefreshed = false;
    pendingTrack = null;
    serviceRetries = 0;
    environment.clearTimeout(serviceTimer);
    addonFailureTime = null;
    addonRetryAt = 0;
    aioStreamsRangeUnavailable = false;
    dependencies.servers?.clear?.();
    recoveryCause = '';
    lastSourceFailure = '';
    manualSourceChoice = false;
    workingTransports.clear();
    royalManifests.clear();
    currentProvider = '';
    playingSince = 0;
    healthyProviders = new Set();
    failedProviders = new Set();
    captionFlow++;
    dependencies.cast?.clear?.();
    environment.clearTimeout(stallTimer);
    environment.clearTimeout(loadTimer);
    environment.clearInterval(watchdogTimer);
    watchdogTimer = null;
    environment.clearInterval(nextTimer);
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
    dependencies.preferences.selectSeries?.(null);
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
    announceSources();
  }
  async function loadSubtitleCues(candidate, signal) {
    if (candidate.cues) return candidate.cues;
    if (candidate.source === 'subtitlecat') {
      const result = await dependencies.subtitleCat.load(candidate.path, signal);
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
    const response = await environment.fetch(candidate.url, {
      signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(10000)]),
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
      text = new environment.TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new environment.TextDecoder(
        /macroman/i.test(candidate.encoding || '') ? 'macintosh' : 'windows-1252',
      ).decode(bytes);
    }
    signal?.throwIfAborted();
    candidate.cues = parseSubtitles(text);
    return candidate.cues;
  }
  async function captions(index, token, v, automatic = false, pool = subtitles) {
    if (nuveSubtitle) {
      if (automatic) return false;
      nuveSubtitle = '';
      nuvePlayback?.subtitle(null);
    }
    captionAbort?.abort();
    captionAbort = null;
    pendingSubtitle = null;
    if (index === '') {
      nativePlayback?.subtitle(null);
      clearCaptions();
      activateSubtitle(null);
      subStatus('Subtítulos desactivados.');
      return false;
    }
    const sub = subtitles[Number(index)];
    if (!sub) return false;
    const controller = new environment.AbortController();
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
      if (automatic && dependencies.subtitleMatch) {
        const result = await dependencies.subtitleMatch.select(
          pool,
          subtitleContext(),
          (candidate, signal) =>
            loadSubtitleCues(
              candidate,
              environment.AbortSignal.any([signal, environment.AbortSignal.timeout(10000)]),
            ),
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
        assessment = dependencies.subtitleMatch?.assess(candidate, subtitleContext(), cues);
      }
      if (!valid()) return false;
      installCues(cues, v);
      activateSubtitle(candidate);
      subtitleOptions();
      dependencies.subtitleMemory?.remember(activeMedia, activeEpisode, {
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

  function configureSubtitleSelection(v, source, token) {
    el('subtitle-select').onchange = () => {
      if (el('sync-result')) el('sync-result').textContent = '';
      if (el('sync-apply')) el('sync-apply').hidden = true;
      pendingTrack = null;
      const selected = el('subtitle-select').value;
      if (selected.startsWith('nuve:')) {
        const track = nuveSubtitles.find(({ number }) => selected === 'nuve:' + number);
        if (track) {
          subtitleChoice = {
            enabled: true,
            source: 'embedded',
            label: track.label,
            lang: languageTag(track.lang),
            forced: !!track.forced,
          };
          selectNuveSubtitle(track);
          notifySettings();
        }
        return;
      }
      restoringChoice = false;
      if (el('subtitle-select').value === '') {
        subtitleChoice = { enabled: false };
        notifySettings();
      }
      automaticStarted = true;
      captionFlow++;
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      dependencies.cast?.update?.({
        source,
        subtitles,
        selectedSubtitle: el('subtitle-select').value,
        media: activeMedia,
        episode: activeEpisode,
        video: v,
      });
      return captions(el('subtitle-select').value, token, v);
    };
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
      `${dimensions} · Buffer: ${Math.floor(ahead)} s · ${profileLabel()} · ${el('quality-select').disabled ? el('quality-select').options[0]?.textContent || 'Calidad de la fuente' : el('quality-select').value === '-1' ? 'Calidad automática' : 'Calidad manual'}${currentTransport ? ' · Conexión actual: ' + LAYER_NAMES[currentTransport] : ''}${lastSourceFailure ? ' · Último fallo: ' + lastSourceFailure : ''}`;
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
  function transportHost(source) {
    try {
      const direct = source.transports?.find((entry) => entry.kind === 'direct');
      return currentProvider + '|' + new environment.URL(direct?.url || source.url).origin;
    } catch {
      return '';
    }
  }
  async function mount(
    index,
    start,
    token,
    onProgress,
    layer = 0,
    previousLayers = null,
    cdnAddress = null,
  ) {
    if (token !== generation) return;
    el('source-select').value = String(index);
    requestedStart = start;
    finishUsage?.();
    environment.clearTimeout(serviceTimer);
    addonFailureTime = null;
    addonRetryAt = 0;
    aioStreamsRangeUnavailable = false;
    environment.clearTimeout(stallTimer);
    environment.clearTimeout(loadTimer);
    environment.clearInterval(watchdogTimer);
    watchdogTimer = null;
    const preservedCues = nuveSubtitle ? [] : [...captionCues];
    pendingTrack =
      nuveSubtitles.find(({ number }) => nuveSubtitle === 'nuve:' + number) ?? pendingTrack;
    sourceGeneration++;
    const sourceTicket = sourceGeneration;
    playingSince = 0;
    releaseMedia();
    const source = sources[index];
    dependencies.servers?.mount?.(currentProvider, source);
    if (source && !source.provider) source.provider = currentProvider;
    if (!source) {
      status('No hay una fuente válida para reproducir.', true);
      return;
    }
    triedSources.add(source.url);
    const preferLatAddFile =
      source.provider === 'lat_add' &&
      source.transports?.some((item) => signedAddonFile(source, item, environment));
    const preferredTransport = preferLatAddFile
      ? 'signed'
      : workingTransports.get(transportHost(source));
    const layers =
        previousLayers ||
        (Array.isArray(source.transports)
          ? [...source.transports].sort(
              (a, b) =>
                Number(b.kind === preferredTransport) - Number(a.kind === preferredTransport),
            )
          : null),
      transport = layers ? layers[layer] : null;
    if (layers && !transport) {
      recoveryCause = 'Esta fuente solo se puede ver por FrameXTV, que está desactivado.';
      status(recoveryCause + ' Probando otra fuente…');
      recover(index, start, token, onProgress);
      return;
    }
    const nuveFile = signedAddonFile(source, transport, environment);
    const addonName = personalAddons[source.provider]?.name || 'Nuve+';
    const aioStreams = usesTorBoxTransport(source.provider);
    const desktop = environment.window.frangaflixDesktop;
    if (desktop?.geometry && nuveFile && (source.provider === 'nuve' || aioStreams)) {
      const attempt = aioStreams
        ? {
            conexion: cdnAddress ? 'torbox_directo' : 'pages',
            fuente: index + 1,
            inicio: start,
            fase: 'loading',
            cortesBufer: 0,
          }
        : null;
      if (attempt) {
        portableAttempts.push(attempt);
        if (portableAttempts.length > 8) portableAttempts.shift();
      }
      currentLayer = layer;
      currentTransport = cdnAddress ? 'direct' : transport.kind;
      addonFailureTime = start;
      const shell = el('player-shell');
      shell.classList.add('portable-player');
      shell.hidden = false;
      el('player-toolbar').hidden = true;
      el('player').hidden = false;
      el('source-select').value = String(index);
      options(el('quality-select'), [['-1', 'Calidad fija de esta fuente']]);
      options(el('audio-select'), [['-1', 'Predeterminado']]);
      el('quality-select').disabled = true;
      el('audio-select').disabled = true;
      el('audio-select').onchange = null;
      dependencies.cast?.clear?.();
      status(`Preparando ${cdnAddress ? 'TorBox directo' : addonName}…`);
      let trackSignature;
      const session = createPortablePlayback(
        environment,
        desktop,
        {
          address: nuveFile.href,
          cdnAddress,
          aiostreams: aioStreams,
          start,
          audio: dependencies.preferences.get('audio'),
          captions: dependencies.preferences.get('autoSubtitles')
            ? dependencies.preferences.get('subtitle')
            : 'off',
        },
        {
          appearance: () => ({
            ...dependencies.captions?.getAppearance?.(),
            offset: Number(el('subtitle-offset').value),
            subtitleRate: Number(el('subtitle-rate').value) / 100,
          }),
          aspect: () => dependencies.aspectRatio?.value?.(),
          ready() {
            dependencies.servers?.connected?.(currentProvider, source);
            status(`Reproduciendo ${cdnAddress ? 'TorBox directo' : addonName}`);
          },
          progress(position, duration) {
            if (position > 0) addonFailureTime = position;
            onProgress(position, duration);
            streamInfo();
          },
          diagnostic(data) {
            if (!attempt) return;
            Object.assign(attempt, {
              fase: data.phase,
              segundoVideo: Math.round(data.position * 10) / 10,
              ancho: data.width,
              alto: data.height,
              bufferSegundos: Math.round(data.buffer * 10) / 10,
              lectura: data.lectura,
            });
            if (data.stalled) attempt.cortesBufer++;
          },
          restart(position) {
            void mount(index, position, token, onProgress, layer, layers, cdnAddress);
          },
          tracks(entries, audio, subtitle) {
            const signature = JSON.stringify([entries, audio, subtitle]);
            if (signature === trackSignature) return;
            trackSignature = signature;
            const sound = entries.filter((track) => track.type === 'audio').map(portableTrack);
            nuveSubtitles = entries.filter((track) => track.type === 'sub').map(portableTrack);
            const caption = nuveSubtitles.find(({ number }) => number === subtitle);
            nuveSubtitle = caption ? 'nuve:' + caption.number : '';
            if (caption) el('subtitle-active').textContent = caption.label + ' · Integrado';
            options(
              el('audio-select'),
              sound.length
                ? sound.map(({ number, label }) => [String(number), label])
                : [['-1', 'Predeterminado']],
            );
            el('audio-select').disabled = sound.length < 2;
            if (sound.some(({ number }) => number === audio))
              el('audio-select').value = String(audio);
            el('audio-select').onchange = () => {
              const selected = sound.find(
                ({ number }) => String(number) === el('audio-select').value,
              );
              if (!selected) return;
              dependencies.preferences.set('audio', selected.language);
              notifySettings();
              session.audio(selected.number);
            };
            subtitleOptions();
          },
          finish(phase, duration) {
            if (attempt) attempt.fase = phase;
            session.dispose();
            if (phase === 'error')
              status(
                cdnAddress
                  ? 'El reproductor portable no pudo abrir o continuar el enlace directo de TorBox.'
                  : `El reproductor portable no pudo abrir o continuar esta fuente de ${addonName}.`,
                true,
              );
            else if (phase === 'ended') {
              status('Terminaste la reproducción.');
              completePlayback(duration);
            }
          },
        },
      );
      nativePlayback = session;
      nuvePlayback = session;
      video = session.surface;
      el('player').replaceChildren(video);
      dependencies.controls?.mount(video, activeMedia, activeEpisode, start, { native: true });
      video.addEventListener('click', () => dependencies.controls?.current?.toggle());
      configureSubtitleSelection(video, source, token);
      if (aioStreams) {
        const diagnosticButton = el('portable-diagnostic');
        if (desktop.copyDiagnostic) {
          diagnosticButton.hidden = false;
          diagnosticButton.textContent = 'Copiar diagnóstico portable';
          diagnosticButton.onclick = async () => {
            const copied = await desktop
              .copyDiagnostic(
                JSON.stringify(
                  {
                    version: 'FGX-110-portable',
                    motor: 'mpv',
                    proveedor: source.provider,
                    id: activeMedia.id,
                    tipo: activeMedia.type,
                    pruebas: portableAttempts,
                  },
                  null,
                  2,
                ),
              )
              .catch(() => false);
            if (sourceTicket === sourceGeneration)
              diagnosticButton.textContent = copied ? 'Diagnóstico copiado' : 'Reintentar copia';
          };
        }
        const directButton = el('portable-torbox');
        const dialog = el('portable-torbox-dialog');
        const input = el('portable-torbox-address');
        directButton.hidden = false;
        directButton.textContent = cdnAddress ? 'Volver a Pages' : 'Probar TorBox directo';
        directButton.onclick = () => {
          if (cdnAddress) {
            void mount(index, 0, token, onProgress, layer, layers);
            return;
          }
          input.value = '';
          dialog.showModal();
        };
        el('portable-torbox-form').onsubmit = (event) => {
          event.preventDefault();
          const address = input.value.trim();
          if (!address || sourceTicket !== sourceGeneration) return;
          dialog.close();
          input.value = '';
          void mount(index, 0, token, onProgress, layer, layers, address);
        };
        el('portable-torbox-cancel').onclick = () => dialog.close();
        dialog.onclose = () => (input.value = '');
      }
      announceSources();
      subtitleOptions();
      notifySettings();
      streamInfo();
      session.start();
      return;
    }
    const declaredMkv = source.type === 'mkv';
    let inspected;
    if (nuveFile && (!declaredMkv || aioStreams)) {
      status(`Identificando el formato de la fuente de ${addonName}…`);
      const probe = new environment.AbortController();
      nuveProbe = probe;
      try {
        inspected = await inspectNuveFile(
          nuveFile,
          probe.signal,
          environment,
          aioStreams ? 22000 : undefined,
        );
      } catch {
        // Cambiar de fuente o cerrar el reproductor cancela la inspección.
        return;
      }
      if (probe.signal.aborted || token !== generation || sourceTicket !== sourceGeneration) return;
      nuveProbe = null;
    }
    currentLayer = layer;
    currentTransport = transport?.kind || '';
    const playbackURL = inspected?.signedUrl || transport?.url || source.url,
      direct = transport?.kind === 'direct';
    const detectedMedia = aioStreams && ['mp4', 'hls'].includes(inspected?.format);
    const isNuveMkv = Boolean(
      nuveFile && ((declaredMkv && !detectedMedia) || ['mkv', 'webm'].includes(inspected?.format)),
    );
    subtitleOptions();
    el('player-toolbar').hidden = false;
    el('player-next').hidden = activeMedia?.type !== 'tv';
    el('player-shell').hidden = false;
    const v = environment.document.createElement('video');
    video = v;
    v.controls = true;
    v.playsInline = true;
    v.preload = 'auto';
    // Un MP4 directo sin CORS se reproduce igual; con crossOrigin el navegador lo bloquearía.
    if (!direct) v.crossOrigin = 'anonymous';
    v.setAttribute('aria-label', 'Reproductor de Frangaflix');
    v.setAttribute('controlsList', 'nofullscreen');
    el('player').replaceChildren(v);
    dependencies.aspectRatio?.attach(v);
    el('player').hidden = false;
    dependencies.cast?.update?.({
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
      dependencies.controls?.mount(
        v,
        activeMedia,
        activeMedia?.type === 'tv'
          ? dependencies.metadata
              ?.get?.(activeMedia)
              ?.episodes?.find(
                (e) => e.season === activeEpisode?.season && e.episode === activeEpisode?.episode,
              ) || activeEpisode
          : activeEpisode,
        start,
      );
    } catch {
      v.controls = true;
    }
    status(
      'Cargando video desde la fuente elegida' +
        (transport ? ' · conexión ' + LAYER_NAMES[transport.kind] : '') +
        '…',
    );
    el('source-select').value = String(index);
    announceSources();
    el('playback-profile').value = playbackProfile();
    options(el('quality-select'), [['-1', 'Automática · menos cortes']]);
    options(el('audio-select'), [['-1', 'Predeterminado']]);
    el('quality-select').disabled = true;
    el('audio-select').disabled = true;
    const current = () => token === generation && sourceTicket === sourceGeneration && video === v;
    notifySettings();
    streamInfo();
    let failed = false,
      lastPosition = start,
      nuveSeeking = false,
      lastMovementAt = environment.Date.now(),
      lastObservedTime = null,
      connectionRestarted = false;
    let lowerMovyVariant = () => null,
      reduceMovyQuality = () => false;
    const metric = {
      mountedAt: environment.Date.now(),
      firstPlayingAt: 0,
      playStartedAt: 0,
      playMs: 0,
      waitingAt: 0,
      rebufferCount: 0,
      rebufferMs: 0,
      recorded: false,
    };
    const pauseMetric = () => {
      const now = environment.Date.now();
      if (metric.playStartedAt) {
        metric.playMs += now - metric.playStartedAt;
        metric.playStartedAt = 0;
      }
      if (metric.waitingAt) {
        metric.rebufferMs += now - metric.waitingAt;
        metric.waitingAt = 0;
      }
    };
    let rangeStats;
    finishUsage = trackUsage(
      v,
      source,
      dependencies.account,
      environment,
      current,
      (message) => status(message, true),
      (activeMedia?.title || '').slice(0, 120) +
        (activeMedia?.type === 'tv' && activeEpisode?.episode
          ? ' · T' + activeEpisode.season + ' E' + activeEpisode.episode
          : ''),
      () => rangeStats?.(),
      usageId,
      activeMedia?.genres?.[0]?.name || activeMedia?.genres?.[0],
    );
    const recordQoE = (ok) => {
      if (metric.recorded && ok) return;
      const correctSuccess = metric.recorded && !ok;
      if (activeMedia?.type === 'tv' && dependencies.preferences.seriesSource) {
        const key = identity(
          source,
          describeSources([source], currentProvider, dependencies.sourceHealth, environment)[0],
        );
        const saved = dependencies.preferences.seriesSource(activeMedia, currentProvider);
        if (ok) dependencies.preferences.seriesSource(activeMedia, currentProvider, key);
        else if (saved && (key.id ? key.id === saved.id : key.profile === saved.profile))
          dependencies.preferences.seriesSource(activeMedia, currentProvider, null);
      }
      pauseMetric();
      if (ok && !v.paused && !v.ended) metric.playStartedAt = environment.Date.now();
      metric.recorded = true;
      dependencies.sourceHealth?.recordSource(currentProvider, source, {
        ok,
        correctSuccess,
        startupMs: metric.firstPlayingAt
          ? metric.firstPlayingAt - metric.mountedAt
          : environment.Date.now() - metric.mountedAt,
        rebufferCount: metric.rebufferCount,
        rebufferMs: metric.rebufferMs,
        playMs: metric.playMs,
        transport: transport?.kind,
      });
    };
    const fail = (reason, retryAt = 0, http = 0) => {
      if (!current() || failed || dependencies.cast?.isRemote?.(v)) return;
      failed = true;
      const time = !nuveSeeking && (v.currentTime > 0 || v.seeking) ? v.currentTime : lastPosition;
      if (isNuveMkv) {
        nuvePlayback?.dispose();
        nuvePlayback = null;
      }
      const code = v.error?.code;
      const failureReason =
        typeof reason === 'string'
          ? reason
          : inspected?.format === 'html'
            ? `El servidor de ${addonName} devolvió una página en lugar de un video.`
            : inspected?.upstreamStatus >= 400
              ? `El servidor de ${addonName} respondió HTTP ${inspected.upstreamStatus}.`
              : code === 3
                ? 'La fuente falló al decodificar el video.'
                : code === 4
                  ? 'El formato de esta fuente no es compatible.'
                  : code === 2
                    ? 'Falló la descarga de esta fuente.'
                    : 'El servidor no respondió a tiempo.';
      const label = String(source.server || currentProvider || 'Fuente').slice(0, 100);
      const quality = String(source.quality || '').slice(0, 40);
      lastSourceFailure = `${label}${quality ? ' · ' + quality : ''} · conexión ${LAYER_NAMES[transport?.kind] || 'original'}: ${failureReason}`;
      streamInfo();
      environment.clearInterval(watchdogTimer);
      watchdogTimer = null;
      if (
        !(source.provider === 'movy' && http === 403) &&
        !(aioStreams && (retryAt || http)) &&
        layers &&
        layer + 1 < layers.length &&
        !(isNuveMkv && source.provider === 'lat_add')
      ) {
        // Otra capa de la misma fuente, en el mismo minuto, antes de cambiar de fuente.
        status(
          'La conexión ' +
            LAYER_NAMES[transport.kind] +
            ' no respondió. Probando la conexión ' +
            LAYER_NAMES[layers[layer + 1].kind] +
            ' de la misma fuente…',
        );
        mount(index, time, token, onProgress, layer + 1, layers);
        return;
      }
      finishUsage?.(true);
      recordQoE(false);
      recoveryCause = failureReason;
      if (keptAddon()) addonFailureTime = time;
      addonRetryAt = retryAt;
      status(recoveryCause + ' Probando otra fuente…');
      recover(index, time, token, onProgress, false, http);
    };
    const armStartupTimeout = (delay) => {
      environment.clearTimeout(loadTimer);
      loadTimer = environment.setTimeout(() => {
        if (current() && !failed && (nuveSeeking || v.readyState < 2))
          fail('La fuente no pudo cargar el video a tiempo.');
      }, delay);
    };
    const signedStartupTimeout =
      (source.provider === 'movy' && !direct) || isNuveMkv ? 45000 : SOURCE_LOAD_TIMEOUT_MS;
    const networkProgress = (event) => {
      if (!current() || failed || metric.firstPlayingAt || !(event.loaded > 0)) return;
      const remaining = MAX_STARTUP_MS - (environment.Date.now() - metric.mountedAt);
      if (remaining <= 0) return;
      armStartupTimeout(
        Math.min(direct ? DIRECT_LOAD_TIMEOUT_MS : signedStartupTimeout, remaining),
      );
    };
    armStartupTimeout(direct ? DIRECT_LOAD_TIMEOUT_MS : signedStartupTimeout);
    // Observe playback itself, including freezes without a waiting/error event.
    watchdogTimer = environment.setInterval(() => {
      if (!current() || failed || dependencies.cast?.isRemote?.(v)) return;
      const now = environment.Date.now(),
        time = v.currentTime;
      if (nuveSeeking || v.paused || v.seeking || v.ended || environment.document.hidden) {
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
        if (!current() || isNuveMkv) return;
        if (start > 0 && Number.isFinite(v.duration))
          v.currentTime = Math.min(start, Math.max(0, v.duration - 1));
        (dependencies.cast?.isRemote?.(v) ? Promise.resolve() : v.play()).catch(() => {
          if (current()) status('Video listo. Tocá ▶ en el reproductor para empezar.');
        });
      },
      { once: true },
    );
    v.addEventListener('playing', () => {
      if (dependencies.cast?.isRemote?.(v)) {
        v.pause();
        return;
      }
      if (!current() || failed || nuveSeeking) return;
      if (transport?.kind && transportHost(source))
        workingTransports.set(transportHost(source), transport.kind);
      if (source.provider === 'lat_add' || aioStreams) pinnedAddon = source.provider;
      dependencies.servers?.connected?.(currentProvider, source);
      const now = environment.Date.now();
      playingSince = now;
      if (!metric.firstPlayingAt) metric.firstPlayingAt = now;
      if (metric.waitingAt) {
        metric.rebufferMs += now - metric.waitingAt;
        metric.waitingAt = 0;
      }
      metric.playStartedAt = now;
      environment.clearTimeout(loadTimer);
      environment.clearTimeout(stallTimer);
      if (current())
        status(
          el('quality-select').value === '-1'
            ? 'Reproduciendo. La calidad se adapta para evitar cortes.'
            : 'Reproduciendo con la calidad elegida.',
        );
    });
    v.addEventListener('waiting', () => {
      if (!current() || failed || dependencies.cast?.isRemote?.(v)) return;
      if (metric.playStartedAt) {
        metric.playMs += environment.Date.now() - metric.playStartedAt;
        metric.playStartedAt = 0;
      }
      if (metric.firstPlayingAt && !metric.waitingAt) {
        metric.waitingAt = environment.Date.now();
        metric.rebufferCount++;
      }
      playingSince = 0;
      if (!current()) return;
      if (isNuveMkv && (nuveSeeking || v.seeking)) {
        status(`Buscando el minuto en ${addonName}…`);
        return;
      }
      status(
        isNuveMkv
          ? `Cargando video de ${addonName}…`
          : el('quality-select').value === '-1'
            ? 'Cargando buffer… Ajustando la calidad para continuar.'
            : 'Cargando buffer… Se mantiene la calidad elegida.',
      );
      if (hls) {
        const level = Number(hls.currentLevel);
        if (el('quality-select').value === '-1' && Number.isFinite(level) && level > 0)
          hls.nextAutoLevel = level - 1;
        const stalledAt = v.currentTime;
        environment.clearTimeout(stallTimer);
        stallTimer = environment.setTimeout(
          () => {
            if (
              !current() ||
              v.paused ||
              environment.document.hidden ||
              Math.abs(v.currentTime - stalledAt) > 0.25
            )
              return;
            if (reduceMovyQuality()) return;
            status('Reanudando la conexión sin cambiar de fuente…');
            hls.startLoad(Number.isFinite(v.currentTime) ? v.currentTime : -1);
            stallTimer = environment.setTimeout(() => {
              if (
                current() &&
                !v.paused &&
                !v.seeking &&
                !environment.document.hidden &&
                v.readyState < 3
              )
                fail();
            }, 15000);
          },
          lowerMovyVariant() && metric.firstPlayingAt
            ? 4000
            : v.seeking && metric.firstPlayingAt
              ? 5000
              : 10000,
        );
        return;
      }
      environment.clearTimeout(stallTimer);
      stallTimer = environment.setTimeout(() => {
        if (current() && !v.paused && (!isNuveMkv || (!nuveSeeking && !v.seeking))) fail();
      }, 30000);
    });
    if (!isNuveMkv) v.addEventListener('error', fail);
    const drift = syncMonitor();
    v.addEventListener('timeupdate', () => {
      if (dependencies.cast?.isRemote?.(v)) return;
      if (current() && !failed && !nuveSeeking && Number.isFinite(v.currentTime)) {
        if (!v.seeking) lastPosition = v.currentTime;
        const warning = el('sync-warning');
        if (warning)
          warning.hidden = !drift(
            v.currentTime,
            !v.seeking && !v.paused && captionTrack?.mode === 'showing'
              ? captionTrack.activeCues
              : null,
          );
        if (v.readyState >= 2) environment.clearTimeout(loadTimer);
        if (!v.seeking && v.readyState >= 3) environment.clearTimeout(stallTimer);
        if (
          playingSince &&
          environment.Date.now() - playingSince >= 45000 &&
          !v.paused &&
          !v.seeking &&
          v.readyState >= 2
        ) {
          if (aioStreams) {
            serviceRetries = 0;
            addonRefreshed = false;
          }
          if (!metric.recorded) recordQoE(true);
          if (!healthyProviders.has(currentProvider)) {
            healthyProviders.add(currentProvider);
            dependencies.sourceHealth?.record(currentProvider, true);
          }
        }
        if (!v.seeking && metric.firstPlayingAt) onProgress(v.currentTime, v.duration);
        streamInfo();
      }
    });
    v.addEventListener('progress', () => {
      if (current()) streamInfo();
    });
    configureSubtitleSelection(v, source, token);
    if (!preservedCues.length && subtitleChoice?.enabled && !activeSubtitle) {
      restoringChoice = true;
      automaticStarted = false;
    }
    let waitingForNuveSubtitles = isNuveMkv;
    let subtitleMetadataReady = v.readyState >= 1;
    const beginCaptions = () => {
      if (!current() || automaticStarted || waitingForNuveSubtitles) return;
      if (!restoringChoice && autoNuveSubtitles()) return;
      if (subtitleMetadataReady) {
        automaticStarted = true;
        void resumeCaptions(token, v);
      }
    };
    if (preservedCues.length) installCues(preservedCues, v);
    else if (!automaticStarted) {
      beginCaptions();
      if (!subtitleMetadataReady)
        v.addEventListener(
          'loadedmetadata',
          () => {
            subtitleMetadataReady = true;
            beginCaptions();
          },
          { once: true },
        );
    } else if (!pendingTrack) captions(el('subtitle-select').value, token, v);
    v.addEventListener('ended', () => {
      if (current()) {
        recordQoE(true);
        episodeEnded();
      }
    });
    if (aioStreams && inspected) {
      const http = inspected.upstreamStatus >= 400 ? inspected.upstreamStatus : inspected.http;
      if (http === 429) {
        fail(
          `El servidor limitó las solicitudes de video de ${addonName} (HTTP 429).`,
          environment.Date.now() + Math.max(1000, inspected.retryAfter ?? 3000),
        );
        return;
      }
      if (http === 503) {
        fail(
          `El servidor de ${addonName} no está disponible temporalmente (HTTP 503).`,
          environment.Date.now() + Math.max(1000, inspected.retryAfter ?? 4000),
          503,
        );
        return;
      }
      const probeFailure = aioStreamsProbeFailure(inspected).replaceAll('AIOStreams', addonName);
      if (probeFailure) {
        fail(probeFailure, 0, http);
        return;
      }
    }
    const isHLS =
      dependencies.sources.kind(source) === 'hls' || (aioStreams && inspected?.format === 'hls');
    if (isNuveMkv) {
      options(el('quality-select'), [['-1', 'Calidad fija de esta fuente']]);
      void import('./nuve-playback.js')
        .then(({ mountNuve }) => {
          if (!current() || failed) return;
          nuvePlayback = mountNuve(v, playbackURL, start, {
            provider: source.provider,
            rangeMode: inspected?.rangeMode,
            language: () => dependencies.preferences.get('audio'),
            audioTracks(tracks, selected) {
              if (!current() || failed) return;
              const languages = [
                ...new Set(tracks.flatMap((t) => audioLanguages(t.language || t.label))),
              ];
              source.details = {
                ...source.details,
                languages: languages.length ? languages : source.details?.languages,
                dual: languages.length > 1,
              };
              announceSources();
              options(
                el('audio-select'),
                tracks.map(({ number, label }) => [String(number), label]),
              );
              el('audio-select').disabled = tracks.length < 2;
              el('audio-select').value = String(selected.number);
              el('audio-select').onchange = () => {
                const track = tracks.find(
                  ({ number }) => String(number) === el('audio-select').value,
                );
                if (!current() || !track || dependencies.cast?.isRemote?.(v)) return;
                dependencies.preferences.set('audio', track.language);
                notifySettings();
                nuvePlayback?.audio(track.number);
              };
              dependencies.settings?.refresh?.();
            },
            subtitleTracks(tracks) {
              if (!current() || failed) return;
              source.details = {
                ...source.details,
                subtitles: tracks.some((track) => track.supported),
              };
              announceSources();
              nuveSubtitles = tracks;
              waitingForNuveSubtitles = false;
              subtitleOptions();
              const previousNuveSubtitle = pendingTrack;
              pendingTrack = null;
              const previous =
                previousNuveSubtitle &&
                tracks.find(
                  ({ label, lang, supported }) =>
                    supported !== false &&
                    label === previousNuveSubtitle.label &&
                    lang === previousNuveSubtitle.lang,
                );
              const saved =
                subtitleChoice?.source === 'embedded' && subtitleChoice.enabled
                  ? subtitleChoice
                  : null;
              const compatible = saved
                ? tracks.filter((t) => t.supported && !!t.forced === saved.forced)
                : [];
              const restored =
                saved &&
                (compatible.find(
                  (t) => t.label === saved.label && languageTag(t.lang) === languageTag(saved.lang),
                ) ||
                  matchingLanguage(compatible, saved.lang, (t) => t.lang));
              if (previous || restored) selectNuveSubtitle(previous || restored);
              else beginCaptions();
            },
            subtitleStatus: subStatus,
            replaceCues(cues) {
              if (nuveSubtitle) installCues(cues, v);
            },
            diagnostic(event, values) {
              if (!current() || failed) return;
              if (event === 'nuve_codecs_entrada') {
                source.details = {
                  ...source.details,
                  video: videoFormat(values.codecVideo),
                  audio: audioFormat(values.codecsAudio?.join(' ')),
                };
              }
              if (event === 'nuve_audio_preparado') {
                source.details = {
                  ...source.details,
                  conversion: !!(values.videoConvertido || values.audioConvertido),
                };
                announceSources();
              }
              if (event === 'nuve_video_compatible' && current() && !nuveSeeking) {
                armStartupTimeout(signedStartupTimeout);
                status(`Convirtiendo el video de ${addonName} para este navegador…`);
              }
            },
            rateLimited(until) {
              if (!current() || failed) return;
              const now = environment.Date.now();
              lastMovementAt = Math.max(lastMovementAt, until);
              environment.clearTimeout(stallTimer);
              if (nuveSeeking || !metric.firstPlayingAt) {
                const timeout = nuveSeeking ? NUVE_SEEK_TIMEOUT_MS : signedStartupTimeout;
                armStartupTimeout(timeout + Math.max(0, until - now));
              }
            },
            preparing(position, seeking) {
              if (!current() || failed) return;
              if (aioStreams && seeking)
                dependencies.controls?.current?.setPendingSeek?.(position, (at) => {
                  lastPosition = at;
                  nuvePlayback?.redirectSeek(at);
                });
              requestedStart = position;
              nuveSeeking = seeking;
              lastPosition = position;
              environment.clearTimeout(stallTimer);
              armStartupTimeout(seeking ? NUVE_SEEK_TIMEOUT_MS : signedStartupTimeout);
              status(
                seeking
                  ? `Buscando el minuto en ${addonName}…`
                  : `Preparando video y audio de ${addonName}…`,
              );
            },
            ready(autoplay) {
              if (!current() || failed) return;
              if (aioStreams) dependencies.controls?.current?.setPendingSeek?.(null);
              const wasSeeking = nuveSeeking;
              nuveSeeking = false;
              environment.clearTimeout(loadTimer);
              if (autoplay)
                v.play().catch(() => {
                  if (current()) status('Video listo. Tocá ▶ en el reproductor para empezar.');
                });
              else
                status(
                  wasSeeking ? 'Video listo. Reproducción en pausa.' : 'Pista de audio preparada.',
                );
            },
            failed(stage) {
              const reason = nuvePlaybackFailure(stage, addonName);
              const ranges = stage === 'lectura' ? nuvePlayback?.rangeStats?.() : null;
              if (ranges?.limiteSolicitudes?.agotado) {
                fail(
                  `El servidor de ${addonName} limitó las solicitudes de video (HTTP 429).`,
                  ranges.limiteSolicitudes.hasta,
                );
                return;
              }
              if (ranges?.esperaServicio?.agotado) {
                aioStreamsRangeUnavailable = aioStreams;
                fail(
                  nuveReadUnavailable(addonName, ranges.ultimo503),
                  ranges.esperaServicio.hasta,
                  503,
                );
                return;
              }
              const last = ranges?.bloques?.solicitudes ? ranges.bloques : ranges?.binario;
              const http = /^http_([345]\d{2})$/.exec(last?.ultimoFallo || '')?.[1];
              fail(
                http ? `${reason} Última respuesta de lectura: HTTP ${http}.` : reason,
                0,
                Number(http) || 0,
              );
            },
          });
          if (aioStreams) rangeStats = nuvePlayback.rangeStats;
        })
        .catch(() => fail(`No se pudo cargar el reproductor de ${addonName}.`));
    } else if (isHLS && environment.window.Hls?.isSupported()) {
      const instance = new environment.Hls({
        ...movyHlsConfig(source, hlsConfig(direct), transport?.kind === 'signed'),
        // Evita descargar el inicio antes de buscar el minuto guardado en loadedmetadata.
        startPosition: Math.max(0, Number(start) || 0),
        // Sólo datos recibidos renuevan el plazo; una conexión abierta no prueba avance.
        xhrSetup(xhr) {
          let loaded = 0;
          xhr.addEventListener('progress', (event) => {
            if (!(event.loaded > loaded)) return;
            loaded = event.loaded;
            networkProgress(event);
          });
        },
      });
      hls = instance;
      if (instance.pauseBuffering && instance.resumeBuffering) {
        const pauseLoading = () => {
          if (current() && v.paused && !v.seeking && metric.firstPlayingAt)
            instance.pauseBuffering();
        };
        const resumeLoading = () => {
          if (current()) instance.resumeBuffering();
        };
        v.addEventListener('pause', pauseLoading);
        v.addEventListener('play', resumeLoading);
        v.addEventListener('seeking', resumeLoading);
        v.addEventListener('seeked', pauseLoading);
      }
      let mediaRecoveries = 0,
        networkRecoveries = 0,
        slowMovySegments = 0;
      lowerMovyVariant = () => {
        if (
          source.provider !== 'movy' ||
          dependencies.preferences.get('quality') !== 'auto' ||
          el('quality-select').value !== '-1'
        )
          return null;
        const quality = dependencies.sources.quality;
        const currentHeight = quality?.(source) || 0;
        return movyVariants(source).find(({ height }) => height < currentHeight) || null;
      };
      reduceMovyQuality = () => {
        const lower = lowerMovyVariant();
        if (!lower || !current() || !metric.firstPlayingAt || v.paused || v.seeking) return false;
        const position = Number.isFinite(v.currentTime) ? v.currentTime : start;
        status('La conexión necesita menos datos. Cambiando a ' + lower.item.quality + '…');
        mount(lower.index, position, token, onProgress);
        return true;
      };
      if (environment.Hls.Events.FRAG_LOADED)
        instance.on(environment.Hls.Events.FRAG_LOADED, (_, data) => {
          if (!current() || !metric.firstPlayingAt || !lowerMovyVariant()) return;
          const started = Number(data?.stats?.loading?.start),
            ended = Number(data?.stats?.loading?.end),
            duration = Number(data?.frag?.duration);
          if (!(ended > started && duration > 0)) return;
          let ahead = 0;
          for (let i = 0; i < v.buffered.length; i++) {
            if (v.currentTime >= v.buffered.start(i) && v.currentTime <= v.buffered.end(i))
              ahead = v.buffered.end(i) - v.currentTime;
          }
          slowMovySegments =
            ended - started > duration * 800 && ahead < 12 ? slowMovySegments + 1 : 0;
          if (slowMovySegments >= 2) reduceMovyQuality();
        });
      instance.on(environment.Hls.Events.ERROR, (_, data) => {
        if (!current() || failed) return;
        const http = Number(data.response?.code || data.networkDetails?.status || 0);
        const unavailable = [401, 403, 404, 410].includes(http);
        const invalid = [
          'manifestParsingError',
          'manifestIncompatibleCodecsError',
          'levelParsingError',
        ].includes(data.details);
        if (
          source.provider === 'movy' &&
          transport?.kind === 'signed' &&
          http === 403 &&
          data.details === 'manifestLoadError' &&
          (data.networkDetails?.getResponseHeader?.('X-Movy-Stage') ??
            data.networkDetails?.headers?.get?.('X-Movy-Stage')) === 'proveedor'
        ) {
          if (deniedMovy.size >= 32) deniedMovy.delete(deniedMovy.keys().next().value);
          deniedMovy.set(source.url, environment.Date.now() + 180000);
          fail('Movy rechazó el acceso a la lista de video (HTTP 403).', 0, 403);
          return;
        }
        if (unavailable || invalid) {
          fail(
            unavailable
              ? 'La fuente rechazó el enlace o ya no está disponible (HTTP ' + http + ').'
              : 'La fuente entregó una lista de video inválida o incompatible.',
          );
          return;
        }
        if (
          source.provider === 'movy' &&
          !metric.firstPlayingAt &&
          data.details === 'fragParsingError'
        ) {
          fail('El servidor entregó un segmento que el reproductor no puede leer.');
          return;
        }
        if (!data.fatal) return;
        if (
          source.provider === 'movy' &&
          transport?.kind === 'signed' &&
          ['manifestLoadTimeOut', 'manifestLoadError'].includes(data.details)
        ) {
          fail(
            http
              ? 'Falló la lista de Movy (HTTP ' + http + ').'
              : 'La lista de Movy no respondió a tiempo.',
          );
          return;
        }
        if (data.type === environment.Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries++ < 2) {
          status('Recuperando reproducción…');
          instance.recoverMediaError();
          return;
        }
        if (
          !direct &&
          data.type === environment.Hls.ErrorTypes.NETWORK_ERROR &&
          networkRecoveries++ < 2
        ) {
          status('Reintentando conexión con el servidor…');
          environment.setTimeout(() => {
            if (current() && !failed)
              instance.startLoad(Number.isFinite(v.currentTime) ? v.currentTime : -1);
          }, networkRecoveries * 750);
          return;
        }
        const resource = /^frag/.test(data.details || '')
          ? 'el segmento de video'
          : /^key/.test(data.details || '')
            ? 'la clave de video'
            : /^(manifest|level|audioTrack|subtitleTrack)/.test(data.details || '')
              ? 'la lista de video'
              : 'el video';
        const networkReason =
          'No se pudo descargar ' +
          resource +
          (http >= 100 && http <= 599
            ? ' (HTTP ' + http + ').'
            : ' (sin respuesta HTTP del navegador).');
        fail(
          data.type === environment.Hls.ErrorTypes.MEDIA_ERROR
            ? 'La fuente falló al decodificar el video.'
            : networkReason,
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
        instance.autoLevelCapping =
          automatic && playbackProfile() === 'saving'
            ? 0
            : automatic && playbackProfile() === 'stable'
              ? cap
              : -1;
        instance.nextLevel = level;
        el('quality-select').value = String(level);
        dependencies.settings?.refresh?.();
        return true;
      };
      let royalChoices = [];
      const loadRoyalChoices = async () => {
        const alternatives = sources
          .map((item, index) => ({ item, index }))
          .filter(({ item }) => item !== source && item.type === 'hls')
          .slice(0, 6);
        royalManifests.set(source.url, Promise.resolve([...instance.levels]));
        const alternateLevels = await Promise.all(
          alternatives.map(async ({ item, index }) => {
            if (!royalManifests.has(item.url))
              royalManifests.set(item.url, readRoyalLevels(item, environment, abort.signal));
            return (await royalManifests.get(item.url)).map((level) => ({
              level,
              index,
              value: 'royal:' + index + ':' + level.width + 'x' + level.height,
            }));
          }),
        );
        if (!current()) return;
        const choices = new Map();
        for (const choice of [
          ...instance.levels.map((level, i) => ({ level, index, value: String(i) })),
          ...alternateLevels.flat(),
        ]) {
          const resolution = royalResolution(choice.level);
          if (resolution && !choices.has(resolution)) choices.set(resolution, choice);
        }
        if (choices.size < 2) return;
        royalChoices = [...choices.entries()].sort(([a], [b]) => a - b).map(([, choice]) => choice);
        const select = el('quality-select');
        const selected = royalChoices.find(({ value }) => value === select.value);
        const wanted = dependencies.preferences.get('quality');
        const fixed = royalChoices.find(
          ({ level, index: choiceIndex }) =>
            choiceIndex === index && wanted === level.width + 'x' + level.height,
        );
        options(select, [
          ['-1', 'Automática · según conexión'],
          ...royalChoices.map(({ level, value }) => [
            value,
            (royalResolution(level) >= 2160 ? '4K' : royalResolution(level) + 'p') +
              ' · ' +
              level.width +
              '×' +
              level.height,
          ]),
        ]);
        select.disabled = false;
        select.value = selected?.value || fixed?.value || '-1';
        dependencies.settings?.refresh?.();
        streamInfo();
      };
      instance.on(environment.Hls.Events.MANIFEST_PARSED, () => {
        if (!current()) return;
        const levels = instance.levels;
        const fixed = levels.length === 1;
        if (!renderMovyQuality(source, instance))
          options(
            el('quality-select'),
            levels.length
              ? [
                  [
                    '-1',
                    fixed
                      ? 'Calidad única · ' + levelLabel(levels[0])
                      : 'Automática · menos cortes',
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
        if (!(source.provider === 'movy' && levels.length === 1 && movyVariants(source).length > 1))
          el('quality-select').disabled = levels.length < 2;
        const wanted = dependencies.preferences.get('quality');
        const level = levels.findIndex(
          (l) =>
            wanted === String(l.width || 0) + 'x' + String(l.height || 0) ||
            wanted === String(l.height || l.width),
        );
        if (!(source.provider === 'movy' && fixed && movyVariants(source).length > 1))
          applyQuality(!fixed && wanted !== 'auto' && level >= 0 ? level : -1);
        if (source.provider === 'royal_champion') void loadRoyalChoices();
        status('Video encontrado. Preparando reproducción…');
        (dependencies.cast?.isRemote?.(v) ? Promise.resolve() : v.play()).catch(() => {
          if (current()) status('Video listo. Tocá ▶ en el reproductor para empezar.');
        });
      });
      if (environment.Hls.Events.LEVEL_LOADED)
        instance.on(environment.Hls.Events.LEVEL_LOADED, (_, data) => {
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
          dependencies.cast?.update?.({
            source,
            subtitles,
            selectedSubtitle: el('subtitle-select').value,
            media: activeMedia,
            episode: activeEpisode,
            video: v,
          });
        });
      instance.on(environment.Hls.Events.LEVEL_SWITCHED, () => {
        if (current()) streamInfo();
      });
      instance.on(environment.Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        if (!current() || dependencies.cast?.isRemote?.(v)) return;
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
        const wanted = dependencies.preferences.get('audio');
        const track =
          matchingLanguage(instance.audioTracks, wanted, (t) => t.lang || t.name) ||
          instance.audioTracks.find((t) => (t.lang || t.name) === wanted);
        const match = instance.audioTracks.indexOf(track);
        if (wanted && match >= 0) instance.audioTrack = match;
        el('audio-select').value = String(instance.audioTrack);
      });
      el('quality-select').onchange = () => {
        if (dependencies.cast?.isRemote?.(v)) return;
        if (current() && hls === instance) {
          const raw = el('quality-select').value;
          if (raw.startsWith('royal:')) {
            const choice = royalChoices.find(({ value }) => value === raw);
            if (!choice) return;
            dependencies.preferences.set('quality', choice.level.width + 'x' + choice.level.height);
            manualSourceChoice = true;
            triedSources.delete(source.url);
            mount(choice.index, v.currentTime > 0 ? v.currentTime : start, token, onProgress);
            return;
          }
          if (raw.startsWith('source:') && source.provider === 'movy') {
            const selectedIndex = Number(raw.slice(7));
            const variant = movyVariants(source).find(({ index }) => index === selectedIndex);
            if (!variant) return;
            dependencies.preferences.set('quality', 'movy:' + variant.height);
            manualSourceChoice = true;
            if (selectedIndex !== index) mount(selectedIndex, v.currentTime, token, onProgress);
            else dependencies.settings?.refresh?.();
            return;
          }
          if (!/^-?\d+$/.test(raw)) return;
          const level = Number(raw);
          if (!applyQuality(level)) return;
          if (source.provider === 'movy' && level === -1) manualSourceChoice = false;
          const selected = instance.levels[level];
          dependencies.preferences.set(
            'quality',
            level < 0 ? 'auto' : String(selected.width || 0) + 'x' + String(selected.height || 0),
          );
          streamInfo();
        }
      };
      el('audio-select').onchange = () => {
        if (dependencies.cast?.isRemote?.(v)) {
          dependencies.cast.setAudio(el('audio-select').value);
          return;
        }
        if (current() && hls === instance) {
          const index = Number(el('audio-select').value);
          instance.audioTrack = index;
          dependencies.preferences.set(
            'audio',
            instance.audioTracks[index]?.lang || instance.audioTracks[index]?.name || '',
          );
          notifySettings();
        }
      };
      instance.loadSource(playbackURL);
      instance.attachMedia(v);
    } else if (!isHLS || v.canPlayType('application/vnd.apple.mpegurl')) {
      options(el('quality-select'), [
        ['-1', isHLS ? 'Calidad administrada por el navegador' : 'Calidad fija de esta fuente'],
      ]);
      el('quality-select').disabled = true;
      dependencies.settings?.refresh();
      v.src = playbackURL;
      v.load();
    } else fail('Este navegador no admite el formato de esta fuente HLS.');
    el('playback-profile').onchange = () => {
      if (dependencies.cast?.isRemote?.(v)) return;
      const value = el('playback-profile').value;
      if (!['stable', 'saving', 'balanced', 'quality'].includes(value)) return;
      dependencies.preferences.set('playbackProfile', value);
      dependencies.preferences.set('quality', 'auto');
      const remoteVideo = dependencies.cast?.target?.(v) || v;
      const time =
        Number.isFinite(remoteVideo.currentTime) && remoteVideo.currentTime > 0
          ? remoteVideo.currentTime
          : start;
      const light =
        value === 'saving'
          ? sources.indexOf(bySize(sources.filter((s) => s.quality !== unknownQuality))[0])
          : index;
      mount(
        light >= 0 ? light : index,
        time,
        token,
        onProgress,
        light === index ? currentLayer : 0,
      );
    };
    el('source-select').onchange = () => selectSource(Number(el('source-select').value));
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
      el('subtitle-offset').value = dependencies.captions.getOffset(media, episode);
      el('subtitle-rate').value = (dependencies.captions.getRate?.(media, episode) || 1) * 100;
      dependencies.captions.describeOffset();
    }
    activeMedia = media;
    dependencies.preferences.selectSeries?.(media);
    activeEpisode = episode;
    usageId = settings.usageId;
    settingsCallback = settings.onSettings || null;
    endedCallback = settings.onEpisodeEnded || null;
    const resume = dependencies.resume?.sanitize(settings.resume);
    if (resume?.provider && dependencies.sources.setProviders) {
      const ticket = generation;
      let inventory;
      do {
        inventory = providerReady;
        await inventory;
        if (generation !== ticket) return;
      } while (inventory !== providerReady);
    }
    const canRestoreProvider =
      !resume?.provider ||
      (!pausedProvider(resume.provider) &&
        !isRetiredFrameProvider(resume.provider) &&
        [...el('provider-select').options].some((option) => option.value === resume.provider));
    const saved = canRestoreProvider ? resume : { ...resume, provider: '' };
    subtitleChoice = saved?.subtitle || null;
    restoringChoice = !!saved?.subtitle;
    resumeProvider = !!saved?.provider;
    restoreSettings(saved);
    const requestedProvider = settings.provider ?? (saved?.provider || el('provider-select').value);
    pinnedAddon = usesAddonRanges(requestedProvider) ? requestedProvider : '';
    requestedStart = Math.max(0, Number(start) || 0);
    progressCallback = onProgress;
    el('player-shell').hidden = false;
    el('player').hidden = false;
    announceSources();
    dependencies.servers?.begin?.(media, episode);
    const token = generation;
    const controller = new environment.AbortController();
    const lookup = ++sourceLookup;
    abort = controller;
    status('Consultando fuentes de video…');
    try {
      let data;
      if (!requestedProvider && dependencies.sources.setProviders) {
        if (inventoryUnavailable) providerReady = refreshProviders();
        let inventory;
        do {
          inventory = providerReady;
          await inventory;
          if (token !== generation || controller.signal.aborted) return;
        } while (inventory !== providerReady);
        if (inventoryUnavailable) {
          status('No se pudo cargar la lista de proveedores de tu cuenta. Volvé a intentar.', true);
          return;
        }
        el('provider-select').value = '';
        el('control-provider-select').value = '';
      }
      try {
        data = await dependencies.sources.resolve(
          media,
          episode,
          requestedProvider,
          controller.signal,
          (message) => {
            if (token === generation) status(message);
          },
        );
      } catch (error) {
        if (!resumeProvider || pinnedAddon || controller.signal.aborted) throw error;
        const previous = el('provider-select').value;
        el('provider-select').value = '';
        el('control-provider-select').value = '';
        dependencies.preferences.set('provider', '');
        status('El proveedor guardado no respondió. Buscando una alternativa en el mismo minuto…');
        data = await dependencies.sources.resolve(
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
      for (const provider of data.exhaustedProviders || [data.provider])
        triedProviders.add(provider);
      currentProvider = data.provider;
      const usable = (data.sources || [])
        .map((s) => ({ ...s, url: safeURL(s.url) }))
        .filter((s) => s.url);
      sources = rankPlaybackSources(currentProvider, usable);
      if (!sources.length) {
        const code =
          currentProvider === 'lat_add'
            ? data.sources?.length
              ? 'LAT_ADD_UNSUPPORTED_STREAMS'
              : 'LAT_ADD_NO_STREAMS'
            : '';
        throw Object.assign(Error('Sin fuentes compatibles'), { code });
      }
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
      if (sources[0].quality === unknownQuality) {
        const select = el('source-select');
        select.selectedIndex = -1;
        announceSources();
        select.onchange = () => selectSource(Number(select.value));
        dependencies.settings?.refresh();
        status('Resolución sin identificar. Elegí una fuente manualmente para reproducir.');
        return;
      }
      if (currentProvider === 'movy' && data.movyVia === 'cache') {
        for (const item of sources) if (deniedMovySource(item)) triedSources.add(item.url);
      }
      const wantedMovyQuality = /^movy:(\d+)$/.exec(dependencies.preferences.get('quality') || '');
      const preferredMovySource =
        currentProvider === 'movy' && wantedMovyQuality && dependencies.sources.quality
          ? sources.findIndex(
              (source) =>
                source.provider === 'movy' &&
                !(data.movyVia === 'cache' && deniedMovySource(source)) &&
                dependencies.sources.quality(source) === Number(wantedMovyQuality[1]),
            )
          : -1;
      const restoredIndex =
        start > 0 && saved?.resumeSource && currentProvider === saved.provider
          ? sources.findIndex(
              (source) =>
                source.quality !== unknownQuality &&
                !(
                  currentProvider === 'movy' &&
                  data.movyVia === 'cache' &&
                  deniedMovySource(source)
                ) &&
                resumeSourceKey(source, sources) === saved.resumeSource,
            )
          : -1;
      const first =
        currentProvider === 'movy' && data.movyVia === 'cache'
          ? sources.findIndex((item) => !deniedMovySource(item))
          : 0;
      if (first < 0) {
        status(
          'Movy rechazó todas las listas guardadas. Elegí otra fuente o volvé a consultar en unos minutos.',
          true,
        );
        return;
      }
      mount(
        restoredIndex >= 0 ? restoredIndex : preferredMovySource >= 0 ? preferredMovySource : first,
        start,
        token,
        onProgress,
      );
      listenAdditional(data, token, lookup);
    } catch (error) {
      if (token !== generation || controller.signal.aborted) return;
      if (requestedProvider === 'movy' && Object.hasOwn(MOVY_ERRORS, error?.code || '')) {
        status(MOVY_ERRORS[error.code] + ' Podés elegir otro proveedor.', true, 'movy');
        return;
      }
      if (error?.code === 'NO_AUTO_ADDONS') {
        status(
          'No hay complementos habilitados para Automático. Revisá Tu cuenta → Administrar complementos.',
          true,
        );
        return;
      }
      if (pinnedAddon === 'nuve' && error?.code === 'ADDON_UHD_ONLY') {
        status(personalAddonErrors.ADDON_UHD_ONLY, true);
        return;
      }
      if (pinnedAddon) {
        const reason =
          personalAddonLookupMessage(error) ||
          `Frangaflix no pudo consultar las fuentes de ${personalAddons[pinnedAddon].name}.`;
        const action =
          error?.code === 'ADDON_RATE_LIMITED'
            ? ' Reintentá en unos minutos o elegí otro proveedor.'
            : ' Podés reintentar o elegir otro proveedor.';
        status(reason + action, true);
        return;
      }
      status(
        error?.message ===
          'Las fuentes tardaron demasiado en responder. Elegí otro servidor o reintentá.'
          ? error.message
          : 'No encontramos una fuente que entregue video. Probá Automático, otro título o el reproductor original. La red también puede bloquear los servidores.',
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
    const controller = new environment.AbortController();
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
      const result = await dependencies.openSubtitles.search(m, episode, controller.signal, manual);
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
    const controller = new environment.AbortController();
    catAbort = controller;
    const token = generation,
      v = video,
      valid = () => token === generation && v === video && !controller.signal.aborted;
    try {
      if (mode === 'search' || mode === 'list') {
        const list = await dependencies.subtitleCat.search(
          activeMedia,
          activeEpisode,
          controller.signal,
        );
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
      const data = await dependencies.subtitleCat.load(
        el('subtitlecat-url').value,
        controller.signal,
      );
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
    dependencies.captions.rememberRate?.(activeMedia, activeEpisode, rate);
    if (!nativePlayback && video && captionCues.length) installCues([...captionCues], video);
  };
  if (el('sync-mark'))
    el('sync-mark').onclick = () => {
      const result = el('sync-result'),
        apply = el('sync-apply');
      apply.hidden = true;
      const match =
        captionTrack?.mode === 'showing' && video && !video.seeking
          ? closestDialogue(captionTrack.cues, video.currentTime)
          : null;
      if (!match) {
        result.textContent = 'Activá los subtítulos y marcá el comienzo de una frase cercana.';
        return;
      }
      result.textContent =
        '¿Escuchaste «' +
        match.text +
        '»? ' +
        (match.delta === 0
          ? 'Sin desfase apreciable.'
          : (match.delta > 0 ? 'Retrasar' : 'Adelantar') +
            ' el texto ' +
            Math.abs(match.delta) +
            ' s.');
      if (!match.delta) return;
      const track = captionTrack;
      const offset = el('subtitle-offset');
      const value = Number(offset.value) + match.delta;
      if (Math.abs(value) > 600) return;
      apply.hidden = false;
      apply.onclick = () => {
        if (track !== captionTrack) return;
        offset.value = String(value);
        offset.dispatchEvent(
          new offset.ownerDocument.defaultView.Event('input', { bubbles: true }),
        );
        result.textContent = 'Ajuste aplicado.';
        apply.hidden = true;
      };
    };
  el('subtitle-offset').oninput = () => {
    if (el('sync-apply')) el('sync-apply').hidden = true;
    const seconds = Math.max(-600, Math.min(600, Number(el('subtitle-offset').value) || 0));
    dependencies.captions.rememberOffset(activeMedia, activeEpisode, seconds);
    if (!nativePlayback && video && captionCues.length) installCues([...captionCues], video);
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
      dependencies.subtitleMemory?.remember(activeMedia, activeEpisode, {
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

  function restoreProvider(value) {
    if (isRetiredFrameProvider(value)) {
      dependencies.preferences.set('provider', '');
      el('provider-select').value = '';
      el('control-provider-select').value = '';
      return;
    }
    if ([...el('provider-select').options].some((o) => o.value === value))
      el('provider-select').value = value;
  }
  function preferredSubtitle() {
    if (dependencies.subtitleMatch)
      return (
        dependencies.subtitleMatch.rank(subtitles, subtitleContext()).find((item) => item.eligible)
          ?.index ?? -1
      );
    const pref = dependencies.preferences.get('subtitle');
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
    if (choice.source === 'embedded') return autoCaptions(token, v);
    if (choice.source === 'local') {
      subStatus(
        'Volvé a cargar tu archivo local de subtítulos. Se restauraron la apariencia y el desfase.',
      );
      return;
    }
    const flow = ++captionFlow,
      controller = new environment.AbortController();
    subtitleSearchAbort = controller;
    const valid = () =>
        token === generation && v === video && flow === captionFlow && !controller.signal.aborted,
      signal = environment.AbortSignal.any([controller.signal, abort.signal]);
    subStatus('Restaurando tus subtítulos…');
    try {
      let candidates = subtitles;
      if (choice.source === 'subtitlecat' && choice.path) {
        const data = await dependencies.subtitleCat.load(choice.path, signal);
        if (!valid()) return;
        candidates = [addSubtitleCat(data)];
      } else if (choice.source === 'opensubtitles-v3-stremio') {
        const result = await dependencies.openSubtitles.search(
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
      const descriptor = (sub) => dependencies.resume.subtitle(sub, activeMedia.imdb),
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
      dependencies.preferences.get('autoSubtitles') &&
      dependencies.preferences.get('subtitle') !== 'off';
    if (
      !dependencies.preferences.get('autoSubtitles') ||
      dependencies.preferences.get('subtitle') === 'off'
    )
      return;
    if (autoNuveSubtitles()) return;
    subStatus('Buscando subtítulos automáticamente…');
    const saved = dependencies.subtitleMemory?.get(activeMedia, activeEpisode);
    if (saved?.source === 'subtitlecat' && saved.path) {
      try {
        const data = await dependencies.subtitleCat.load(saved.path, abort.signal);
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
    if (dependencies.preferences.get('subtitle') !== 'en') await fromSubtitleCat('search');
    if (valid() && !captionCues.length)
      subStatus(
        'No se pudo cargar una versión automática. Elegí una versión, pegá un enlace o cargá tu SRT / VTT.',
        true,
      );
  }
  async function recover(index, start, token, onProgress, castFailure = false, http = 0) {
    if (token !== generation || resolving) return;
    environment.clearTimeout(loadTimer);
    environment.clearTimeout(stallTimer);
    const recoveringSource = sourceGeneration;
    const lookup = ++sourceLookup;
    const pinned = keptAddon();
    const time = castFailure ? start : (addonFailureTime ?? start);
    environment.clearTimeout(serviceTimer);
    const torbox = usesTorBoxTransport(pinned) && !castFailure;
    if (torbox && http === 503) {
      aioStreamsRangeUnavailable = true;
      const now = environment.Date.now();
      const cooldown = serviceRetries ? 8000 : 4000;
      addonRetryAt = Math.max(now + cooldown, addonRetryAt || 0);
      const delay = addonRetryAt - now;
      if (serviceRetries < 2 && delay <= 60000) {
        const attempt = ++serviceRetries;
        status(
          `${recoveryCause} Reintentando en ${Math.ceil(delay / 1000)} s · intento ${attempt} de 2…`,
        );
        serviceTimer = environment.setTimeout(() => {
          if (
            token !== generation ||
            sourceGeneration !== recoveringSource ||
            lookup !== sourceLookup ||
            keptAddon() !== pinned ||
            dependencies.cast?.isRemote?.(video)
          )
            return;
          addonRetryAt = 0;
          if (attempt === 1) mount(index, time, token, onProgress);
          else void recover(index, time, token, onProgress);
        }, delay);
        return true;
      }
    }
    const renewFirst = torbox && !addonRefreshed && [401, 403, 410].includes(http);
    const next =
      sources
        .map((source, index) => ({ source, index }))
        .filter(
          ({ source }) =>
            source.quality !== unknownQuality &&
            !triedSources.has(source.url) &&
            (!addonRetryAt || (source.provider || currentProvider) !== currentProvider) &&
            (!pinned || (source.provider || currentProvider) === pinned),
        )
        .sort((a, b) =>
          castFailure
            ? (dependencies.cast?.compatibilityRank?.(a.source) || 0) -
              (dependencies.cast?.compatibilityRank?.(b.source) || 0)
            : 0,
        )[0]?.index ?? -1;
    if (next >= 0 && !renewFirst) {
      status('Cambiando a otra fuente · retomando el mismo minuto…');
      mount(next, time, token, onProgress);
      return true;
    }
    if (currentProvider && !failedProviders.has(currentProvider)) {
      failedProviders.add(currentProvider);
      dependencies.servers?.providerState?.(currentProvider, 'failed');
      dependencies.sourceHealth?.record(currentProvider, false);
    }
    const refresh =
      (pinned === 'lat_add' || usesTorBoxTransport(pinned)) &&
      !addonRefreshed &&
      !castFailure &&
      !addonRetryAt;
    const keepSelected = (lookupFailure = '') => {
      if (renewFirst && next >= 0) {
        mount(next, time, token, onProgress);
        return true;
      }
      addonFailureTime = time;
      const seconds = Math.ceil((addonRetryAt - environment.Date.now()) / 1000);
      const retry =
        seconds > 0
          ? `Podés reintentar en ${seconds} s desde este minuto`
          : 'Podés reintentar en este minuto';
      const alternative =
        nextAioStreamsSource() >= 0
          ? `probar otra fuente de ${personalAddons[keptAddon()].name} cuando termine la espera`
          : 'elegir otro proveedor';
      status(
        (recoveryCause ? recoveryCause + ' ' : '') +
          (lookupFailure ? lookupFailure + ' ' : '') +
          `${personalAddons[pinned].name} sigue seleccionado. ` +
          `${retry} o ${alternative}.`,
        true,
      );
      return false;
    };
    if (pinned && !refresh) return keepSelected();
    if (!refresh && el('provider-select').value && !resumeProvider) {
      status(
        (recoveryCause ? recoveryCause + ' ' : '') +
          'Las fuentes de este proveedor fallaron. Tocá Cambiar fuente para probar Automático.',
        true,
      );
      return false;
    }
    if (!refresh && resumeProvider) {
      el('provider-select').value = '';
      el('control-provider-select').value = '';
      dependencies.preferences.set('provider', '');
    }
    resolving = true;
    video?.pause();
    if (refresh) addonRefreshed = true;
    status(
      refresh
        ? `Volviendo a consultar ${personalAddons[pinned].name} · se conserva el minuto…`
        : 'Buscando otro proveedor · se conserva el minuto…',
    );
    const current = () =>
      token === generation &&
      (!refresh || sourceGeneration === recoveringSource) &&
      (!castFailure || (sourceGeneration === recoveringSource && dependencies.cast?.isRemote?.()));
    try {
      const data = await dependencies.sources.resolve(
        activeMedia,
        activeEpisode,
        refresh ? pinned : '',
        abort.signal,
        (message) => {
          if (current()) status(message);
        },
        refresh ? undefined : triedProviders,
      );
      if (token !== generation) return false;
      if (!current()) {
        resolving = false;
        return false;
      }
      let refreshedSources;
      if (refresh) {
        refreshedSources = (data.sources || [])
          .map((source) => ({ ...source, url: safeURL(source.url) }))
          .filter((source) => source.url && (source.provider || data.provider) === pinned);
        if (data.provider !== pinned || !refreshedSources.length) {
          resolving = false;
          return keepSelected();
        }
        triedSources.clear();
        failedProviders.delete(pinned);
      }
      for (const provider of data.exhaustedProviders || [data.provider])
        triedProviders.add(provider);
      currentProvider = data.provider;
      const failedId = sources[index]?.sourceId;
      sources = rankPlaybackSources(
        currentProvider,
        refreshedSources || (data.sources || []).map((s) => ({ ...s, url: safeURL(s.url) })),
      );
      if (!sources.length || sources[0].quality === unknownQuality)
        throw Error('Sin fuentes compatibles');
      options(
        el('source-select'),
        sources.map((s, i) => [
          String(i),
          (s.server || 'Fuente ' + (i + 1)) + (s.quality ? ' · ' + s.quality : ''),
        ]),
      );
      resolving = false;
      const preferred =
        refresh && failedId ? sources.findIndex((s) => s.sourceId === failedId) : -1;
      mount(Math.max(0, preferred), time, token, onProgress);
      listenAdditional(data, token, lookup);
      return true;
    } catch (error) {
      if (token !== generation) return false;
      resolving = false;
      if (!current()) return false;
      if (refresh) return keepSelected(personalAddonLookupMessage(error));
      status(
        (recoveryCause ? recoveryCause + ' ' : '') +
          'No quedan fuentes que respondan con video. Reintentá más tarde o elegí otro proveedor.',
        true,
      );
      return false;
    }
  }
  function seek(seconds) {
    if (!video) return;
    if (dependencies.cast?.isRemote?.(video) && !dependencies.controls?.current) {
      dependencies.cast.target(video).currentTime += seconds;
      return;
    }
    if (dependencies.controls?.current) {
      dependencies.controls.current.seek(seconds);
      return;
    }
    const end = Number.isFinite(video.duration) ? video.duration : Infinity;
    video.currentTime = Math.max(0, Math.min(end, video.currentTime + seconds));
  }
  const marathon = el('fx-marathon');
  function resetCountdown() {
    nextSeconds = marathon?.checked ? 3 : 10;
    el('next-episode-countdown').max = nextSeconds;
  }
  function updateNext() {
    const automatic = dependencies.preferences.get('autoNext') !== false;
    el('next-episode-message').textContent = automatic
      ? 'Empieza en ' + nextSeconds + ' s'
      : 'Episodio terminado. Continuá cuando quieras.';
    el('next-episode-countdown').hidden = !automatic;
    el('next-episode-countdown').value = nextSeconds;
    el('next-episode-message').style.setProperty(
      '--remaining',
      automatic ? String((360 * nextSeconds) / el('next-episode-countdown').max) + 'deg' : '0deg',
    );
    el('next-episode-message').classList.toggle('counting', automatic);
  }
  function cancelNext() {
    environment.clearInterval(nextTimer);
    nextTimer = null;
    nextEpisode = null;
    el('next-episode-prompt').hidden = true;
    if (
      environment.document.activeElement === el('next-episode-now') ||
      environment.document.activeElement === el('next-episode-cancel')
    )
      dependencies.controls?.current?.focusRemote?.();
  }
  function startNext() {
    if (!nextEpisode || el('next-episode-prompt').hidden) return;
    const latest = dependencies.getNext?.(activeEpisode?.season, activeEpisode?.episode),
      matches =
        latest && latest.season === nextEpisode.season && latest.episode === nextEpisode.episode;
    cancelNext();
    if (matches) el('next').click();
    else status('La lista de episodios cambió. Elegí el siguiente desde la ficha.', true);
  }
  function countNext() {
    environment.clearInterval(nextTimer);
    nextTimer = null;
    updateNext();
    if (dependencies.preferences.get('autoNext') === false) return;
    const ticket = generation;
    nextTimer = environment.setInterval(() => {
      if (ticket !== generation || el('next-episode-prompt').hidden) {
        environment.clearInterval(nextTimer);
        return;
      }
      nextSeconds--;
      updateNext();
      if (nextSeconds <= 0) startNext();
    }, 1000);
  }
  function episodeEnded() {
    if (!video) return;
    const target = dependencies.cast?.target?.(video) || video;
    completePlayback(target.duration);
  }
  function completePlayback(duration) {
    if (nextOffer && activeMedia?.type === 'tv') return;
    if (duration > 0) progressCallback?.(duration, duration);
    const sleep = el('fx-sleep');
    if (activeMedia?.type === 'tv' && sleep?.value?.startsWith('episodes')) {
      sleep.value = sleep.value === 'episodes3' ? 'episodes2' : 'end';
      sleep.dataset.duration = sleep.value;
    } else if (sleep?.value === 'end') {
      sleep.value = '0';
      sleep.dataset.duration = '0';
      if (activeMedia?.type === 'tv') {
        nextOffer = generation + ':' + activeEpisode.season + ':' + activeEpisode.episode;
        endedCallback?.(dependencies.getNext?.(activeEpisode.season, activeEpisode.episode));
      }
      status('Temporizador finalizado. Se detuvo el avance automático.');
      return;
    }
    if (activeMedia?.type !== 'tv') return;
    const offer = generation + ':' + activeEpisode.season + ':' + activeEpisode.episode;
    nextOffer = offer;
    const next = dependencies.getNext?.(activeEpisode.season, activeEpisode.episode);
    endedCallback?.(next);
    if (!next) {
      status(
        next === null
          ? 'Terminaste el último episodio estrenado de esta ficha.'
          : 'No pudimos confirmar el próximo episodio. Revisá la lista de capítulos.',
      );
      return;
    }
    nextEpisode = next;
    resetCountdown();
    el('next-episode-title').textContent = next.title || 'Episodio ' + next.episode;
    el('next-episode-detail').textContent =
      'Temporada ' +
      next.season +
      ' · Episodio ' +
      next.episode +
      (next.runtime ? ' · ' + next.runtime : '');
    const synopsis = el('next-synopsis');
    synopsis.textContent = next.overview || next.description || '';
    synopsis.hidden = !synopsis.textContent;
    const image = el('next-episode-image'),
      url = dependencies.metadata?.safeImage?.(next.image) || '';
    image.hidden = !url;
    image.onerror = () => {
      image.hidden = true;
    };
    if (url) image.src = url;
    else image.removeAttribute('src');
    el('player-settings-panel').hidden = true;
    el('next-episode-prompt').hidden = false;
    dependencies.controls?.current?.show();
    countNext();
    if (environment.document.body?.classList.contains('tv-mode')) el('next-episode-now').focus();
  }
  el('seek-back').onclick = () => seek(-10);
  el('seek-forward').onclick = () => seek(10);
  el('player-next').onclick = () => el('next').click();
  el('next-episode-now').onclick = startNext;
  el('next-episode-cancel').onclick = cancelNext;
  el('player-settings').onclick = () => {
    if (dependencies.controls?.current) {
      if (el('player-settings-panel').hidden) dependencies.controls.current.openSettings();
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
      if (environment.document.fullscreenElement) await environment.document.exitFullscreen();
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
  environment.document.addEventListener('fullscreenchange', () => {
    el('player-fullscreen').textContent = environment.document.fullscreenElement
      ? '⛶ Salir'
      : '⛶ Pantalla completa';
  });
  el('diagnostic-retry').onclick = () => {
    const pinned = keptAddon();
    if (pinned && addonRetryAt > environment.Date.now()) {
      const seconds = Math.ceil((addonRetryAt - environment.Date.now()) / 1000);
      status(`${recoveryCause} Reintentá en ${seconds} s o elegí otro proveedor.`, true);
      return;
    }
    if (activeMedia && pinned) void selectProvider(pinned, addonFailureTime ?? requestedStart);
    else el('play').click();
  };
  el('diagnostic-alternative').onclick = () => {
    const pinned = keptAddon();
    const next = nextAioStreamsSource();
    if (activeMedia && next >= 0) {
      const seconds = Math.ceil((addonRetryAt - environment.Date.now()) / 1000);
      if (seconds > 0) {
        status(
          `${recoveryCause} Podés probar otra fuente de ${personalAddons[keptAddon()].name} en ${seconds} s.`,
          true,
        );
        return;
      }
      mount(next, addonFailureTime ?? requestedStart, generation, progressCallback);
      return;
    }
    if (activeMedia && pinned) {
      dependencies.preferences.seriesProvider?.(activeMedia, '');
      pinnedAddon = '';
      manualSourceChoice = false;
      resumeProvider = false;
      el('provider-select').value = '';
      el('control-provider-select').value = '';
      dependencies.preferences.set('provider', '');
      triedProviders.add(pinned);
      for (const source of sources) triedSources.add(source.url);
      void recover(-1, addonFailureTime ?? requestedStart, generation, progressCallback);
      return;
    }
    if (!activeMedia) {
      el('provider-select').value = '';
      el('play').click();
      return;
    }
    if (el('provider-select').value) {
      el('provider-select').value = '';
      dependencies.preferences.set('provider', '');
      el('play').click();
    } else if (video)
      recover(Number(el('source-select').value), video.currentTime, generation, progressCallback);
    else el('play').click();
  };
  el('auto-next').checked = dependencies.preferences.get('autoNext') !== false;
  if (marathon) {
    marathon.checked = el('auto-next').checked && dependencies.preferences.get('marathon') === true;
    marathon.onchange = () => {
      dependencies.preferences.set('marathon', marathon.checked);
      if (marathon.checked) el('auto-next').checked = true;
      el('auto-next').dispatchEvent(new environment.Event('change', { bubbles: true }));
    };
  }
  el('auto-next').onchange = () => {
    if (!el('auto-next').checked && marathon) {
      marathon.checked = false;
      dependencies.preferences.set('marathon', false);
    }
    dependencies.preferences.set('autoNext', el('auto-next').checked);
    if (!el('next-episode-prompt').hidden && nextEpisode) {
      resetCountdown();
      countNext();
    }
  };
  el('auto-subtitles').checked = dependencies.preferences.get('autoSubtitles') !== false;
  el('auto-subtitles').onchange = () => {
    captionFlow++;
    dependencies.preferences.set('autoSubtitles', el('auto-subtitles').checked);
    notifySettings();
    if (!el('auto-subtitles').checked) {
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      captionAbort?.abort();
    } else if (video) autoCaptions(generation, video);
  };
  function subtitleLanguageOptions() {
    const show = el('subtitle-show-other-languages').checked,
      current = el('subtitle-preference').value || dependencies.preferences.get('subtitle');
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
    if (current === 'en' && !show) dependencies.preferences.set('subtitle', 'es-419');
  }
  el('subtitle-show-other-languages').checked =
    dependencies.preferences.get('showOtherSubtitleLanguages') === true;
  el('subtitle-show-other-languages').onchange = () => {
    const show = el('subtitle-show-other-languages').checked;
    dependencies.preferences.set('showOtherSubtitleLanguages', show);
    subtitleLanguageOptions();
    notifySettings();
    if (!show) {
      captionFlow++;
      subtitleSearchAbort?.abort();
      catAbort?.abort();
      captionAbort?.abort();
      if (
        activeSubtitle &&
        activeSubtitle.source !== 'local' &&
        !dependencies.subtitleMatch?.isSpanish(activeSubtitle)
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
    dependencies.preferences.get('subtitle'),
  )
    ? dependencies.preferences.get('subtitle')
    : 'es-419';
  el('subtitle-preference').onchange = () => {
    subtitleChoice = el('subtitle-preference').value === 'off' ? { enabled: false } : null;
    restoringChoice = false;
    captionFlow++;
    dependencies.preferences.set('subtitle', el('subtitle-preference').value);
    notifySettings();
    subtitleSearchAbort?.abort();
    catAbort?.abort();
    captionAbort?.abort();
    nuveSubtitle = '';
    nuvePlayback?.subtitle(null);
    clearCaptions();
    activateSubtitle(null);
    if (video) autoCaptions(generation, video);
  };
  subtitleLanguageOptions();
  let providerInventory = 0,
    inventoryUnavailable = false;
  async function refreshProviders() {
    const generation = ++providerInventory;
    inventoryUnavailable = false;
    const previous = el('provider-select').value;
    const fallback = Object.keys(fallbackFrameProviders)
      .filter((id) => !pausedProvider(id))
      .sort(compareFrameProviderDisplay);
    try {
      const response = await environment.fetch('/api/frame/api/providers', {
        cache: 'no-store',
        signal: environment.AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error('Sin proveedores');
      const data = await response.json();
      if (generation !== providerInventory) return;
      const ids = dependencies.sources.setProviders?.(data.providers || []) || fallback,
        byId = new Map((data.providers || []).map((p) => [p.id, p.name]));
      options(el('provider-select'), [
        ['', 'Automático'],
        ...ids.map((id) => [
          id,
          byId.get(id) || dependencies.sources.providerName?.(id) || id.replaceAll('_', ' '),
        ]),
      ]);
      restoreProvider(previous);
      dependencies.servers?.refresh?.();
    } catch {
      if (generation !== providerInventory) return;
      inventoryUnavailable = true;
      const ids =
        dependencies.sources.setProviders?.([]) ||
        dependencies.sources.providerList?.() ||
        fallback;
      options(el('provider-select'), [
        ['', 'Automático'],
        ...ids.map((id) => [
          id,
          dependencies.sources.providerName?.(id) || id.replaceAll('_', ' '),
        ]),
      ]);
      restoreProvider(previous);
    }
  }
  let providerReady = refreshProviders();
  environment.window.addEventListener?.('frangaflix:providers-updated', () => {
    providerReady = refreshProviders();
  });
  async function selectProvider(provider, at = null) {
    if (pausedProvider(provider) || isRetiredFrameProvider(provider)) return false;
    if (
      provider !== '' &&
      provider !== keptAddon() &&
      ![...el('provider-select').options].some((option) => option.value === provider) &&
      !dependencies.sources.providerList?.().includes(provider)
    )
      return false;
    if (![...el('provider-select').options].some((option) => option.value === provider)) {
      const option = environment.document.createElement('option');
      option.value = provider;
      option.textContent = dependencies.sources.providerName?.(provider) || provider;
      el('provider-select').append(option);
    }
    el('provider-select').value = provider;
    dependencies.preferences.set('provider', provider);
    dependencies.preferences.seriesProvider?.(activeMedia, provider);
    const copy = el('control-provider-select');
    if (copy) copy.value = provider;
    if (!activeMedia) return false;
    const time = at ?? switchTime();
    const state = getPlaybackState();
    if (state) state.provider = provider;
    await play(activeMedia, activeEpisode, time, progressCallback, {
      resume: state,
      usageId,
      onSettings: settingsCallback,
      onEpisodeEnded: endedCallback,
    });
    return true;
  }
  el('player-settings-panel').addEventListener('input', () => {
    if (activeMedia) environment.queueMicrotask(notifySettings);
  });
  el('player-settings-panel').addEventListener('change', () => {
    if (activeMedia) environment.queueMicrotask(notifySettings);
  });
  return {
    play,
    stop,
    selectProvider,
    sourceChoices,
    sourceCards,
    selectSource,
    chooseSourceConnection,
    getPlaybackState,
    parseSubtitles,
    recover,
    preferredSubtitle,
    getDownloadState: () => {
      const track = captionTrack;
      return {
        media: activeMedia,
        episode: activeEpisode,
        sources: sources.map((source) => ({ ...source })),
        subtitleCues:
          track?.mode === 'showing' && track.cues?.length
            ? () =>
                Array.from(track.cues || [], (cue) => ({
                  start: cue.startTime,
                  end: cue.endTime,
                  text: cue.text,
                }))
            : null,
      };
    },
  };
}

export { createControls } from './controls.js';
export { createSettings } from './settings.js';
export { createServers } from './servers.js';
export { createAspectRatio } from './aspect-ratio.js';
export { createDownloads } from './downloads.js';
export { createSources } from './sources.js';
export { createExtractors } from './extractors.js';
export { createSourceHealth } from './health.js';
export { createInlineSourceLab } from './inline-source-lab.js';
