// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * @param {{onChange?: Function}} dependencies Aviso de cambio de vista.
 * @param {object} host History, location y document del navegador.
 * @returns {object} Navegación explícita y generación para descartar búsquedas obsoletas.
 */
export function createRouter(dependencies = {}, host = globalThis) {
  const environment = browserEnvironment(host);
  let generation = 0;
  function detailURL(media) {
    return '/title/' + media.type + '/' + media.id;
  }
  function watchURL(media, episode) {
    return (
      '/watch/' +
      media.id +
      (media.type === 'tv' ? '/' + episode.season + '/' + episode.episode : '')
    );
  }
  function setRoute(path, replace = false) {
    const method = replace ? 'replaceState' : 'pushState';
    try {
      environment.window.history[method]({}, '', path);
    } catch (error) {
      // Some browser extensions replace the instance methods with a broken wrapper.
      const native = environment.window.History?.prototype?.[method];
      if (
        error?.name !== 'TypeError' ||
        typeof native !== 'function' ||
        native === environment.window.history[method]
      )
        throw error;
      native.call(environment.window.history, {}, '', path);
    }
    generation++;
  }
  function routeState() {
    const parts = environment.location.pathname.split('/').filter(Boolean);
    if (parts[0] === 'title' && ['movie', 'tv'].includes(parts[1]) && /^\d+$/.test(parts[2] || ''))
      return { kind: 'detail', type: parts[1], id: parts[2] };
    if (parts[0] === 'watch' && /^\d+$/.test(parts[1] || ''))
      return {
        kind: 'watch',
        type: parts.length >= 4 ? 'tv' : 'movie',
        id: parts[1],
        season: Number(parts[2] || 1),
        episode: Number(parts[3] || 1),
      };
    return { kind: 'home' };
  }
  function routeClasses(kind) {
    environment.document.body.classList.toggle('route-detail', kind === 'detail');
    environment.document.body.classList.toggle('route-watch', kind === 'watch');
    dependencies.onChange?.();
  }
  return {
    advance: () => ++generation,
    detailURL,
    watchURL,
    setRoute,
    routeState,
    routeClasses,
    get generation() {
      return generation;
    },
  };
}
