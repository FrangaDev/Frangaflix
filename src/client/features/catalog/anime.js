// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Carga anime al abrir su sección, sin depender de las colecciones antiguas de home.
 * @param {object} dependencies Contratos de catálogo y transporte.
 * @param {object} state Estado privado de navegación.
 * @param {object} host APIs del navegador.
 * @returns {object} Presentación de anime con carga única y reintento explícito.
 */
export function createAnimeCatalog(dependencies, state, host = globalThis) {
  const environment = browserEnvironment(host);
  let status = 'idle';
  async function load() {
    status = 'loading';
    try {
      const data = await dependencies.api('/api/discovery?category=anime');
      if (!data.rails?.anime_tv?.results?.length && !data.rails?.anime_movies?.results?.length)
        throw Error('Catálogo de anime vacío');
      state.discoveryRails = { ...state.discoveryRails, ...data.rails };
      status = 'ready';
    } catch {
      status = 'error';
    }
    if (
      state.view === 'anime' &&
      !state.searchTerm &&
      dependencies.router.routeState().kind === 'home'
    )
      dependencies.catalog.render();
  }
  function render() {
    if (status === 'idle') void load();
    const content = dependencies.dom.$('content');
    if (status !== 'ready') {
      const message = environment.document.createElement('p');
      message.className = 'empty';
      message.setAttribute('role', 'status');
      message.textContent =
        status === 'loading' ? 'Cargando anime…' : 'No pudimos cargar el anime. Volvé a intentar.';
      content.append(message);
      if (status === 'error') {
        const retry = environment.document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Reintentar';
        retry.onclick = () => {
          status = 'idle';
          dependencies.catalog.render();
        };
        content.append(retry);
      }
      return;
    }
    for (const [key, label] of [
      ['anime_tv', 'Series de anime populares'],
      ['anime_movies', 'Películas de anime'],
    ]) {
      const list = state.discoveryRails[key]?.results || [];
      if (list.length) dependencies.catalog.grid(list.map(dependencies.media.normalize), label);
    }
  }
  return { render };
}
