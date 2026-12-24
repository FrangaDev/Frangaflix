// @ts-check
/**
 * @returns {object} Estado exclusivo de la navegación y vista del catálogo.
 */
export function createCatalogState() {
  return {
    view: 'home',
    catalog: null,
    selected: null,
    searchTerm: '',
    page: 1,
    totalPages: 1,
    request: 0,
    results: [],
    frame: null,
    timeout: null,
    lastSaved: 0,
    playbackSession: null,
    routeSync: false,
    libraryMode: undefined,
  };
}
