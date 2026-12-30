// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * @param {{metadata: object}} dependencies Identificación e imágenes seguras.
 * @param {object} host APIs de URL.
 * @returns {object} Identificadores y normalización compartida de títulos.
 */
export function createMedia(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const key = (m) => `${m.type}:${m.id}`;
  const images = new Map();
  function image(value) {
    if (typeof value !== 'string' || !value) return '';
    if (images.has(value)) return images.get(value);
    try {
      new environment.URL(value);
      const safe = dependencies.metadata?.safeImage(value) || '';
      if (safe && value.length <= 2048 && !value.includes('?')) {
        if (images.size >= 1024) images.delete(images.keys().next().value);
        images.set(value, safe);
      }
      return safe;
    } catch {
      return '';
    }
  }
  function normalize(m) {
    return {
      id: String(m.id ?? ''),
      type:
        m.type === 'anime' ? 'anime' : m.type === 'tv' || m.media_type === 'tv' ? 'tv' : 'movie',
      title: m.title || m.name || 'Sin título',
      ...(m.originalTitle || m.original_title || m.original_name
        ? {
            originalTitle: String(m.originalTitle || m.original_title || m.original_name).slice(
              0,
              250,
            ),
          }
        : {}),
      ...(m.isAnime ? { isAnime: true } : {}),
      year: m.year || (m.release_date || m.first_air_date || '').slice(0, 4),
      ...(/^\d{4}-\d\d-\d\d$/.test(m.date || m.release_date || m.first_air_date)
        ? { date: m.date || m.release_date || m.first_air_date }
        : {}),
      ...(/^(?:4k|uhd|hd|full hd|(?:480|720|1080|2160)p)$/i.test(m.quality)
        ? { quality: String(m.quality) }
        : {}),
      ...(typeof m.runtime === 'string' && m.runtime.length < 30
        ? { runtime: m.runtime }
        : Number.isFinite(m.runtime) && m.runtime > 0
          ? { runtime: m.runtime + ' min' }
          : {}),
      rating: m.rating ?? m.vote_average ?? '',
      poster: image(
        m.poster ||
          m.image ||
          (m.poster_path ? 'https://image.tmdb.org/t/p/w500' + m.poster_path : ''),
      ),
      backdrop: image(
        m.backdrop || (m.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + m.backdrop_path : ''),
      ),
      ...(m.logo && image(m.logo) ? { logo: image(m.logo) } : {}),
      overview: m.overview || '',
      imdb: m.imdb || m.imdb_id || '',
      genres: m.genres || [],
      language: m.original_language || m.language || '',
    };
  }
  function episodeKey(m, nums) {
    return key(m) + (m.type === 'tv' ? ':' + nums.season + ':' + nums.episode : '');
  }
  return { key, image, normalize, episodeKey };
}
