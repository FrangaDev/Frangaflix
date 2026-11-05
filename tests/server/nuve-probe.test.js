// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { shouldProbeNuve, probeNuve } from '../../scripts/probe-nuve.mjs';

const env = { NUVE_MANIFEST_URL: 'https://addon.example.com/private/manifest.json' };
function upstream(media) {
  const remote = vi.fn(async (value, options) => {
    const target = new URL(value);
    expect(options.redirect).toBe('manual');
    if (target.pathname.endsWith('/manifest.json'))
      return Response.json({ types: ['series'], resources: ['stream'] });
    if (target.pathname.includes('/stream/'))
      return Response.json({
        streams: [{ url: 'https://video.example.com/private.mp4?token=private' }],
      });
    return media(target, options);
  });
  vi.stubGlobal('fetch', remote);
  return remote;
}

describe('prueba aislada de Nuve+ en la compilación experimental', () => {
  it('no se activa en producción ni sin la opción explícita', () => {
    const allowed = {
      CF_PAGES: '1',
      CF_PAGES_BRANCH: 'experimental/nuve-plus',
      NUVE_BUILD_PROBE: 'ben10-s01e01',
    };
    expect(shouldProbeNuve(allowed)).toBe(true);
    expect(shouldProbeNuve({ ...allowed, NUVE_BUILD_PROBE: 'ben10-browser' })).toBe(true);
    expect(shouldProbeNuve({ ...allowed, CF_PAGES_BRANCH: 'main' })).toBe(false);
    expect(shouldProbeNuve({ ...allowed, NUVE_BUILD_PROBE: '' })).toBe(false);
    expect(shouldProbeNuve({ ...allowed, CF_PAGES: '' })).toBe(false);
  });
  it('describe redirecciones y bytes sin exponer el destino ni el cuerpo', async () => {
    upstream((target) =>
      target.hostname === 'video.example.com'
        ? new Response(null, {
            status: 302,
            headers: { Location: 'https://cdn.example.com/private?token=secret' },
          })
        : new Response('#EXTM3U\nhttps://private.example.com/video', {
            status: 206,
            headers: {
              'Content-Type': 'application/vnd.apple.mpegurl',
              'Content-Range': 'bytes 0-47/100',
            },
          }),
    );
    const data = await probeNuve(env);
    expect(data.conexiones[0].pasos[0]).toMatchObject({
      http: 302,
      redireccion: true,
      cambioOrigen: true,
    });
    expect(data.conexiones[0].pasos[1]).toMatchObject({ http: 206, formato: 'hls' });
    expect(data.conexiones).toHaveLength(1);
    expect(JSON.stringify(data)).not.toMatch(/https|private|secret|token/);
  });
  it('compara rangos si recibe una respuesta vacía y limita el cuerpo retenido', async () => {
    let cancelled = false;
    upstream((_target, options) =>
      options.headers.Range === 'bytes=0-4095'
        ? new Response(null, { status: 206, headers: { 'Content-Length': '0' } })
        : new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new Uint8Array(10000));
              },
              cancel() {
                cancelled = true;
              },
            }),
          ),
    );
    const data = await probeNuve(env);
    expect(data.conexiones).toHaveLength(2);
    expect(data.conexiones[0].pasos[0].bytes).toBe(0);
    expect(data.conexiones[1].pasos[0].bytes).toBe(4096);
    expect(cancelled).toBe(true);
  });

  it('conserva sólo los IDs de códec conocidos y prueba el mismo transporte firmado', async () => {
    const header = new Uint8Array([
      0x1a,
      0x45,
      0xdf,
      0xa3,
      ...new TextEncoder().encode(
        ' V_MPEG4/ISO/AVC A_AAC https://private.example.com/token=secret',
      ),
    ]);
    upstream(() => new Response(header));
    const data = await probeNuve(env);
    expect(data.conexiones[0].pasos[0].codecs).toEqual(['V_MPEG4/ISO/AVC', 'A_AAC']);
    expect(data.firmada).toMatchObject({
      http: 200,
      formato: 'mkv',
      codecs: ['V_MPEG4/ISO/AVC', 'A_AAC'],
    });
    expect(JSON.stringify(data)).not.toMatch(/https|private|secret|token/);
  });
  it('rechaza destinos internos y sanitiza fallos de consulta', async () => {
    const remote = upstream(
      () =>
        new Response(null, {
          status: 302,
          headers: { Location: 'https://metadata.google.internal/private' },
        }),
    );
    const data = await probeNuve(env);
    expect(data.conexiones.every((item) => item.codigo === 'PROBE_CONNECTION_FAILED')).toBe(true);
    expect(
      remote.mock.calls.every(
        ([target]) => new URL(target).hostname !== 'metadata.google.internal',
      ),
    ).toBe(true);
    expect((await probeNuve({})).codigo).toBe('NUVE_NOT_CONFIGURED');
  });
});
