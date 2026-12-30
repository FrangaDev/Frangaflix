import { discoveryTitles, readDiscoveryText } from '../../shared/discovery-catalog.js';

const sections = {
  trending_movies: ['trending/movie/week', 'movie'],
  trending_all: ['trending/all/week', ''],
  popular_movies: ['movie/popular', 'movie'],
  popular_tv: ['tv/popular', 'tv'],
  new_releases: ['movie/now_playing', 'movie', { region: 'AR' }],
  action_movies: ['discover/movie', 'movie', { with_genres: '28' }],
  scifi_movies: ['discover/movie', 'movie', { with_genres: '878' }],
  thriller_movies: ['discover/movie', 'movie', { with_genres: '53' }],
  comedy_movies: ['discover/movie', 'movie', { with_genres: '35' }],
};
function image(path) {
  return typeof path === 'string' && /^\/[\w.-]+$/.test(path)
    ? 'https://image.tmdb.org/t/p/w500' + path
    : '';
}
function portrait(value) {
  if (typeof value !== 'string') return '';
  const match =
    /^(?:https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|h\d+|original))?\/([\w-]+\.(?:jpg|jpeg|png|webp))$/i.exec(
      value,
    );
  return match ? 'https://image.tmdb.org/t/p/w185/' + match[1] : '';
}
function castList(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => typeof item?.name === 'string')
    .slice(0, 30)
    .map((item) => ({
      ...(/^[1-9]\d{0,11}$/.test(item.id) ? { tmdbPerson: String(item.id) } : {}),
      name: item.name,
      character: item.character || item.roles?.[0]?.character || '',
      profile: portrait(item.profile_path) || portrait(item.profile) || portrait(item.image),
    }));
}
function list(data, type) {
  if (!Array.isArray(data.results)) throw Error('Lista inválida');
  return {
    success: true,
    page: Number(data.page) || 1,
    totalPages: Math.min(500, Number(data.total_pages) || 1),
    totalResults: Number(data.total_results) || data.results.length,
    results: discoveryTitles(data.results, type),
  };
}
async function load(route, params, signal) {
  async function read(path, options = {}, timeout) {
    const url = new URL('https://db.wecollege.net/3/' + path);
    url.search = new URLSearchParams({ language: 'es-ES', ...options }).toString();
    return JSON.parse(
      await readDiscoveryText(
        await fetch(url, {
          signal: timeout ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : signal,
          redirect: 'error',
          headers: { Accept: 'application/json' },
        }),
      ),
    );
  }
  const { id, type, season, q, page } = params;
  if (route === 'home') {
    const rails = {};
    const queue = Object.entries(sections);
    async function worker() {
      while (queue.length && !signal.aborted) {
        const [key, [path, kind, options]] = queue.shift();
        try {
          const row = list(await read(path, options), kind);
          if (row.results.length) rails[key] = row;
        } catch {
          /* Una fila no invalida las otras. */
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    const hero = Object.keys(sections)
      .map((key) => rails[key]?.results[0])
      .find(Boolean);
    if (!hero) throw Error('Sin catálogo');
    return {
      success: true,
      hero,
      rails: Object.fromEntries(
        Object.keys(sections)
          .filter((k) => rails[k])
          .map((k) => [k, rails[k]]),
      ),
    };
  }
  if (route === 'search') {
    const raw = await read('search/' + type, { query: q, page, include_adult: 'false' });
    const data = list(raw, type);
    const people = raw.results
      .filter(
        (p) =>
          p.media_type === 'person' &&
          !p.adult &&
          Number.isSafeInteger(p.id) &&
          typeof p.name === 'string',
      )
      .slice(0, 8)
      .map((p) => ({
        id: String(p.id),
        name: p.name.slice(0, 100),
        image: portrait(p.profile_path),
        role: p.known_for_department === 'Directing' ? 'director' : 'actor',
      }));
    return people.length ? { ...data, people } : data;
  }
  if (route === 'season') {
    const data = await read('tv/' + id + '/season/' + season);
    if (String(data.season_number) !== season || !Array.isArray(data.episodes))
      throw Error('Temporada incorrecta');
    return {
      success: true,
      season_number: data.season_number,
      episodes: data.episodes.map(
        ({
          episode_number,
          season_number,
          name,
          overview,
          air_date,
          still_path,
          runtime,
          vote_average,
        }) => ({
          episode_number,
          season_number,
          name,
          overview,
          air_date,
          still: image(still_path),
          runtime,
          vote_average,
        }),
      ),
    };
  }
  const data = await read(
    type + '/' + id,
    {
      append_to_response: 'credits,recommendations,similar,external_ids',
    },
    6500,
  ).catch(async (error) => {
    if (signal.aborted) throw error;
    const credits = await read(type + '/' + id + '/credits', {}, 2500);
    const cast = castList(credits.cast);
    if (String(credits.id) !== id || !cast.length) throw error;
    return { partialCast: cast };
  });
  if (data.partialCast) return { id, type, success: true, cast: data.partialCast, partial: true };
  const [title] = discoveryTitles([data], type);
  if (!title || title.id !== id || title.type !== type) throw Error('Ficha incorrecta');
  let cast = castList(data.credits?.cast);
  if (!cast.some((person) => person.profile)) {
    const embedded = castList(data.aggregate_credits?.cast ?? data.cast);
    if (!cast.length || embedded.some((person) => person.profile)) cast = embedded;
  }
  if (!cast.some((person) => person.profile)) {
    try {
      const credits = await read(type + '/' + id + '/credits', {}, 2500);
      if (credits.id == null || String(credits.id) === id) {
        const separate = castList(credits.cast);
        if (!cast.length || separate.some((person) => person.profile)) cast = separate;
      }
    } catch {
      /* La falta de retratos no debe impedir cargar temporadas o sugerencias. */
    }
  }
  return {
    ...title,
    imdb: /^tt\d{5,12}$/.test(data.external_ids?.imdb_id || data.imdb_id || '')
      ? data.external_ids?.imdb_id || data.imdb_id
      : '',
    runtime: Number(data.runtime || data.episode_run_time?.[0]) || undefined,
    success: true,
    seasons: Array.isArray(data.seasons)
      ? data.seasons.map(({ season_number, name, episode_count }) => ({
          season_number,
          name,
          episode_count,
        }))
      : [],
    cast,
    recommendations: discoveryTitles(data.recommendations?.results, type),
    similar: discoveryTitles(data.similar?.results, type),
  };
}
export async function catalogMetadata(request, route, query) {
  const reply = (data, status = 200) =>
    Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const params = Object.fromEntries(query);
  if (route === 'search') {
    params.type ||= 'multi';
    params.page ||= '1';
    params.q = params.q?.trim();
    if (
      !params.q ||
      !['multi', 'tv', 'movie'].includes(params.type) ||
      !/^\d{1,3}$/.test(params.page) ||
      Number(params.page) < 1 ||
      Number(params.page) > 500
    )
      return reply({ success: false, error: 'Búsqueda no válida' }, 400);
  }
  // No guardar búsquedas de usuarios en la caché pública.
  const cache = route === 'search' ? null : globalThis.caches?.default;
  const key = new URL(
    (route === 'details'
      ? '/__catalog/v3/'
      : route === 'home'
        ? '/__catalog/v2/'
        : '/__catalog/v1/') + route,
    new URL(request.url).origin,
  );
  key.search = new URLSearchParams(params).toString();
  try {
    const cached = await cache?.match(new Request(key));
    if (cached) return reply(await cached.json());
  } catch {
    /* La caché es opcional. */
  }
  try {
    const data = await load(
      route,
      params,
      AbortSignal.any([request.signal, AbortSignal.timeout(9500)]),
    );
    if (cache) {
      const ttl =
        (route === 'home' && Object.keys(data.rails).length < Object.keys(sections).length) ||
        (route === 'details' && (data.partial || !data.cast.some((person) => person.profile)))
          ? 120
          : 1800;
      try {
        await cache.put(
          new Request(key),
          Response.json(data, { headers: { 'Cache-Control': 'public, max-age=' + ttl } }),
        );
      } catch {
        /* Servir el resultado aunque falle la escritura. */
      }
    }
    return reply(data);
  } catch {
    return reply({ success: false, error: 'Catálogo temporalmente no disponible' }, 502);
  }
}
