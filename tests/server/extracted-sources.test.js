import '../fixtures/frame-enabled.js';
// @ts-check
import { afterEach, describe, it, expect, vi } from 'vitest';
import { recoverExtractedSources, extractionText } from '../../src/server/lib/extracted-sources.js';
import { frameRoute } from '../../src/server/routes/frame.js';
import { verifyPass } from '../../src/server/lib/media-pass.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
});
const params = (query = {}) =>
  new URLSearchParams({ id: '1083381', type: 'movie', provider: 'barbarian', ...query });
function providers(api = 'empty') {
  const calls = [];
  globalThis.fetch = async (address, options = {}) => {
    const u = new URL(address);
    calls.push({ host: u.hostname, path: u.pathname, options });
    if (u.origin === 'https://api.framextv.tech') {
      if (api === 'pending')
        return new Promise((_, reject) =>
          options.signal.addEventListener('abort', () => reject(options.signal.reason), {
            once: true,
          }),
        );
      if (api === 'network') throw Error('Red interrumpida');
      if (api === 'http') return new Response('', { status: 502 });
      if (api === 'no-sources') return Response.json({ success: true, sources: [] });
      if (api === 'fast')
        return Response.json({
          success: true,
          sources: [{ url: 'https://cdn.test/ready.m3u8', type: 'hls' }],
        });
      return Response.json({ success: false, sources: [] });
    }
    expect(options.redirect).toBe('manual');
    expect(['api.wecollege.net', 'enc-dec.app']).toContain(u.hostname);
    if (u.pathname === '/seed') return Response.json({ seed: 'test-key' });
    if (u.hostname === 'api.wecollege.net') return new Response(u.pathname);
    return Response.json({
      status: 200,
      result: {
        playlist: 'https://cdn.test/' + JSON.parse(options.body).text.split('/')[1] + '.m3u8',
        subtitles: [{ url: 'https://cdn.test/es.vtt', language: 'es' }],
      },
    });
  };
  return calls;
}
describe('extracción desde Pages', () => {
  it('SRV-H01 devuelve fuentes firmadas aunque la API no entregue fuentes', async () => {
    const calls = providers();
    const cookie = SESSION_COOKIE + '=' + 'a'.repeat(64);
    const request = new Request('https://frangaflix.test/api/frame/stream?' + params(), {
      headers: { Cookie: cookie },
    });
    const response = await frameRoute(request);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.sources).toHaveLength(2);
    expect(data.subtitles).toHaveLength(1);
    for (const source of data.sources) {
      const signed = new URL(source.signedUrl, 'https://frangaflix.test');
      expect(signed.pathname).toBe('/api/frame/direct');
      const pass = await verifyPass(
        request,
        signed.searchParams.get('t'),
        new URL(source.directUrl),
      );
      expect(pass.referer).toBe('https://player.videasy.to/');
    }
    expect(calls.some((call) => call.host === 'api.wecollege.net')).toBe(true);
  });
  it.each(['network', 'http', 'no-sources'])(
    'recupera Barbarian cuando FrameXTV responde %s',
    async (failure) => {
      providers(failure);
      const response = await frameRoute(
        new Request('https://frangaflix.test/api/frame/stream?' + params()),
      );
      expect(response.status).toBe(200);
      expect((await response.json()).sources[0].url).toContain('/api/frame/media?');
    },
  );
  it('SRV-H02 no espera a una API pendiente y cancela esa consulta', async () => {
    vi.useFakeTimers();
    const calls = providers('pending');
    const controller = new AbortController();
    const pending = frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + params(), {
        signal: controller.signal,
      }),
    );
    let settled = false;
    pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(800);
    try {
      expect(settled).toBe(true);
    } finally {
      if (!settled) controller.abort();
    }
    const result = await pending;
    expect(result.status).toBe(200);
    expect((await result.json()).sources.length).toBe(2);
    expect(calls.find((call) => call.host === 'api.framextv.tech').options.signal.aborted).toBe(
      true,
    );
  });
  it('SRV-H05 una API rápida evita iniciar extracción adicional', async () => {
    vi.useFakeTimers();
    const calls = providers('fast');
    const result = await frameRoute(
      new Request('https://frangaflix.test/api/frame/stream?' + params()),
    );
    await vi.advanceTimersByTimeAsync(800);
    expect(result.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].host).toBe('api.framextv.tech');
  });
  it('SRV-N01 rechaza parámetros inválidos sin contactar servicios externos', async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw Error('no debe consultarse');
    };
    for (const query of [
      { id: 'x' },
      { provider: 'unknown' },
      { type: 'file' },
      { type: 'tv', season: '0' },
      { type: 'tv', episode: '-1' },
    ])
      expect(await recoverExtractedSources(params(query), new AbortController().signal)).toBe(null);
    expect(calls).toBe(0);
  });
  it('SRV-N02 rechaza respuestas excesivas antes y durante la lectura', async () => {
    await expect(
      extractionText(new Response('text', { headers: { 'Content-Length': '2000001' } })),
    ).rejects.toThrow(/grande/);
    await expect(extractionText(new Response('123456'), 5)).rejects.toThrow(/grande/);
  });
  it('SRV-N03 una redirección no se sigue ni entrega fuentes', async () => {
    let calls = 0;
    globalThis.fetch = async (_address, options) => {
      calls++;
      expect(options.redirect).toBe('manual');
      return new Response(null, { status: 302, headers: { Location: 'https://untrusted.test/' } });
    };
    await expect(recoverExtractedSources(params(), new AbortController().signal)).rejects.toThrow();
    expect(calls).toBe(1);
  });
  it('SRV-S01 cancelar la petición aborta la extracción', async () => {
    let entered;
    const started = new Promise((resolve) => {
      entered = resolve;
    });
    globalThis.fetch = async (_address, { signal }) =>
      new Promise((_, reject) => {
        entered();
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    const controller = new AbortController();
    const result = recoverExtractedSources(params(), controller.signal);
    await started;
    controller.abort(new DOMException('Cancelado', 'AbortError'));
    await expect(result).rejects.toHaveProperty('name', 'AbortError');
  });
});
