// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { createApi } from '../../src/client/core/api.js';

function apiFor(fetch) {
  return createApi({ fetch, AbortSignal });
}
const failedServer = () =>
  Response.json({ code: 'DISCOVERY_UPSTREAM_HTTP', upstreamStatus: 403 }, { status: 502 });

describe('recuperación del catálogo público de plataformas', () => {
  it('recupera las siete plataformas desde el navegador tras un 502 sin enviar credenciales', async () => {
    const networks = {
      netflix: 213,
      primevideo: 1024,
      hbomax: 3186,
      disney: 2739,
      appletv: 2552,
      paramount: 4330,
      hulu: 453,
    };
    const fetch = vi.fn(async (url, options) => {
      if (url.startsWith('/api/frame/')) return failedServer();
      expect(options).toMatchObject({
        credentials: 'omit',
        mode: 'cors',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' },
      });
      expect(options.headers).not.toHaveProperty('Cookie');
      const target = new URL(url);
      expect(target.origin + target.pathname).toBe('https://db.wecollege.net/3/discover/tv');
      return Response.json({
        results: [
          {
            id: target.searchParams.get('with_networks'),
            name: 'Serie',
            poster_path: '/poster.jpg',
          },
        ],
      });
    });
    const api = apiFor(fetch);
    for (const [name, network] of Object.entries(networks)) {
      const data = await api('/api/discovery?platform=' + name);
      expect(data.platform).toBe(name);
      expect(data.results[0]).toMatchObject({
        id: String(network),
        type: 'tv',
        poster: 'https://image.tmdb.org/t/p/w342/poster.jpg',
      });
    }
    expect(fetch).toHaveBeenCalledTimes(14);
  });

  it('recupera anime ante 502 con metadatos públicos y conserva los dos tipos nativos', async () => {
    const fetch = vi.fn(async (url, options) => {
      if (url.startsWith('/api/frame/')) return failedServer();
      expect(options.credentials).toBe('omit');
      expect(options.redirect).toBe('error');
      const target = new URL(url);
      expect(target.searchParams.get('with_original_language')).toBe('ja');
      return Response.json({ results: [{ id: 42, name: 'Anime', title: 'Anime' }] });
    });
    const { rails } = await apiFor(fetch)('/api/discovery?category=anime');
    expect(rails.anime_tv.results[0].type).toBe('tv');
    expect(rails.anime_movies.results[0].type).toBe('movie');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('anime nunca activa respaldo ante rechazo de sesión o parámetros ajenos', async () => {
    for (const [status, path] of [
      [401, '/api/discovery?category=anime'],
      [403, '/api/discovery?category=anime'],
      [502, '/api/discovery?category=anime&url=https://evil.test'],
    ]) {
      const fetch = vi.fn(async () => new Response('{}', { status }));
      await expect(apiFor(fetch)(path)).rejects.toMatchObject({ status });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it('no activa respaldo si la sesión o los parámetros fueron rechazados', async () => {
    for (const status of [400, 401, 403, 429]) {
      const fetch = vi.fn(async () => Response.json({ error: 'Rechazado' }, { status }));
      await expect(apiFor(fetch)('/api/discovery?platform=netflix')).rejects.toMatchObject({
        status,
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it('no convierte el respaldo en proxy de otras rutas o plataformas', async () => {
    for (const path of [
      '/api/home',
      '/api/stream?id=1',
      '/api/discovery?platform=evil',
      '/api/discovery?platform=netflix&url=https://evil.test',
    ]) {
      const fetch = vi.fn(async () => failedServer());
      await expect(apiFor(fetch)(path)).rejects.toMatchObject({ status: 502 });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it('conserva códigos de ambos transportes cuando el proveedor también falla desde el navegador', async () => {
    const fetch = vi.fn(async (url) =>
      url.startsWith('/api/frame/') ? failedServer() : new Response('blocked', { status: 403 }),
    );
    await expect(apiFor(fetch)('/api/discovery?platform=netflix')).rejects.toMatchObject({
      code: 'DISCOVERY_BROWSER_FAILED',
      status: 502,
      serverCode: 'DISCOVERY_UPSTREAM_HTTP',
      upstreamStatus: 403,
      browserCode: 'DISCOVERY_UPSTREAM_HTTP',
      browserStatus: 403,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rechaza CORS, formato o tamaño inválidos y nunca ejecuta HTML del proveedor', async () => {
    for (const response of [
      () => {
        throw TypeError('CORS blocked');
      },
      () => new Response('<script>secret</script>'),
      () => new Response('x'.repeat(2000001)),
    ]) {
      const fetch = vi.fn(async (url) =>
        url.startsWith('/api/frame/') ? failedServer() : response(),
      );
      await expect(apiFor(fetch)('/api/discovery?platform=netflix')).rejects.toMatchObject({
        code: 'DISCOVERY_BROWSER_FAILED',
      });
    }
  });

  it('usa la respuesta del servidor sin duplicar consultas cuando funciona', async () => {
    const fetch = vi.fn(async () => Response.json({ platform: 'netflix', results: [] }));
    expect(await apiFor(fetch)('/api/discovery?platform=netflix')).toEqual({
      platform: 'netflix',
      results: [],
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
