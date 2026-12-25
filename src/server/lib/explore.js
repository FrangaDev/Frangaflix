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
          redirect: 'error',
          headers: { Accept: 'application/json' },
        }),
      ),
    );
  }
  try {
    const platforms = {
      netflix: 8,
      primevideo: 119,
      hbomax: 1899,
      disney: 337,
      appletv: 350,
      paramount: 531,
    };
    if ((mode === 'movie' || mode === 'tv') && Object.hasOwn(platforms, q)) {
      const data = await read(
        'discover/' +
          mode +
          '?language=es-ES&watch_region=AR&with_watch_monetization_types=flatrate&with_watch_providers=' +
          platforms[q],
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
