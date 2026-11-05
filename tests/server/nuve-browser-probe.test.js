// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { probeNuveBrowser } from '../../scripts/probe-nuve-browser.mjs';

const source = { url: 'https://video.example.com/private?token=private' };
const env = { MOVY_BROWSER_ACCOUNT: 'a'.repeat(32), MOVY_BROWSER_TOKEN: 'fixture-only' };

describe('medición remota del prefijo real sin exportar enlaces', () => {
  it('no usa el navegador sin sus bindings', async () => {
    const remote = vi.fn();
    vi.stubGlobal('fetch', remote);
    expect(await probeNuveBrowser(source, {})).toEqual({ codigo: 'PROBE_BROWSER_NOT_CONFIGURED' });
    expect(remote).not.toHaveBeenCalled();
  });
  it('usa el token temporal separado cuando se proporciona, sin sustituir el de Movy', async () => {
    vi.stubGlobal('fetch', async (value, options) => {
      if (new URL(value).hostname === 'video.example.com') return new Response(null);
      expect(options.headers.Authorization).toBe('Bearer temporary-fixture');
      return new Response(null, { status: 429 });
    });
    expect(
      await probeNuveBrowser(source, { ...env, NUVE_PROBE_BROWSER_TOKEN: 'temporary-fixture' }),
    ).toEqual({ codigo: 'PROBE_BROWSER_API_FAILED', http: 429 });
  });
  it('resuelve el destino antes de pasar al navegador y filtra su informe', async () => {
    const remote = vi.fn(async (value, options) => {
      const url = new URL(value);
      if (url.hostname === 'video.example.com')
        return new Response(null, {
          status: 307,
          headers: { Location: 'https://cdn.example.com/private?token=private' },
        });
      if (url.hostname === 'cdn.example.com') return new Response(new Uint8Array([1]));
      expect(url.hostname).toBe('api.cloudflare.com');
      expect(options.headers.Authorization).toBe('Bearer fixture-only');
      const body = JSON.parse(options.body);
      expect(body.addScriptTag[0].content).toContain("redirect: 'error'");
      expect(body.addScriptTag[0].content).toContain(
        'https://cdn.example.com/private?token=private',
      );
      const packet = encodeURIComponent(
        JSON.stringify({
          http: 206,
          ok: true,
          type: 'cors',
          bytes: 4096,
          reads: 1,
          mkv: true,
          url: source.url,
          token: 'private',
          video: { ancho: 1920, alto: 1080, segundo: 0.5, cuadros: 12, error: 0, url: source.url },
          videoOriginal: { ancho: 0, alto: 0, segundo: 0, cuadros: 0, error: 4, url: source.url },
          h264: 'probably',
          eac3: source.url,
        }),
      );
      return Response.json({
        success: true,
        result: '<meta name="fgx-nuve-browser" content="' + packet + '">',
      });
    });
    vi.stubGlobal('fetch', remote);
    const result = await probeNuveBrowser(source, env);
    expect(result).toMatchObject({
      http: 206,
      bytesInspeccionados: 4096,
      formato: 'mkv',
      tipoRespuesta: 'cors',
      lecturas: 1,
      ok: true,
      video: { ancho: 1920, alto: 1080, segundo: 0.5, cuadros: 12, error: 0 },
      videoOriginal: { ancho: 0, alto: 0, segundo: 0, cuadros: 0, error: 4 },
      h264: 'probably',
      eac3: '',
    });
    expect(JSON.stringify(result)).not.toMatch(/https|private|fixture-only|token/);
    expect(remote).toHaveBeenCalledTimes(3);
  });
  it('rechaza una redirección interna antes del navegador remoto', async () => {
    const remote = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/private' } }),
    );
    vi.stubGlobal('fetch', remote);
    expect(await probeNuveBrowser(source, env)).toEqual({ codigo: 'PROBE_BROWSER_FAILED' });
    expect(remote).toHaveBeenCalledTimes(1);
  });
  it('omite fallos externos en vez de propagar sus textos', async () => {
    vi.stubGlobal('fetch', async (value) =>
      new URL(value).hostname === 'video.example.com'
        ? new Response(null)
        : new Response('private', { status: 429 }),
    );
    expect(await probeNuveBrowser(source, env)).toEqual({
      codigo: 'PROBE_BROWSER_API_FAILED',
      http: 429,
    });
  });
});
