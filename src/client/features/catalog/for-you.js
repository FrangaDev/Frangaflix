// @ts-check
const MIN_WATCHED_SECONDS = 120;
const MAX_SEEDS = 60;
const MAX_RESULTS = 20;
const GENRE_ALIASES = {
  accion: 'action',
  aventura: 'adventure',
  animacion: 'animation',
  comedia: 'comedy',
  crimen: 'crime',
  documental: 'documentary',
  familia: 'family',
  fantasia: 'fantasy',
  historia: 'history',
  terror: 'horror',
  musica: 'music',
  misterio: 'mystery',
  romance: 'romance',
  cienciaficcion: 'scifi',
  sciencefiction: 'scifi',
  suspenso: 'thriller',
  guerra: 'war',
  oeste: 'western',
};
function mediaKey(value) {
  return /^(movie|tv):\d{1,12}$/.test(value || '') ? value : '';
}
function identity(item) {
  return mediaKey(`${item?.type}:${item?.id}`);
}
function genreKey(value) {
  if (typeof value !== 'string') return '';
  const key = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  return Object.hasOwn(GENRE_ALIASES, key) ? GENRE_ALIASES[key] : key;
}
function genreNames(item, metadata) {
  if (!item) return [];
  const known = metadata?.get?.(item);
  return [
    ...new Set(
      [
        ...(Array.isArray(item.genres) ? item.genres : []),
        ...(Array.isArray(known?.genres) ? known.genres : []),
      ].filter((genre) => typeof genre === 'string'),
    ),
  ];
}
function genres(item, metadata) {
  return [...new Set(genreNames(item, metadata).map(genreKey).filter(Boolean))];
}

/**
 * Ordena candidatos con señales de la biblioteca actual; no hace red ni modifica datos.
 * @param {object} input Favoritos, historial, vistos, candidatos y caché de metadatos de la cuenta.
 * @returns {{results: object[], hasFavorites: boolean, hasHistory: boolean, community: object[], because?:object}} Recomendaciones únicas.
 */
export function rankForYou({
  favorites = {},
  history = {},
  watched = {},
  candidates = [],
  trends = [],
  metadata,
}) {
  const pool = new Map();
  const memo = new WeakMap();
  function tagsFor(item) {
    if (!memo.has(item)) memo.set(item, genres(item, metadata));
    return memo.get(item);
  }
  for (const item of candidates) {
    const key = identity(item);
    if (!key) continue;
    const previous = pool.get(key);
    pool.set(key, {
      ...previous,
      ...item,
      genres: [...new Set([...genreNames(previous, metadata), ...genreNames(item, metadata)])],
    });
  }
  const signals = new Map();
  const excluded = new Set();
  let hasFavorites = false;
  let hasHistory = false;
  function signal(key, item, weight) {
    const previous = signals.get(key);
    if (previous && previous.weight >= weight) return;
    const source = {
      ...previous?.item,
      ...pool.get(key),
      ...item,
      type: key.split(':')[0],
      id: key.split(':')[1],
    };
    source.genres = [
      ...new Set([
        ...genreNames(previous?.item, metadata),
        ...genreNames(pool.get(key), metadata),
        ...genreNames(source, metadata),
      ]),
    ];
    signals.set(key, { item: source, weight });
  }
  for (const [key, item] of Object.entries(favorites)) {
    if (!mediaKey(key) || !item) continue;
    hasFavorites = true;
    excluded.add(key);
    signal(key, item, 1);
  }
  const recent = Object.entries(history).sort(
    (a, b) => (Number(b[1]?.updated) || 0) - (Number(a[1]?.updated) || 0),
  );
  const viewed = [];
  for (const [key, item] of recent) {
    if (!mediaKey(key) || !item) continue;
    if (item.completed || item.upNext || Number(item.time) > 0) excluded.add(key);
    if (!item.completed && !(Number(item.time) >= MIN_WATCHED_SECONDS)) continue;
    hasHistory = true;
    const boost = Math.max(0, 12 - viewed.length) / 16;
    viewed.push(key);
    signal(key, item, (item.completed ? 3 : 2) + boost);
  }
  const watchedTitles = new Set(
    Object.keys(watched)
      .filter((key) => watched[key])
      .map((key) =>
        key
          .match(/^(movie|tv):\d{1,12}(?::\d+:\d+)?$/)?.[0]
          ?.split(':')
          .slice(0, 2)
          .join(':'),
      )
      .filter(Boolean),
  );
  for (const key of watchedTitles) {
    excluded.add(key);
    hasHistory = true;
    signal(key, history[key] || favorites[key], 3);
  }
  const genreWeights = new Map();
  const typeWeights = new Map();
  for (const { item, weight } of [...signals.values()]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_SEEDS)) {
    typeWeights.set(item.type, (typeWeights.get(item.type) || 0) + weight);
    for (const genre of tagsFor(item))
      genreWeights.set(genre, (genreWeights.get(genre) || 0) + weight);
  }
  const community = [];
  for (const entry of trends) {
    const key = identity(entry);
    if (!pool.has(key) || excluded.has(key)) continue;
    community.push(pool.get(key));
    excluded.add(key);
    if (community.length === 10) break;
  }
  const scored = [];
  for (const [key, item] of pool) {
    if (excluded.has(key)) continue;
    const affinity = tagsFor(item).reduce((sum, genre) => sum + (genreWeights.get(genre) || 0), 0);
    const preference = affinity * 4 + (typeWeights.get(item.type) || 0) * 0.25;
    if (!preference) continue;
    scored.push({
      item,
      score: preference + Math.max(0, Math.min(10, Number(item.rating) || 0)) / 100,
    });
  }
  scored.sort((a, b) => b.score - a.score || identity(a.item).localeCompare(identity(b.item)));
  let because;
  for (const key of viewed.slice(0, 12)) {
    const seed = signals.get(key)?.item;
    if (!seed?.title) continue;
    const tags = new Set(genres(seed, metadata));
    if (!tags.size) continue;
    // A igual afinidad, dejar las tres primeras sugerencias en Para ti.
    const limit = Math.min(12, Math.floor(scored.length / 3));
    if (limit < 2) break;
    const items = scored
      .slice(0, MAX_RESULTS + 120)
      .map((x) => x.item)
      .map((item, index) => ({
        item,
        index,
        overlap: tagsFor(item).filter((tag) => tags.has(tag)).length,
      }))
      .filter((row) => row.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap || Number(a.index < 3) - Number(b.index < 3))
      .slice(0, limit)
      .map((row) => row.item);
    if (items.length) {
      because = { title: seed.title, items };
      break;
    }
  }
  const explained = new Set(because?.items);
  const labels = {
    action: 'Acción',
    adventure: 'Aventura',
    animation: 'Animación',
    comedy: 'Comedia',
    crime: 'Crimen',
    documentary: 'Documentales',
    family: 'Familia',
    fantasy: 'Fantasía',
    history: 'Historia',
    horror: 'Terror',
    music: 'Música',
    mystery: 'Misterio',
    romance: 'Romance',
    scifi: 'Ciencia ficción',
    thriller: 'Suspenso',
    drama: 'Drama',
    war: 'Bélicas',
    western: 'Western',
  };
  const available = scored.filter((row) => !explained.has(row.item)).map((row) => row.item);
  let favoriteGenre;
  for (const [tag] of [...genreWeights].sort((a, b) => b[1] - a[1])) {
    if (!Object.hasOwn(labels, tag)) continue;
    const items = available
      .slice(MAX_RESULTS)
      .filter((item) => tagsFor(item).includes(tag))
      .slice(0, 12);
    if (items.length >= 3) {
      favoriteGenre = { name: labels[tag], items };
      break;
    }
  }
  return {
    ...(favoriteGenre ? { favoriteGenre } : {}),
    community,
    ...(because ? { because } : {}),
    results: available.slice(0, MAX_RESULTS),
    hasFavorites,
    hasHistory,
  };
}
