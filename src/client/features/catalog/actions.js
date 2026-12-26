import { splitYear } from './search-match.js';
// @ts-check
import { nextEpisodeSettings } from '../../../shared/track-preferences.js';
import { searchPublicLists } from './public-lists.js';
import { browserEnvironment } from '../../core/environment.js';
import { backdropArtwork, posterArtwork } from '../../core/artwork.js';
import { EMBED_ORIGIN } from '../../core/config.js';
const ROUTE_MEDIA_KEY = 'frangaflix-route-media';

/** Alterna el guardado desde la ficha o desde una portada usando la misma biblioteca. */
export function createToggleFavorite(dependencies) {
  return (media) => {
    if (!media || !['movie', 'tv'].includes(media.type) || !/^\d+$/.test(String(media.id)))
      return false;
    if (dependencies.account && !['account', 'local'].includes(dependencies.account.mode))
      return false;
    const key = dependencies.media.key(media);
    if (dependencies.store.favorites[key]) delete dependencies.store.favorites[key];
    else dependencies.store.favorites[key] = media;
    dependencies.store.save('fran-cinema-favorites', dependencies.store.favorites);
    if (!dependencies.catalog.discovery?.refreshFavorite?.(key)) dependencies.catalog.render();
    dependencies.catalog.favoriteLabel();
    return true;
  };
}

/**
 * Construye la acción routeMedia con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createRouteMedia(dependencies) {
  function routeMedia() {
    return dependencies.store.read(ROUTE_MEDIA_KEY, {});
  }
  return routeMedia;
}

/**
 * Construye la acción rememberMedia con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createRememberMedia(dependencies) {
  function rememberMedia(media) {
    const item = dependencies.media.normalize(media),
      saved = dependencies.catalog.routeMedia();
    saved[dependencies.media.key(item)] = item;
    const trimmed = Object.fromEntries(Object.entries(saved).slice(-250));
    dependencies.store.save(ROUTE_MEDIA_KEY, trimmed);
    return item;
  }
  return rememberMedia;
}

/**
 * Construye la acción knownMedia con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createKnownMedia(dependencies, catalogState) {
  function knownMedia(type, id) {
    const wanted = type + ':' + id,
      candidates = [
        ...Object.values(dependencies.catalog.routeMedia()),
        ...Object.values(dependencies.store.favorites),
        ...Object.values(dependencies.store.playbackHistory),
        ...Object.values({
          ...catalogState.catalog?.rails,
          ...catalogState.discoveryRails,
        }).flatMap((rail) => rail.results || []),
        catalogState.catalog?.hero,
      ]
        .filter(Boolean)
        .map(dependencies.media.normalize);
    return candidates.find((item) => dependencies.media.key(item) === wanted) || null;
  }
  return knownMedia;
}

/**
 * Construye la acción resumeWatching con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createResumeWatching(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function resumeWatching(media) {
    const saved = dependencies.store.playbackHistory[dependencies.media.key(media)];
    if (!saved) return dependencies.catalog.openDetail(media);
    const nums = { season: saved.season || 1, episode: saved.episode || 1 };
    dependencies.router.setRoute(dependencies.router.watchURL(media, nums));
    dependencies.catalog.openDetail(media, { watch: true, route: false, ...nums });
    environment.window.scrollTo(0, 0);
  }
  return resumeWatching;
}

/**
 * Construye la acción watchEpisode con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createWatchEpisode(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function watchEpisode(media, episode) {
    if (dependencies.account && !['account', 'local'].includes(dependencies.account.mode)) return;
    dependencies.suggestions?.close();
    const nums = { season: episode.season, episode: episode.episode };
    dependencies.router.setRoute(dependencies.router.watchURL(media, nums));
    dependencies.catalog.openDetail(media, { watch: true, route: false, ...nums });
    environment.window.scrollTo(0, 0);
  }
  return watchEpisode;
}

/**
 * Construye la acción syncNewEpisodes con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createSyncNewEpisodes(dependencies, catalogState) {
  function syncNewEpisodes() {
    const allowed =
      !dependencies.account || ['account', 'local'].includes(dependencies.account.mode);
    dependencies.newEpisodes?.sync({
      favorites: allowed ? dependencies.store.favorites : {},
      watched: dependencies.store.watched,
      history: dependencies.store.playbackHistory,
      owner: allowed ? String(dependencies.account?.user?.id || 'local') : '',
      visible:
        allowed &&
        dependencies.router.routeState().kind === 'home' &&
        !catalogState.searchTerm &&
        ['home', 'favorites'].includes(catalogState.view),
    });
  }
  return syncNewEpisodes;
}

/**
 * Construye la acción openAnime con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createOpenAnime(dependencies, catalogState) {
  async function openAnime(media) {
    const ticket = ++catalogState.request;
    dependencies.dom.notice('Buscando la ficha de ' + media.title + '…');
    try {
      const data = await dependencies.api(
        '/api/search?q=' + encodeURIComponent(media.title) + '&type=multi&page=1',
      );
      if (ticket !== catalogState.request) return;
      const title = (s) =>
        String(s)
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
      const matches = (data.results || [])
        .filter((m) => ['tv', 'movie'].includes(m.type || m.media_type))
        .map(dependencies.media.normalize)
        .filter(
          (m) =>
            title(m.title) === title(media.title) &&
            (!media.year || String(m.year) === String(media.year)),
        );
      if (matches.length !== 1) {
        dependencies.dom.notice(
          'No pudimos confirmar una ficha única para este anime. Buscalo por nombre para elegir la versión.',
          true,
        );
        return;
      }
      dependencies.catalog.openDetail(matches[0]);
      dependencies.dom.notice('La disponibilidad se comprueba al reproducir.');
    } catch {
      if (ticket === catalogState.request)
        dependencies.dom.notice('No pudimos cargar la ficha del anime. Volvé a intentar.', true);
    }
  }
  return openAnime;
}

/**
 * Construye la acción searchCandidates con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createSearchCandidates(dependencies, catalogState) {
  function searchCandidates() {
    const items =
      catalogState.view === 'favorites'
        ? Object.values(dependencies.store.favorites)
        : [
            ...Object.values({ ...catalogState.catalog?.rails, ...catalogState.discoveryRails })
              .flatMap((r) => r.results || [])
              .map(dependencies.media.normalize),
            ...Object.values(dependencies.store.favorites),
            ...Object.values(dependencies.store.playbackHistory),
            ...catalogState.results,
          ];
    return items
      .filter((m) =>
        catalogState.view === 'movie'
          ? m.type === 'movie'
          : catalogState.view === 'tv'
            ? m.type === 'tv'
            : true,
      )
      .slice(0, 500);
  }
  return searchCandidates;
}

/**
 * Construye la acción allCatalogItems con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createAllCatalogItems(dependencies, catalogState) {
  function allCatalogItems() {
    const source = catalogState.searchTerm
      ? catalogState.results
      : catalogState.view === 'favorites'
        ? Object.values(dependencies.store.favorites)
        : Object.values({ ...catalogState.catalog?.rails, ...catalogState.discoveryRails }).flatMap(
            (r) => (r.results || []).map(dependencies.media.normalize),
          );
    return [...new Map(source.map((m) => [dependencies.media.key(m), m])).values()];
  }
  return allCatalogItems;
}

/**
 * Construye la acción init con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createInit(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  async function init() {
    let updated = false;
    function display(data) {
      environment.document?.getElementById?.('catalog-loading')?.remove();
      catalogState.catalog = data;
      if (
        !dependencies.catalog.discovery ||
        catalogState.view !== 'home' ||
        catalogState.searchTerm
      )
        dependencies.catalog.setHero(data.hero);
      dependencies.catalog.render();
    }
    const fallback = environment
      .fetch('/catalog.json', { signal: environment.AbortSignal.timeout(6000) })
      .then((response) => response.json())
      .then((data) => {
        if (updated || !data?.rails) return false;
        display(data);
        if (!catalogState.discoveryRails?.discovery_trending?.results?.length)
          dependencies.dom.notice('Actualizando catálogo…');
        return true;
      })
      .catch(() => false);
    void dependencies.catalog.discovery?.load();
    try {
      const data = await dependencies.api('/api/home');
      if (!data?.rails) throw Error('Catálogo no válido');
      display(data);
      updated = true;
      dependencies.dom.notice(
        'Catálogo actualizado · La disponibilidad se comprueba al reproducir.',
      );
    } catch {
      const available = await fallback;
      const discovered = !!catalogState.discoveryRails?.discovery_trending?.results?.length;
      dependencies.dom.notice(
        discovered
          ? 'Catálogo actualizado · La disponibilidad se comprueba al reproducir.'
          : available
            ? 'No pudimos actualizar el catálogo. Podés seguir explorando o buscar un título.'
            : 'No pudimos cargar el catálogo. Recargá la página para reintentar.',
        !discovered,
      );
    } finally {
      environment.document?.getElementById?.('catalog-loading')?.remove();
      dependencies.catalog.applyRoute(true);
    }
  }
  return init;
}

/**
 * Construye la acción search con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createSearch(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  async function search(append = false) {
    const q = dependencies.dom.$('query').value.trim().slice(0, 120);
    dependencies.suggestions?.submitted(q);
    if (!q) {
      catalogState.request++;
      catalogState.searchTerm = '';
      dependencies.catalog.render();
      dependencies.dom.notice('');
      return;
    }
    if (!append && dependencies.router.routeState().kind !== 'home') {
      dependencies.router.setRoute('/');
      dependencies.catalog.applyRoute();
      environment.window.scrollTo(0, 0);
    }
    const ticket = ++catalogState.request;
    catalogState.searchTerm = q;
    if (!append) {
      catalogState.page = 1;
      catalogState.results = [];
    }
    const targetPage = append ? catalogState.page + 1 : 1;
    dependencies.dom.notice('Buscando…');
    const skeleton = environment.document
      ?.getElementById?.('loading-cards')
      ?.content?.firstElementChild?.cloneNode(true);
    if (!append && skeleton) dependencies.dom.$('content').replaceChildren(skeleton);
    dependencies.dom.$('more').disabled = true;
    try {
      const scoped = /^(actor|director|saga):\s*(.*)$/i.exec(q);
      if (scoped && catalogState.view !== 'favorites') {
        const mode = scoped[1].toLowerCase(),
          name = scoped[2].trim().slice(0, 100);
        if (name.length < 2) {
          dependencies.dom.notice('Escribí al menos dos caracteres después del tipo de búsqueda.');
          return;
        }
        const group =
          mode === 'saga' &&
          dependencies.sagas?.groups?.find(
            (g) => dependencies.searchMatch.clean(g.name) === dependencies.searchMatch.clean(name),
          );
        const data = group
          ? { results: group.items, name: group.name }
          : await dependencies.api(
              '/api/discovery?explore=' + mode + '&q=' + encodeURIComponent(name),
            );
        if (ticket !== catalogState.request) return;
        const known = new Map(
          dependencies.catalog.searchCandidates().map((m) => [m.type + ':' + m.id, m]),
        );
        catalogState.results = (data.results || [])
          .map(dependencies.media.normalize)
          .map((m) => known.get(m.type + ':' + m.id) || m);
        catalogState.totalPages = 1;
        dependencies.catalog.render();
        dependencies.dom.notice(
          (data.name || name) + ' · ' + catalogState.results.length + ' títulos',
        );
        return;
      }
      if (catalogState.view === 'favorites') {
        catalogState.results = dependencies.searchMatch
          ? dependencies.searchMatch.rank(q, Object.values(dependencies.store.favorites))
          : Object.values(dependencies.store.favorites).filter((m) =>
              m.title.toLocaleLowerCase().includes(q.toLocaleLowerCase()),
            );
        catalogState.totalPages = 1;
      } else {
        const { term, year } = splitYear(q);
        let failure;
        const type = ['movie', 'tv'].includes(catalogState.view) ? catalogState.view : 'multi';
        let data =
          (!append && dependencies.suggestions?.cached?.(term, type)) ||
          (await dependencies
            .api(
              `/api/search?q=${encodeURIComponent(term)}&type=${catalogState.view === 'movie' ? 'movie' : catalogState.view === 'tv' ? 'tv' : 'multi'}&page=${targetPage}`,
            )
            .catch((error) => {
              failure = error;
              return null;
            }));
        if (ticket !== catalogState.request) return;
        if (!append && !data?.results?.length && ![401, 403, 429].includes(failure?.status)) {
          data =
            (await searchPublicLists(
              dependencies.api,
              catalogState.publicLists,
              term,
              catalogState.view,
            )) || data;
        }
        if (!data) throw failure;
        if (ticket !== catalogState.request) return;
        let fresh = (data.results || [])
          .filter((m) => m.type !== 'anime' && m.media_type !== 'person')
          .map(dependencies.media.normalize)
          .filter((m) => /^\d+$/.test(m.id));
        if (year) fresh = fresh.filter((item) => String(item.year).slice(0, 4) === year);
        if (!append && !fresh.length && dependencies.searchMatch) {
          fresh = dependencies.searchMatch
            .rank(q, dependencies.catalog.searchCandidates())
            .filter((m) => m.type !== 'anime');
          if (fresh.length) {
            catalogState.results = fresh;
            catalogState.page = 1;
            catalogState.totalPages = 1;
            dependencies.catalog.render();
            dependencies.dom.notice('Coincidencias con nombres similares del catálogo cargado.');
            return;
          }
        }
        catalogState.results = append
          ? [
              ...catalogState.results,
              ...fresh.filter(
                (m) =>
                  !catalogState.results.some(
                    (old) => dependencies.media.key(old) === dependencies.media.key(m),
                  ),
              ),
            ]
          : fresh;
        catalogState.page = targetPage;
        catalogState.totalPages = Number(data.totalPages || data.total_pages || 1);
      }
      if (ticket !== catalogState.request) return;
      dependencies.catalog.render();
      dependencies.dom.notice(`${catalogState.results.length} títulos mostrados`);
    } catch {
      if (ticket !== catalogState.request) return;
      dependencies.dom.notice(
        'La búsqueda no respondió. Volvé a tocar Buscar para reintentar.',
        true,
      );
      if (!append) {
        dependencies.dom.$('content').replaceChildren();
        dependencies.dom.$('heading').textContent = `Búsqueda: ${q}`;
      }
    } finally {
      skeleton?.remove();
      dependencies.dom.$('more').disabled = false;
    }
  }
  return search;
}

/**
 * Construye la acción openDetail con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createOpenDetail(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  let backdropObserver;
  function updateBackdrop(media, watch) {
    backdropObserver?.disconnect();
    backdropObserver = undefined;
    const root = dependencies.dom.$('detail-backdrop');
    const detail = dependencies.dom.$('detail');
    root.replaceChildren();
    root.style.removeProperty('--detail-backdrop-height');
    root.hidden = true;
    detail.classList.remove('has-backdrop');
    if (watch || !media.backdrop) return;
    const image = environment.document.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.onload = () => {
      if (catalogState.selected !== media || root.firstElementChild !== image) return;
      root.hidden = false;
      detail.classList.add('has-backdrop');
      const resize = () => {
        if (catalogState.selected !== media || root.firstElementChild !== image) return;
        const bottom = dependencies.dom.$('favorite').getBoundingClientRect().bottom;
        const height = Math.max(root.offsetHeight, bottom - root.getBoundingClientRect().top + 24);
        root.style.setProperty('--detail-backdrop-height', Math.ceil(height) + 'px');
      };
      resize();
      if (environment.ResizeObserver) {
        backdropObserver = new environment.ResizeObserver(resize);
        backdropObserver.observe(dependencies.dom.$('detail-summary'));
      }
    };
    image.onerror = () => {
      if (catalogState.selected !== media || root.firstElementChild !== image) return;
      root.replaceChildren();
      root.hidden = true;
      detail.classList.remove('has-backdrop');
    };
    root.append(image);
    if (!environment.document.body.classList.contains('tv-mode')) {
      // La miniatura conserva los colores sin leer píxeles ni solicitar otra imagen.
      image.addEventListener(
        'load',
        () => {
          if (
            catalogState.selected !== media ||
            root.firstElementChild !== image ||
            !image.naturalWidth
          )
            return;
          const halo = environment.document.createElement('canvas');
          halo.width = 8;
          halo.height = 5;
          halo.className = 'detail-halo';
          halo.setAttribute('aria-hidden', 'true');
          const context = halo.getContext('2d');
          if (!context) return;
          context.drawImage(image, 0, 0, 8, 5);
          root.append(halo);
        },
        { once: true },
      );
    }
    backdropArtwork(image, media.backdrop, environment);
  }
  function openDetail(input, options = {}) {
    dependencies.catalog.stop();
    const m = dependencies.catalog.rememberMedia(input);
    catalogState.selected = m;
    const remembered = dependencies.preferences?.seriesProvider?.(m);
    const picker = dependencies.dom.$('provider-select');
    if (
      remembered !== undefined &&
      picker?.options &&
      [...picker.options].some((o) => o.value === remembered)
    )
      picker.value = remembered;
    updateBackdrop(m, options.watch);
    const old = dependencies.store.playbackHistory[dependencies.media.key(m)];
    dependencies.dom.$('detail-info').innerHTML =
      `${m.poster ? `<img src="${dependencies.dom.esc(m.poster)}" alt="">` : ''}<div><h2>${dependencies.dom.esc(m.title)}</h2><p>${dependencies.dom.esc(m.year)}${m.rating ? ' · ★ ' + dependencies.dom.esc(m.rating) : ''} · <span id="detail-tag">${m.type === 'tv' ? 'Serie' : 'Película'}</span></p></div>`;
    const poster = dependencies.dom.$('detail-info').querySelector('img');
    if (poster)
      posterArtwork(poster, m.poster, '(max-width: 560px) 200px, (max-width: 900px) 120px, 180px');
    dependencies.dom.$('detail-summary').classList.toggle('has-poster', !!m.poster);
    dependencies.dom.$('detail-overview').textContent = m.overview || 'Sin descripción disponible.';
    dependencies.dom.$('selected-episode-summary').hidden = m.type !== 'tv';
    dependencies.dom.$('mark-watched').hidden = m.type === 'tv';
    dependencies.dom.$('season').value = options.season || old?.season || 1;
    dependencies.dom.$('episode').value = options.episode || old?.episode || 1;
    dependencies.dom.$('episode-controls').hidden = m.type !== 'tv';
    dependencies.dom.$('player-status').textContent =
      old?.time > 0
        ? `Podés retomar desde el minuto ${Math.floor(old.time / 60)}.`
        : 'Tocá Reproducir para consultar los servidores de video.';
    dependencies.catalog.favoriteLabel();
    if (!dependencies.dom.$('detail').open) dependencies.dom.$('detail').show();
    environment.document.title = m.title + ' · Frangaflix';
    if (options.route !== false) {
      dependencies.router.setRoute(dependencies.router.detailURL(m));
      environment.window.scrollTo(0, 0);
    }
    dependencies.router.routeClasses(options.watch ? 'watch' : 'detail');
    const waitsForEpisodes = options.watch && m.type === 'tv' && !!dependencies.details?.loadDetail;
    dependencies.details?.loadDetail(
      m,
      waitsForEpisodes
        ? () => {
            if (
              catalogState.selected === m &&
              dependencies.router.routeState().kind === 'watch' &&
              dependencies.details?.playState?.() === 'ready'
            ) {
              const nums = dependencies.catalog.episodeNumbers();
              if (nums) {
                const path = dependencies.router.watchURL(m, nums);
                if (environment.location.pathname !== path)
                  dependencies.router.setRoute(path, true);
                dependencies.catalog.play(false);
              }
            }
          }
        : undefined,
    );
    dependencies.catalog.renderEpisodes();
    if (options.watch) dependencies.sagas?.clear();
    else dependencies.sagas?.load(m);
    if (options.watch && !waitsForEpisodes) dependencies.catalog.play(false);
  }
  return openDetail;
}

/**
 * Construye la acción applyRoute con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createApplyRoute(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  async function applyRoute(initial = false) {
    const generation = dependencies.router.advance(),
      route = dependencies.router.routeState();
    if (route.kind === 'home') {
      dependencies.router.routeClasses('home');
      environment.document.title = 'Frangaflix · Tu próxima historia';
      if (dependencies.dom.$('detail').open) {
        catalogState.routeSync = true;
        dependencies.dom.$('detail').close();
        catalogState.routeSync = false;
      }
      return;
    }
    let media = dependencies.catalog.knownMedia(route.type, route.id);
    if (!media)
      try {
        const data = await dependencies.api(
          '/api/search?q=' + encodeURIComponent(route.id) + '&type=' + route.type + '&page=1',
        );
        media =
          (data.results || [])
            .map(dependencies.media.normalize)
            .find((item) => item.type === route.type && item.id === route.id) || null;
      } catch {
        // Dejar que el flujo siguiente informe que no se encontró la ficha.
      }
    if (generation !== dependencies.router.generation) return;
    if (!media) {
      dependencies.router.routeClasses('home');
      dependencies.dom.notice(
        'No encontramos esta ficha. Abrila desde Inicio o buscala por nombre.',
        true,
      );
      if (!initial) dependencies.router.setRoute('/', true);
      return;
    }
    dependencies.catalog.openDetail(media, {
      route: false,
      watch: route.kind === 'watch',
      season: route.season,
      episode: route.episode,
    });
  }
  return applyRoute;
}

/**
 * Construye la acción stop con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createStop(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function stop() {
    catalogState.playbackSession = null;
    dependencies.player?.stop();
    dependencies.dom.$('player-shell').hidden = true;
    environment.clearTimeout(catalogState.timeout);
    catalogState.frame = null;
    dependencies.dom.$('player').replaceChildren();
    dependencies.dom.$('player').hidden = true;
    dependencies.dom.$('player-options').hidden = true;
  }
  return stop;
}

/**
 * Construye la acción episodeNumbers con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createEpisodeNumbers(dependencies) {
  function episodeNumbers() {
    const s = Number(dependencies.dom.$('season').value),
      e = Number(dependencies.dom.$('episode').value);
    if (!Number.isInteger(s) || s < 1 || s > 1000 || !Number.isInteger(e) || e < 1 || e > 10000) {
      dependencies.dom.toast('Ingresá una temporada y un episodio válidos.');
      return null;
    }
    return { season: s, episode: e };
  }
  return episodeNumbers;
}

/**
 * Construye la acción playEmbed con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createPlayEmbed(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function playEmbed() {
    if (!catalogState.selected) return;
    const nums = dependencies.catalog.episodeNumbers();
    if (!nums) return;
    dependencies.catalog.stop();
    const m = catalogState.selected,
      old = dependencies.store.playbackHistory[dependencies.media.key(m)],
      same = m.type === 'movie' || (old?.season === nums.season && old?.episode === nums.episode);
    const start = same && !old?.completed ? Number(old?.time) || 0 : 0;
    const url = new environment.URL(
      m.type === 'tv' ? `/embed/${m.id}/${nums.season}/${nums.episode}` : `/embed/${m.id}`,
      EMBED_ORIGIN,
    );
    url.searchParams.set('autoplay', '1');
    if (dependencies.dom.$('provider-select').value)
      url.searchParams.set('provider', dependencies.dom.$('provider-select').value);
    if (start > 0) url.searchParams.set('t', Math.floor(start));
    dependencies.dom.$('external').href = url.href;
    const f = environment.document.createElement('iframe');
    f.title = `Reproductor de ${m.title}`;
    f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.src = url.href;
    catalogState.frame = f;
    catalogState.playbackSession = { owner: dependencies.account?.user?.id };
    dependencies.dom.$('player').append(f);
    dependencies.dom.$('player-shell').hidden = false;
    dependencies.dom.$('player').hidden = false;
    dependencies.dom.$('player-options').hidden = false;
    dependencies.dom.$('player-status').textContent =
      'Conectando al reproductor… Si no empieza, usá sus opciones de servidor.';
    dependencies.store.playbackHistory[dependencies.media.key(m)] = {
      ...m,
      ...nums,
      time: start,
      duration: same ? old?.duration || 0 : 0,
      completed: false,
      dismissed: false,
      upNext: false,
      updated: environment.Date.now(),
      playback: same ? old?.playback || null : null,
    };
    dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
    catalogState.timeout = environment.setTimeout(() => {
      if (catalogState.frame === f)
        dependencies.dom.$('player-status').textContent =
          'Si el video no comienza, cambiá el servidor dentro del reproductor o probá “Abrir en FrameXTV”.';
    }, 25000);
  }
  return playEmbed;
}

/**
 * Construye la acción recordProgress con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createRecordProgress(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function recordProgress(m, nums, time, duration) {
    const entry = dependencies.store.playbackHistory[dependencies.media.key(m)];
    if (
      !entry ||
      (m.type === 'tv' && (entry.season !== nums.season || entry.episode !== nums.episode))
    )
      return;
    if (!Number.isFinite(time) || time <= 0) return;
    const wasCompleted = entry.completed;
    entry.upNext = false;
    entry.time = time;
    entry.duration = Number.isFinite(duration) && duration > 0 ? duration : entry.duration || 0;
    entry.updated = environment.Date.now();
    entry.completed =
      entry.duration > 0 && time >= entry.duration - Math.min(30, entry.duration * 0.05);
    entry.dismissed = false;
    const session = catalogState.playbackSession;
    if (
      session &&
      session.owner === dependencies.account?.user?.id &&
      (!session.logged || (entry.completed && !session.finished))
    ) {
      session.logged = true;
      session.finished = entry.completed;
      dependencies.account?.recordViewing?.(session, m, nums, entry.completed);
    }
    if (entry.completed && !dependencies.store.watched[dependencies.media.episodeKey(m, nums)]) {
      dependencies.store.watched[dependencies.media.episodeKey(m, nums)] = {
        season: nums.season,
        episode: nums.episode,
        updated: environment.Date.now(),
      };
      dependencies.store.save('frangaflix-watched', dependencies.store.watched);
      dependencies.catalog.renderEpisodes();
    }
    if (
      !catalogState.lastSaved ||
      wasCompleted !== entry.completed ||
      environment.Date.now() - catalogState.lastSaved > 5000
    ) {
      entry.playback = dependencies.player?.getPlaybackState?.() || entry.playback;
      dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
      catalogState.lastSaved = environment.Date.now();
    }
  }
  return recordProgress;
}

/** Deja el episodio confirmado siguiente listo para iniciar al volver al inicio. */
export function createQueueNextEpisode(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  function queueNextEpisode(media, finished, next) {
    if (
      media.type !== 'tv' ||
      !Number.isInteger(next?.season) ||
      !Number.isInteger(next?.episode) ||
      next.season < 1 ||
      next.episode < 1
    )
      return;
    const entry = dependencies.store.playbackHistory[dependencies.media.key(media)];
    if (!entry || entry.season !== finished.season || entry.episode !== finished.episode) return;
    const finishedKey = dependencies.media.episodeKey(media, finished);
    if (!dependencies.store.watched[finishedKey]) {
      dependencies.store.watched[finishedKey] = {
        season: finished.season,
        episode: finished.episode,
        updated: environment.Date.now(),
      };
      dependencies.store.save('frangaflix-watched', dependencies.store.watched);
      dependencies.catalog.renderEpisodes();
    }
    Object.assign(entry, {
      season: next.season,
      episode: next.episode,
      time: 0,
      duration: 0,
      completed: false,
      upNext: true,
      dismissed: false,
      playback: nextEpisodeSettings(entry.playback),
      updated: environment.Date.now(),
    });
    dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
  }
  return queueNextEpisode;
}

/**
 * Construye la acción toggleWatched con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createToggleWatched(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function toggleWatched(media, nums) {
    if (dependencies.account && !['account', 'local'].includes(dependencies.account.mode)) return;
    if (!media || !nums) return;
    const k = dependencies.media.episodeKey(media, nums);
    if (dependencies.store.watched[k]) delete dependencies.store.watched[k];
    else
      dependencies.store.watched[k] = {
        season: nums.season,
        episode: nums.episode,
        updated: environment.Date.now(),
      };
    dependencies.store.save('frangaflix-watched', dependencies.store.watched);
    if (
      dependencies.store.playbackHistory[dependencies.media.key(media)]?.season === nums.season &&
      dependencies.store.playbackHistory[dependencies.media.key(media)]?.episode === nums.episode
    ) {
      dependencies.store.playbackHistory[dependencies.media.key(media)].completed =
        !!dependencies.store.watched[k];
      dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
    }
    dependencies.catalog.renderEpisodes();
  }
  return toggleWatched;
}

/**
 * Construye la acción play con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createPlay(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function play(route = true, provider = undefined) {
    if (dependencies.account && !['account', 'local'].includes(dependencies.account.mode)) {
      dependencies.dom.toast('Iniciá sesión para reproducir.');
      return;
    }
    if (!catalogState.selected) return;
    if (catalogState.selected.type === 'tv' && dependencies.details?.playState?.() === 'loading')
      return;
    if (dependencies.details?.retryDetail?.()) return;
    const nums = dependencies.catalog.episodeNumbers();
    if (!nums) return;
    if (route) {
      dependencies.router.setRoute(dependencies.router.watchURL(catalogState.selected, nums));
      dependencies.router.routeClasses('watch');
      environment.document.title = 'Ver ' + catalogState.selected.title + ' · Frangaflix';
      environment.window.scrollTo(0, 0);
    }
    if (dependencies.dom.$('playback-mode').value === 'direct') {
      dependencies.catalog.stop();
      const m = catalogState.selected,
        old = dependencies.store.playbackHistory[dependencies.media.key(m)],
        same = m.type === 'movie' || (old?.season === nums.season && old?.episode === nums.episode);
      const start = same && !old?.completed ? Number(old?.time) || 0 : 0;
      const playback = same ? old?.playback : nextEpisodeSettings(old?.playback);
      const storedProvider = dependencies.preferences?.seriesProvider?.(m);
      if (provider === undefined && storedProvider !== undefined) {
        const picker = dependencies.dom.$('provider-select');
        if (picker?.options && [...picker.options].some((o) => o.value === storedProvider)) {
          provider = storedProvider;
          picker.value = storedProvider;
        }
      }
      const key = dependencies.media.key(m);
      const owner = dependencies.account?.user?.id;
      const session = { owner };
      catalogState.playbackSession = session;
      const current = () =>
        catalogState.playbackSession === session && dependencies.account?.user?.id === owner;
      let started = false;
      let pendingSettings = playback;
      function progress(time, duration) {
        if (!current() || !Number.isFinite(time) || time <= 0) return;
        if (!started) {
          started = true;
          catalogState.lastSaved = 0;
          dependencies.store.playbackHistory[key] = {
            ...m,
            ...nums,
            time,
            duration: same ? old?.duration || 0 : 0,
            completed: false,
            dismissed: false,
            upNext: false,
            updated: environment.Date.now(),
            playback: pendingSettings || null,
          };
        }
        dependencies.catalog.recordProgress(m, nums, time, duration);
      }
      dependencies.dom.$('player-shell').hidden = false;
      dependencies.dom.$('player').hidden = false;
      dependencies.catalog.renderEpisodes();
      dependencies.player.play(m, nums, start, progress, {
        resume: playback
          ? {
              ...playback,
              provider:
                provider ??
                (same && !old?.upNext
                  ? playback.provider
                  : dependencies.dom.$('provider-select').value),
            }
          : null,
        onEpisodeEnded: (next) => {
          if (current() && started) dependencies.catalog.queueNextEpisode(m, nums, next);
        },
        onSettings: (state) => {
          if (!current()) return;
          pendingSettings = state;
          if (!started) return;
          const entry = dependencies.store.playbackHistory[dependencies.media.key(m)];
          if (
            !entry ||
            (m.type === 'tv' && (entry.season !== nums.season || entry.episode !== nums.episode))
          )
            return;
          entry.playback = state;
          dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
        },
      });
      return;
    }
    dependencies.catalog.playEmbed();
  }
  return play;
}

/**
 * Construye la acción refreshLibrary con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createRefreshLibrary(dependencies, catalogState) {
  function refreshLibrary() {
    const activated =
      dependencies.account?.mode === 'account' && catalogState.libraryMode !== 'account';
    catalogState.libraryMode = dependencies.account?.mode;
    dependencies.store.favorites = dependencies.store.read('fran-cinema-favorites', {});
    dependencies.store.playbackHistory = dependencies.store.read('fran-cinema-history', {});
    dependencies.store.watched = dependencies.store.read('frangaflix-watched', {});
    dependencies.catalog.render();
    if (catalogState.selected) {
      dependencies.catalog.favoriteLabel();
      dependencies.catalog.renderEpisodes();
    }
    if (dependencies.account?.mode === 'locked') {
      dependencies.catalog.stop();
      dependencies.dom.$('play').disabled = true;
      dependencies.dom.$('apply').disabled = true;
      dependencies.dom.$('favorite').disabled = true;
      dependencies.dom.$('mark-watched').disabled = true;
    } else {
      dependencies.dom.$('favorite').disabled = false;
      dependencies.dom.$('mark-watched').disabled = false;
      if (catalogState.selected?.type !== 'tv') {
        dependencies.dom.$('play').disabled = false;
        dependencies.dom.$('apply').disabled = false;
      }
    }
    if (
      activated &&
      catalogState.selected &&
      dependencies.router.routeState().kind === 'watch' &&
      dependencies.dom.$('player-shell').hidden
    )
      dependencies.catalog.play(false);
  }
  return refreshLibrary;
}
