import { it, expect, vi, afterEach } from 'vitest';
import { frameRoute } from '../../src/server/routes/frame.js';
const call = (path) => frameRoute(new Request('https://site.test/api/frame/' + path));
afterEach(() => vi.unstubAllGlobals());
it('inicio, búsqueda, ficha y episodios funcionan sin FrameXTV', async () => {
  const movie = {
    id: 603,
    title: 'Matrix',
    release_date: '1999-03-31',
    genre_ids: [28],
    poster_path: '/poster.jpg',
  };
  const tv = { id: 1396, name: 'Serie', media_type: 'tv' };
  const fetch = vi.fn(async (url) => {
    const u = new URL(url);
    if (u.pathname === '/3/tv/1396/season/2')
      return Response.json({
        season_number: 2,
        episodes: [{ episode_number: 3, still_path: '/scene.jpg' }],
      });
    if (u.pathname === '/3/tv/1396')
      return Response.json({
        ...tv,
        credits: { cast: [{ name: 'Actor', profile_path: '/actor.jpg' }] },
        seasons: [{ season_number: 2 }],
        recommendations: { results: [{ ...tv, id: 125 }] },
      });
    if (u.pathname === '/3/search/multi')
      return Response.json({
        results: [
          tv,
          { ...movie, media_type: 'movie' },
          { media_type: 'person', id: 2, name: 'Persona' },
        ],
        total_pages: 3,
      });
    if (u.pathname.includes('discover')) return new Response(null, { status: 503 });
    return Response.json({ results: [u.pathname.includes('/tv/') ? tv : movie] });
  });
  vi.stubGlobal('fetch', fetch);
  const home = await (await call('api/home')).json();
  expect(home.hero.title).toBe('Matrix');
  expect(home.rails.popular_tv.results[0].type).toBe('tv');
  const results = await (await call('api/search?q=El%20sol&type=multi&page=2')).json();
  expect(results.results.map((m) => m.type)).toEqual(['tv', 'movie']);
  expect(results.totalPages).toBe(3);
  const detail = await (await call('details?id=1396&type=tv')).json();
  expect(detail.cast[0].profile).toContain('image.tmdb.org');
  expect(detail.recommendations[0].id).toBe('125');
  const season = await (await call('season?id=1396&season=2')).json();
  expect(season.episodes[0].still).toContain('scene.jpg');
  expect(
    fetch.mock.calls.every(([address]) => new URL(address).origin === 'https://db.wecollege.net'),
  ).toBe(true);
});
it('no reenvía el proxy retirado ni búsquedas inválidas', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(
    (await call('media?path=' + encodeURIComponent('/api/proxy?url=https://example.org/test.mp4')))
      .status,
  ).toBe(503);
  expect((await call('search?q=a&type=bad')).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});
it.each(['movie', 'tv'])(
  'recupera retratos de %s aunque falten los créditos en la ficha',
  async (type) => {
    const fetch = vi.fn(async (url) =>
      new URL(url).pathname.endsWith('/credits')
        ? Response.json({
            id: 603,
            cast: [
              { name: 'Actor', profile_path: 'https://image.tmdb.org/t/p/original/person.jpg' },
              { name: 'Otra', profile_path: '/other.png' },
              { name: 'Sin foto', profile_path: 'https://example.org/photo.jpg' },
            ],
          })
        : Response.json({
            id: 603,
            title: 'Ficha',
            credits: { cast: [{ name: 'Actor', profile_path: null }] },
          }),
    );
    vi.stubGlobal('fetch', fetch);
    const data = await (await call('details?id=603&type=' + type)).json();
    expect(data.cast.map((p) => p.profile)).toEqual([
      'https://image.tmdb.org/t/p/w185/person.jpg',
      'https://image.tmdb.org/t/p/w185/other.png',
      '',
    ]);
    expect(fetch).toHaveBeenCalledTimes(2);
  },
);
it('ignora créditos de otro título y conserva los nombres', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: 603, title: 'Ficha', cast: [{ name: 'Actor' }] }))
      .mockResolvedValueOnce(
        Response.json({ id: 604, cast: [{ name: 'Otro', profile_path: '/person.jpg' }] }),
      ),
  );
  const data = await (await call('details?id=603&type=movie')).json();
  expect(data.cast.map((p) => p.name)).toEqual(['Actor']);
});
it('recupera el reparto por separado si falla la ficha y verifica la identidad', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ id: 603, cast: [{ id: 22, name: 'Actor', profile_path: '/portrait.jpg' }] }),
    );
  vi.stubGlobal('fetch', fetch);
  const data = await (await call('details?type=movie&id=603')).json();
  expect(data.partial).toBe(true);
  expect(data.cast[0]).toMatchObject({
    tmdbPerson: '22',
    profile: 'https://image.tmdb.org/t/p/w185/portrait.jpg',
  });
});
