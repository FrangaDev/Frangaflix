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
 * @returns {{results: object[], hasFavorites: boolean, hasHistory: boolean, because?:object}} Recomendaciones únicas.
 */
export function rankForYou({
  favorites = {},
  history = {},
  watched = {},
  candidates = [],
  metadata,
}) {
  const pool = new Map();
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
  for (const [key, item] of recent) {
    if (!mediaKey(key) || !item) continue;
    if (item.completed || Number(item.time) > 0) excluded.add(key);
    if (!item.completed && !(Number(item.time) >= MIN_WATCHED_SECONDS)) continue;
    hasHistory = true;
    signal(key, item, item.completed ? 3 : 2);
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
    for (const genre of genres(item, metadata))
      genreWeights.set(genre, (genreWeights.get(genre) || 0) + weight);
  }
  const scored = [];
  for (const [key, item] of pool) {
    if (excluded.has(key)) continue;
    const affinity = genres(item, metadata).reduce(
      (sum, genre) => sum + (genreWeights.get(genre) || 0),
      0,
    );
    const preference = affinity * 4 + (typeWeights.get(item.type) || 0) * 0.25;
    if (!preference) continue;
    scored.push({
      item,
      score: preference + Math.max(0, Math.min(10, Number(item.rating) || 0)) / 100,
    });
  }
  scored.sort((a, b) => b.score - a.score || identity(a.item).localeCompare(identity(b.item)));
  let because;
  for (const [key, record] of recent.slice(0, 12)) {
    if (!record?.completed && !(record?.time >= MIN_WATCHED_SECONDS)) continue;
    const seed = signals.get(key)?.item;
    if (!seed?.title) continue;
    const tags = new Set(genres(seed, metadata));
    if (!tags.size) continue;
    const items = scored
      .slice(MAX_RESULTS, MAX_RESULTS + 120)
      .map((x) => x.item)
      .filter((item) => genres(item, metadata).some((tag) => tags.has(tag)))
      .slice(0, 12);
    if (items.length) {
      because = { title: seed.title, items };
      break;
    }
  }
  return {
    ...(because ? { because } : {}),
    results: scored.slice(0, MAX_RESULTS).map(({ item }) => item),
    hasFavorites,
    hasHistory,
  };
}
