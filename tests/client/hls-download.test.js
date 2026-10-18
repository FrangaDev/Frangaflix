// @ts-check
import { describe, it, expect, vi } from 'vitest';
import {
  createHlsDownloader,
  DOWNLOAD_LIMITS,
  subtitleFile,
} from '../../src/client/features/player/hls-download.js';
import { createDownloads } from '../../src/client/features/player/downloads.js';
import { browserFixture } from '../helpers/browser.js';

const base = 'https://cdn.test/';
const init = new Uint8Array([0, 0, 0, 8, 102, 116, 121, 112]);
const fragment = new Uint8Array([0, 0, 0, 8, 109, 111, 111, 102]);
const ts = new Uint8Array(188);
ts.set([0x47, 1, 2, 3]);
const list = (body) => '#EXTM3U\n' + body + '\n#EXT-X-ENDLIST\n';
const source = { url: base + 'movie.m3u8', quality: '720p' };
function fixture(resources, limits = DOWNLOAD_LIMITS) {
  const calls = [];
  const host = {
    location: { href: 'https://frangaflix.test/watch/1', origin: 'https://frangaflix.test' },
    URL,
    URLSearchParams,
    Blob,
    TextDecoder,
    AbortController,
    AbortSignal,
    async fetch(url, options) {
      calls.push({ url, options });
      if (options.signal.aborted) throw options.signal.reason;
      const resource = resources[new URL(url).pathname];
      if (typeof resource === 'function') return resource(url, options);
      return new Response(resource ?? 'missing', { status: resource === undefined ? 404 : 200 });
    },
  };
  return { downloader: createHlsDownloader(host, limits), host, calls };
}
const writerFixture = () => ({
  parts: [],
  async write(value) {
    this.parts.push([...value]);
  },
  close: vi.fn(async () => {}),
  abort: vi.fn(async () => {}),
});

describe('Descarga HLS sin conversión', () => {
  it('DL-H01 escribe init una vez y conserva el orden fMP4', async () => {
    const f = fixture({
      '/movie.m3u8': list('#EXT-X-MAP:URI="init.mp4"\n#EXTINF:1,\none.m4s\n#EXTINF:1,\ntwo.m4s'),
      '/init.mp4': init,
      '/one.m4s': fragment,
      '/two.m4s': new Uint8Array([...fragment, 2]),
    });
    const plan = await f.downloader.prepare(source);
    const writer = writerFixture(),
      progress = [];
    const result = await f.downloader.transfer(plan, {
      writer,
      onProgress: (value) => progress.push(value),
    });
    expect(plan.extension).toBe('mp4');
    expect(writer.parts).toEqual([[...init], [...fragment], [...fragment, 2]]);
    expect(writer.close).toHaveBeenCalledOnce();
    expect(writer.abort).not.toHaveBeenCalled();
    expect(result.bytes).toBe(25);
    expect(progress.at(-1)).toEqual({ bytes: 25, completed: 2, total: 2 });
  });
  it('DL-H02 produce un archivo TS completo en memoria', async () => {
    const f = fixture({
      '/movie.m3u8': list('#EXTINF:1,\none.ts\n#EXTINF:1,\ntwo.ts'),
      '/one.ts': ts,
      '/two.ts': ts,
    });
    const plan = await f.downloader.prepare(source),
      result = await f.downloader.transfer(plan);
    expect(plan.extension).toBe('ts');
    expect(result.blob.type).toBe('video/mp2t');
    expect([...new Uint8Array(await result.blob.arrayBuffer())]).toEqual([...ts, ...ts]);
  });
  it.each(['https://spatula.hybrows.workers.dev/', 'https://api.framextv.tech/api/proxy'])(
    'DL-H03/PROXY-H03 elige calidad y conserva el transporte %s',
    async (proxy) => {
      const f = fixture({});
      const wrapper = new URL(proxy + '?url=https%3A%2F%2Fcdn.test%2Fmaster.m3u8&ref=referente');
      f.host.fetch = async (url) => {
        f.calls.push({ url });
        const remote = new URL(new URL(url).searchParams.get('url'));
        return new Response(
          remote.pathname === '/master.m3u8'
            ? '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200,RESOLUTION=1920x1080\n1080/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=100,RESOLUTION=1280x720\n720/index.m3u8\n'
            : list('#EXTINF:1,\npart.ts'),
        );
      };
      const plan = await f.downloader.prepare({ ...source, url: wrapper.href });
      expect(new URL(new URL(f.calls[1].url).searchParams.get('url')).pathname).toBe(
        '/720/index.m3u8',
      );
      expect(new URL(plan.segments[0].url).searchParams.get('ref')).toBe('referente');
      const segmentURL = new URL(plan.segments[0].url);
      expect(segmentURL.origin + segmentURL.pathname).toBe(wrapper.origin + wrapper.pathname);
      expect(new URL(new URL(plan.segments[0].url).searchParams.get('url')).pathname).toBe(
        '/720/part.ts',
      );
    },
  );
  it.each([
    ['vivo', '#EXTM3U\n#EXTINF:1,\none.ts', 'vivo'],
    ['cifrado', list('#EXT-X-KEY:METHOD=AES-128,URI="key"\n#EXTINF:1,\none.ts'), 'cifradas'],
    ['cambio', list('#EXT-X-DISCONTINUITY\n#EXTINF:1,\none.ts'), 'formato'],
    [
      'audio',
      '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",URI="audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=10,AUDIO="aud"\nvideo.m3u8\n',
      'audio por separado',
    ],
  ])('DL-N01 rechaza %s antes de transferir', async (_, body, message) => {
    const f = fixture({ '/movie.m3u8': body });
    await expect(f.downloader.prepare(source)).rejects.toThrow(message);
    expect(f.calls).toHaveLength(1);
  });
  it.each([
    ['html', '<html>Error</html>', 'válida'],
    ['enlace', list('#EXTINF:1,\njavascript:alert(1)'), 'enlace'],
    ['bucle', '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=10\nmovie.m3u8', 'repite'],
  ])('DL-N02 rechaza %s', async (_, body, message) => {
    const f = fixture({ '/movie.m3u8': body });
    await expect(f.downloader.prepare(source)).rejects.toThrow(message);
  });
  it('DL-B01 aplica rangos explícitos e implícitos exactos', async () => {
    const f = fixture({
      '/movie.m3u8': list(
        '#EXTINF:1,\n#EXT-X-BYTERANGE:188@0\nfile.ts\n#EXTINF:1,\n#EXT-X-BYTERANGE:188\nfile.ts',
      ),
      '/file.ts': () => new Response(ts, { status: 206 }),
    });
    const plan = await f.downloader.prepare(source);
    await f.downloader.transfer(plan);
    expect(f.calls.slice(1).map((call) => call.options.headers.Range)).toEqual([
      'bytes=0-187',
      'bytes=188-375',
    ]);
  });
  it.each([200, 206])('DL-B01 aborta rango ignorado o incompleto: %s', async (status) => {
    const f = fixture({
      '/movie.m3u8': list('#EXTINF:1,\n#EXT-X-BYTERANGE:188@0\nfile.ts'),
      '/file.ts': () => new Response(ts.slice(0, 187), { status }),
    });
    const writer = writerFixture();
    await expect(
      f.downloader.transfer(await f.downloader.prepare(source), { writer }),
    ).rejects.toThrow(/rangos|incompleta/);
    expect(writer.abort).toHaveBeenCalledOnce();
    expect(writer.close).not.toHaveBeenCalled();
  });
  it.each([375, 376, 377])(
    'DL-B02 respeta límite de memoria %s para 376 bytes',
    async (memoryBytes) => {
      const f = fixture(
        { '/movie.m3u8': list('#EXTINF:1,\na.ts\n#EXTINF:1,\nb.ts'), '/a.ts': ts, '/b.ts': ts },
        { ...DOWNLOAD_LIMITS, memoryBytes },
      );
      const pending = f.downloader.transfer(await f.downloader.prepare(source));
      if (memoryBytes < 376) await expect(pending).rejects.toThrow('256 MB');
      else expect((await pending).bytes).toBe(376);
    },
  );
  it('DL-S01 cancelar durante escritura aborta y no cierra el destino', async () => {
    const f = fixture({
        '/movie.m3u8': list('#EXTINF:1,\na.ts\n#EXTINF:1,\nb.ts'),
        '/a.ts': ts,
        '/b.ts': ts,
      }),
      controller = new AbortController(),
      writer = writerFixture();
    writer.write = async () => controller.abort();
    await expect(
      f.downloader.transfer(await f.downloader.prepare(source), {
        writer,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(writer.abort).toHaveBeenCalledOnce();
    expect(writer.close).not.toHaveBeenCalled();
    expect(f.calls).toHaveLength(2);
  });
  it.each(['missing', '<html>Error</html>'])(
    'DL-S02 descarta error de proveedor %s',
    async (content) => {
      const f = fixture({
          '/movie.m3u8': list('#EXTINF:1,\nerror.ts'),
          ...(content === 'missing' ? {} : { '/error.ts': content }),
        }),
        writer = writerFixture();
      await expect(
        f.downloader.transfer(await f.downloader.prepare(source), { writer }),
      ).rejects.toThrow();
      expect(writer.abort).toHaveBeenCalledOnce();
      expect(writer.close).not.toHaveBeenCalled();
    },
  );
  it('DL-H04 exporta tiempos activos en VTT sin perder el texto', () => {
    expect(subtitleFile([{ start: 3.5, end: 6, text: 'Hola\nMundo' }])).toBe(
      'WEBVTT\n\n00:00:03.500 --> 00:00:06.000\nHola\nMundo\n',
    );
    expect(() => subtitleFile([{ start: NaN, end: 6, text: 'Mal' }])).toThrow('subtítulos');
  });
  it('DL-UI01 render repetido mantiene cancelar y el trabajo activo', async () => {
    const { window, document } = browserFixture();
    let finish;
    const host = {
      window,
      document,
      location: window.location,
      URL,
      URLSearchParams,
      TextDecoder,
      Blob,
      AbortController,
      AbortSignal,
      fetch: () => new Promise((resolve) => (finish = resolve)),
    };
    const downloads = createDownloads(host),
      container = document.createElement('div');
    document.body.append(container);
    const state = {
      media: { id: '1', title: 'Prueba' },
      episode: { season: 1, episode: 1 },
      sources: [{ type: 'hls', url: source.url }],
    };
    downloads.render(container, state);
    container.querySelector('[data-hls-download]').click();
    const cancel = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Cancelar descarga',
    );
    downloads.render(container, state);
    expect(
      [...container.querySelectorAll('button')].find(
        (button) => button.textContent === 'Cancelar descarga',
      ),
    ).toBe(cancel);
    expect(container.querySelector('[data-hls-download]').disabled).toBe(true);
    cancel.click();
    finish(new Response(list('#EXTINF:1,\na.ts')));
    await vi.waitFor(() => expect(container.textContent).toContain('Descarga cancelada'));
    expect(container.querySelector('[data-hls-download]').disabled).toBe(false);
  });
  it.each([1, 2, 3])('DL-B03 limita el número de segmentos a %s', async (segments) => {
    const f = fixture(
      { '/movie.m3u8': list('#EXTINF:1,\na.ts\n#EXTINF:1,\nb.ts') },
      { ...DOWNLOAD_LIMITS, segments },
    );
    if (segments < 2) await expect(f.downloader.prepare(source)).rejects.toThrow('demasiados');
    else expect((await f.downloader.prepare(source)).segments).toHaveLength(2);
  });
  it.each([-1, 0, 1])('DL-B04 limita bytes de lista y segmento: margen %s', async (delta) => {
    const text = list('#EXTINF:1,\na.ts');
    const f = fixture(
      { '/movie.m3u8': text, '/a.ts': ts },
      { ...DOWNLOAD_LIMITS, manifestBytes: text.length + delta, segmentBytes: ts.length + delta },
    );
    if (delta < 0) await expect(f.downloader.prepare(source)).rejects.toThrow('tamaño');
    else expect((await f.downloader.transfer(await f.downloader.prepare(source))).bytes).toBe(188);
  });
  it.each([-1, 0, 1])('DL-B05 corta cadenas de variantes: margen %s', async (delta) => {
    const f = fixture(
      {
        '/movie.m3u8': '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nsecond.m3u8',
        '/second.m3u8': list('#EXTINF:1,\na.ts'),
      },
      { ...DOWNLOAD_LIMITS, depth: 2 + delta },
    );
    if (delta < 0) await expect(f.downloader.prepare(source)).rejects.toThrow('demasiadas listas');
    else expect((await f.downloader.prepare(source)).segments).toHaveLength(1);
  });
  it('DL-B06 rechaza Content-Range distinto aunque el tamaño coincida', async () => {
    const f = fixture({
      '/movie.m3u8': list('#EXTINF:1,\n#EXT-X-BYTERANGE:188@0\na.ts'),
      '/a.ts': () =>
        new Response(ts, { status: 206, headers: { 'Content-Range': 'bytes 188-375/1000' } }),
    });
    await expect(f.downloader.transfer(await f.downloader.prepare(source))).rejects.toThrow(
      'rango distinto',
    );
  });
  it('DL-H05 conserva el proxy protegido y sus parámetros al resolver segmentos', async () => {
    const f = fixture({});
    f.host.fetch = async () => new Response(list('#EXTINF:1,\nsegment.ts'));
    const path = '/api/proxy?url=https%3A%2F%2Fcdn.test%2Ffilm%2Findex.m3u8&ref=original';
    const plan = await f.downloader.prepare({
      ...source,
      url: 'https://frangaflix.test/api/frame/media?' + new URLSearchParams({ path }),
    });
    const url = new URL(plan.segments[0].url),
      proxy = new URL(url.searchParams.get('path'), 'https://api.framextv.tech');
    expect(url.origin).toBe('https://frangaflix.test');
    expect(url.pathname).toBe('/api/frame/media');
    expect(proxy.searchParams.get('ref')).toBe('original');
    expect(proxy.searchParams.get('url')).toBe('https://cdn.test/film/segment.ts');
  });
  it('DL-UI02 guardar usa el destino elegido y mantiene controles entre renders', async () => {
    const { window, document } = browserFixture(),
      writer = writerFixture();
    const picker = vi.fn(async () => ({ createWritable: async () => writer }));
    window.showSaveFilePicker = picker;
    const host = {
      window,
      document,
      location: window.location,
      URL,
      URLSearchParams,
      TextDecoder,
      Blob,
      AbortController,
      AbortSignal,
      fetch: async (url) =>
        new Response(new URL(url).pathname.endsWith('.m3u8') ? list('#EXTINF:1,\na.ts') : ts),
    };
    const downloads = createDownloads(host),
      container = document.createElement('div');
    document.body.append(container);
    const state = {
      media: { id: '1', title: 'Prueba' },
      episode: { season: 1, episode: 2 },
      sources: [{ type: 'hls', url: source.url, quality: '720p' }],
    };
    downloads.render(container, state);
    container.querySelector('[data-hls-download]').click();
    await vi.waitFor(() => expect(container.textContent).toContain('fragmentos listos'));
    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Guardar archivo TS',
    );
    save.click();
    downloads.render(container, state);
    await vi.waitFor(() => expect(container.textContent).toContain('Archivo guardado'));
    expect(picker.mock.calls[0][0].suggestedName).toBe('Prueba - 720p.ts');
    expect(writer.parts).toEqual([[...ts]]);
    expect(writer.close).toHaveBeenCalledOnce();
    expect(container.contains(save)).toBe(true);
  });
  it.each([-1, 0, 1])('DL-B07 limita cada segmento: margen %s', async (delta) => {
    const f = fixture(
      { '/movie.m3u8': list('#EXTINF:1,\na.ts'), '/a.ts': ts },
      { ...DOWNLOAD_LIMITS, segmentBytes: ts.length + delta },
    );
    const pending = f.downloader.transfer(await f.downloader.prepare(source));
    if (delta < 0) await expect(pending).rejects.toThrow('tamaño');
    else expect((await pending).bytes).toBe(188);
  });
});
