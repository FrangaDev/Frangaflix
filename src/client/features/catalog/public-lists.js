import { catalogLists, validFeatured, validLists } from '../../../shared/catalog-addons.js';

export function catalogSections(state) {
  return (state.publicLists || [])
    .map((id) => ({
      id,
      title: catalogLists[id],
      results: state.discoveryRails[id]?.results || [],
    }))
    .filter((row) => row.results.length);
}

export function createPublicLists(dependencies, state, refresh) {
  let revision = 0;
  return async function load() {
    const current = ++revision;
    const { lists, featured } = await dependencies.api('/catalog').catch(() => ({}));
    if (current !== revision || !validLists(lists)) return;
    const next = validFeatured(featured) ? featured : 'auto';
    const queue = Object.hasOwn(catalogLists, next)
      ? [next, ...lists.filter((id) => id !== next)]
      : lists;
    for (const key of Object.keys(catalogLists))
      if (!queue.includes(key)) delete state.discoveryRails[key];
    const previous = state.publicLists || [];

    const changed = state.featured === null || (state.featured ?? 'auto') !== next;
    state.featured = next;
    state.publicLists = lists;
    const hasRows =
      previous.length || lists.some((id) => state.discoveryRails[id]?.results?.length);
    if (changed || (hasRows && previous.join() !== lists.join())) refresh();
    let index = 0,
      timer;
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      if (current === revision) refresh();
    }
    async function worker() {
      while (current === revision && index < queue.length) {
        const id = queue[index++];
        const result = await dependencies.api('/catalog?list=' + id).catch(() => null);
        if (current !== revision) return;
        if (
          result?.results?.length &&
          JSON.stringify(state.discoveryRails[id]?.results) !== JSON.stringify(result.results)
        ) {
          state.discoveryRails[id] = result;
          timer ??= setTimeout(flush, 75);
        }
      }
    }
    await Promise.all([worker(), worker()]);
    if (timer !== undefined) flush();
  };
}

export async function searchPublicLists(api, lists, q, view) {
  const keys = (lists || []).filter(
    (key) =>
      key.endsWith('_top') &&
      (view !== 'movie' || key.startsWith('movie_')) &&
      (view !== 'tv' || key.startsWith('series_')),
  );
  const replies = await Promise.allSettled(
    keys.map((key) => api('/catalog?list=' + key + '&q=' + encodeURIComponent(q))),
  );
  const results = replies.flatMap((r) => (r.status === 'fulfilled' ? r.value.results || [] : []));
  return results.length ? { results, totalPages: 1 } : null;
}
