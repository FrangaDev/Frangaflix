import { discoveryTitles, readDiscoveryText } from '../../shared/discovery-catalog.js';

const sections = {
  trending_movies: ['trending/movie/week', 'movie'],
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
  async function read(path, options = {}) {
    const url = new URL('https://db.wecollege.net/3/' + path);
    url.search = new URLSearchParams({ language: 'es-ES', ...options }).toString();
    return JSON.parse(
      await readDiscoveryText(
        await fetch(url, { signal, redirect: 'error', headers: { Accept: 'application/json' } }),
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
  if (route === 'search')
    return list(await read('search/' + type, { query: q, page, include_adult: 'false' }), type);
  if (route === 'season') {
    const data = await read('tv/' + id + '/season/' + season);
    if (String(data.season_number) !== season || !Array.isArray(data.episodes))
      throw Error('Temporada incorrecta');
    return {
      success: true,
      season_number: data.season_number,
      episodes: data.episodes.map(
        ({ episode_number, season_number, name, overview, air_date, still_path, runtime }) => ({
          episode_number,
          season_number,
          name,
          overview,
          air_date,
          still: image(still_path),
          runtime,
        }),
      ),
    };
  }
  const data = await read(type + '/' + id, {
    append_to_response: 'credits,recommendations,similar,external_ids',
  });
  const [title] = discoveryTitles([data], type);
  if (!title || title.id !== id || title.type !== type) throw Error('Ficha incorrecta');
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
    cast: (data.credits?.cast || []).slice(0, 30).map(({ name, character, profile_path }) => ({
      name,
      character,
      profile: image(profile_path),
    })),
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
  const key = new URL('/__catalog/v1/' + route, new URL(request.url).origin);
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
        route === 'home' && Object.keys(data.rails).length < Object.keys(sections).length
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
