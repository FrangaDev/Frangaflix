// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Series.
 * @param {{metadata: any, openSubtitles: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSeries(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const normalize = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s*\(\d{4}\)\s*$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const plain = (s) =>
    String(s || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .trim();
  async function maze(path, parent) {
    const r = await environment.fetch('https://api.tvmaze.com' + path, {
      signal: environment.AbortSignal.any([parent, environment.AbortSignal.timeout(12000)]),
    });
    if (!r.ok) throw Error('El servicio de temporadas no respondió');
    return r.json();
  }
  function cached(media) {
    try {
      return (
        JSON.parse(environment.localStorage.getItem('frangaflix-series-identities') || '{}')[
          media.id
        ]?.imdb || ''
      );
    } catch {
      return '';
    }
  }
  function remember(media, imdb) {
    try {
      const data = JSON.parse(
        environment.localStorage.getItem('frangaflix-series-identities') || '{}',
      );
      data[media.id] = { imdb, updated: environment.Date.now() };
      environment.localStorage.setItem(
        'frangaflix-series-identities',
        JSON.stringify(
          Object.fromEntries(
            Object.entries(data)
              .sort((a, b) => b[1].updated - a[1].updated)
              .slice(0, 200),
          ),
        ),
      );
    } catch {
      // La caché es opcional: conservar los datos de la consulta en memoria.
    }
  }
  function normalizeEpisodes(items) {
    const seen = new Set();
    return items
      .filter(
        (e) =>
          Number.isInteger(e.season) && e.season > 0 && Number.isInteger(e.number) && e.number > 0,
      )
      .map((e) => ({
        season: e.season,
        episode: e.number,
        ...(e.intro || e.recap || e.credits || e.chapters
          ? { intro: e.intro, recap: e.recap, credits: e.credits, chapters: e.chapters }
          : {}),
        title: e.name || 'Episodio ' + e.number,
        overview: plain(e.summary),
        image: dependencies.metadata.safeImage(e.image?.medium || e.image?.original),
        rating: e.rating?.average ?? e.vote_average,
        runtime: Number(e.runtime) > 0 ? e.runtime + ' min' : '',
        runtimeExact: Number(e.runtime) > 0,
        released: e.airstamp || e.airdate || '',
      }))
      .filter((e) => {
        const k = e.season + ':' + e.episode;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
  }
  function seasons(items, episodes) {
    const numbers = [...new Set([...items.map((s) => s.number), ...episodes.map((e) => e.season)])]
      .filter((n) => Number.isInteger(n) && n > 0)
      .sort((a, b) => a - b);
    return numbers.map((number) => {
      const s = items.find((s) => s.number === number) || {},
        list = episodes.filter((e) => e.season === number);
      return {
        number,
        name: s.name || 'Temporada ' + number,
        listed: list.length,
        announced: Number.isInteger(s.episodeOrder) && s.episodeOrder > 0 ? s.episodeOrder : null,
        released: list.filter(
          (e) => e.released && environment.Date.parse(e.released) <= environment.Date.now(),
        ).length,
        image: dependencies.metadata.safeImage(s.image?.medium || s.image?.original),
      };
    });
  }
  function legacyMap(legacy, canonical) {
    const result = {};
    for (const old of legacy) {
      const name = normalize(old.title);
      let matches = canonical.filter((e) => name && normalize(e.title) === name);
      if (matches.length > 1 && old.released)
        matches = matches.filter((e) => e.released?.slice(0, 10) === old.released.slice(0, 10));
      if (matches.length === 1)
        result[old.season + ':' + old.episode] = {
          season: matches[0].season,
          episode: matches[0].episode,
        };
    }
    return result;
  }
  async function providerEpisodes(media, imdb, meta, show, legacy, parent) {
    const local = new environment.AbortController(),
      signal = environment.AbortSignal.any([
        parent,
        local.signal,
        environment.AbortSignal.timeout(40000),
      ]);
    const call = async (path) => {
      const response = await environment.fetch('/api/frame/' + path, { signal });
      if (!response.ok) throw Error('No pudimos consultar las temporadas del proveedor.');
      const data = await response.json();
      if (data.success === false) throw Error('No pudimos confirmar los episodios del proveedor.');
      return data;
    };
    try {
      const data = dependencies.metadata.extras
        ? await dependencies.metadata.extras(media, signal)
        : await call('details?' + new environment.URLSearchParams({ id: media.id, type: 'tv' }));
      if (String(data.id) !== String(media.id) || data.type !== 'tv')
        throw Error('La ficha de temporadas no coincide con la serie.');
      const index = (data.seasons || [])
        .map((s) => ({ ...s, number: Number(s.number ?? s.season_number) }))
        .filter((s) => Number.isInteger(s.number) && s.number > 0 && s.number <= 1000)
        .sort((a, b) => a.number - b.number);
      if (!index.length || new Set(index.map((s) => s.number)).size !== index.length)
        throw Error('No encontramos temporadas numeradas confirmadas.');
      let cursor = 0;
      const results = new Map();
      const worker = async () => {
        while (cursor < index.length) {
          signal.throwIfAborted();
          const item = index[cursor++],
            season = await call(
              'season?' + new environment.URLSearchParams({ id: media.id, season: item.number }),
            );
          if (
            Number(season.number ?? season.season_number) !== item.number ||
            !Array.isArray(season.episodes)
          )
            throw Error('La lista de episodios no corresponde a la temporada solicitada.');
          const seen = new Set(),
            episodes = season.episodes
              .map((e) => ({
                season: Number(e.season_number ?? item.number),
                ...(e.intro || e.recap || e.credits || e.chapters
                  ? { intro: e.intro, recap: e.recap, credits: e.credits, chapters: e.chapters }
                  : {}),
                episode: Number(e.number ?? e.episode_number),
                title: e.name || e.title || '',
                overview: plain(e.overview),
                image: dependencies.metadata.safeImage(e.still || e.still_path),
                rating: e.rating?.average ?? e.vote_average,
                runtime: Number(e.runtime) > 0 ? e.runtime + ' min' : meta?.runtime || '',
                runtimeExact: Number(e.runtime) > 0,
                released: e.air_date || e.airDate || '',
              }))
              .filter(
                (e) =>
                  e.season === item.number &&
                  Number.isInteger(e.episode) &&
                  e.episode > 0 &&
                  e.episode <= 10000 &&
                  !seen.has(e.episode) &&
                  seen.add(e.episode),
              )
              .sort((a, b) => a.episode - b.episode);
          if (!episodes.length && Number(item.episode_count ?? item.episodeCount) > 0)
            throw Error('No se pudo confirmar la lista completa de una temporada.');
          results.set(item.number, episodes);
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, index.length) }, worker));
      signal.throwIfAborted();
      const episodes = index.flatMap((s) => results.get(s.number) || []);
      if (!episodes.length) throw Error('No hay episodios confirmados.');
      if (imdb) remember(media, imdb);
      return {
        imdb,
        genres: show?.genres || meta?.genres || [],
        language: show?.language || meta?.language || '',
        runtime: meta?.runtime || '',
        mazeId: show?.id,
        cast: meta?.cast || [],
        director: meta?.director || [],
        overview: plain(show?.summary) || meta?.description || '',
        episodes,
        seasons: index.map((s) => ({
          number: s.number,
          name: s.name || 'Temporada ' + s.number,
          listed: (results.get(s.number) || []).length,
          announced: Number(s.episode_count ?? s.episodeCount) || null,
        })),
        trailers: (meta?.trailers || [])
          .map((t) => t.source)
          .filter((id) => /^[\w-]{11}$/.test(id || '')),
        seriesSource: 'Catálogo del proveedor',
        totalEpisodes: episodes.length,
        legacyEpisodeMap: legacyMap(legacy, episodes),
      };
    } catch (error) {
      local.abort();
      if (parent.aborted) throw parent.reason;
      throw Error(
        'No pudimos confirmar la numeración de temporadas para esta serie. Reintentá la carga de episodios.',
      );
    }
  }
  async function resolve(media, parent) {
    // Adelantar solo una lista probable. Nunca se usa hasta confirmar la identidad.
    const lists = new Map();
    function loadLists(id) {
      if (!lists.has(id))
        lists.set(
          id,
          Promise.allSettled([
            maze('/shows/' + id + '/episodes', parent),
            maze('/shows/' + id + '/seasons', parent),
          ]),
        );
      return lists.get(id);
    }
    let imdb = media.imdb || cached(media),
      meta = null,
      show = null,
      candidates = [],
      lookupAttempted = false;
    if (/^tt\d+$/.test(imdb)) {
      lookupAttempted = true;
      const initial = await Promise.allSettled([
        dependencies.metadata.byIMDb(imdb, 'tv', parent),
        maze('/lookup/shows?' + new environment.URLSearchParams({ imdb }), parent).then(
          (result) => {
            if (result?.id && result.externals?.imdb === imdb && !parent.aborted)
              loadLists(result.id);
            return result;
          },
        ),
      ]);
      if (parent.aborted) throw parent.reason;
      meta = initial[0].status === 'fulfilled' ? initial[0].value : null;
      show = initial[1].status === 'fulfilled' ? initial[1].value : null;
      if (meta?.moviedb_id && String(meta.moviedb_id) !== String(media.id))
        throw Error('El identificador de esta ficha no coincide con la serie.');
    } else {
      const lookup = new environment.AbortController();
      const identification = Promise.resolve()
        .then(() =>
          dependencies.openSubtitles.identify(
            media,
            environment.AbortSignal.any([
              parent,
              lookup.signal,
              environment.AbortSignal.timeout(12000),
            ]),
          ),
        )
        .catch(() => ({ candidates: [] }));
      const shows = await maze(
        '/search/shows?' +
          new environment.URLSearchParams({ q: media.title.replace(/\s*\(\d{4}\)\s*$/, '') }),
        parent,
      )
        .then((rows) => rows.map((item) => item.show))
        .catch(() => []);
      parent.throwIfAborted();
      const exactTitle = shows.filter(
        (s) =>
          s?.id &&
          /^tt\d+$/.test(s.externals?.imdb || '') &&
          normalize(s.name) === normalize(media.title) &&
          (!media.year || String(s.premiered || '').slice(0, 4) === String(media.year).slice(0, 4)),
      );
      const early = exactTitle.length === 1 ? exactTitle[0] : null;
      const earlyId = early?.externals.imdb;
      let earlyDetail;
      if (early) {
        loadLists(early.id);
        earlyDetail = dependencies.metadata
          .byIMDb(
            earlyId,
            'tv',
            environment.AbortSignal.any([parent, environment.AbortSignal.timeout(10000)]),
          )
          .catch(() => null);
      }
      // Solo el ID TMDB confirmado permite omitir la espera del segundo buscador.
      const cinema = early
        ? await Promise.race([
            identification,
            earlyDetail.then((detail) => {
              if (String(detail?.moviedb_id) !== String(media.id)) return identification;
              return { match: { id: earlyId }, confirmed: detail };
            }),
          ])
        : await identification;
      parent.throwIfAborted();
      if (cinema.confirmed) {
        lookup.abort();
        imdb = earlyId;
        meta = cinema.confirmed;
      }
      const ids = [
          ...new Set(
            [
              cinema.match?.id,
              ...shows.map((s) => s.externals?.imdb),
              ...(cinema.candidates || []).map((c) => c.id),
            ].filter((id) => /^tt\d+$/.test(id || '')),
          ),
        ].slice(0, 8),
        inspected = new Map();
      for (let i = 0; i < ids.length && !meta; i += 4) {
        const batch = new environment.AbortController();
        try {
          // Una coincidencia por ID confirma la serie sin esperar candidatos ajenos lentos.
          const confirmed = await Promise.any(
            ids.slice(i, i + 4).map(async (id) => {
              const detail =
                id === earlyId
                  ? await earlyDetail
                  : await dependencies.metadata.byIMDb(
                      id,
                      'tv',
                      environment.AbortSignal.any([
                        parent,
                        batch.signal,
                        environment.AbortSignal.timeout(10000),
                      ]),
                    );
              if (!detail) throw Error('Sin ficha');
              inspected.set(id, detail);
              if (String(detail.moviedb_id) !== String(media.id))
                throw Error('Otra ficha candidata');
              return { id, meta: detail };
            }),
          );
          imdb = confirmed.id;
          meta = confirmed.meta;
        } catch {
          // Si ningún ID coincide, conservar las fichas inspeccionadas para la elección segura.
          if (parent.aborted) throw parent.reason;
        } finally {
          batch.abort();
        }
      }
      if (meta) show = shows.find((s) => s.externals?.imdb === imdb) || null;
      if (!imdb) {
        const exact = shows.filter(
          (s) =>
            normalize(s.name) === normalize(media.title) &&
            (!media.year ||
              String(s.premiered || '').slice(0, 4) === String(media.year).slice(0, 4)) &&
            (!inspected.get(s.externals?.imdb)?.moviedb_id ||
              String(inspected.get(s.externals?.imdb).moviedb_id) === String(media.id)),
        );
        if (exact.length === 1) {
          show = exact[0];
          imdb = show.externals?.imdb || '';
          meta = inspected.get(imdb) || null;
        } else if (cinema.match && !inspected.get(cinema.match.id)?.moviedb_id) {
          imdb = cinema.match.id;
          meta = inspected.get(imdb) || null;
        }
      }
      candidates = [
        ...shows
          .filter((s) => /^tt\d+$/.test(s.externals?.imdb || ''))
          .map((s) => ({
            id: s.externals.imdb,
            title: s.name,
            year: (s.premiered || '').slice(0, 4),
          })),
        ...(cinema.candidates || []),
      ].filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i);
    }
    if (parent.aborted) throw parent.reason;
    if (!show && imdb && !lookupAttempted) {
      try {
        show = await maze('/lookup/shows?' + new environment.URLSearchParams({ imdb }), parent);
      } catch {
        // Usar los episodios reunidos si falla la consulta alternativa a TVmaze.
      }
    }
    if (show) {
      if (imdb && show.externals?.imdb && show.externals.imdb !== imdb)
        throw Error('La ficha de episodios no coincide con el identificador.');
      imdb = imdb || show.externals?.imdb || '';
      const fetched = await loadLists(show.id);
      if (parent.aborted) throw parent.reason;
      const list = fetched[0].status === 'fulfilled' ? normalizeEpisodes(fetched[0].value) : [],
        seasonList = fetched[1].status === 'fulfilled' ? fetched[1].value : [];
      if (list.length) {
        if (list.some((e) => e.season > 1000))
          return providerEpisodes(media, imdb, meta, show, list, parent);
        if (imdb) remember(media, imdb);
        return {
          imdb,
          genres: show.genres || meta?.genres || [],
          language: show.language || '',
          runtime:
            show.averageRuntime || show.runtime
              ? (show.averageRuntime || show.runtime) + ' min'
              : meta?.runtime || '',
          mazeId: show?.id,
          cast: meta?.cast || [],
          director: meta?.director || [],
          overview: plain(show.summary) || meta?.description || '',
          episodes: list,
          seasons: seasons(seasonList, list),
          trailers: (meta?.trailers || [])
            .map((t) => t.source)
            .filter((id) => /^[\w-]{11}$/.test(id || '')),
          seriesSource: 'TVmaze',
          seriesSourceURL: show.url,
          totalEpisodes: list.length,
        };
      }
    }
    if (meta) {
      const list = dependencies.metadata.episodes(meta);
      if (list.length) {
        if (list.some((e) => e.season > 1000))
          return providerEpisodes(media, imdb, meta, show, list, parent);
        remember(media, imdb);
        return {
          imdb,
          genres: meta.genres || meta.genre || [],
          language: meta.language || '',
          runtime: meta.runtime || '',
          cast: meta.cast || [],
          director: meta.director || [],
          overview: meta.description || '',
          episodes: list,
          seasons: seasons([], list),
          trailers: (meta.trailers || [])
            .map((t) => t.source)
            .filter((id) => /^[\w-]{11}$/.test(id || '')),
          seriesSource: 'Cinemeta',
          totalEpisodes: list.length,
        };
      }
    }
    const error = Error('No pudimos cargar una lista confirmada de temporadas y episodios.');
    error.candidates = candidates;
    throw error;
  }
  async function portraits(id, signal) {
    if (/^tt\d{5,12}$/.test(id)) {
      const show = await maze('/lookup/shows?imdb=' + id, signal);
      if (show?.externals?.imdb !== id) return [];
      id = show.id;
    }
    if (!/^[1-9]\d{0,11}$/.test(String(id))) return [];
    const rows = await maze('/shows/' + id + '/cast', signal);
    return dependencies.metadata.castMembers(
      rows.map((row) => ({
        name: row.person?.name,
        character: row.character?.name,
        image: row.person?.image?.medium || row.person?.image?.original,
      })),
    );
  }
  return { cached, resolve, normalizeEpisodes, seasons, normalize, legacyMap, portraits };
}

export { createNewEpisodes } from './new-episodes.js';
