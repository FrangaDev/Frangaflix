// @ts-check
import { castQuery, commonsPhoto, movieRows } from './movie-cast.js';
import { createQueryPool } from '../../core/query-pool.js';
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Metadata.
 * @param {{openSubtitles: any, series: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createMetadata(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const querySeries = createQueryPool(environment.AbortController);
  const cache = new Map(),
    extrasCache = new Map(),
    origin = 'https://v3-cinemeta.strem.io';
  function remember(map, key, detail) {
    map.delete(key);
    map.set(key, detail);
    if (map.size > (environment.navigator?.deviceMemory <= 4 ? 24 : 80))
      map.delete(map.keys().next().value);
  }
  const genreNames = {
    Action: 'Acción',
    Adventure: 'Aventura',
    Animation: 'Animación',
    Comedy: 'Comedia',
    Crime: 'Crimen',
    Documentary: 'Documental',
    Drama: 'Drama',
    Family: 'Familia',
    Fantasy: 'Fantasía',
    History: 'Historia',
    Horror: 'Terror',
    Music: 'Música',
    Mystery: 'Misterio',
    Romance: 'Romance',
    'Sci-Fi': 'Ciencia ficción',
    Thriller: 'Suspenso',
    War: 'Guerra',
    Western: 'Western',
  };
  async function json(path, parent) {
    const r = await environment.fetch(origin + path, {
      signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(18000)]),
    });
    if (!r.ok) throw Error('Los metadatos no respondieron');
    return r.json();
  }
  function safeImage(value) {
    try {
      const u = new environment.URL(value);
      return u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        [
          'image.tmdb.org',
          'images.metahub.space',
          'episodes.metahub.space',
          'm.media-amazon.com',
          'static.tvmaze.com',
          's4.anilist.co',
        ].includes(u.hostname)
        ? u.href
        : '';
    } catch {
      return '';
    }
  }
  function episodes(meta) {
    return (meta.videos || [])
      .map((v) => ({
        season: Number(v.season),
        ...(v.intro || v.recap || v.credits || v.chapters
          ? { intro: v.intro, recap: v.recap, credits: v.credits, chapters: v.chapters }
          : {}),
        episode: Number(v.episode ?? v.number),
        title: v.name || v.title || '',
        overview: v.overview || v.description || '',
        image: safeImage(v.thumbnail),
        runtime: v.runtime || meta.runtime || '',
        released: v.released || v.firstAired || '',
      }))
      .filter(
        (v) =>
          Number.isInteger(v.season) &&
          v.season >= 1 &&
          Number.isInteger(v.episode) &&
          v.episode >= 1,
      )
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
  }
  const movies = new Map();
  const queryMovie = createQueryPool(environment.AbortController);
  function byIMDb(id, type, parent = new environment.AbortController().signal, refresh = false) {
    return queryMovie(type + ':' + id + ':' + refresh, parent, (signal) =>
      fetchIMDb(id, type, signal, refresh),
    );
  }
  async function fetchIMDb(id, type, parent, refresh) {
    parent?.throwIfAborted?.();
    const saved = movies.get(id);
    if (!refresh && type === 'movie' && saved?.until > Date.now()) return saved.meta;
    if (!/^tt\d+$/.test(id)) throw Error('Identificador no válido');
    const data = await json(
      '/meta/' + (type === 'tv' ? 'series' : 'movie') + '/' + id + '.json',
      parent,
    );
    if (!data.meta) throw Error('Sin ficha');
    if (type === 'movie' && !parent?.aborted) {
      movies.set(id, { meta: data.meta, until: Date.now() + 300000 });
      if (movies.size > 16) movies.delete(movies.keys().next().value);
    }
    return data.meta;
  }
  async function load(media, parent = new environment.AbortController().signal, refresh = false) {
    const key = media.type + ':' + media.id;
    const saved = cache.get(key);
    if (!refresh && saved && (!media.imdb || media.imdb === saved.imdb)) return saved;
    if (media.type === 'tv' && dependencies.series) {
      return querySeries(key + ':' + (media.imdb || ''), parent, async (signal) => {
        const detail = await dependencies.series.resolve(media, signal);
        signal.throwIfAborted();
        remember(cache, key, detail);
        return detail;
      });
    }
    let id = media.imdb;
    if (!/^tt\d+$/.test(id || '')) {
      const found = await dependencies.openSubtitles.identify(media, parent);
      id = found.match?.id;
    }
    if (!id) throw Error('No pudimos confirmar el título y año para ampliar la ficha.');
    const meta = await byIMDb(id, media.type, parent, refresh);
    if (meta.moviedb_id && String(meta.moviedb_id) !== String(media.id))
      throw Error('La ficha encontrada corresponde a otro título.');
    const detail = {
      imdb: id,
      genres: meta.genres || meta.genre || [],
      language: meta.language || meta.original_language || '',
      runtime: meta.runtime || '',
      cast: meta.cast || [],
      director: meta.director || [],
      overview: meta.description || '',
      episodes: episodes(meta),
      trailers: [
        ...(meta.trailers || []).map((t) => t.source),
        ...(meta.trailerStreams || []).map((t) => t.ytId),
      ].filter((id) => /^[\w-]{11}$/.test(id || '')),
    };
    remember(cache, key, detail);
    return detail;
  }
  function castMembers(items) {
    const seen = new Set();
    return (Array.isArray(items) ? items : [])
      .map((item) =>
        typeof item === 'string'
          ? { name: item, character: '', image: '' }
          : {
              ...(/^[1-9]\d{0,11}$/.test(item?.tmdbPerson) ? { tmdbPerson: item.tmdbPerson } : {}),
              name: typeof item?.name === 'string' ? item.name : '',
              character: typeof item?.character === 'string' ? item.character : '',
              image:
                safeImage(item?.profile) ||
                safeImage(
                  /^\/[\w.-]+\.(jpg|png|webp)$/i.test(item?.profile_path)
                    ? 'https://image.tmdb.org/t/p/w185' + item.profile_path
                    : item?.profile_path,
                ) ||
                safeImage(item?.image) ||
                commonsPhoto(item?.image),
            },
      )
      .filter((item) => {
        if (!item.name || seen.has(item.name)) return false;
        seen.add(item.name);
        return true;
      })
      .slice(0, 30);
  }
  const portraitCache = new Map();
  const queryPortraits = createQueryPool(environment.AbortController);
  function moviePortraits(id, parent) {
    const query = castQuery(id);
    return queryPortraits(String(id), parent, async (signal) => {
      if (portraitCache.has(String(id))) return portraitCache.get(String(id));
      const r = await environment.fetch(
        'https://query.wikidata.org/sparql?' +
          new environment.URLSearchParams({ query, format: 'json' }),
        {
          headers: { Accept: 'application/sparql-results+json' },
          referrerPolicy: 'no-referrer',
          signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(7500)]),
        },
      );
      if (!r.ok) throw Error('No se pudo ampliar el reparto');
      const cast = castMembers(movieRows((await r.json()).results.bindings));
      if (!signal.aborted && cast.some((row) => row.image))
        remember(portraitCache, String(id), cast);
      return cast;
    });
  }
  const queryExtras = createQueryPool(environment.AbortController);
  function extras(media, parent = new environment.AbortController().signal) {
    return queryExtras(media.type + ':' + media.id, parent, (signal) => fetchExtras(media, signal));
  }
  async function fetchExtras(media, parent) {
    const key = media.type + ':' + media.id;
    if (extrasCache.has(key)) return extrasCache.get(key);
    if (!/^\d{1,12}$/.test(String(media.id)) || !['movie', 'tv'].includes(media.type))
      throw Error('Título no válido');
    const response = await environment.fetch(
      '/api/frame/details?' + new environment.URLSearchParams({ id: media.id, type: media.type }),
      { signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(15000)]) },
    );
    if (!response.ok) throw Error('No se pudieron obtener reparto y sugeridos');
    const data = await response.json();
    if (data.success === false || String(data.id) !== String(media.id) || data.type !== media.type)
      throw Error('La ficha no coincide con el título');
    const seen = new Set([key]),
      suggestions = [];
    for (const item of [
      ...(Array.isArray(data.recommendations) ? data.recommendations : []),
      ...(Array.isArray(data.similar) ? data.similar : []),
    ]) {
      const id = String(item.id || ''),
        type = ['movie', 'tv'].includes(item.type) ? item.type : media.type,
        k = type + ':' + id;
      if (!/^\d{1,12}$/.test(id) || typeof item.title !== 'string' || !item.title || seen.has(k))
        continue;
      seen.add(k);
      suggestions.push({
        id,
        type,
        title: item.title,
        year: String(item.year || '').slice(0, 4),
        rating: item.rating || '',
        poster: safeImage(item.poster || item.image),
        backdrop: safeImage(item.backdrop),
        overview: typeof item.overview === 'string' ? item.overview : '',
        genres: [],
      });
      if (suggestions.length === 12) break;
    }
    const detail = {
      cast: castMembers(data.cast),
      suggestions,
      ...(media.type === 'tv'
        ? { id: media.id, type: media.type, seasons: data.seasons || [] }
        : {}),
    };
    if (!data.partial && !parent.aborted && detail.cast.some((person) => person.image))
      remember(extrasCache, key, detail);
    return detail;
  }
  function get(media) {
    return cache.get(media.type + ':' + media.id);
  }
  function next(list, season, episode) {
    const i = list.findIndex((e) => e.season === season && e.episode === episode);
    if (i < 0) return null;
    return (
      list
        .slice(i + 1)
        .find((e) => !e.released || environment.Date.parse(e.released) <= environment.Date.now()) ||
      null
    );
  }
  async function related(media, parent) {
    const details = get(media);
    if (!details?.genres.length) return [];
    const type = media.type === 'tv' ? 'series' : 'movie',
      genre = details.genres[0];
    const data = await json(
      '/catalog/' + type + '/top/' + encodeURIComponent('genre=' + genre) + '.json',
      parent,
    );
    const candidates = (data.metas || []).filter((m) => m.id !== details.imdb).slice(0, 8);
    const results = await Promise.allSettled(
      candidates.map(async (item) => {
        const m = await byIMDb(item.id, media.type, parent);
        if (!/^\d+$/.test(String(m.moviedb_id || ''))) return null;
        return {
          id: String(m.moviedb_id),
          type: media.type,
          title: m.name || item.name,
          year: String(m.releaseInfo || m.year || '').slice(0, 4),
          rating: m.imdbRating || '',
          poster: safeImage(m.poster),
          backdrop: safeImage(m.background),
          overview: m.description || '',
          imdb: item.id,
          genres: m.genres || m.genre || [],
        };
      }),
    );
    return results
      .filter((r) => r.status === 'fulfilled' && r.value)
      .map((r) => r.value)
      .slice(0, 6);
  }
  async function languages(items, parent) {
    const known = items.map((m) => get(m)).filter(Boolean),
      ids = [...new Set(known.map((d) => d.imdb).filter((id) => /^tt\d+$/.test(id)))].slice(0, 80);
    if (!ids.length) return;
    const query =
      'PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT DISTINCT ?imdb ?code WHERE { VALUES ?imdb { ' +
      ids.map((id) => '"' + id + '"').join(' ') +
      ' } ?work wdt:P345 ?imdb. { ?work wdt:P364 ?lang. } UNION { ?work wdt:P407 ?lang. } ?lang wdt:P218 ?code. }';
    const r = await environment.fetch(
      'https://query.wikidata.org/sparql?' +
        new environment.URLSearchParams({ query, format: 'json' }),
      {
        headers: { Accept: 'application/sparql-results+json' },
        signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(15000)]),
      },
    );
    if (!r.ok) throw Error('El servicio de idiomas no respondió');
    const data = await r.json();
    for (const d of known) {
      const codes = (data.results?.bindings || [])
        .filter((b) => b.imdb?.value === d.imdb)
        .map((b) => b.code?.value)
        .filter((code) => /^[a-z]{2}$/.test(code || ''));
      d.languages = [...new Set(codes)];
      if (!d.language) d.language = d.languages[0] || '';
    }
  }
  return {
    load,
    get,
    extras,
    castMembers,
    moviePortraits,
    seriesPortraits: (id, signal) => dependencies.series.portraits(id, signal),
    next,
    episodes,
    byIMDb,
    related,
    languages,
    safeImage,
    genreName: (g) => genreNames[g] || g,
  };
}
