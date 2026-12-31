import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { createSources } from '../../src/client/features/player/sources.js';
import { createExtractors } from '../../src/client/features/player/extractors.js';
import { movyHlsConfig } from '../../src/shared/movy-hls.js';
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';

describe('Movy en el reproductor', () => {
  it('conserva el perfil normal en 1080p y limita sólo el búfer de Movy 2160p', () => {
    const base = {
      maxBufferLength: 120,
      maxBufferSize: 128000000,
      playlistLoadPolicy: { default: { maxTimeToFirstByteMs: 12000, maxLoadTimeMs: 30000 } },
    };
    const normal = movyHlsConfig({ provider: 'miner', quality: '2160p' }, base);
    const hd = movyHlsConfig({ provider: 'movy', quality: '1080p' }, base);
    const uhd = movyHlsConfig({ provider: 'movy', quality: '2160p' }, base);
    expect(normal).toBe(base);
    expect(hd.maxBufferLength).toBe(120);
    expect(hd.playlistLoadPolicy.default).toMatchObject({
      maxTimeToFirstByteMs: 30000,
      maxLoadTimeMs: 60000,
    });
    expect(uhd).toMatchObject({
      maxBufferLength: 36,
      maxBufferSize: 64000000,
      startFragPrefetch: false,
    });
    expect(base.playlistLoadPolicy.default.maxTimeToFirstByteMs).toBe(12000);
  });

  it('el respaldo consulta las 18 ciudades desde el navegador sin cargar HTML ni enviar encabezados prohibidos', async () => {
    const vectors = JSON.parse(
      readFileSync(new FileURL('../fixtures/movy-vectors.json', import.meta.url)),
    );
    const calls = [];
    const fetch = vi.fn(async (value, options) => {
      const url = new URL(value);
      calls.push(url);
      expect(url.hostname).toBe('api.wecollege.net');
      expect(options.headers).toEqual({ Accept: '*/*' });
      return url.pathname === '/seed'
        ? Response.json({ seed: 'fixture-seed' })
        : new Response(vectors.movie);
    });
    const extractor = createExtractors({ fetch });
    const result = await extractor.resolve(
      'movy',
      { id: '603', type: 'movie' },
      { season: 1, episode: 1 },
      new AbortController().signal,
    );
    expect(result.sources).toHaveLength(2);
    expect(calls.filter((u) => u.pathname.endsWith('/sources'))).toHaveLength(18);
    expect(result.sources.map((s) => s.quality)).toContain('2160p');
  });

  it('si Pages rechaza Movy usa el respaldo y firma HLS conocido sin contactar FrameXTV', async () => {
    const url = 'https://moon.zenoak.top/fixture/master.m3u8';
    const fetch = vi.fn(async (value) => {
      if (String(value).includes('/attach'))
        return Response.json({
          sources: [{ url, directUrl: url, signedUrl: '/api/frame/direct?t=test' }],
        });
      return Response.json({ code: 'MOVY_SEED_FAILED', upstreamStatus: 403 }, { status: 502 });
    });
    const resolve = vi.fn(async () => ({
      success: true,
      sources: [{ provider: 'movy', url, type: 'hls', quality: '2160p' }],
    }));
    const sources = createSources(
      { extractors: { resolve }, browserEnrichment: true },
      { location: new URL('https://frangaflix.test/'), fetch },
    );
    const result = await sources.resolve(
      { id: '603', type: 'movie' },
      { season: 1, episode: 1 },
      'movy',
      new AbortController().signal,
      () => {},
    );
    expect(result.sources[0].transports.map((s) => s.kind)).toEqual(['signed']);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[1][1].body).provider).toBe('movy');
    expect(fetch.mock.calls.every(([u]) => String(u).startsWith('/api/frame/'))).toBe(true);
  });

  it('el modo exclusivo Pages conserva su diagnóstico sin iniciar respaldo', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ code: 'MOVY_SEED_FAILED', upstreamStatus: 429 }, { status: 502 }),
    );
    const resolve = vi.fn();
    const sources = createSources(
      { extractors: { resolve } },
      { location: new URL('https://frangaflix.test/'), fetch },
    );
    sources.setBrowserQueryMode('pages');
    await expect(
      sources.resolve(
        { id: '603', type: 'movie' },
        { season: 1, episode: 1 },
        'movy',
        new AbortController().signal,
        () => {},
      ),
    ).rejects.toMatchObject({ code: 'MOVY_SEED_FAILED', upstreamStatus: 429 });
    expect(resolve).not.toHaveBeenCalled();
  });
  it('conserva un diagnóstico HTTP controlado y evita repetir un rechazo del proveedor', async () => {
    const fetch = vi.fn(async () =>
      Response.json(
        {
          code: 'MOVY_SEED_FAILED',
          upstreamStatus: 403,
          error: 'https://secret.example/?token=private',
        },
        { status: 502 },
      ),
    );
    const sources = createSources({}, { location: new URL('https://frangaflix.test/'), fetch });
    await expect(
      sources.resolve(
        { id: '969681', type: 'movie' },
        { season: 1, episode: 1 },
        'movy',
        new AbortController().signal,
        () => {},
      ),
    ).rejects.toMatchObject({
      status: 502,
      code: 'MOVY_SEED_FAILED',
      upstreamStatus: 403,
      message: 'Movy no pudo iniciar la consulta de fuentes.',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('conserva el error de Pages y el del respaldo sin copiar mensajes externos', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ code: 'MOVY_SEED_FAILED', upstreamStatus: 429 }, { status: 502 }),
    );
    const resolve = vi.fn(async () => {
      const error = new Error('https://secret.example/?token=private');
      error.code = 'MOVY_SOURCES_FAILED';
      error.upstreamStatus = 403;
      throw error;
    });
    const sources = createSources(
      { extractors: { resolve }, browserEnrichment: true },
      { location: new URL('https://frangaflix.test/'), fetch },
    );
    await expect(
      sources.resolve(
        { id: '603', type: 'movie' },
        { season: 1, episode: 1 },
        'movy',
        new AbortController().signal,
        () => {},
      ),
    ).rejects.toMatchObject({
      status: 502,
      code: 'MOVY_SEED_FAILED',
      upstreamStatus: 429,
      message: 'Movy no pudo iniciar la consulta de fuentes.',
      attempts: [
        { via: 'pages', http: 502, codigo: 'MOVY_SEED_FAILED', httpProveedor: 429 },
        { via: 'navegador', http: 0, codigo: 'MOVY_SOURCES_FAILED', httpProveedor: 403 },
      ],
    });
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('un respaldo sin respuesta HTTP no oculta el límite del navegador remoto', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ code: 'MOVY_BROWSER_LIMITED', upstreamStatus: 429 }, { status: 502 }),
    );
    const resolve = vi.fn(async () => {
      throw Object.assign(new Error('mensaje externo'), { code: 'MOVY_SEED_FAILED' });
    });
    const sources = createSources(
      { extractors: { resolve }, browserEnrichment: true },
      { location: new URL('https://frangaflix.test/'), fetch },
    );
    await expect(
      sources.resolve(
        { id: '603', type: 'movie' },
        { season: 1, episode: 1 },
        'movy',
        new AbortController().signal,
        () => {},
      ),
    ).rejects.toMatchObject({ status: 502, code: 'MOVY_BROWSER_LIMITED', upstreamStatus: 429 });
  });

  it('expone Movy por defecto y reproduce con pase firmado sin consultas externas ni embed', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        success: true,
        provider: 'movy',
        transport: { frameProxy: false },
        sources: [
          {
            provider: 'movy',
            url: 'https://media.example.com/low.mp4',
            signedUrl: '/api/frame/direct?t=low',
            quality: '720p',
            language: 'en',
            type: 'mp4',
          },
          {
            provider: 'movy',
            url: 'https://media.example.com/high.m3u8',
            signedUrl: '/api/frame/direct?t=high',
            quality: '2160p',
            language: 'en',
            type: 'hls',
          },
          {
            provider: 'movy',
            url: 'https://media.example.com/es.m3u8',
            signedUrl: '/api/frame/direct?t=es',
            quality: '1080p',
            language: 'es',
            type: 'hls',
          },
        ],
      }),
    );
    const extractor = vi.fn(() => {
      throw Error('Sin extracción externa desde el navegador');
    });
    const sources = createSources(
      { extractors: { resolve: extractor }, browserEnrichment: true },
      { location: new URL('https://frangaflix.test/'), fetch },
    );
    expect(sources.providerList().slice(0, 2)).toEqual(['royal_champion', 'movy']);
    expect(sources.providerName('movy')).toBe('Movy');
    sources.setProviders(
      ['barbarian', 'movy', 'royal_champion'].map((id) => ({
        id,
        category: 'movie_tv',
        status: 'available',
      })),
    );
    expect(sources.providerInfo().map((item) => item.id)).toEqual([
      'royal_champion',
      'movy',
      'barbarian',
    ]);
    const result = await sources.resolve(
      { id: '603', type: 'movie' },
      { season: 1, episode: 1 },
      'movy',
      new AbortController().signal,
      () => {},
    );
    await result.additional;
    expect(result.sources.map((s) => s.quality)).toEqual(['2160p', '720p', '1080p']);
    expect(result.sources[0].transports.map((t) => t.kind)).toEqual(['signed', 'direct']);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain('/api/frame/api/stream?');
    expect(fetch.mock.calls[0][0]).toContain('provider=movy');
    expect(extractor).not.toHaveBeenCalled();
  });
  it('comparte la consulta de Pages sin cancelar al consumidor que sigue esperando', async () => {
    let complete;
    const fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const sources = createSources({}, { location: new URL('https://frangaflix.test/'), fetch });
    const first = new AbortController();
    const second = new AbortController();
    const query = (signal) =>
      sources.resolve(
        { id: '603', type: 'movie' },
        { season: 1, episode: 1 },
        'movy',
        signal,
        () => {},
      );
    const a = query(first.signal);
    const b = query(second.signal);
    const cancelled = expect(a).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    first.abort();
    await cancelled;
    complete(
      Response.json({
        success: true,
        provider: 'movy',
        sources: [{ provider: 'movy', url: 'https://media.example.com/fixture.m3u8', type: 'hls' }],
      }),
    );
    await expect(b).resolves.toMatchObject({ provider: 'movy' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
it('Pages identifica la consulta directa y el rechazo de Browser Run sin copiar campos externos', async () => {
  const fetch = vi.fn(async () =>
    Response.json(
      {
        environment: 'preview',
        code: 'MOVY_BROWSER_AUTH',
        cloudflareCode: 10000,
        credentialState: 'usuario_activo',
        upstreamStatus: 401,
        direct: { codigo: 'MOVY_SEED_FAILED', httpProveedor: 403, secret: 'private' },
      },
      { status: 502 },
    ),
  );
  const sources = createSources({}, { location: new URL('https://frangaflix.test/'), fetch });
  sources.setBrowserQueryMode('pages');
  const error = await sources
    .resolve(
      { id: '969681', type: 'movie' },
      { season: 1, episode: 1 },
      'movy',
      new AbortController().signal,
      () => {},
    )
    .catch((e) => e);
  expect(error.movyEnvironment).toBe('preview');
  expect(error.attempts).toEqual([
    { via: 'directa', http: 0, codigo: 'MOVY_SEED_FAILED', httpProveedor: 403 },
    {
      via: 'browser_run',
      codigoCloudflare: 10000,
      estadoCredencial: 'usuario_activo',
      http: 0,
      codigo: 'MOVY_BROWSER_AUTH',
      httpProveedor: 401,
    },
  ]);
});

it('da una sola ventana al manifiesto firmado de Movy sin cambiar el transporte directo', () => {
  const source = { provider: 'movy' };
  const base = { manifestLoadPolicy: { default: { maxTimeToFirstByteMs: 6000 } } };
  expect(movyHlsConfig(source, base, true).manifestLoadPolicy.default).toEqual({
    maxTimeToFirstByteMs: 30000,
    maxLoadTimeMs: 35000,
    timeoutRetry: null,
    errorRetry: null,
  });
  expect(movyHlsConfig(source, base).manifestLoadPolicy.default.maxTimeToFirstByteMs).toBe(6000);
});

import { movyPage } from '../../src/shared/movy-site.js';
it('abre únicamente la ficha pública del título en Movy', () => {
  expect(movyPage({ type: 'movie', id: 969681 })).toBe('https://www.movy.sc/es/movie/969681');
  expect(movyPage({ type: 'tv', id: '224377' })).toBe('https://www.movy.sc/es/tv/224377');
  expect(movyPage({ type: 'tv', id: '1?token=123' })).toBe('');
  expect(movyPage(null)).toBe('');
});
