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
});
