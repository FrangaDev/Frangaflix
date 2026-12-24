import { catalogLists, validLists } from '../../../shared/catalog-addons.js';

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
    const { lists } = await dependencies.api('/catalog').catch(() => ({}));
    if (current !== revision || !validLists(lists)) return;
    for (const key of Object.keys(catalogLists))
      if (!lists.includes(key)) delete state.discoveryRails[key];
    state.publicLists = lists;
    refresh();
    if (!lists.length) return;
    let index = 0;
    async function worker() {
      while (current === revision && index < lists.length) {
        const id = lists[index++];
        const result = await dependencies.api('/catalog?list=' + id).catch(() => null);
        if (current !== revision) return;
        if (result?.results?.length) {
          state.discoveryRails[id] = result;
          refresh();
        }
      }
    }
    await Promise.all([worker(), worker()]);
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
