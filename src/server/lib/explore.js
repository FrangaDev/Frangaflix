import { phraseQuery } from '../../shared/catalog-phrase.js';
import { readDiscoveryText, discoveryTitles } from '../../shared/discovery-catalog.js';
export async function explore(url, request) {
  const mode = url.searchParams.get('explore'),
    q = url.searchParams.get('q')?.trim() || '';
  const reply = (data, status = 200) =>
    Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(9000)]);
  async function read(path) {
    return JSON.parse(
      await readDiscoveryText(
        await fetch('https://db.wecollege.net/3/' + path, {
          signal,
          redirect: 'manual',
          headers: { Accept: 'application/json' },
        }),
      ),
    );
  }
  try {
    if (mode === 'phrase') {
      const path = phraseQuery(url.searchParams);
      if (!path) return reply({ error: 'Filtros no válidos.' }, 400);
      const data = await read(path);
      if (!Array.isArray(data.results)) throw Error('Catálogo inválido');
      const raw = new Map(data.results.filter(Boolean).map((row) => [String(row.id), row]));
      const results = discoveryTitles(data.results, url.searchParams.get('type')).map((item) => {
        const source = raw.get(item.id);
        const date = source.release_date || source.first_air_date || '';
        return {
          ...item,
          popularity: Number(source.popularity) || 0,
          release: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
        };
      });
      return reply({
        results,
        total: Number(data.total_results) || results.length,
        pages: Math.min(500, Number(data.total_pages) || 1),
      });
    }
    const platforms = {
      netflix: 8,
      primevideo: 119,
      hbomax: 1899,
      disney: 337,
      appletv: 350,
      paramount: 531,
    };
    if ((mode === 'movie' || mode === 'tv') && (Object.hasOwn(platforms, q) || !q)) {
      const extra = new URLSearchParams();
      const genre = url.searchParams.get('genre'),
        year = url.searchParams.get('year'),
        rating = url.searchParams.get('rating');
      const genres = {
        Action: 28,
        Adventure: 12,
        Animation: 16,
        Comedy: 35,
        Crime: 80,
        Documentary: 99,
        Drama: 18,
        Fantasy: 14,
        Horror: 27,
        Romance: 10749,
        'Sci-Fi': 878,
        Thriller: 53,
      };
      const tv = { Action: 10759, Adventure: 10759, Fantasy: 10765, 'Sci-Fi': 10765 };
      if (!q && !Object.hasOwn(genres, genre)) return reply({ error: 'Género no válido.' }, 400);
      if (genre && Object.hasOwn(genres, genre))
        extra.set(
          'with_genres',
          String(mode === 'tv' && Object.hasOwn(tv, genre) ? tv[genre] : genres[genre]),
        );
      if (year && /^\d{4}$/.test(year))
        extra.set(mode === 'movie' ? 'primary_release_year' : 'first_air_date_year', year);
      if (rating && /^[6-9]$/.test(rating)) extra.set('vote_average.gte', rating);
      const data = await read(
        'discover/' +
          mode +
          '?language=es-ES' +
          (q
            ? '&watch_region=AR&with_watch_monetization_types=flatrate&with_watch_providers=' +
              platforms[q]
            : '&sort_by=popularity.desc&include_adult=false') +
          (extra.size ? '&' + extra : ''),
      );
      return reply({ results: discoveryTitles(data.results, mode) });
    }
    if (mode === 'upcoming') {
      const today = new Date().toISOString().slice(0, 10);
      const data = await read(
        'discover/movie?language=es-ES&sort_by=popularity.desc&primary_release_date.gt=' + today,
      );
      return reply({
        results: discoveryTitles(
          data.results
            .filter((m) => m.release_date > today)
            .sort((a, b) => a.release_date.localeCompare(b.release_date)),
          'movie',
        ),
      });
    }
    if (mode === 'saga' && q.length >= 2 && q.length <= 100) {
      const found = await read('search/collection?language=es-ES&query=' + encodeURIComponent(q));
      const id = found.results?.[0]?.id;
      if (!Number.isSafeInteger(id)) return reply({ results: [] });
      const group = await read('collection/' + id + '?language=es-ES');
      return reply({
        name: String(group.name || q).slice(0, 120),
        results: discoveryTitles(
          group.parts
            .filter((p) => p.release_date)
            .sort((a, b) => a.release_date.localeCompare(b.release_date)),
          'movie',
        ),
      });
    }
    if (mode === 'collection' && /^\d{1,12}$/.test(q)) {
      const film = await read('movie/' + q + '?language=es-ES');
      const id = film.belongs_to_collection?.id;
      if (!Number.isSafeInteger(id)) return reply({ results: [] });
      const group = await read('collection/' + id + '?language=es-ES');
      const parts = group.parts
        .filter((p) => p.release_date)
        .sort((a, b) => a.release_date.localeCompare(b.release_date));
      return reply({
        name: String(group.name || 'Colección').slice(0, 120),
        results: discoveryTitles(parts, 'movie'),
      });
    }
    if (mode === 'filmography' && /^[1-9]\d{0,11}$/.test(q)) {
      const credits = await read('person/' + q + '/combined_credits?language=es-ES');
      if (String(credits.id) !== q || !Array.isArray(credits.cast)) return reply({ results: [] });
      return reply({
        results: discoveryTitles(
          credits.cast.sort((a, b) => b.popularity - a.popularity).slice(0, 80),
        ),
      });
    }
    if (['actor', 'director'].includes(mode) && q.length >= 2 && q.length <= 100) {
      const person = (await read('search/person?language=es-ES&query=' + encodeURIComponent(q)))
        .results[0];
      if (!Number.isSafeInteger(person?.id)) return reply({ results: [] });
      const credits = await read('person/' + person.id + '/combined_credits?language=es-ES');
      const titles =
        mode === 'actor' ? credits.cast : credits.crew.filter((c) => c.job === 'Director');
      return reply({
        name: person.name,
        results: discoveryTitles(titles.sort((a, b) => b.popularity - a.popularity).slice(0, 80)),
      });
    }
    return reply({ error: 'Consulta no válida.' }, 400);
  } catch {
    return reply({ error: 'No se pudo consultar el catálogo.' }, 502);
  }
}
