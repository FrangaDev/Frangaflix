// @ts-check
import { providerMediaTarget } from '../../../shared/provider-media.js';
import { browserEnvironment } from '../../core/environment.js';
import { MOVY_ERRORS, movyHttpStatus, movyAttempt } from '../../../shared/movy-status.js';
import { createQueryPool } from './query-pool.js';

function movyFailure(apiError, browserError, browserFirst = false) {
  const primary = Object.hasOwn(MOVY_ERRORS, apiError?.code || '') ? apiError : browserError;
  const code = Object.hasOwn(MOVY_ERRORS, primary?.code || '') ? primary.code : '';
  const failure = new Error(
    MOVY_ERRORS[code] || 'No se pudieron obtener fuentes de Movy por ninguna vía.',
  );
  failure.status = movyHttpStatus(apiError?.status);
  if (code) {
    failure.code = code;
    failure.upstreamStatus = movyHttpStatus(primary.upstreamStatus);
  }
  const apiAttempt = movyAttempt('pages', apiError);
  const browserAttempt = movyAttempt('navegador', browserError);
  failure.attempts = browserFirst ? [browserAttempt, apiAttempt] : [apiAttempt, browserAttempt];
  return failure;
}

/**
 * Crea una instancia aislada de Sources.
 * @param {{extractors: any, servers: any, sourceHealth: any, automaticTimeout?: number, movyTimeout?: number, browserEnrichment?: boolean}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSources(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const queryMovy = createQueryPool(environment.AbortController);

  const API = '/api/frame';
  const FRAME_ORIGIN = 'https://api.framextv.tech';
  const automaticTimeout = Math.max(1, Number(dependencies.automaticTimeout) || 60000);
  const movyTimeout = Math.max(
    1,
    Number(dependencies.movyTimeout) ||
      (dependencies.automaticTimeout ? automaticTimeout : 90000),
  );
  // Después de Movy, las alternativas se consultan de a tres.
  const PROVIDER_CONCURRENCY = 3;
  const MOVY_BROWSER_FIRST_TIMEOUT_MS = 45000;
  // Servidores que FrameXTV también reproduce directo desde el navegador.
  const DIRECT_HOSTS = ['cheaptruckrepairs.cc', 'solarpanelcleaning.cc'];
  const BOWLER_MESSAGE =
    'Bowler no devolvió fuentes identificadas en inglés o español para este título.';
  let transportPolicy = { frameProxy: true };
  let browserQueryMode = dependencies.browserEnrichment ? 'fallback' : 'recovery';
  const preferred = [
    'movy',
    'miner',
    'valkyrie',
    'headhunter',
    'barbarian',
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
    'super_barbarian',
    'hog_rider',
    'ice_golem',
    'bowler',
  ];
  const names = {
    movy: 'Movy',
    barbarian: 'Barbarian I',
    archer: 'Archer II',
    goblin: 'Goblin III',
    pekka: 'P.E.K.K.A IV',
    wizard: 'Wizard V',
    valkyrie: 'Valkyrie VI',
    golem: 'Golem VII',
    witch: 'Witch VIII',
    dragon: 'Dragon IX',
    mini_pekka: 'Pekka X',
    giant: 'Giant XI',
    lavahound: 'Lava Hound XII',
    super_dragon: 'Super Dragon XIII',
    wall_breaker: 'Wall Breaker XIV',
    yeti: 'Yeti XV',
    super_barbarian: 'Super Barbarian XVI',
    super_pekka: 'Super PEKKA XVII',
    miner: 'Miner XIX',
    hog_rider: 'Hog Rider XX',
    headhunter: 'Headhunter XXXI',
    electro_wizard: 'Electro Wizard XXXII',
    ice_golem: 'Ice Golem',
    bowler: 'Bowler XVIII',
  };
  let available = [...preferred],
    catalog = [];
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
  function transports(source, normalized) {
    const frame = normalized.includes('/api/frame/media?') ? normalized : '';
    const signed = signedURL(source);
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
    if ((frame || source.provider === 'movy') && directRank(source) > 0)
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
    if (['pages', 'fallback', 'recovery', 'browser-first'].includes(mode)) browserQueryMode = mode;
    return browserQueryMode;
  }
  function kind(source) {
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
          transports: normalized ? transports(source, normalized) : [],
          sourceIndex: index,
        };
      })
      .filter((source) => source.url && !seen.has(source.url) && seen.add(source.url))
      .sort(
        (a, b) =>
          languageRank(a) - languageRank(b) ||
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
    let hedgeTimer;
    const requestApi = async (signal) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await environment.fetch(API + '/api/stream?' + query, {
          signal,
        });
        if (provider !== 'movy' && attempt === 0 && [502, 503, 504].includes(response.status)) {
          await response.body?.cancel();
          continue;
        }
        if (!response.ok) {
          const error = new Error('Consulta HTTP ' + response.status);
          error.status = movyHttpStatus(response.status);
          if (provider === 'movy') {
            // El diagnóstico sólo conserva códigos conocidos, nunca mensajes del servidor.
            const detail = await response.json().catch(() => null);
            if (Object.hasOwn(MOVY_ERRORS, detail?.code || '')) {
              error.code = detail.code;
              error.message = MOVY_ERRORS[detail.code];
              error.upstreamStatus = movyHttpStatus(detail.upstreamStatus);
            }
          }
          throw error;
        }
        const data = await response.json();
        if (signal.aborted) throw signal.reason;
        setTransportPolicy(data.transport || {});
        if (!data.success) throw Error(data.error || 'Sin fuentes');
        if (sources(data, provider).length) return data;
        throw Error('Sin fuentes');
      }
      throw Error('Sin fuentes');
    };
    const queryApi = () => {
      const signal = environment.AbortSignal.any([
        parent,
        environment.AbortSignal.timeout(
          ['movy', 'headhunter', 'hog_rider', 'lavahound'].includes(provider) ? 45000 : 25000,
        ),
      ]);
      return provider === 'movy'
        ? queryMovy(query.toString(), signal, requestApi)
        : requestApi(signal);
    };
    const queryDirect = async (timeout = provider === 'movy' ? 45000 : 28000) => {
      const directSignal = environment.AbortSignal.any([
        parent,
        environment.AbortSignal.timeout(timeout),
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
    const packRoute = (data, via, fallback = false) =>
      pack({ ...data, sourceResolution: via, sourceFallback: fallback });
    try {
      if (
        provider === 'movy' &&
        queryMode === 'browser-first' &&
        dependencies.extractors?.resolve
      ) {
        try {
          return packRoute(await queryDirect(MOVY_BROWSER_FIRST_TIMEOUT_MS), 'navegador');
        } catch (browserError) {
          if (parent.aborted) throw parent.reason;
          // Pages sólo se inicia cuando el intento local termina sin fuentes.
          try {
            return packRoute(await queryApi(), 'pages', true);
          } catch (apiError) {
            if (parent.aborted) throw parent.reason;
            throw movyFailure(apiError, browserError, true);
          }
        }
      }
      const api = queryApi();
      if (queryMode === 'pages') return pack(await api);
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
            return pack(await queryDirect());
          } catch (fallbackError) {
            if (parent.aborted) throw parent.reason;
            throw movyFailure(error, fallbackError);
          }
        }
      }
      const apiFirst = ['miner', 'valkyrie', 'barbarian'].includes(provider);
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
          ['fallback', 'browser-first'].includes(queryMode) && dependencies.extractors?.resolve
            ? queryDirect()
            : null,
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
      .filter((item) => item?.category === 'movie_tv' && /^[a-z0-9_]{1,50}$/.test(item.id))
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
    const valid = list
      .filter(
        (item) =>
          item?.category === 'movie_tv' &&
          item.status === 'available' &&
          /^[a-z0-9_]+$/.test(item.id),
      )
      .map((item) => item.id);
    if (valid.length) {
      available = [...new Set([...preferred.filter((id) => valid.includes(id)), ...valid])];
      for (const item of list) if (valid.includes(item.id) && item.name) names[item.id] = item.name;
    }
    return [...available];
  }
  function providerList() {
    return [...available];
  }
  function providerInfo() {
    return catalog.length
      ? catalog.map((p) => ({ ...p }))
      : available.map((id) => ({ id, name: names[id] || id, status: 'unknown' }));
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
  function firstUsable(providers, query, signal) {
    return new Promise((resolve, reject) => {
      let next = 0,
        running = 0,
        done = false,
        lastError = null;
      const settle = (callback, value) => {
        if (done) return;
        done = true;
        callback(value);
      };
      signal.addEventListener('abort', () => settle(reject, signal.reason), { once: true });
      const launch = () => {
        while (!done && running < PROVIDER_CONCURRENCY && next < providers.length) {
          running++;
          query(providers[next++]).then(
            (value) => settle(resolve, value),
            (error) => {
              lastError = error;
              running--;
              if (next >= providers.length && running === 0) settle(reject, lastError);
              else launch();
            },
          );
        }
        if (!providers.length) settle(reject, Error('Sin proveedores'));
      };
      launch();
    });
  }
  async function resolve(media, episode, selected, parent, onStatus, excluded = new Set()) {
    if (parent.aborted) throw parent.reason;
    const automatic = available.filter((provider) => provider !== 'bowler');
    const ordered = selected
      ? [selected]
      : dependencies.sourceHealth?.order(automatic) || automatic;
    const providers = ordered.filter((provider) => !excluded.has(provider));
    const movyFirst = !selected && providers.includes('movy');
    if (movyFirst) providers.unshift(...providers.splice(providers.indexOf('movy'), 1));
    const phaseSignal = (timeout) =>
      environment.AbortSignal.any([parent, environment.AbortSignal.timeout(timeout)]);
    let signal = phaseSignal(movyFirst || selected === 'movy' ? movyTimeout : automaticTimeout);
    const timeoutError = () =>
      Error('Las fuentes tardaron demasiado en responder. Elegí otro servidor o reintentá.');
    const attemptedProviders = [],
      diagnostics = [],
      exhausted = new Set(),
      controllers = new Map();
    onStatus(
      'Consultando ' +
        providers
          .slice(0, movyFirst ? 1 : PROVIDER_CONCURRENCY)
          .map((provider) => names[provider] || provider)
          .join(', ') +
        ' · prioridad inglés y alta calidad…',
    );
    const query = async (provider) => {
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
        if (!usable.length) throw Error(provider === 'bowler' ? BOWLER_MESSAGE : 'Sin fuentes');
        dependencies.sourceHealth?.recordQuery(provider, {
          elapsedMs: result.elapsedMs,
          sourceCount: usable.length,
        });
        dependencies.servers?.providerState?.(provider, 'ready');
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
          if (!exhausted.has(provider)) dependencies.servers?.providerState?.(provider, 'idle');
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
      let result;
      if (movyFirst) {
        const started = environment.Date.now();
        try {
          result = await firstUsable(['movy'], query, signal);
        } catch (error) {
          if (parent.aborted) throw parent.reason;
          exhausted.add('movy');
          controllers.get('movy')?.abort();
          if (signal.aborted) {
            dependencies.servers?.providerState?.('movy', 'failed');
            dependencies.sourceHealth?.record('movy', false);
            diagnostics.push({
              provider: 'movy',
              elapsedMs: Math.max(0, environment.Date.now() - started),
              sourceCount: 0,
            });
          }
          const remaining = providers.filter((provider) => provider !== 'movy');
          if (!remaining.length) throw error;
          // El plazo de alternativas comienza ahora: Movy no consume su margen.
          signal = phaseSignal(automaticTimeout);
          onStatus('Movy no consiguió fuentes. Buscando en los demás proveedores…');
          result = await firstUsable(remaining, query, signal);
        }
      } else result = await firstUsable(providers, query, signal);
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
