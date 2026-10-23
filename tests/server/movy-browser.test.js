// @ts-check
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { decodeBrowserSources, resolveMovyBrowser } from '../../src/server/lib/movy-browser.js';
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
      calls.push({ url: String(url), options });
      expect(String(url)).toBe(
        'https://api.cloudflare.com/client/v4/accounts/' +
          env.MOVY_BROWSER_ACCOUNT +
          '/browser-rendering/content',
      );
      expect(options.redirect).toBe('manual');
      expect(options.headers.Authorization).toBe('Bearer fixture-browser-secret');
      const request = JSON.parse(options.body);
      expect(request.url).toBe('https://www.movy.sx/movie/603?play=true');
      expect(request.waitForTimeout).toBe(10000);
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
});
