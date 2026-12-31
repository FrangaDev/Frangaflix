// @ts-check
import { unknownQuality, sourceTier } from '../../../shared/source-details.js';

import { framePlaybackPaused, pausedProvider } from '../../../shared/frame-playback.js';
import { providerMediaTarget } from '../../../shared/provider-media.js';
import { browserEnvironment } from '../../core/environment.js';
import { MOVY_ERRORS, movyHttpStatus, movyAttempt } from '../../../shared/movy-status.js';
import {
  compareFrameProviderDisplay,
  fallbackFrameProviders,
  featuredProviders,
  isRetiredFrameProvider,
} from '../../../shared/frame-providers.js';
import { createQueryPool } from '../../core/query-pool.js';
import {
  aioStreamCounters,
  isPersonalAddon,
  visibleProvider,
  personalAddonErrors,
  usesTorBoxTransport,
  personalAddonLookupMessage,
} from '../../../shared/personal-addons.js';

/**
 * Crea una instancia aislada de Sources.
 * @param {{extractors: any, servers: any, sourceHealth: any, identify?: Function, automaticTimeout?: number, browserEnrichment?: boolean}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSources(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const queryMovy = createQueryPool(environment.AbortController);

  const API = '/api/frame';
  const FRAME_ORIGIN = 'https://api.framextv.tech';
  const automaticTimeout = Math.max(1, Number(dependencies.automaticTimeout) || 60000);
  // Proveedores consultados a la vez: uno lento o caído no frena a los demás.
  const PROVIDER_CONCURRENCY = 3;
  // Servidores que FrameXTV también reproduce directo desde el navegador.
  const DIRECT_HOSTS = ['cheaptruckrepairs.cc', 'solarpanelcleaning.cc'];
  const BOWLER_MESSAGE =
    'Bowler no devolvió fuentes identificadas en inglés o español para este título.';
  let transportPolicy = { frameProxy: true };
  let browserQueryMode = dependencies.browserEnrichment ? 'fallback' : 'recovery';
  const preferred = Object.keys(fallbackFrameProviders).filter((id) => !pausedProvider(id));
  const names = { ...fallbackFrameProviders };
  let available = [...preferred],
    catalog = [],
    reportedDown = new Set();
  function url(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const u = new environment.URL(value, environment.location.href);
      if (!allowedURL(u)) return '';
      if (u.origin === 'https://api.framextv.tech' && u.pathname === '/api/proxy') {
        const local = new environment.URL('/api/frame/media', environment.location.href);
        local.searchParams.set('path', u.pathname + u.search);
        return local.href;
      }
      return u.href;
    } catch {
      return '';
    }
  }
  // Las rutas propias valen también en el servidor local por HTTP; las externas exigen HTTPS.
  function allowedURL(u) {
    const own = u.origin === environment.location.origin;
    return (own || u.protocol === 'https:') && !u.username && !u.password;
  }
  function httpsURL(value) {
    if (typeof value !== 'string' || !value) return '';
    try {
      const u = new environment.URL(value, environment.location.href);
      return allowedURL(u) ? u.href : '';
    } catch {
      return '';
    }
  }
  /** URL del servidor del video, sin el proxy de FrameXTV ni el de Pages. */
  function directURL(source) {
    if (source.directUrl) return httpsURL(source.directUrl);
    const address = httpsURL(source.url);
    if (!address) return '';
    let u = new environment.URL(address);
    if (u.origin === environment.location.origin && u.pathname === '/api/frame/media')
      u = new environment.URL(u.searchParams.get('path') || '', FRAME_ORIGIN);
    if (u.origin === FRAME_ORIGIN && u.pathname === '/api/proxy')
      return httpsURL(u.searchParams.get('url') || '');
    return u.origin === environment.location.origin ? '' : u.href;
  }
  function signedURL(source) {
    const address = httpsURL(source.signedUrl);
    if (!address) return '';
    const u = new environment.URL(address);
    return u.origin === environment.location.origin && u.pathname === '/api/frame/direct'
      ? u.href
      : '';
  }
  /**
   * Las fuentes protegidas empiezan por Pages; las explícitamente directas conservan su orden.
   * @returns {{kind: 'direct' | 'signed' | 'frame', url: string}[]}
   */
  function transports(source, normalized, provider) {
    const frameAddress = new environment.URL(httpsURL(source.frameUrl) || normalized);
    const frame =
      !framePlaybackPaused &&
      frameAddress.origin === environment.location.origin &&
      frameAddress.pathname === '/api/frame/media'
        ? frameAddress.href
        : '';
    const signed = signedURL(source);
    // Matroska necesita el lector por rangos incluso si el enlace acepta acceso directo.
    if (provider === 'lat_add' && signed && kind(source) === 'mkv')
      return [{ kind: 'signed', url: signed }];
    // Los CDNs HLS conocidos de Movy rechazan el origen del navegador aun cuando
    // devuelven datos con el pase firmado; evitar un reintento directo inútil.
    const direct =
      source.provider === 'movy' && signed && providerMediaTarget(normalized, 'movy')
        ? ''
        : directURL({ ...source, url: normalized });
    const layers = [
      { kind: 'direct', url: direct },
      { kind: 'signed', url: signed },
      { kind: 'frame', url: transportPolicy.frameProxy ? frame : '' },
    ];
    // Una fuente envuelta puede exigir Referer o bloquear el acceso/CORS desde el navegador.
    if (['royal_champion', 'movy'].includes(provider) && frame && transportPolicy.frameProxy)
      layers.unshift(layers.pop());
    else if (
      (frame || source.provider === 'movy' || isPersonalAddon(source.provider)) &&
      directRank(source) > 0
    )
      layers.unshift(layers.splice(1, 1)[0]);
    const seen = new Set();
    return layers.filter((layer) => layer.url && !seen.has(layer.url) && seen.add(layer.url));
  }
  function directRank(source) {
    const host = (() => {
      try {
        return new environment.URL(directURL(source)).hostname;
      } catch {
        return '';
      }
    })();
    return source.skipProxy ||
      DIRECT_HOSTS.some((name) => host === name || host.endsWith('.' + name))
      ? 0
      : 1;
  }
  function setTransportPolicy(policy = {}) {
    if (typeof policy.frameProxy === 'boolean') transportPolicy = { frameProxy: policy.frameProxy };
    return { ...transportPolicy };
  }
  function setBrowserQueryMode(mode) {
    if (['pages', 'fallback', 'recovery'].includes(mode)) browserQueryMode = mode;
    return browserQueryMode;
  }
  function kind(source) {
    if (String(source.type).toLowerCase() === 'mkv') return 'mkv';
    if (['mp4', 'file'].includes(String(source.type).toLowerCase())) return 'mp4';
    if (String(source.type).toLowerCase() === 'hls') return 'hls';
    return /\.mp4(?:[?#]|$)/i.test(source.url) ? 'mp4' : 'hls';
  }
  function languageRank(source) {
    const label = [
      source.language,
      source.lang,
      source.audioLanguage,
      source.audio_language,
      source.audioLang,
      source.name,
      source.server,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (/\b(en|eng|english|ingl[eé]s)\b/.test(label)) return 0;
    if (!label || /unknown|undefined|auto|default/.test(label)) return 1;
    return 2;
  }
  function quality(source) {
    // La calidad explícita prevalece sobre capacidades anunciadas en el nombre del servidor.
    for (const value of [source.quality, source.resolution, source.name, source.server]) {
      const label = String(value || '');
      const dimensions = label.match(/\b(\d{3,5})\s*[x×]\s*(\d{3,5})\b/i);
      if (dimensions) return Number(dimensions[2]);
      if (/\b(?:4k|uhd)\b/i.test(label)) return 2160;
      if (/\b(?:2k|qhd)\b/i.test(label)) return 1440;
      const height = label.match(/\b(2160|1440|1080|720|480|360)p?\b/i);
      if (height) return Number(height[1]);
    }
    return 0;
  }
  function bowlerLanguage(source) {
    const explicit = [
      source.language,
      source.lang,
      source.audioLanguage,
      source.audio_language,
      source.audioLang,
    ]
      .filter((value) => typeof value === 'string' && value.trim())
      .join(' ');
    const label = (
      explicit ||
      [source.quality, source.name, source.server]
        .filter((value) => typeof value === 'string')
        .join(' ')
    )
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (/\b(en|eng|english|ingles)\b/.test(label)) return 'en';
    if (/\b(es|spa|spanish|espanol|castellano|latino|latam)\b/.test(label)) return 'es';
    return '';
  }
  function sources(data, provider) {
    const seen = new Set();
    return (Array.isArray(data?.sources) ? data.sources : [])
      .filter((source) => source && typeof source === 'object')
      .filter((source) => provider !== 'bowler' || bowlerLanguage(source))
      .map((source) =>
        provider === 'bowler' ? { ...source, language: bowlerLanguage(source) } : source,
      )
      .map((source, index) => {
        const normalized = url(source.url);
        return {
          ...source,
          url: normalized,
          type: kind(source),
          transports: normalized ? transports(source, normalized, provider) : [],
          sourceIndex: index,
        };
      })
      .filter((source) => source.url && !seen.has(source.url) && seen.add(source.url))
      .sort(
        (a, b) =>
          (usesTorBoxTransport(provider)
            ? sourceTier(a.quality, a.details || {}) - sourceTier(b.quality, b.details || {})
            : 0) ||
          languageRank(a) - languageRank(b) ||
          (provider === 'movy' && transportPolicy.frameProxy
            ? Number(b.transports.some((transport) => transport.kind === 'frame')) -
              Number(a.transports.some((transport) => transport.kind === 'frame'))
            : 0) ||
          directRank(a) - directRank(b) ||
          quality(b) - quality(a) ||
          a.sourceIndex - b.sourceIndex,
      );
  }
  async function attachTransports(data, provider, signal) {
    if (signal.aborted) throw signal.reason;
    const eligible = (data.sources || []).filter((source) =>
      providerMediaTarget(source.url, provider),
    );
    if (!eligible.length) return data;
    try {
      const response = await environment.fetch(API + '/attach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          sources: eligible.slice(0, 32).map((source) => ({ url: source.url })),
        }),
        signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(5000)]),
      });
      if (!response.ok) return data;
      const signed = await response.json();
      if (signal.aborted) throw signal.reason;
      const byURL = new Map(
        (Array.isArray(signed.sources) ? signed.sources : []).map((source) => [source.url, source]),
      );
      return {
        ...data,
        sources: data.sources.map((source) => ({ ...source, ...byURL.get(source.url) })),
      };
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      // La firma es un transporte adicional: un fallo no elimina fuentes del extractor.
      return data;
    }
  }
  async function backend(media, episode, provider, parent) {
    const queryMode = browserQueryMode;
    const started = environment.Date.now();
    const query = new environment.URLSearchParams({
      id: media.id,
      type: media.type,
      season: episode.season,
      episode: episode.episode,
      provider,
      title: media.title || '',
      year: media.year || '',
    });
    const personal = isPersonalAddon(provider);
    if (personal && /^tt\d{1,12}$/.test(media.imdb || '')) query.set('imdb', media.imdb);
    const apiSignal = environment.AbortSignal.any([
      parent,
      environment.AbortSignal.timeout(
        provider === 'movy' ? 56000 : usesTorBoxTransport(provider) ? 45000 : 25000,
      ),
    ]);
    let hedgeTimer;
    const requestApi = async (signal) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        let response;
        try {
          response = await environment.fetch(API + '/api/stream?' + query, { signal });
        } catch (error) {
          if (!personal || parent.aborted) throw error;
          const code = signal.aborted ? 'ADDON_TIMEOUT' : 'ADDON_NETWORK';
          throw Object.assign(Error(personalAddonErrors[code]), { code });
        }
        if (
          !personal &&
          provider !== 'movy' &&
          attempt === 0 &&
          [502, 503, 504].includes(response.status)
        ) {
          await response.body?.cancel();
          continue;
        }
        if (!response.ok) {
          const error = new Error('Consulta HTTP ' + response.status);
          error.status = movyHttpStatus(response.status);
          if (personal) {
            const detail = await response.json().catch(() => null);
            if (detail?.code === 'ADDON_NEEDS_IMDB' && attempt === 0 && !query.has('imdb')) {
              const identity = await dependencies.identify?.(media, signal).catch(() => null);
              signal.throwIfAborted();
              const id = identity?.match?.id;
              if (/^tt\d{1,12}$/.test(id || '')) {
                query.set('imdb', id);
                continue;
              }
            }
            error.code = Object.hasOwn(personalAddonErrors, detail?.code || '')
              ? detail.code
              : { 401: 'ADDON_SESSION_REQUIRED', 429: 'ADDON_RATE_LIMITED' }[response.status] ||
                'ADDON_LOOKUP_HTTP';
            error.upstreamStatus = movyHttpStatus(detail?.upstreamStatus);
            error.provider = provider;
            if (usesTorBoxTransport(provider))
              error.aioStreams = aioStreamCounters(detail?.aioStreams);
            error.message = personalAddonLookupMessage(error);
          }
          if (provider === 'movy') {
            // El diagnóstico sólo conserva códigos conocidos, nunca mensajes del servidor.
            const detail = await response.json().catch(() => null);
            if (Object.hasOwn(MOVY_ERRORS, detail?.code || '')) {
              error.code = detail.code;
              if (['preview', 'production'].includes(detail.environment))
                error.movyEnvironment = detail.environment;
              if (Object.hasOwn(MOVY_ERRORS, detail.direct?.codigo || ''))
                error.attempts = [
                  movyAttempt('directa', {
                    code: detail.direct.codigo,
                    upstreamStatus: detail.direct.httpProveedor,
                  }),
                  movyAttempt('browser_run', {
                    cloudflareCode: detail.cloudflareCode,
                    credentialState: detail.credentialState,
                    code: detail.code,
                    upstreamStatus: detail.upstreamStatus,
                  }),
                ];
              error.message = MOVY_ERRORS[detail.code];
              error.upstreamStatus = movyHttpStatus(detail.upstreamStatus);
            }
          }
          throw error;
        }
        const data = await response.json().catch((error) => {
          if (!personal) throw error;
          const code = signal.aborted ? 'ADDON_TIMEOUT' : 'ADDON_RESPONSE_FORMAT';
          throw Object.assign(Error(personalAddonErrors[code]), { code });
        });
        if (signal.aborted) throw signal.reason;
        if (personal && (!data?.success || !Array.isArray(data.sources)))
          throw Object.assign(Error(personalAddonErrors.ADDON_RESPONSE_FORMAT), {
            code: 'ADDON_RESPONSE_FORMAT',
          });
        setTransportPolicy(data.transport || {});
        if (!data.success) throw Error(data.error || 'Sin fuentes');
        if (sources(data, provider).length) return data;
        if (provider === 'lat_add') {
          const code = data.sources.length ? 'LAT_ADD_UNSUPPORTED_STREAMS' : 'LAT_ADD_NO_STREAMS';
          throw Object.assign(Error(personalAddonErrors[code]), { code });
        }
        throw Error('Sin fuentes');
      }
      throw Error('Sin fuentes');
    };
    const queryApi = () =>
      provider === 'movy'
        ? queryMovy(query.toString(), apiSignal, requestApi)
        : requestApi(apiSignal);
    const queryDirect = async () => {
      const directSignal = environment.AbortSignal.any([
        parent,
        environment.AbortSignal.timeout(provider === 'movy' ? 45000 : 28000),
      ]);
      if (directSignal.aborted) throw directSignal.reason;
      const data = await dependencies.extractors?.resolve(provider, media, episode, directSignal);
      if (directSignal.aborted) throw directSignal.reason;
      if (data?.success && sources(data, provider).length) {
        const signed = await attachTransports(data, provider, directSignal);
        if (directSignal.aborted) throw directSignal.reason;
        return {
          ...signed,
          additional: data.additional?.then((items) =>
            Promise.all(items.map((item) => attachTransports(item, provider, directSignal))),
          ),
        };
      }
      throw Error('Sin fuentes');
    };
    const pack = (data, other = null) => {
      const updates = [Promise.resolve(data.additional || [])];
      if (other) {
        const next = other.catch(() => null);
        updates.push(next.then((item) => (item ? [item] : [])));
        updates.push(next.then((item) => item?.additional || []));
      }
      return { data, elapsedMs: environment.Date.now() - started, updates };
    };
    try {
      const api = queryApi();
      if (queryMode === 'pages' || personal) return pack(await api);
      if (provider === 'movy') {
        try {
          return pack(await api);
        } catch (error) {
          if (
            parent.aborted ||
            !dependencies.extractors?.resolve ||
            [401, 403].includes(error.status)
          )
            throw error;
          // El respaldo consulta la API de Movy desde el navegador si Pages no consigue fuentes.
          try {
            return pack({ ...(await queryDirect()), movyVia: 'navegador' });
          } catch (fallbackError) {
            if (parent.aborted) throw parent.reason;
            const primary = Object.hasOwn(MOVY_ERRORS, error?.code || '') ? error : fallbackError;
            const code = Object.hasOwn(MOVY_ERRORS, primary?.code || '') ? primary.code : '';
            const failure = new Error(
              MOVY_ERRORS[code] || 'No se pudieron obtener fuentes de Movy por ninguna vía.',
            );
            failure.status = movyHttpStatus(error?.status);
            if (code) {
              failure.code = code;
              failure.upstreamStatus = movyHttpStatus(primary.upstreamStatus);
            }
            failure.movyEnvironment = error.movyEnvironment;
            failure.attempts = [
              ...(error.attempts || [movyAttempt('pages', error)]),
              movyAttempt('navegador', fallbackError),
            ];
            throw failure;
          }
        }
      }
      const apiFirst = provider === 'barbarian';
      const early = apiFirst
        ? await api.then(
            (data) => ({ data }),
            (error) => ({ error }),
          )
        : await Promise.race([
            api.then(
              (data) => ({ data }),
              (error) => ({ error }),
            ),
            new Promise((resolve) => {
              hedgeTimer = environment.setTimeout(() => resolve({ pending: true }), 800);
            }),
          ]);
      if (parent.aborted) throw parent.reason;
      if (early.data)
        return pack(
          early.data,
          queryMode === 'fallback' && dependencies.extractors?.resolve ? queryDirect() : null,
        );
      if (early.error) {
        try {
          return pack(await queryDirect());
        } catch {
          throw early.error;
        }
      }
      const direct = queryDirect(),
        apiResult = api.then((data) => ({ kind: 'api', data })),
        directResult = direct.then((data) => ({ kind: 'direct', data }));
      try {
        const first = await Promise.any([apiResult, directResult]);
        return pack(first.data, first.kind === 'api' ? direct : api);
      } catch (error) {
        throw error.errors?.[0] || error;
      }
    } catch (error) {
      if (parent.aborted) throw parent.reason;
      throw error;
    } finally {
      environment.clearTimeout(hedgeTimer);
    }
  }

  function setProviders(list = []) {
    catalog = list
      .filter(
        (item) =>
          item?.category === 'movie_tv' &&
          /^[a-z0-9_]{1,50}$/.test(item.id) &&
          visibleProvider(item.id, item.name) &&
          !pausedProvider(item.id) &&
          !isRetiredFrameProvider(item.id, item.name),
      )
      .map(({ id, name, status, tagline }) => ({
        id,
        name: name || names[id] || id,
        status: status || 'unknown',
        tagline: tagline || '',
      }))
      .sort((a, b) => {
        const left = preferred.indexOf(a.id),
          right = preferred.indexOf(b.id);
        return (left < 0 ? preferred.length : left) - (right < 0 ? preferred.length : right);
      });
    const selectable = catalog.filter((item) =>
      ['available', 'unknown', 'down'].includes(item.status),
    );
    if (selectable.length) {
      available = [...new Set(selectable.map((item) => item.id))];
      reportedDown = new Set(selectable.filter((item) => item.status === 'down').map((p) => p.id));
      for (const { id, name } of selectable) names[id] = name;
    } else available = available.filter((id) => !isPersonalAddon(id));
    return providerList();
  }
  function providerList() {
    return [...available].sort(compareFrameProviderDisplay);
  }
  function providerInfo() {
    return catalog.length
      ? catalog.map((p) => ({ ...p })).sort((a, b) => compareFrameProviderDisplay(a.id, b.id))
      : providerList().map((id) => ({ id, name: names[id] || id, status: 'unknown' }));
  }
  function providerName(id) {
    return names[id] || id || 'Automático';
  }
  function failureStatus(error, selected) {
    const detail = String(error?.message || '');
    if (error?.name === 'TimeoutError' || /timeout|timed out|tardó demasiado/i.test(detail))
      return selected
        ? 'La consulta de este servidor tardó demasiado. Probá Automático o reintentá.'
        : 'Una consulta tardó demasiado. Seguimos buscando alternativas…';
    if (/sin fuentes|no devolvió fuentes/i.test(detail))
      return selected
        ? 'Este servidor no devolvió fuentes. Probá Automático o reintentá.'
        : 'Un servidor no devolvió fuentes. Seguimos buscando alternativas…';
    return selected
      ? 'No se pudo consultar este servidor. Probá Automático o reintentá.'
      : 'Falló la consulta de un servidor. Seguimos buscando alternativas…';
  }
  /**
   * Corre hasta PROVIDER_CONCURRENCY consultas y devuelve la primera fuente utilizable.
   * @returns {Promise<any>}
   */
  function firstUsable(providers, query, signal, serial = false) {
    return new Promise((resolve, reject) => {
      let next = 0,
        running = 0,
        done = false;
      const finish = (cb, result) => {
        if (done) return;
        done = true;
        signal.removeEventListener('abort', abort);
        cb(result);
      };
      const abort = () => finish(reject, signal.reason);
      if (signal.aborted) return abort();
      if (!providers.length) return finish(reject, Error('Sin proveedores'));
      signal.addEventListener('abort', abort, { once: true });
      function launch() {
        while (!done && running < (serial ? 1 : PROVIDER_CONCURRENCY) && next < providers.length) {
          const provider = providers[next++];
          running++;
          query(provider).then(
            (value) => finish(resolve, value),
            (error) => {
              running--;
              if (next === providers.length && !running) finish(reject, error);
              else launch();
            },
          );
        }
      }
      launch();
    });
  }
  async function resolve(media, episode, selected, parent, onStatus, excluded = new Set()) {
    if (pausedProvider(selected)) throw Error('Fuente de FrameXTV desactivada temporalmente.');
    if (isRetiredFrameProvider(selected)) throw Error('Este proveedor fue retirado.');
    const automatic = available.filter((provider) => provider !== 'bowler');
    const ranked = dependencies.sourceHealth?.order(automatic) || automatic;
    const ordered = selected
      ? [selected]
      : [
          ...ranked.filter((id) => !reportedDown.has(id)),
          ...ranked.filter((id) => reportedDown.has(id)),
        ];
    // Automático y selección manual comparten el mismo techo: ninguna carga queda abierta.
    const signal = environment.AbortSignal.any([
      parent,
      environment.AbortSignal.timeout(automaticTimeout),
    ]);
    const timeoutError = () =>
      isPersonalAddon(selected)
        ? Object.assign(Error(personalAddonErrors.ADDON_TIMEOUT), { code: 'ADDON_TIMEOUT' })
        : Error('Las fuentes tardaron demasiado en responder. Elegí otro servidor o reintentá.');
    // La prioridad de reproducción es independiente del orden visual del menú.
    const priority = selected
      ? []
      : ['addon_latam', ...featuredProviders].filter(
          (id) => available.includes(id) && !excluded.has(id),
        );
    const providers = [
        ...priority,
        ...ordered.filter(
          (id) =>
            !excluded.has(id) &&
            !priority.includes(id) &&
            (selected || !framePlaybackPaused || id !== 'movy'),
        ),
      ],
      attemptedProviders = [],
      diagnostics = [],
      exhausted = new Set(),
      controllers = new Map();
    if (!selected && !excluded.size && !providers.length)
      throw Object.assign(Error('Sin complementos habilitados'), { code: 'NO_AUTO_ADDONS' });
    const query = async (provider) => {
      onStatus('Consultando ' + (names[provider] || provider) + '…');
      const controller = new environment.AbortController();
      controllers.set(provider, controller);
      const querySignal = environment.AbortSignal.any([signal, controller.signal]);
      attemptedProviders.push(provider);
      const started = environment.Date.now();
      dependencies.servers?.providerState?.(provider, 'loading');
      try {
        const result = await backend(media, episode, provider, querySignal),
          data = result.data,
          usable = sources(data, provider);
        if (
          !selected &&
          usesTorBoxTransport(provider) &&
          usable.every((s) => s.quality === unknownQuality)
        )
          throw Error('Sin resolución identificada');
        if (!usable.length) throw Error(provider === 'bowler' ? BOWLER_MESSAGE : 'Sin fuentes');
        dependencies.sourceHealth?.recordQuery(provider, {
          elapsedMs: result.elapsedMs,
          sourceCount: usable.length,
        });
        dependencies.servers?.providerState?.(provider, 'ready', usable.length);
        const known = new Set(usable.map((source) => source.url));
        const knownSubtitles = new Set((data.subtitles || []).map((item) => item.url));
        const backlog = [],
          listeners = new Set();
        const updates = result.updates.map((promise) =>
          Promise.resolve(promise)
            .then((items) => {
              if (querySignal.aborted) return [];
              const batch = items
                .flatMap((item) => sources(item, provider))
                .filter((item) => {
                  if (known.has(item.url)) return false;
                  known.add(item.url);
                  return true;
                });
              const subtitles = items
                .flatMap((item) => (Array.isArray(item.subtitles) ? item.subtitles : []))
                .filter((item) => item && typeof item.url === 'string')
                .map((item) => ({ ...item, url: url(item.url) }))
                .filter(
                  (item) =>
                    item.url && !knownSubtitles.has(item.url) && knownSubtitles.add(item.url),
                );
              if (batch.length || subtitles.length) {
                backlog.push({ sources: batch, subtitles });
                for (const listener of listeners) listener(batch, subtitles);
              }
              return batch;
            })
            .catch(() => []),
        );
        return {
          ...data,
          sources: usable,
          provider,
          diagnostics: [
            ...diagnostics,
            { provider, elapsedMs: result.elapsedMs, sourceCount: usable.length },
          ],
          additional: Promise.all(updates).then((items) => items.flat()),
          subscribeAdditional(listener) {
            for (const batch of backlog) listener(batch.sources, batch.subtitles);
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
        };
      } catch (error) {
        // Las consultas canceladas por el plazo o por cambiar de título no cuentan como fallo.
        if (querySignal.aborted) {
          dependencies.servers?.providerState?.(provider, 'idle');
          throw error;
        }
        exhausted.add(provider);
        diagnostics.push({
          provider,
          elapsedMs: Math.max(0, environment.Date.now() - started),
          sourceCount: 0,
        });
        dependencies.servers?.providerState?.(provider, 'failed');
        dependencies.sourceHealth?.record(provider, false);
        onStatus(failureStatus(error, selected));
        throw provider === 'bowler' && error.message === 'Sin fuentes'
          ? Error(BOWLER_MESSAGE)
          : error;
      }
    };
    try {
      // Reservar tiempo para el siguiente complemento aunque uno no responda.
      const attempt = async (provider) => {
        if (!priority.includes(provider) || provider === providers.at(-1)) return query(provider);
        const timeout = provider === 'addon_latam' ? 15000 : 25000;
        let timer;
        try {
          return await Promise.race([
            query(provider),
            new Promise((_, reject) => {
              timer = environment.setTimeout(
                () => {
                  exhausted.add(provider);
                  controllers.get(provider)?.abort();
                  reject(Error('La consulta tardó demasiado.'));
                },
                Math.min(timeout, Math.max(1, Math.floor(automaticTimeout / priority.length))),
              );
            }),
          ]);
        } finally {
          environment.clearTimeout(timer);
        }
      };
      const result = await firstUsable(providers, attempt, signal, priority.length > 0);
      exhausted.add(result.provider);
      for (const [provider, controller] of controllers) {
        if (provider !== result.provider) controller.abort();
      }
      return {
        ...result,
        attemptedProviders: [...attemptedProviders],
        exhaustedProviders: [...exhausted],
      };
    } catch (error) {
      if (parent.aborted) throw parent.reason;
      if (signal.aborted) throw timeoutError();
      const failure = new Error(
        error?.message && error.message !== 'Sin proveedores'
          ? error.message
          : 'No encontramos fuentes en los servidores disponibles',
      );
      failure.status = movyHttpStatus(error?.status);
      if (error?.attempts) failure.attempts = error.attempts;
      if (error?.movyEnvironment) failure.movyEnvironment = error.movyEnvironment;
      if (Object.hasOwn(personalAddonErrors, error?.code || '')) {
        failure.provider = error.provider;
        failure.code = error.code;
        failure.upstreamStatus = movyHttpStatus(error.upstreamStatus);
        if (error.aioStreams) failure.aioStreams = error.aioStreams;
      }
      if (Object.hasOwn(MOVY_ERRORS, error?.code || '')) {
        failure.code = error.code;
        failure.upstreamStatus = movyHttpStatus(error.upstreamStatus);
      }
      throw failure;
    }
  }
  return {
    resolve,
    kind,
    setTransportPolicy,
    setBrowserQueryMode,
    setProviders,
    providerList,
    providerInfo,
    providerName,
    normalizeUrl: url,
    languageRank,
    quality,
  };
}
