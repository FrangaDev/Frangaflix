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
  function image(value) {
    try {
      new environment.URL(value);
      return dependencies.metadata?.safeImage(value) || '';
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
      year: m.year || (m.release_date || m.first_air_date || '').slice(0, 4),
      rating: m.rating ?? m.vote_average ?? '',
      poster: image(
        m.poster ||
          m.image ||
          (m.poster_path ? 'https://image.tmdb.org/t/p/w500' + m.poster_path : ''),
      ),
      backdrop: image(
        m.backdrop || (m.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + m.backdrop_path : ''),
      ),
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
