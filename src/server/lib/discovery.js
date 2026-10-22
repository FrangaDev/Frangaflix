// @ts-check
const SITE = 'https://www.movy.sx/es';
const DATABASE = 'https://db.wecollege.net/3';
const MAX_BODY_BYTES = 2000000;
const CACHE_SECONDS = 900;
const NETWORKS = {
  netflix: 213,
  primevideo: 1024,
  hbomax: 3186,
  disney: 2739,
  appletv: 2552,
  paramount: 4330,
  hulu: 453,
};

async function boundedText(response) {
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_BODY_BYTES)
    throw Error('Catálogo no disponible');
  const reader = response.body?.getReader();
  if (!reader) throw Error('Respuesta vacía');
  const decoder = new TextDecoder();
  let bytes = 0,
    text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw Error('Catálogo demasiado grande');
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
function titles(items, fallbackType = '') {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items.slice(0, 40).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const type = item.mediaType || item.media_type || item.slug?.split('/')[1] || fallbackType;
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
      },
    ];
  });
}

function interleave(first, second) {
  const results = [];
  const seen = new Set();
  for (let index = 0; index < Math.max(first.length, second.length); index++) {
    for (const item of [first[index], second[index]]) {
      if (!item || seen.has(`${item.type}:${item.id}`)) continue;
      seen.add(`${item.type}:${item.id}`);
      results.push(item);
    }
  }
  return results.slice(0, 24);
}

/**
 * Obtiene solo metadatos públicos de descubrimiento, con destinos fijos y caché sin datos de sesión.
 * @param {Request} request Consulta GET previamente autenticada por el router.
 * @returns {Promise<Response>} Catálogo normalizado o error sin detalles internos.
 */
export async function discoveryRoute(request) {
  const incoming = new URL(request.url);
  const platform = incoming.searchParams.get('platform');
  if (
    [...incoming.searchParams.keys()].some((key) => key !== 'platform') ||
    incoming.searchParams.getAll('platform').length > 1 ||
    (platform !== null && !Object.hasOwn(NETWORKS, platform))
  )
    return Response.json(
      { success: false, error: 'Plataforma no válida' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  const cache = globalThis.caches?.default;
  const key = new Request(new URL(`/__discovery-cache/v2/${platform || 'home'}`, incoming.origin));
  try {
    const cached = await cache?.match(key);
    if (cached)
      return Response.json(await cached.json(), {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    const target = platform
      ? `${DATABASE}/discover/tv?with_networks=${NETWORKS[platform]}&language=es-ES&page=1`
      : SITE;
    const response = await fetch(target, {
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
      headers: { Accept: platform ? 'application/json' : 'text/html' },
    });
    const text = await boundedText(response);
    let data;
    if (platform) {
      const results = JSON.parse(text).results;
      if (!Array.isArray(results)) throw Error('Catálogo de plataforma inválido');
      data = { platform, results: titles(results, 'tv') };
    } else {
      const match = text.match(/<script\b(?=[^>]*\bid="__NEXT_DATA__")[^>]*>([\s\S]*?)<\/script>/);
      if (!match) throw Error('Formato no disponible');
      const props = JSON.parse(match[1])?.props?.pageProps;
      if (!props || !Array.isArray(props.trendingSections)) throw Error('Catálogo inválido');
      const section = (items, name) => titles(items?.find((item) => item.name === name)?.movies);
      const trending = section(props.defaultSections, 'trending');
      const movies = section(props.trendingSections, 'popularMovies');
      const series = section(props.trendingSections, 'popularShowTV');
      const ratedMovies = section(props.defaultSections, 'topratedmovie');
      const ratedSeries = section(props.defaultSections, 'topratedtv');
      data = {
        rails: {
          discovery_trending: { results: trending },
          discovery_movies: { results: movies },
          discovery_tv: { results: series },
          discovery_weekly: { results: interleave(movies, series) },
          discovery_upcoming: { results: titles(props.upcomingTv, 'tv') },
          discovery_recent: { results: titles(props.recent4k) },
          discovery_rated: { results: interleave(ratedMovies, ratedSeries) },
        },
        platforms: Object.fromEntries(
          Object.keys(NETWORKS).map((name) => [name, section(props.streamingSections, name)]),
        ),
      };
      if (!trending.length) throw Error('Catálogo vacío');
    }
    // Solo se guarda el catálogo público normalizado; nunca cookies, HTML ni fuentes de video.
    await cache?.put(
      key,
      Response.json(data, { headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } }),
    );
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json(
      { success: false, error: 'No pudimos actualizar esta selección. Intentá de nuevo.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
