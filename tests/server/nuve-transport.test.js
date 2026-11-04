// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { passSigner, verifyPass } from '../../src/server/lib/media-pass.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';

const origin = 'https://frangaflix.test';
const cookie = { Cookie: SESSION_COOKIE + '=' + 'a'.repeat(64) };
const target = 'https://redirector.example.com/video?id=fixture';
const signed = async () =>
  new URL(
    await (
      await passSigner(new Request(origin, { headers: cookie }))
    ).sign(target, { redirects: 3 }),
    origin,
  );

describe('transporte de Nuve+ ligado al enlace exacto', () => {
  it('inspecciona el mismo rango de 4 KiB y cancela si el proveedor lo ignora', async () => {
    const url = await signed();
    url.searchParams.set('inspect', 'format');
    const cancel = vi.fn();
    vi.stubGlobal('fetch', async (_url, options) => {
      expect(options.headers.Range).toBe('bytes=0-4095');
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(65536));
          },
          cancel,
        }),
      );
    });
    const response = await frameRoute(
      new Request(url, { headers: { ...cookie, Range: 'bytes=0-4095' } }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).inspection.bytesInspeccionados).toBe(4096);
    expect(cancel).toHaveBeenCalledOnce();
  });
  it.each(['bytes=0-65536', 'bytes=1-4095', 'bytes=0-', 'bytes=0-999999'])(
    'rechaza una inspección fuera del prefijo acotado: %s',
    async (range) => {
      const url = await signed();
      url.searchParams.set('inspect', 'format');
      const remote = vi.fn();
      vi.stubGlobal('fetch', remote);
      expect(
        (await frameRoute(new Request(url, { headers: { ...cookie, Range: range } }))).status,
      ).toBe(400);
      expect(remote).not.toHaveBeenCalled();
    },
  );
  it('no corta un archivo grande a los 50 segundos después de empezar a entregarlo', async () => {
    vi.useFakeTimers();
    try {
      let signal;
      vi.stubGlobal('fetch', async (_url, options) => {
        signal = options.signal;
        return new Response(new Uint8Array(70000), {
          status: 206,
          headers: { 'Content-Length': '70000', 'Content-Range': 'bytes 0-69999/689852085' },
        });
      });
      const response = await frameRoute(new Request(await signed(), { headers: cookie }));
      expect(response.status).toBe(206);
      await vi.advanceTimersByTimeAsync(51000);
      expect(signal.aborted).toBe(false);
      expect((await response.arrayBuffer()).byteLength).toBe(70000);
    } finally {
      vi.useRealTimers();
    }
  });
  it('responde 502 si el proveedor anuncia un rango pero no entrega cuerpo', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(null, {
          status: 206,
          headers: { 'Content-Length': '4096', 'Content-Range': 'bytes 0-4095/689852085' },
        }),
    );
    const response = await frameRoute(new Request(await signed(), { headers: cookie }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      success: false,
      error: 'No se pudo consultar el servidor del video',
    });
  });
  it('sigue el 307 durante la reproducción y conserva Range sin enviar la cookie', async () => {
    const url = await signed();
    const remote = vi.fn(async (value, options) => {
      expect(options.redirect).toBe('manual');
      expect(options.headers.Range).toBe('bytes=0-7');
      expect(options.headers['Accept-Encoding']).toBe('identity');
      expect(options.headers.Cookie).toBeUndefined();
      return new URL(value).hostname === 'redirector.example.com'
        ? new Response(null, {
            status: 307,
            headers: { Location: 'https://cdn.example.com/real-file.mkv' },
          })
        : new Response(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), {
            status: 206,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Range': 'bytes 0-3/1000',
              'Content-Length': '4',
            },
          });
    });
    vi.stubGlobal('fetch', remote);
    const response = await frameRoute(
      new Request(url, { headers: { ...cookie, Range: 'bytes=0-7' } }),
    );
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe('bytes 0-3/1000');
    expect(response.headers.get('Content-Length')).toBe('4');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]),
    );
    expect(remote).toHaveBeenCalledTimes(2);
    const pass = await verifyPass(
      new Request(url, { headers: cookie }),
      url.searchParams.get('t'),
      new URL(target),
    );
    expect(pass.redirects).toBe(3);
  });

  it('rechaza otra ruta o query del mismo origen antes de acceder a la red', async () => {
    const url = await signed();
    const remote = vi.fn();
    vi.stubGlobal('fetch', remote);
    for (const next of [
      'https://redirector.example.com/other',
      'https://redirector.example.com/video?id=other',
    ]) {
      const changed = new URL(url);
      changed.searchParams.set('u', next);
      expect((await frameRoute(new Request(changed, { headers: cookie }))).status).toBe(403);
    }
    expect(remote).not.toHaveBeenCalled();
  });

  it('inspecciona dentro del handler con un rango acotado y sólo devuelve datos controlados', async () => {
    const url = await signed();
    url.searchParams.set('inspect', 'format');
    const header = new Uint8Array([
      0x1a,
      0x45,
      0xdf,
      0xa3,
      ...new TextEncoder().encode(
        ' V_MPEG4/ISO/AVC A_AAC https://private.example.com?token=secret',
      ),
    ]);
    vi.stubGlobal('fetch', async (_value, options) => {
      expect(options.headers.Range).toBe('bytes=0-65535');
      expect(options.headers['Accept-Encoding']).toBe('identity');
      return new Response(header, {
        status: 206,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    });
    const response = await frameRoute(new Request(url, { headers: cookie }));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.inspection).toMatchObject({
      http: 206,
      formato: 'mkv',
      codecs: ['V_MPEG4/ISO/AVC', 'A_AAC'],
    });
    expect(JSON.stringify(data)).not.toMatch(/private|secret|token|https/);
  });

  it('rechaza la inspección con un pase de origen o una opción desconocida', async () => {
    const signer = await passSigner(new Request(origin, { headers: cookie }));
    const legacy = new URL(await signer.sign(target), origin);
    legacy.searchParams.set('inspect', 'format');
    const unknown = await signed();
    unknown.searchParams.set('inspect', 'other');
    const remote = vi.fn();
    vi.stubGlobal('fetch', remote);
    for (const url of [legacy, unknown])
      expect((await frameRoute(new Request(url, { headers: cookie }))).status).toBe(400);
    expect(remote).not.toHaveBeenCalled();
  });

  it.each([
    'http://cdn.example.com/video',
    'https://127.0.0.1/video',
    'https://[::1]/video',
    'https://metadata.google.internal/video',
    'https://user:pass@cdn.example.com/video',
    'https://cdn.example.com:8443/video',
  ])('no sigue un destino de redirección no permitido: %s', async (next) => {
    const remote = vi.fn(
      async () => new Response(null, { status: 307, headers: { Location: next } }),
    );
    vi.stubGlobal('fetch', remote);
    expect((await frameRoute(new Request(await signed(), { headers: cookie }))).status).toBe(502);
    expect(remote).toHaveBeenCalledTimes(1);
  });

  it('limita los bucles a tres redirecciones', async () => {
    const remote = vi.fn(
      async () => new Response(null, { status: 307, headers: { Location: target } }),
    );
    vi.stubGlobal('fetch', remote);
    expect((await frameRoute(new Request(await signed(), { headers: cookie }))).status).toBe(502);
    expect(remote).toHaveBeenCalledTimes(4);
  });

  it('resuelve HLS relativo contra el destino final y firma cada hijo para su URL exacta', async () => {
    vi.stubGlobal('fetch', async (value) =>
      new URL(value).hostname === 'redirector.example.com'
        ? new Response(null, {
            status: 307,
            headers: { Location: 'https://cdn.example.com/hls/master.m3u8' },
          })
        : new Response('#EXTM3U\n#EXTINF:5,\nsegment.ts\n', {
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
          }),
    );
    const response = await frameRoute(new Request(await signed(), { headers: cookie }));
    expect(response.status).toBe(200);
    const child = new URL((await response.text()).trim().split('\n').at(-1), origin);
    expect(child.searchParams.get('u')).toBe('https://cdn.example.com/hls/segment.ts');
    expect(
      (
        await verifyPass(
          new Request(child, { headers: cookie }),
          child.searchParams.get('t'),
          new URL(child.searchParams.get('u')),
        )
      ).redirects,
    ).toBe(3);
  });
});
