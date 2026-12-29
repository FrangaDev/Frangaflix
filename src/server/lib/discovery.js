import { exclusiveCatalog } from './exclusive-catalog.js';
import { explore } from './explore.js';
// @ts-check
import {
  DISCOVERY_NETWORKS,
  DiscoveryError,
  readDiscoveryText,
  discoveryTitles,
  discoveryPlatformUrl,
  discoveryPlatformData,
  discoveryAnimeUrl,
  discoveryAnimeData,
} from '../../shared/discovery-catalog.js';
const SITE = 'https://www.movy.sx/es';
const CACHE_SECONDS = 900;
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
  if (incoming.searchParams.has('explore')) return explore(incoming, request);
  const exclusive = incoming.searchParams.get('exclusive');
  const platform = incoming.searchParams.get('platform');
  const category = incoming.searchParams.get('category');
  if (
    [...incoming.searchParams.keys()].some(
      (key) => !['platform', 'category', 'exclusive'].includes(key),
    ) ||
    incoming.searchParams.getAll('platform').length > 1 ||
    (exclusive !== null &&
      (incoming.searchParams.size !== 1 || !Object.hasOwn(DISCOVERY_NETWORKS, exclusive))) ||
    incoming.searchParams.getAll('category').length > 1 ||
    (category !== null && (category !== 'anime' || platform !== null)) ||
    (platform !== null && !Object.hasOwn(DISCOVERY_NETWORKS, platform))
  )
    return Response.json(
      { success: false, error: 'Plataforma no válida' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  const cache = globalThis.caches?.default;
  const key = new Request(
    new URL(
      `/__discovery-cache/v5/${exclusive ? 'exclusive-' + exclusive : category || platform || 'home'}`,
      incoming.origin,
    ),
  );
  try {
    try {
      const cached = await cache?.match(key);
      if (cached)
        return Response.json(await cached.json(), {
          headers: { 'Cache-Control': 'private, no-store' },
        });
    } catch {
      // Una caché no disponible o dañada no impide consultar los metadatos públicos.
    }
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const read = async (target, accept) =>
      readDiscoveryText(
        await fetch(target, { redirect: 'error', signal, headers: { Accept: accept } }),
      );
    let data;
    if (exclusive) {
      data = await exclusiveCatalog(exclusive, read, signal);
    } else if (category) {
      const texts = await Promise.all(
        ['tv', 'movie'].map((type) => read(discoveryAnimeUrl(type), 'application/json')),
      );
      data = discoveryAnimeData(...texts);
    } else {
      const text = await read(
        platform ? discoveryPlatformUrl(platform) : SITE,
        platform ? 'application/json' : 'text/html',
      );
      if (platform) {
        data = discoveryPlatformData(text, platform);
      } else {
        const match = text.match(
          /<script\b(?=[^>]*\bid="__NEXT_DATA__")[^>]*>([\s\S]*?)<\/script>/,
        );
        if (!match) throw new DiscoveryError('DISCOVERY_FORMAT');
        const props = JSON.parse(match[1])?.props?.pageProps;
        if (!props || !Array.isArray(props.trendingSections))
          throw new DiscoveryError('DISCOVERY_FORMAT');
        const section = (items, name) =>
          discoveryTitles(items?.find((item) => item.name === name)?.movies);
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
            discovery_upcoming: { results: discoveryTitles(props.upcomingTv, 'tv') },
            discovery_recent: { results: discoveryTitles(props.recent4k) },
            discovery_rated: { results: interleave(ratedMovies, ratedSeries) },
          },
          // Las selecciones de portada no acreditan exclusividad territorial.
          platforms: {},
        };
        if (!trending.length) throw new DiscoveryError('DISCOVERY_EMPTY');
      }
    }
    // Solo se guarda el catálogo público normalizado; nunca cookies, HTML ni fuentes de video.
    try {
      await cache?.put(
        key,
        Response.json(data, { headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } }),
      );
    } catch {
      // El resultado válido se devuelve aunque Pages no pueda guardarlo en caché.
    }
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: 'No pudimos actualizar esta selección. Intentá de nuevo.',
        code:
          error instanceof DiscoveryError
            ? error.code
            : error instanceof SyntaxError
              ? 'DISCOVERY_FORMAT'
              : 'DISCOVERY_NETWORK',
        ...(error instanceof DiscoveryError && error.upstreamStatus
          ? { upstreamStatus: error.upstreamStatus }
          : {}),
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
