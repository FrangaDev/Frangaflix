import { surpriseMovie } from './surprise.js';
// @ts-check

import { browserEnvironment } from '../../core/environment.js';
import { EMBED_ORIGIN } from '../../core/config.js';
import { createCatalogState } from './state.js';
import { createDiscovery } from './discovery.js';
import { createAnimeCatalog } from './anime.js';
import {
  createRouteMedia,
  createRememberMedia,
  createKnownMedia,
  createResumeWatching,
  createWatchEpisode,
  createSyncNewEpisodes,
  createOpenAnime,
  createSearchCandidates,
  createAllCatalogItems,
  createInit,
  createSearch,
  createOpenDetail,
  createApplyRoute,
  createStop,
  createEpisodeNumbers,
  createPlayEmbed,
  createRecordProgress,
  createQueueNextEpisode,
  createToggleWatched,
  createToggleFavorite,
  createPlay,
  createRefreshLibrary,
} from './actions.js';
import {
  createCard,
  createGrid,
  createRender,
  createSetHero,
  createFavoriteLabel,
  createUpdatePlayAction,
  createRenderEpisodes,
} from './view.js';

/**
 * Compone la vista y las acciones del catálogo sin publicarlas como globals.
 * @param {object} dependencies Contratos suministrados por main.
 * @param {object} host APIs del navegador.
 * @returns {object} API pública del catálogo.
 */
export function createCatalog(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const state = createCatalogState();
  state.libraryMode = dependencies.account?.mode;
  const controller = {};
  const ports = Object.create(dependencies, { catalog: { get: () => controller } });
  controller.discovery = createDiscovery(ports, state, host);
  controller.anime = createAnimeCatalog(ports, state, host);
  controller.routeMedia = createRouteMedia(ports, state, host);
  controller.rememberMedia = createRememberMedia(ports, state, host);
  controller.knownMedia = createKnownMedia(ports, state, host);
  controller.resumeWatching = createResumeWatching(ports, state, host);
  controller.watchEpisode = createWatchEpisode(ports, state, host);
  controller.syncNewEpisodes = createSyncNewEpisodes(ports, state, host);
  controller.card = createCard(ports, state, host);
  controller.openAnime = createOpenAnime(ports, state, host);
  controller.grid = createGrid(ports, state, host);
  controller.searchCandidates = createSearchCandidates(ports, state, host);
  controller.allCatalogItems = createAllCatalogItems(ports, state, host);
  let previousMovie;
  const surprise = environment.document.getElementById('surprise-movie');
  if (surprise)
    surprise.onclick = () => {
      const movie = surpriseMovie(
        dependencies.filters.apply(controller.allCatalogItems()),
        previousMovie,
      );
      if (!movie) return dependencies.dom.toast('No hay películas disponibles con estos filtros.');
      previousMovie = movie.id;
      controller.openDetail(movie);
    };
  controller.render = createRender(ports, state, host);
  controller.setHero = createSetHero(ports, state, host);
  controller.init = createInit(ports, state, host);
  controller.search = createSearch(ports, state, host);
  controller.favoriteLabel = createFavoriteLabel(ports, state, host);
  controller.toggleFavorite = createToggleFavorite(ports);
  controller.openDetail = createOpenDetail(ports, state, host);
  controller.applyRoute = createApplyRoute(ports, state, host);
  controller.stop = createStop(ports, state, host);
  controller.episodeNumbers = createEpisodeNumbers(ports, state, host);
  controller.playEmbed = createPlayEmbed(ports, state, host);
  controller.recordProgress = createRecordProgress(ports, state, host);
  controller.queueNextEpisode = createQueueNextEpisode(ports, host);
  controller.updatePlayAction = createUpdatePlayAction(ports, state, host);
  controller.renderEpisodes = createRenderEpisodes(ports, state, host);
  controller.toggleWatched = createToggleWatched(ports, state, host);
  controller.play = createPlay(ports, state, host);
  controller.refreshLibrary = createRefreshLibrary(ports, state, host);
  Object.defineProperties(controller, {
    selected: { get: () => state.selected },
    view: { get: () => state.view },
  });
  environment.document.querySelectorAll('[data-view]').forEach(
    (b) =>
      (b.onclick = () => {
        state.request++;
        state.view = b.dataset.view;
        state.searchTerm = '';
        dependencies.dom.$('query').value = '';
        if (dependencies.dom.$('detail').open) {
          state.routeSync = true;
          dependencies.dom.$('detail').close();
          state.routeSync = false;
        }
        dependencies.router.setRoute('/', environment.location.pathname === '/');
        dependencies.router.routeClasses('home');
        controller.render();
        dependencies.dom.notice(
          state.view === 'favorites' ? '' : 'La disponibilidad se comprueba al reproducir.',
        );
        environment.window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }),
  );
  dependencies.dom.$('search-form').onsubmit = (e) => {
    e.preventDefault();
    controller.search();
  };
  dependencies.dom.$('more').onclick = () => controller.search(true);
  dependencies.dom.$('season').addEventListener('change', controller.renderEpisodes);
  dependencies.dom.$('episode').addEventListener('change', controller.renderEpisodes);
  dependencies.dom.$('mark-watched').onclick = () =>
    controller.toggleWatched(state.selected, controller.episodeNumbers());
  dependencies.dom.$('playback-mode').value =
    dependencies.preferences.get('mode') === 'embed' ? 'embed' : 'direct';
  dependencies.dom.$('playback-mode').onchange = () => {
    dependencies.preferences.set('mode', dependencies.dom.$('playback-mode').value);
    if (!dependencies.dom.$('player').hidden) controller.play();
  };
  dependencies.dom.$('provider-select').onchange = () => {
    const provider = dependencies.dom.$('provider-select').value;
    dependencies.preferences.set('provider', provider);
    dependencies.preferences.seriesProvider?.(state.selected, provider);
    if (
      !dependencies.dom.$('player').hidden &&
      dependencies.dom.$('playback-mode').value === 'direct'
    )
      controller.play(true, provider);
  };
  dependencies.dom.$('play').onclick = controller.play;
  dependencies.dom.$('apply').onclick = controller.play;
  dependencies.dom.$('retry').onclick = controller.play;
  dependencies.dom.$('next').onclick = () => {
    const nums = controller.episodeNumbers();
    if (!nums) return;
    const next = dependencies.getNext?.();
    if (next === null) {
      dependencies.dom.toast('Llegaste al último episodio estrenado de la ficha.');
      return;
    }
    dependencies.dom.$('season').value = next?.season ?? nums.season;
    dependencies.dom.$('episode').value = next?.episode ?? nums.episode + 1;
    controller.renderEpisodes();
    controller.play();
  };
  dependencies.dom.$('favorite').onclick = () => {
    controller.toggleFavorite(state.selected);
  };
  dependencies.dom.$('close').onclick = () => {
    dependencies.router.setRoute('/');
    controller.applyRoute();
  };
  dependencies.dom.$('detail').addEventListener('cancel', (e) => {
    e.preventDefault();
    dependencies.router.setRoute('/');
    controller.applyRoute();
  });
  dependencies.dom.$('detail').addEventListener('close', () => {
    controller.stop();
    dependencies.details?.close();
    dependencies.sagas?.clear();
    state.selected = null;
    controller.render();
    if (!state.routeSync && dependencies.router.routeState().kind !== 'home') {
      dependencies.router.setRoute('/');
      dependencies.router.routeClasses('home');
    }
  });
  environment.window.addEventListener('popstate', () => controller.applyRoute());
  environment.window.addEventListener('message', (e) => {
    if (
      e.origin !== EMBED_ORIGIN ||
      !state.frame ||
      e.source !== state.frame.contentWindow ||
      !state.selected
    )
      return;
    const d = e.data;
    if (!d || d.event !== 'frameXTV:timeupdate') return;
    const t = Number(d.currentTime),
      duration = Number(d.duration);
    if (!Number.isFinite(t) || t < 0 || t > 604800) return;
    environment.clearTimeout(state.timeout);
    dependencies.dom.$('player-status').textContent =
      `Reproduciendo · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${Number.isFinite(duration) && duration > 0 ? ' / ' + Math.floor(duration / 60) + ' min' : ''}`;
    const k = dependencies.media.key(state.selected);
    if (dependencies.store.playbackHistory[k])
      controller.recordProgress(state.selected, dependencies.store.playbackHistory[k], t, duration);
  });
  environment.window.addEventListener('pagehide', () => {
    dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
    dependencies.account?.flush(true);
  });
  environment.document.addEventListener('visibilitychange', () => {
    if (environment.document.hidden) {
      dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
      dependencies.account?.flush(true);
    }
  });
  environment.document.addEventListener(
    'pause',
    () => {
      dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
      dependencies.account?.flush();
    },
    true,
  );
  dependencies.dom
    .$('detail')
    .addEventListener('close', () =>
      dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory),
    );
  dependencies.dom.$('help').onclick = () => dependencies.dom.$('help-dialog').showModal();
  dependencies.dom.$('help-close').onclick = () => dependencies.dom.$('help-dialog').close();
  dependencies.filters.bind(controller.render, controller.allCatalogItems);
  environment.window.addEventListener('frangaflix:library-updated', controller.refreshLibrary);
  environment.window.addEventListener(
    'frangaflix:catalog-updated',
    controller.discovery.loadPublic,
  );
  let loadedFor;
  function refreshLists() {
    const owner = dependencies.account?.user?.id;
    if (owner && owner !== loadedFor) void controller.discovery.loadPublic();
    loadedFor = owner;
  }
  environment.window.addEventListener('frangaflix:library-updated', refreshLists);
  controller.start = () => {
    if (dependencies.account)
      dependencies.account.ready.then(() => {
        refreshLists();
        controller.refreshLibrary();
        controller.init();
      });
    else controller.init();
  };
  return controller;
}

export { createMetadata } from './metadata.js';
export { createFilters } from './filters.js';
export { createPlayAction } from './play-action.js';
export { createSearchMatch } from './search-match.js';
export { createSuggestions } from './suggestions.js';
export { createDetails } from './details.js';
export { createSagas } from './sagas.js';

export { createHeader } from './header.js';
