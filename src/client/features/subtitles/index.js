// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de OpenSubtitles.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createOpenSubtitles(host = globalThis) {
  const environment = browserEnvironment(host);

  const safe = (value) => {
    if (typeof value === 'string' && value.startsWith('/api/opensubtitles/load?')) return value;
    try {
      const u = new environment.URL(value);
      return u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  };
  const normalized = (text) =>
    String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s*\(\d{4}\)\s*$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  async function json(address, parent) {
    const r = await environment.fetch(address, {
      signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(20000)]),
    });
    if (!r.ok) {
      let code = 'HTTP_' + r.status;
      try {
        const data = await r.json();
        if (/^[A-Z0-9_]{1,40}$/.test(data.code || '')) code = data.code;
      } catch {
        // Conservar el código HTTP cuando el servidor no devuelve un error JSON.
      }
      throw Object.assign(Error('No se pudo consultar OpenSubtitles. Código: ' + code + '.'), {
        code,
      });
    }
    return r.json();
  }

  function choose(media, list) {
    const candidates = list
      .filter((m) => /^tt\d+$/.test(m.id))
      .map((m) => ({
        id: m.id,
        title: m.name || m.title || '',
        year: String(m.releaseInfo || m.year || '').slice(0, 4),
      }));
    const exact = candidates.filter(
      (m) =>
        normalized(m.title) === normalized(media.title) &&
        (!media.year || String(media.year) === m.year),
    );
    return { match: exact.length === 1 ? exact[0] : null, candidates };
  }
  const identities = new Map();
  async function identify(media, parent, manual = '') {
    const supplied = String(manual || media.imdb || '').match(/\btt\d+\b/);
    if (supplied)
      return { match: { id: supplied[0], title: media.title, year: media.year }, candidates: [] };
    const type = media.type === 'tv' ? 'series' : 'movie',
      cacheKey = type + ':' + media.id;
    if (/^\d+$/.test(String(media.id || '')) && identities.has(cacheKey))
      return { match: identities.get(cacheKey), candidates: [] };
    const data = await json(
        '/api/opensubtitles/catalog/' +
          type +
          '/top/search=' +
          encodeURIComponent(media.title.replace(/\s*\(\d{4}\)\s*$/, '')) +
          '.json',
        parent,
      ),
      found = choose(media, data.metas || []);
    if (!/^\d+$/.test(String(media.id || ''))) return found;
    const sameTitle = found.candidates.filter(
      (candidate) => normalized(candidate.title) === normalized(media.title),
    );
    const pool = [
        ...sameTitle,
        ...found.candidates.filter((candidate) => !sameTitle.includes(candidate)),
      ].slice(0, 8),
      mismatches = new Set();
    for (let start = 0; start < pool.length; start += 4) {
      parent?.throwIfAborted();
      const batch = new environment.AbortController();
      try {
        const match = await Promise.any(
          pool.slice(start, start + 4).map(async (candidate) => {
            const data = await json(
                '/api/opensubtitles/meta/' + type + '/' + candidate.id + '.json',
                environment.AbortSignal.any([parent, batch.signal]),
              ),
              meta = data.meta;
            if (!meta?.moviedb_id) throw Error('Sin identidad confirmada');
            if (String(meta.moviedb_id) !== String(media.id)) {
              mismatches.add(candidate.id);
              throw Error('Otra identidad');
            }
            return {
              ...candidate,
              title: meta.name || candidate.title,
              year: String(meta.releaseInfo || candidate.year).slice(0, 4),
            };
          }),
        );
        parent?.throwIfAborted();
        identities.set(cacheKey, match);
        return { match, candidates: [] };
      } catch {
        // Sin coincidencia por ID, seguir con el siguiente lote y conservar la ambigüedad.
        parent?.throwIfAborted();
      } finally {
        batch.abort();
      }
    }
    const candidates = found.candidates.filter((candidate) => !mismatches.has(candidate.id));
    // An ambiguous name cannot be resolved by year alone: search and detail years can differ.
    return {
      match:
        sameTitle.length <= 1 && found.match && !mismatches.has(found.match.id)
          ? found.match
          : null,
      candidates,
    };
  }

  function normalize(subtitles, episode, type) {
    const seen = new Set(),
      result = [];
    const languageNames = {
      spa: 'Español',
      spl: 'Español latino',
      es: 'Español',
      eng: 'Inglés',
      en: 'Inglés',
      por: 'Portugués',
      pob: 'Portugués brasileño',
    };
    for (const s of subtitles) {
      const address = safe(s.url);
      if (!address || seen.has(address)) continue;
      if (
        type === 'tv' &&
        Number(s.season) > 0 &&
        (Number(s.season) !== Number(episode.season) ||
          Number(s.episode) !== Number(episode.episode))
      )
        continue;
      seen.add(address);
      const language = languageNames[s.lang] || s.lang || 'Sin idioma';
      const lang = ['spa', 'spl'].includes(s.lang) ? 'es' : s.lang === 'eng' ? 'en' : s.lang;
      const fps = Number(s.fpsMilli) > 0 ? Number(s.fpsMilli) / 1000 : null;
      const version = s.subtitleFileName || s.movieReleaseName || 'Versión ' + (result.length + 1);
      result.push({
        url: address,
        lang,
        language,
        label:
          'OpenSubtitles · ' +
          language +
          ' — ' +
          version.slice(0, 90) +
          (fps ? ' · ' + fps + ' fps' : ''),
        source: 'opensubtitles-v3-stremio',
        format: 'srt',
        fps,
        release: s.movieReleaseName || '',
        fileName: s.subtitleFileName || '',
        season: Number(s.season) || 0,
        episode: Number(s.episode) || 0,
        encoding: s.SubEncoding || '',
        score: Number(s.g) || 0,
      });
    }
    return result.sort((a, b) => {
      const rank = (s) => (s.lang === 'es' ? 0 : s.lang === 'en' ? 1 : 2);
      return rank(a) - rank(b) || b.score - a.score;
    });
  }
  async function search(media, episode, parent, manual = '') {
    const ids = await identify(media, parent, manual);
    if (!ids.match) return { candidates: ids.candidates, subtitles: [] };
    const type = media.type === 'tv' ? 'series' : 'movie';
    const id =
      media.type === 'tv'
        ? ids.match.id + ':' + episode.season + ':' + episode.episode
        : ids.match.id;
    const data = await json(
      '/api/opensubtitles/search?' + new environment.URLSearchParams({ type, id }),
      parent,
    );
    return {
      title: ids.match,
      candidates: [],
      subtitles: normalize(data.subtitles || [], episode, media.type),
    };
  }
  return { search, choose, normalize, identify };
}

export { createSubtitleCat } from './subtitlecat.js';
export { createCaptions } from './appearance.js';
export { createSubtitleMatch } from './match.js';
export { createSubtitleMemory } from './memory.js';
export { createTiming } from './timing.js';
