// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { probeMediaFormat } from '../../src/client/features/source-lab/format-probe.js';

describe('inspección manual del formato', () => {
  it.each([
    [
      '#EXTM3U\n#EXTINF:5,\nhttps://secret.example.com/video.ts?token=private',
      'application/vnd.apple.mpegurl',
      'hls',
    ],
    [new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), 'video/mp4', 'mp4'],
    [new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]), 'video/x-matroska', 'mkv'],
    ['<html>https://secret.example.com/?token=private</html>', 'text/html', 'html'],
  ])('reconoce %s sin exportar texto ni enlaces', async (body, mime, format) => {
    const fetch = vi.fn(async () => new Response(body, { headers: { 'Content-Type': mime } }));
    const data = await probeMediaFormat(
      'https://video.example.com/private',
      new AbortController().signal,
      { fetch },
    );
    expect(data).toMatchObject({ http: 200, mime, formato: format });
    expect(JSON.stringify(data)).not.toMatch(/secret|token|https/);
    expect(fetch.mock.calls[0][1].headers.Range).toBe('bytes=0-4095');
  });
  it('lee un HTTP 206 aunque un envoltorio informe ok falso', async () => {
    const response = new Response(new Uint8Array([26, 69, 223, 163]), { status: 206 });
    Object.defineProperty(response, 'ok', { value: false });
    const result = await probeMediaFormat(
      'https://video.example.com/fixture',
      new AbortController().signal,
      {
        fetch: async () => response,
        XMLHttpRequest: vi.fn(() => {
          throw Error('No debe comparar un cuerpo recibido');
        }),
      },
    );
    expect(result).toMatchObject({
      http: 206,
      httpCorrecto: false,
      lecturas: 2,
      finLectura: true,
      bytesInspeccionados: 4,
      formato: 'mkv',
    });
    expect(result).not.toHaveProperty('xhr');
  });
  it('distingue un stream terminado sin bytes de una lectura omitida', async () => {
    const result = await probeMediaFormat(
      'https://video.example.com/fixture',
      new AbortController().signal,
      {
        fetch: async () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.close();
              },
            }),
            { status: 206 },
          ),
        XMLHttpRequest: undefined,
      },
    );
    expect(result).toMatchObject({
      cuerpoDisponible: true,
      lecturas: 1,
      finLectura: true,
      bytesInspeccionados: 0,
      xhr: { resultado: 'no_disponible' },
    });
  });

  it('lee como máximo 4096 bytes y cancela si el servidor ignora Range', async () => {
    let cancelled = false;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(10000));
      },
      cancel() {
        cancelled = true;
      },
    });
    const result = await probeMediaFormat(
      'https://video.example.com/private',
      new AbortController().signal,
      { fetch: async () => new Response(body) },
    );
    expect(result.bytesInspeccionados).toBe(4096);
    expect(cancelled).toBe(true);
  });

  it('compara el cuerpo vacío con la medición del servidor y filtra campos externos', async () => {
    const fetch = vi.fn(async (value, options) => {
      expect(options.headers.Range).toBe('bytes=0-4095');
      return new URL(value).searchParams.has('inspect')
        ? Response.json({
            inspection: {
              http: 206,
              mime: 'application/octet-stream',
              formato: 'mkv',
              bytesInspeccionados: 4096,
              codecs: ['V_MPEG4/ISO/AVC', 'https://secret.example.com'],
              url: 'https://secret.example.com?token=private',
            },
          })
        : new Response(null, {
            status: 206,
            headers: {
              'X-Frangaflix-Media': 'nuve-bytes-v1',
              'X-Frangaflix-Bytes-Read': '4096',
            },
          });
    });
    const result = await probeMediaFormat(
      'https://frangaflix.test/api/frame/direct?t=fixture&u=private',
      new AbortController().signal,
      { fetch, XMLHttpRequest: undefined, location: new URL('https://frangaflix.test/') },
      true,
    );
    expect(result.bytesInspeccionados).toBe(0);
    expect(result).toMatchObject({
      cuerpoDisponible: false,
      entrega: 'nuve-bytes-v1',
      bytesConfirmadosServidor: 4096,
    });
    expect(result.servidor).toMatchObject({
      bytesInspeccionados: 4096,
      formato: 'mkv',
      codecs: ['V_MPEG4/ISO/AVC'],
    });
    expect(JSON.stringify(result)).not.toMatch(/secret|private|https/);
  });

  it('no pide inspección interna a otros orígenes aunque el consumidor la solicite', async () => {
    const fetch = vi.fn(async () => new Response('#EXTM3U\n'));
    await probeMediaFormat(
      'https://video.example.com/api/frame/direct?t=fixture',
      new AbortController().signal,
      { fetch, location: new URL('https://frangaflix.test/') },
      true,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('omite marcas ajenas y cantidades libres de los encabezados del proveedor', async () => {
    const result = await probeMediaFormat(
      'https://video.example.com/fixture',
      new AbortController().signal,
      {
        fetch: async () =>
          new Response(new Uint8Array([1]), {
            headers: {
              'X-Frangaflix-Media': 'https://private.example.com/token=secret',
              'X-Frangaflix-Bytes-Read': '4096',
            },
          }),
      },
    );
    expect(result).not.toHaveProperty('entrega');
    expect(result).not.toHaveProperty('bytesConfirmadosServidor');
    expect(JSON.stringify(result)).not.toMatch(/private|token|secret|https/);
  });
});
