import { it, vi, expect } from 'vitest';
import { discoveryRoute } from '../../src/server/lib/discovery.js';
it('filtra estrenos, créditos y plataformas sin solicitar videos', async () => {
  const movie = { id: 1, title: 'Prueba', media_type: 'movie', release_date: '2099-02-10' };
  const remote = vi.fn(async (input) => {
    const url = new URL(input);
    if (url.pathname.includes('search/person'))
      return Response.json({ results: [{ id: 2, name: 'Persona' }] });
    if (url.pathname.includes('combined_credits'))
      return Response.json({
        cast: [movie],
        crew: [
          { ...movie, job: 'Director' },
          { ...movie, id: 9, job: 'Writer' },
        ],
      });
    if (url.pathname.endsWith('movie/1'))
      return Response.json({ belongs_to_collection: { id: 45 } });
    if (url.pathname.includes('collection/'))
      return Response.json({ parts: [movie, { ...movie, id: 2, release_date: '2001-01-01' }] });
    return Response.json({ results: [movie, { ...movie, id: 2, release_date: '2001-01-01' }] });
  });
  vi.stubGlobal('fetch', remote);
  const get = async (query) =>
    (
      await discoveryRoute(new Request('https://fixture.test/api/frame/discovery?explore=' + query))
    ).json();
  expect((await get('upcoming')).results.map((m) => m.id)).toEqual(['1']);
  expect((await get('director&q=Persona')).results.map((m) => m.id)).toEqual(['1']);
  expect((await get('actor&q=Persona')).results[0].title).toBe('Prueba');
  expect((await get('collection&q=1')).results.map((m) => m.id)).toEqual(['2', '1']);
  expect((await get('saga&q=Prueba')).results.map((m) => m.id)).toEqual(['2', '1']);
  await get('movie&q=netflix&genre=Drama&rating=8&year=2024');
  const params = new URL(remote.mock.calls.at(-1)[0]).searchParams;
  expect(params.get('with_genres')).toBe('18');
  expect(params.get('vote_average.gte')).toBe('8');
  expect(params.get('primary_release_year')).toBe('2024');
  expect(remote.mock.calls.at(-1)[0]).toContain('watch_region=AR');
});

it('explora géneros sin limitar a una plataforma y rechaza claves desconocidas', async () => {
  const remote = vi.fn(async () =>
    Response.json({ results: [{ id: 123, name: 'Serie', genre_ids: [10759] }] }),
  );
  vi.stubGlobal('fetch', remote);
  const query = (genre) =>
    discoveryRoute(
      new Request('https://fixture.test/api/frame/discovery?explore=tv&genre=' + genre),
    );
  expect((await (await query('Action')).json()).results[0].type).toBe('tv');
  const params = new URL(remote.mock.calls[0][0]).searchParams;
  expect(params.get('with_genres')).toBe('10759');
  expect(params.has('with_watch_providers')).toBe(false);
  expect((await query('fake')).status).toBe(400);
  expect(remote).toHaveBeenCalledTimes(1);
});
