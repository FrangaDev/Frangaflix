// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoveryRoute } from '../../src/server/lib/discovery.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import app from '../../src/server/index.js';

const request = (query = '') =>
  new Request('https://frangaflix.test/api/frame/api/discovery' + query);
const title = {
  id: 123,
  mediaType: 'tv',
  title: '<Serie>',
  rating: 8.6,
  genre_ids: [18, 10765],
  release_date: '2025-01-01',
  poster: 'https://wsrv.nl/?url=https%3A%2F%2Fimage.tmdb.org%2Ft%2Fp%2Fw342%2Fposter.jpg',
  image: 'https://image.tmdb.org/t/p/original/backdrop.jpg',
};
afterEach(() => vi.unstubAllGlobals());

describe('descubrimiento público normalizado', () => {
  it('extrae selecciones reales sin propagar HTML, proxies ni URLs arbitrarias', async () => {
    const pageProps = {
      trendingSections: [{ name: 'popularShowTV', movies: [title] }],
      defaultSections: [
        {
          name: 'trending',
          movies: [
            title,
            title,
            { ...title, id: 'bad' },
            { ...title, id: 124, poster: 'https://evil.test/p.jpg' },
          ],
        },
      ],
      streamingSections: [{ name: 'netflix', movies: [title] }],
    };
    const fetch = vi.fn(
      async () =>
        new Response(
          `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script>`,
        ),
    );
    vi.stubGlobal('fetch', fetch);
    const response = await frameRoute(request());
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(fetch.mock.calls[0][0]).toBe('https://www.movy.sx/es');
    expect(fetch.mock.calls[0][1].redirect).toBe('error');
    expect(data.rails.discovery_trending.results).toHaveLength(2);
    expect(data.rails.discovery_trending.results[0]).toMatchObject({
      id: '123',
      type: 'tv',
      poster: 'https://image.tmdb.org/t/p/w342/poster.jpg',
      genres: ['Drama', 'Sci-Fi', 'Fantasy'],
    });
    expect(data.rails.discovery_trending.results[1].poster).toBe('');
    expect(data.platforms).toEqual({});
  });

  it('reproduce las colecciones públicas y alterna películas y series sin duplicarlas', async () => {
    const movie = { ...title, id: 11, mediaType: 'movie', title: 'Película popular' };
    const series = { ...title, id: 22, title: 'Serie popular' };
    const pageProps = {
      trendingSections: [
        { name: 'popularMovies', movies: [movie, { ...movie, id: 33 }] },
        { name: 'popularShowTV', movies: [series, { ...series, id: 44 }] },
      ],
      defaultSections: [
        { name: 'trending', movies: [title] },
        { name: 'topratedmovie', movies: [movie] },
        { name: 'topratedtv', movies: [series] },
      ],
      upcomingTv: [series],
      recent4k: [movie],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            `<script id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps } })}</script>`,
          ),
      ),
    );
    const { rails } = await (await discoveryRoute(request())).json();
    expect(rails.discovery_weekly.results.map((item) => item.id)).toEqual(['11', '22', '33', '44']);
    expect(rails.discovery_rated.results.map((item) => item.type)).toEqual(['movie', 'tv']);
    expect(rails.discovery_upcoming.results[0].id).toBe('22');
    expect(rails.discovery_recent.results[0].id).toBe('11');
    expect(rails.discovery_recent.results[0]).not.toHaveProperty('quality');
  });

  it('selecciona únicamente redes conocidas y convierte resultados de TMDB', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        results: [
          { id: 55, name: 'Serie de Disney', poster_path: '/poster.jpg', vote_average: 9.125 },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetch);
    const data = await (await discoveryRoute(request('?platform=disney'))).json();
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('with_networks')).toBe('2739');
    expect(data.results[0]).toMatchObject({
      id: '55',
      type: 'tv',
      title: 'Serie de Disney',
      rating: 9.1,
    });
    for (const query of [
      '?platform=evil',
      '?url=https://evil.test',
      '?platform=netflix&platform=disney',
    ]) {
      expect((await discoveryRoute(request(query))).status).toBe(400);
    }
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('comparte solo metadatos públicos en caché y evita una segunda consulta al proveedor', async () => {
    const entries = new Map();
    const cache = {
      match: vi.fn(async (key) => entries.get(key.url)?.clone()),
      put: vi.fn(async (key, response) => entries.set(key.url, response)),
    };
    vi.stubGlobal('caches', { default: cache });
    const fetch = vi.fn(async () => Response.json({ results: [{ id: 55, name: 'Serie' }] }));
    vi.stubGlobal('fetch', fetch);
    const first = await discoveryRoute(request('?platform=netflix'));
    const second = await discoveryRoute(request('?platform=netflix'));
    expect(await second.json()).toEqual(await first.json());
    expect(fetch).toHaveBeenCalledTimes(1);
    const [key, response] = cache.put.mock.calls[0];
    expect(key.headers.has('Cookie')).toBe(false);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=900');
    expect(second.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('devuelve el catálogo aunque falle la caché de lectura, escritura o JSON', async () => {
    for (const damaged of [false, true]) {
      vi.stubGlobal('caches', {
        default: {
          match: async () => {
            if (damaged) return new Response('invalid');
            throw Error('cache read');
          },
          put: async () => {
            throw Error('cache write');
          },
        },
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ results: [{ id: 123, name: 'Serie' }] })),
      );
      const response = await discoveryRoute(request('?platform=netflix'));
      expect(response.status).toBe(200);
      expect((await response.json()).results[0].title).toBe('Serie');
    }
  });

  it('distingue un rechazo del proveedor de errores de formato sin devolver contenido interno', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('secret', { status: 403 })),
    );
    const response = await discoveryRoute(request('?platform=netflix'));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      code: 'DISCOVERY_UPSTREAM_HTTP',
      upstreamStatus: 403,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({})),
    );
    expect(await (await discoveryRoute(request('?platform=netflix'))).json()).toMatchObject({
      code: 'DISCOVERY_FORMAT',
    });
  });

  it('rechaza errores, cambios de formato y respuestas excesivas sin revelar detalles', async () => {
    for (const body of [
      'upstream secret',
      '<script id="__NEXT_DATA__">{}</script>',
      'x'.repeat(2000001),
    ]) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(body)),
      );
      const response = await discoveryRoute(request());
      expect(response.status).toBe(502);
      expect(JSON.stringify(await response.json())).not.toContain('secret');
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 302 })),
    );
    expect((await discoveryRoute(request())).status).toBe(502);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({})),
    );
    expect((await discoveryRoute(request('?platform=netflix'))).status).toBe(502);
  });

  it('carga anime con destinos fijos, idioma japonés e identidades de series y películas', async () => {
    const fetch = vi.fn(async (url) => {
      const target = new URL(url);
      expect(target.origin).toBe('https://db.wecollege.net');
      expect(target.searchParams.get('with_genres')).toBe('16');
      expect(target.searchParams.get('with_original_language')).toBe('ja');
      return Response.json({
        results: [
          { id: 55, name: 'Anime', title: 'Anime', poster_path: '/poster.jpg' },
          { id: 'slug-invalido', title: 'Otra' },
        ],
      });
    });
    vi.stubGlobal('fetch', fetch);
    const response = await discoveryRoute(request('?category=anime'));
    expect(response.status).toBe(200);
    const { rails } = await response.json();
    expect(rails.anime_tv.results).toHaveLength(1);
    expect(rails.anime_tv.results[0]).toMatchObject({ id: '55', type: 'tv' });
    expect(rails.anime_movies.results[0]).toMatchObject({ id: '55', type: 'movie' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rechaza categorías arbitrarias, combinaciones y duplicados sin contactar otro destino', async () => {
    vi.stubGlobal('fetch', vi.fn());
    for (const query of [
      '?category=otro',
      '?category=anime&platform=netflix',
      '?category=anime&category=anime',
      '?category=anime&url=https://evil.test',
    ])
      expect((await discoveryRoute(request(query))).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
    expect(
      (await app.fetch(request('?category=anime'), { ACCOUNTS_ENABLED: 'true', DB: {} })).status,
    ).toBe(401);
  });

  it('no presenta anime vacío o malformado como una carga válida', async () => {
    for (const body of ['{}', '{"results":[]}', '<html>secret</html>']) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(body)),
      );
      const response = await discoveryRoute(request('?category=anime'));
      expect(response.status).toBe(502);
      expect(JSON.stringify(await response.json())).not.toContain('secret');
    }
  });

  it('mantiene sesión obligatoria, origen y método del proxy', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const response = await app.fetch(request(), { ACCOUNTS_ENABLED: 'true', DB: {} });
    expect(response.status).toBe(401);
    expect((await frameRoute(new Request(request().url, { method: 'POST' }))).status).toBe(405);
    expect(
      (await frameRoute(new Request(request().url, { headers: { Origin: 'https://evil.test' } })))
        .status,
    ).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
});

it('combina exclusivos por región, deduplica anime y excluye ofertas compartidas', async () => {
  const fetch = vi.fn(async (target) => {
    const url = new URL(target);
    if (url.pathname.includes('/discover/')) {
      expect(url.searchParams.get('watch_region')).toBe('AR');
      expect(url.searchParams.get('with_watch_providers')).toBe('8');
      const anime = url.searchParams.get('with_original_language') === 'ja';
      return Response.json({
        results: (anime ? [3] : [1, 2, 3, 4, 5]).map((id) => ({ id, title: 'Título ' + id })),
      });
    }
    const id = Number(url.pathname.split('/')[3]);
    const plan = { provider_id: 8 },
      other = { provider_id: 119 };
    return Response.json({
      results: {
        AR: {
          flatrate: id === 2 ? [plan, other] : id === 4 ? [] : [plan],
          rent: [other],
          ads: id === 5 ? [other] : [],
        },
      },
    });
  });
  vi.stubGlobal('fetch', fetch);
  const data = await (await discoveryRoute(request('?exclusive=netflix'))).json();
  expect(data.results.map((m) => m.type + m.id)).toEqual(['movie1', 'tv1', 'tv3', 'movie3']);
  expect(fetch).toHaveBeenCalledTimes(14);
});
it('no muestra títulos sin verificación y rechaza plataformas desconocidas', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (target) =>
      target.includes('/discover/')
        ? Response.json({ results: [{ id: 42, title: 'Título' }] })
        : new Response('', { status: 503 }),
    ),
  );
  expect((await discoveryRoute(request('?exclusive=hulu'))).status).toBe(502);
  expect((await discoveryRoute(request('?exclusive=otra'))).status).toBe(400);
  expect((await discoveryRoute(request('?exclusive=hulu&platform=netflix'))).status).toBe(400);
});
