import data from './franchises.json' with { type: 'json' };

// Cada referencia @ incluye una colección ya definida, sin duplicar sus películas.
const originalCategories = {
  infinity: 'Marvel',
  'john-wick': 'Acción y aventura',
  pirates: 'Acción y aventura',
};
const chronology = {
  infinity: [4, 20, 0, 2, 1, 3, 5, 7, 6, 8, 9, 14, 10, 11, 12, 17, 15, 13, 16, 19, 18, 21, 22],
  'star-wars': [3, 4, 5, 0, 1, 2, 6, 7, 8],
  earth: [6, 3, 4, 5, 0, 1, 2],
  wizard: [8, 9, 10, 0, 1, 2, 3, 4, 5, 6, 7],
  fast: [0, 1, 3, 4, 5, 2, 6, 7, 8, 9, 10],
  warren: [4, 7, 3, 1, 0, 5, 2, 6, 8],
  swall: [3, 4, 6, 5, 10, 8, 0, 1, 2, 12, 7, 9, 11],
};
export function expandFranchises(groups, movie) {
  const byId = new Map();
  const films = new Map();
  for (const group of groups) {
    group.category = originalCategories[group.id] || 'Fantasía y ciencia ficción';
    byId.set(group.id, group);
    for (const item of group.items) films.set(item.imdb.slice(2), item);
  }
  for (const [id, name, category, refs] of data.collections) {
    const items = new Map();
    for (const ref of refs.split(' ')) {
      if (ref.startsWith('@')) {
        for (const film of byId.get(ref.slice(1)).items) items.set(film.id, film);
      } else {
        if (!films.has(ref)) {
          const [tmdb, title, date] = data.films[ref];
          films.set(ref, movie(tmdb, 'tt' + ref, title, date));
        }
        const film = films.get(ref);
        items.set(film.id, film);
      }
    }
    const group = {
      id,
      name,
      category,
      items: [...items.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
    if (id === 'multi') {
      group.phases = [0, 7, 13];
      group.firstPhase = 4;
    }
    if (id === 'mcu') group.phases = [0, 6, 12, 23, 30, 36];
    groups.push(group);
    byId.set(id, group);
  }
  for (const [id, order] of Object.entries(chronology)) byId.get(id).chronology = order;
}
