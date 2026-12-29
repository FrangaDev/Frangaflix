// Los universos editoriales no coinciden con una única colección de TMDB.
const editorial = new Set(
  'infinity multi mcu xmen spidey sony dceu dcu bat super four wizard earth swall jurassic monster warren pixar disney dream ghibli shinkai burton nolan craig tobey amazing swstories'.split(
    ' ',
  ),
);
export function canSync(group) {
  return (
    !!group &&
    !editorial.has(group.id) &&
    !group.id.startsWith('custom-') &&
    group.items.length >= 2
  );
}
const parents = {
  multi: ['mcu'],
  infinity: ['mcu'],
  holland: ['spidey', 'mcu'],
  spiderverse: ['spidey'],
  amazing: ['spidey'],
  tobey: ['spidey'],
  beasts: ['wizard'],
  'harry-potter': ['wizard'],
  lotr: ['earth'],
  hobbit: ['earth'],
  world: ['jurassic'],
  park: ['jurassic'],
  annabelle: ['warren'],
  nun: ['warren'],
  'star-wars': ['swall'],
  swstories: ['swall'],
  venom: ['sony'],
};
export function mergeCollections(base, changes) {
  const byId = new Map(base.map((g) => [g.id, { ...g, items: g.items.slice() }]));
  for (const change of changes) {
    const { id, added = [], automatic = [] } = change;
    if (!byId.has(id)) byId.set(id, { id, items: [] });
    const group = byId.get(id);
    if (change.name) group.name = change.name;
    if (change.category) group.category = change.category;
    for (const target of [
      group,
      ...(parents[id] || []).map((key) => byId.get(key)).filter(Boolean),
    ]) {
      for (const film of [...automatic, ...added]) {
        if (change.removed?.includes(film.id)) continue;
        if (!target.items.some((m) => m.id === film.id)) target.items.push(film);
      }
    }
  }
  for (const change of changes) {
    const group = byId.get(change.id);
    if (change.hidden) byId.delete(change.id);
    else if (change.removed)
      group.items = group.items.filter((m) => !change.removed.includes(m.id));
  }
  for (const original of base) {
    const group = byId.get(original.id);
    if (!group) continue;
    group.items.sort((a, b) => a.date.localeCompare(b.date));
    if (
      group.items.length !== original.items.length ||
      group.items.some((m, i) => m.id !== original.items[i]?.id)
    ) {
      delete group.chronology;
      if (!original.items.every((m, i) => m.id === group.items[i]?.id)) delete group.phases;
    }
  }
  for (const group of byId.values())
    if (group.id.startsWith('custom-')) group.items.sort((a, b) => a.date.localeCompare(b.date));
  return [...byId.values()].filter((g) => g.items.length);
}
