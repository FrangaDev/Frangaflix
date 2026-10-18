// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de SubtitleCat.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSubtitleCat(host = globalThis) {
  const environment = browserEnvironment(host);

  const normalize = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  function rank(media, episode, items) {
    const title = normalize(media.title.replace(/\s*\(\d{4}\)\s*$/, '')),
      words = title.split(' ').filter((w) => !['the', 'a', 'an', 'of', 'and'].includes(w));
    return items
      .map((item) => {
        const text = normalize(item.title),
          years = item.title.match(/\b(?:19|20)\d{2}\b/g) || [],
          yearOK = !media.year || years.includes(String(media.year));
        const matchTitle = words.length && words.every((w) => text.split(' ').includes(w));
        let episodeOK = media.type !== 'tv';
        if (media.type === 'tv') {
          const m =
            item.title.match(/s(\d{1,3})[ ._-]*e(\d{1,4})/i) ||
            item.title.match(/\b(\d{1,3})x(\d{1,4})\b/i);
          episodeOK =
            !!m &&
            Number(m[1]) === Number(episode.season) &&
            Number(m[2]) === Number(episode.episode);
        }
        const confident = matchTitle && episodeOK && (media.type === 'tv' || yearOK);
        return {
          ...item,
          confident,
          score: (matchTitle ? 50 : 0) + (episodeOK ? 30 : 0) + (yearOK ? 20 : 0),
        };
      })
      .sort((a, b) => b.score - a.score);
  }
  async function call(path, parent) {
    const response = await environment.fetch(path, {
      signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(45000)]),
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(Error(data.error || 'La consulta falló'), {
        code: response.status === 404 ? 'CAT_NO_SPANISH' : 'CAT_HTTP_' + response.status,
      });
    return data;
  }
  async function search(media, episode, parent) {
    let q = media.title.replace(/\s*\(\d{4}\)\s*$/, '');
    if (media.type === 'tv')
      q +=
        ' S' +
        String(episode.season).padStart(2, '0') +
        'E' +
        String(episode.episode).padStart(2, '0');
    else if (media.year) q += ' ' + media.year;
    let data = await call(
      '/api/subtitlecat/search?' + new environment.URLSearchParams({ q }),
      parent,
    );
    if (!data.results.length && media.type === 'movie' && media.year)
      data = await call(
        '/api/subtitlecat/search?' + new environment.URLSearchParams({ q: media.title }),
        parent,
      );
    return rank(media, episode, data.results);
  }
  function path(value) {
    const u = new environment.URL(value, 'https://www.subtitlecat.com');
    if (
      u.origin !== 'https://www.subtitlecat.com' ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !/^\/subs\/\d+\/[^/]+\.(?:html|srt)$/i.test(decodeURIComponent(u.pathname))
    )
      throw Error('Pegá un enlace de una versión o un SRT de Subtitle Cat.');
    return u.pathname;
  }
  const load = (value, parent) =>
    call('/api/subtitlecat/load?' + new environment.URLSearchParams({ path: path(value) }), parent);
  return { search, load, rank, path };
}
