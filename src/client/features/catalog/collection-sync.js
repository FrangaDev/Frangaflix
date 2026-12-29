import { canSync, mergeCollections } from '../../../shared/collection-updates.js';

export function collectionSync(deps, doc) {
  let base,
    ready,
    expires = 0;
  const changes = new Map(),
    requests = new Map();
  function apply() {
    const groups = deps.sagas.groups;
    const merged = mergeCollections(base, [...changes.values()]);
    const other = groups.filter((g) => !g.category);
    groups.splice(0, groups.length, ...merged, ...other);
    if (
      doc.querySelector('.movie-collections, body.phrase-view .phrase-grid') &&
      !doc.querySelector('.movie-collections input:focus')
    )
      deps.catalog.render();
  }
  function check(id) {
    if (!deps.api || !deps.sagas?.groups) return;
    const now = Date.now();
    base ??= deps.sagas.groups.filter((g) => g.category);
    if (now >= expires) {
      expires = now + 86400000;
      ready = deps
        .api('/collections')
        .then((data) => {
          if (!Array.isArray(data.changes)) return;
          const refresh = changes.size || data.changes.length;
          changes.clear();
          for (const item of data.changes) changes.set(item.id, item);
          if (refresh) apply();
        })
        .catch(() => {
          expires = now + 60000;
        });
    }
    const group = base.find((g) => g.id === id);
    if (!canSync(group) || requests.get(id) > now) return;
    requests.set(id, now + 86400000);
    ready
      .then(async () => {
        const old = changes.get(id);
        if (old?.hidden || old?.checked > now - 86400000) return;
        const { patch } = await deps.api('/collections?id=' + id);
        if (!patch || patch.id !== id) return;
        changes.set(id, patch);
        if (JSON.stringify(old?.automatic || []) !== JSON.stringify(patch.automatic || [])) apply();
      })
      .catch(() => requests.set(id, now + 900000));
  }
  return check;
}
