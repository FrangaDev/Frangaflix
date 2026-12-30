// @ts-check
const DATABASE = 'https://db.wecollege.net/3';
const MAX_BODY_BYTES = 2000000;
export const DISCOVERY_NETWORKS = {
  netflix: 213,
  primevideo: 1024,
  hbomax: 3186,
  disney: 2739,
  appletv: 2552,
  paramount: 4330,
  hulu: 453,
};

/** @param {Response} response Respuesta del catálogo. @returns {Promise<string>} Texto limitado a 2 MB. */
export async function readDiscoveryText(response) {
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_BODY_BYTES) {
    try {
      await response.body?.cancel();
    } catch {
      // Conservar el diagnóstico original aunque el cuerpo rechace su cierre.
    }
    throw new DiscoveryError(
      response.ok ? 'DISCOVERY_RESPONSE_SIZE' : 'DISCOVERY_UPSTREAM_HTTP',
      response.status,
    );
  }
  const reader = response.body?.getReader();
  if (!reader) throw new DiscoveryError('DISCOVERY_FORMAT');
  const decoder = new TextDecoder();
  let bytes = 0,
    text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new DiscoveryError('DISCOVERY_RESPONSE_SIZE');
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel();
  }
}

function image(value, size) {
  try {
    let url = new URL(value);
    if (url.origin === 'https://wsrv.nl') url = new URL(url.searchParams.get('url') || '');
    if (
      url.origin !== 'https://image.tmdb.org' ||
      !/^\/t\/p\/[\w]+\/[\w.-]+\.(jpg|png|webp)$/.test(url.pathname)
    )
      return '';
    return `https://image.tmdb.org/t/p/${size}/${url.pathname.split('/').at(-1)}`;
  } catch {
    // Las imágenes desconocidas se omiten, sin reenviar dominios externos.
    return '';
  }
}
const GENRE_NAMES = {
  28: ['Action'],
  12: ['Adventure'],
  16: ['Animation'],
  35: ['Comedy'],
  80: ['Crime'],
  99: ['Documentary'],
  18: ['Drama'],
  10751: ['Family'],
  14: ['Fantasy'],
  36: ['History'],
  27: ['Horror'],
  10402: ['Music'],
  9648: ['Mystery'],
  10749: ['Romance'],
  878: ['Sci-Fi'],
  53: ['Thriller'],
  10752: ['War'],
  37: ['Western'],
  10759: ['Action', 'Adventure'],
  10765: ['Sci-Fi', 'Fantasy'],
};
function titleGenres(item) {
  const named = (Array.isArray(item.genres) ? item.genres : [])
    .map((genre) => (typeof genre === 'string' ? genre : genre?.name))
    .filter((genre) => typeof genre === 'string')
    .map((genre) => genre.slice(0, 60));
  const ids = Array.isArray(item.genre_ids) ? item.genre_ids : [];
  return [
    ...new Set([
      ...named,
      ...ids.flatMap((id) => (Object.hasOwn(GENRE_NAMES, id) ? GENRE_NAMES[id] : [])),
    ]),
  ].slice(0, 15);
}

/** @param {any} items Títulos externos. @param {string} fallbackType Tipo conocido. @returns {object[]} Metadatos seguros. */
export function discoveryTitles(items, fallbackType = '') {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items.slice(0, 40).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const type =
      item.mediaType ||
      item.media_type ||
      (typeof item.slug === 'string' ? item.slug.split('/')[1] : '') ||
      fallbackType;
    const id = String(item.id || '');
    const title = item.title || item.name;
    const key = `${type}:${id}`;
    if (
      !['movie', 'tv'].includes(type) ||
      !/^\d{1,12}$/.test(id) ||
      typeof title !== 'string' ||
      seen.has(key)
    )
      return [];
    seen.add(key);
    const rating = Number(item.rating ?? item.vote_average);
    return [
      {
        id,
        type,
        title: title.slice(0, 250),
        ...(typeof (item.original_title || item.original_name) === 'string'
          ? { originalTitle: (item.original_title || item.original_name).slice(0, 250) }
          : {}),
        ...(item.original_language === 'ja' && item.genre_ids?.includes?.(16)
          ? { isAnime: true }
          : {}),
        ...(fallbackType === 'movie' && item.release_date
          ? { date: String(item.release_date).slice(0, 10) }
          : {}),
        year: String(item.release_date || item.first_air_date || '').slice(0, 4),
        rating: rating > 0 && rating <= 10 ? Math.round(rating * 10) / 10 : '',
        poster: image(
          item.poster || (item.poster_path && `https://image.tmdb.org/t/p/w342${item.poster_path}`),
          'w342',
        ),
        backdrop: image(
          item.background ||
            item.image ||
            (item.backdrop_path && `https://image.tmdb.org/t/p/w1280${item.backdrop_path}`),
          'w1280',
        ),
        overview: String(item.description || item.overview || '').slice(0, 2000),
        language: String(item.original_language || '').slice(0, 10),
        genres: titleGenres(item),
      },
    ];
  });
}

/** Error de catálogo sin mensajes internos o datos de sesión. */
export class DiscoveryError extends Error {
  constructor(code, upstreamStatus = 0) {
    super('No pudimos actualizar esta selección. Intentá de nuevo.');
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

/** @returns {string} URL fija de metadatos para una plataforma permitida. */
export function discoveryPlatformUrl(platform) {
  if (!Object.hasOwn(DISCOVERY_NETWORKS, platform)) throw new DiscoveryError('DISCOVERY_PLATFORM');
  return `${DATABASE}/discover/tv?with_networks=${DISCOVERY_NETWORKS[platform]}&language=es-ES&page=1`;
}

function jsonTitles(text, type) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new DiscoveryError('DISCOVERY_FORMAT');
  }
  if (!Array.isArray(payload?.results)) throw new DiscoveryError('DISCOVERY_FORMAT');
  return discoveryTitles(payload.results, type);
}

/** @returns {object} Selección de series validada y normalizada. */
export function discoveryPlatformData(text, platform) {
  return { platform, results: jsonTitles(text, 'tv') };
}

/** @returns {string} Consulta fija de animación japonesa con identidad TMDB. */
export function discoveryAnimeUrl(type) {
  if (!['tv', 'movie'].includes(type)) throw new DiscoveryError('DISCOVERY_CATEGORY');
  return `${DATABASE}/discover/${type}?with_genres=16&with_original_language=ja&language=es-ES&sort_by=popularity.desc&page=1`;
}

/** @returns {object} Series y películas de anime compatibles con las fichas nativas. */
export function discoveryAnimeData(series, movies) {
  const results = (text, type) =>
    jsonTitles(text, type).map((item) => ({
      ...item,
      type,
    }));
  const rails = {
    anime_tv: { results: results(series, 'tv') },
    anime_movies: { results: results(movies, 'movie') },
  };
  if (!rails.anime_tv.results.length && !rails.anime_movies.results.length)
    throw new DiscoveryError('DISCOVERY_EMPTY');
  return { rails };
}
