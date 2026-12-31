// @ts-check
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect, vi } from 'vitest';
import {
  decodeBrowserSources,
  resolveMovyBrowser,
  MOVY_BROWSER_SCRIPT,
} from '../../src/server/lib/movy-browser.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';

const vectors = JSON.parse(readFileSync(new URL('../fixtures/movy-vectors.json', import.meta.url)));
const env = {
  MOVY_BROWSER_ENABLED: 'true',
  MOVY_BROWSER_ACCOUNT: 'a'.repeat(32),
  MOVY_BROWSER_TOKEN: 'fixture-browser-secret',
};
const params = () => new URLSearchParams({ id: '603', type: 'movie', provider: 'movy' });
const html = (extra = {}) =>
  '<meta name="fgx-movy-source" content="' +
  encodeURIComponent(
    JSON.stringify({
      id: '603',
      seed: 'fixture-seed',
      body: vectors.movie,
      ...extra,
    }),
  ) +
  '">';

describe('Movy mediante navegador remoto', () => {
  it('MB-P01 conserva calidades sin publicar la clave temporal', () => {
    const data = decodeBrowserSources(html(), '603');
    expect(data.success).toBe(true);
    expect(data.partial).toBe(true);
    expect(data.sources.map((source) => source.quality)).toEqual(['2160p', '1080p']);
    expect(data.sources.every((source) => source.server === 'Movy · Miami')).toBe(true);
    expect(JSON.stringify(data)).not.toContain('fixture-seed');
  });

  it('MB-N01 rechaza una respuesta de otro título o una clave incorrecta', () => {
    for (const extra of [{ id: '604' }, { seed: 'wrong-seed' }, { body: 'invalid' }]) {
      expect(() => decodeBrowserSources(html(extra), '603')).toThrow();
    }
    expect(() => decodeBrowserSources('<html>sin fuentes</html>', '603')).toThrow();
  });

  it('MB-P02 usa sólo el endpoint fijo y firma las fuentes para el reproductor', async () => {
    const calls = [];
    vi.stubGlobal('fetch', async (url, options) => {
      if (String(url) === 'https://api.wecollege.net/seed?mediaId=603') {
        expect(options.headers.Authorization).toBeUndefined();
        return new Response(null, { status: 403 });
      }
      calls.push({ url: String(url), options });
      expect(String(url)).toBe(
        'https://api.cloudflare.com/client/v4/accounts/' +
          env.MOVY_BROWSER_ACCOUNT +
          '/browser-rendering/content',
      );
      expect(options.redirect).toBe('manual');
      expect(options.headers.Authorization).toBe('Bearer fixture-browser-secret');
      const request = JSON.parse(options.body);
      expect(request.url).toBe('https://www.movy.sc/movie/603?play=true');
      expect(request.waitForTimeout).toBeUndefined();
      expect(request.waitForSelector).toEqual({
        selector: 'meta[name="fgx-movy-source"][data-ready="true"]',
        timeout: 22000,
      });
      return Response.json({ success: true, result: html() });
    });
    const response = await frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + params(), {
        headers: { Cookie: SESSION_COOKIE + '=' + 'b'.repeat(64) },
      }),
      env,
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.sources).toHaveLength(2);
    expect(data.sources.every((source) => source.signedUrl.startsWith('/api/frame/direct?'))).toBe(
      true,
    );
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('fixture-browser-secret');
  });

  it('MB-N02 el límite del navegador no provoca reintentos', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    await expect(
      resolveMovyBrowser(params(), new AbortController().signal, env),
    ).rejects.toMatchObject({ code: 'MOVY_BROWSER_LIMITED', upstreamStatus: 429 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('MB-N03 no inicia navegador sin configuración o para una URL inválida', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(resolveMovyBrowser(params(), new AbortController().signal, {})).rejects.toThrow();
    await expect(
      resolveMovyBrowser(
        new URLSearchParams({ id: '../other', type: 'movie' }),
        new AbortController().signal,
        env,
      ),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('MB-S01 una cancelación previa impide la consulta', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    controller.abort();
    await expect(resolveMovyBrowser(params(), controller.signal, env)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('espera una consulta de Movy que aparece después del antiguo límite de siete segundos', async () => {
    vi.useFakeTimers();
    try {
      const meta = { dataset: {}, content: '' };
      let polls = 0;
      runInNewContext(MOVY_BROWSER_SCRIPT, {
        document: { createElement: () => meta, head: { appendChild() {} } },
        performance: {
          getEntriesByType: () =>
            ++polls > 40
              ? [{ name: 'https://api.wecollege.net/miami/sources?tmdbId=603&seed=fixture-seed' }]
              : [],
        },
        URL,
        AbortSignal,
        setTimeout,
        fetch: async () => new Response(vectors.movie),
      });
      await vi.advanceTimersByTimeAsync(7800);
      expect(meta.dataset.ready).toBeUndefined();
      await vi.advanceTimersByTimeAsync(500);
      expect(meta.dataset.ready).toBe('true');
      expect(JSON.parse(decodeURIComponent(meta.content)).id).toBe('603');
    } finally {
      vi.useRealTimers();
    }
  });

  it('distingue configuración, permisos y fallos de red sin publicar excepciones', async () => {
    await expect(
      resolveMovyBrowser(params(), new AbortController().signal, {}),
    ).rejects.toMatchObject({
      code: 'MOVY_BROWSER_CONFIG',
    });
    vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
    await expect(
      resolveMovyBrowser(params(), new AbortController().signal, env),
    ).rejects.toMatchObject({
      code: 'MOVY_BROWSER_AUTH',
      upstreamStatus: 403,
    });
    vi.stubGlobal('fetch', async () => {
      throw new Error('https://secret.example/?token=private');
    });
    await expect(
      resolveMovyBrowser(params(), new AbortController().signal, env),
    ).rejects.toMatchObject({
      code: 'MOVY_BROWSER_FAILED',
      upstreamStatus: 0,
      message: 'No se pudieron recuperar las fuentes de Movy con el navegador remoto.',
    });
  });
  it('recupera una consulta renovada después de un seed vencido', async () => {
    const meta = { dataset: {}, content: '' };
    const old = { name: 'https://api.wecollege.net/miami/sources?tmdbId=603&seed=expired-fixture' };
    const fresh = { name: 'https://api.wecollege.net/miami/sources?tmdbId=603&seed=fixture-seed' };
    const entries = [old];
    const fetch = vi.fn(async (url) => {
      if (url.searchParams.get('seed') === 'expired-fixture') {
        entries.push(fresh);
        return new Response(null, { status: 401 });
      }
      return new Response(vectors.movie);
    });
    runInNewContext(MOVY_BROWSER_SCRIPT, {
      document: { createElement: () => meta, head: { appendChild() {} } },
      performance: { getEntriesByType: () => entries },
      URL,
      AbortSignal,
      setTimeout,
      Date,
      fetch,
    });
    await vi.waitFor(() => expect(meta.dataset.ready).toBe('true'));
    expect(fetch).toHaveBeenCalledTimes(2);
    const packet = '<meta name="fgx-movy-source" content="' + meta.content + '">';
    expect(decodeBrowserSources(packet, '603').sources).toHaveLength(2);
  });

  it('conserva el HTTP del proveedor si no llega una clave renovada', async () => {
    vi.useFakeTimers();
    const meta = { dataset: {}, content: '' };
    const fetch = vi.fn(async () => new Response(null, { status: 401 }));
    runInNewContext(MOVY_BROWSER_SCRIPT, {
      document: { createElement: () => meta, head: { appendChild() {} } },
      performance: {
        getEntriesByType: () => [
          { name: 'https://api.wecollege.net/miami/sources?tmdbId=603&seed=expired-fixture' },
        ],
      },
      URL,
      AbortSignal,
      setTimeout,
      Date,
      fetch,
    });
    await vi.advanceTimersByTimeAsync(16000);
    expect(fetch).toHaveBeenCalledTimes(1);
    const packet = '<meta name="fgx-movy-source" content="' + meta.content + '">';
    let error;
    try {
      decodeBrowserSources(packet, '603');
    } catch (failure) {
      error = failure;
    }
    expect(error).toMatchObject({ code: 'MOVY_SOURCES_FAILED', upstreamStatus: 401 });
  });
});
it('normaliza el prefijo Bearer de Browser Run y conserva el diagnóstico 401 sin filtrar credenciales', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  const result = resolveMovyBrowser(params(), new AbortController().signal, {
    ...env,
    MOVY_BROWSER_TOKEN: ' Authorization: Bearer fixture-token  ',
  });
  await expect(result).rejects.toMatchObject({ code: 'MOVY_BROWSER_AUTH', upstreamStatus: 401 });
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer fixture-token');
  expect(JSON.parse(fetch.mock.calls[0][1].body).url).toBe(
    'https://www.movy.sc/movie/603?play=true',
  );
});

it('rechaza redirecciones del Worker sin seguir el destino ni recurrir al token REST', async () => {
  const rest = vi.fn();
  vi.stubGlobal('fetch', rest);
  const service = { fetch: vi.fn(async () => Response.redirect('https://example.invalid/', 302)) };
  await expect(
    resolveMovyBrowser(params(), new AbortController().signal, { ...env, MOVY_PREVIEW: service }),
  ).rejects.toMatchObject({ code: 'MOVY_BROWSER_FAILED', upstreamStatus: 302 });
  expect(service.fetch).toHaveBeenCalledTimes(1);
  expect(rest).not.toHaveBeenCalled();
});
