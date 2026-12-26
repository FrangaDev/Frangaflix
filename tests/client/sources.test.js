import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createSources } from '../../src/client/features/player/sources.js';

describe('sources', () => {
  it.each([
    [401, {}, 'ADDON_SESSION_REQUIRED', 0],
    [403, { code: 'ADDON_NOT_CONNECTED' }, 'ADDON_NOT_CONNECTED', 0],
    [422, { code: 'ADDON_LINK_REJECTED', upstreamStatus: 403 }, 'ADDON_LINK_REJECTED', 403],
    [502, { code: 'ADDON_RATE_LIMITED', upstreamStatus: 429 }, 'ADDON_RATE_LIMITED', 429],
    [502, { code: 'ADDON_UPSTREAM_HTTP', upstreamStatus: 503 }, 'ADDON_UPSTREAM_HTTP', 503],
    [503, {}, 'ADDON_LOOKUP_HTTP', 0],
  ])(
    'conserva el diagnóstico de la consulta de LAT-ADD HTTP %s %j',
    async (http, detail, code, upstreamStatus) => {
      const sources = createSources(
        {},
        {
          location: new URL('https://frangaflix.test/'),
          fetch: async () =>
            Response.json({ error: 'Respuesta privada', ...detail }, { status: http }),
        },
      );
      await assert.rejects(
        sources.resolve(
          { id: '1405', imdb: 'tt0773262', type: 'tv' },
          { season: 2, episode: 12 },
          'lat_add',
          new AbortController().signal,
          () => {},
        ),
        (error) => {
          assert.equal(error.code, code);
          assert.equal(error.status, http);
          assert.equal(error.upstreamStatus, upstreamStatus);
          assert.doesNotMatch(error.message, /Respuesta privada/);
          return true;
        },
      );
    },
  );

  it('usa la conexión firmada para los MKV de LAT-ADD', async () => {
    const location = new URL('https://frangaflix.test/');
    const sources = createSources(
      {},
      {
        location,
        fetch: async () =>
          Response.json({
            success: true,
            sources: [
              {
                provider: 'lat_add',
                url: 'https://media.test/episode.mkv',
                type: 'mkv',
                signedUrl: '/api/frame/direct?n=episode',
                skipProxy: true,
              },
              {
                provider: 'lat_add',
                url: 'https://media.test/episode.mp4',
                type: 'mp4',
                signedUrl: '/api/frame/direct?n=mp4',
              },
            ],
          }),
      },
    );
    const result = await sources.resolve(
      { id: '1405', imdb: 'tt0773262', type: 'tv' },
      { season: 2, episode: 12 },
      'lat_add',
      new AbortController().signal,
      () => {},
    );
    assert.deepEqual(result.sources.find(({ type }) => type === 'mkv').transports, [
      { kind: 'signed', url: 'https://frangaflix.test/api/frame/direct?n=episode' },
    ]);
    assert.deepEqual(
      result.sources.find(({ type }) => type === 'mp4').transports.map(({ kind }) => kind),
      ['signed', 'direct'],
    );
  });

  it('FGX-076 prioriza el relay de Royal Champion y conserva las conexiones alternativas', async () => {
    const location = new URL('https://frangaflix.test/');
    let frameProxy = true;
    const sources = createSources(
      {},
      {
        location,
        fetch: async () =>
          Response.json({
            success: true,
            transport: { frameProxy },
            sources: [
              {
                url: 'https://media.test/master.m3u8',
                signedUrl: '/api/frame/direct?fixture=1',
                frameUrl: '/api/frame/media?path=fixture',
                skipProxy: true,
              },
            ],
          }),
      },
    );
    const query = () =>
      sources.resolve(
        { id: '1', type: 'movie' },
        { season: 1, episode: 1 },
        'royal_champion',
        new AbortController().signal,
        () => {},
      );
    assert.deepEqual(
      (await query()).sources[0].transports.map((t) => t.kind),
      ['frame', 'direct', 'signed'],
    );
    frameProxy = false;
    assert.deepEqual(
      (await query()).sources[0].transports.map((t) => t.kind),
      ['direct', 'signed'],
    );
  });

  it('FGX-088 ordena el selector y el menú, y oculta las bajas con nombres históricos', () => {
    const sources = createSources({});
    const inventory = [
      ['movy', 'Movy'],
      ['aiostreams', 'AIOStreams'],
      ['latinobrid', 'LatinoBrid'],
      ['nuve', 'Nuve+'],
      ['lat_add', 'LAT-ADD'],
      ['legacy_hunter', 'Headhunter XXXI'],
      ['super_pekka', 'Super PEKKA XVII'],
      ['ice_wizard', 'Ice Wizard I'],
      ['miner_xix', 'Renombrado'],
      ['legacy_pekka', 'P.E.K.K.A IV'],
      ['dragon_rider', 'Dragon Rider I'],
      ['super_barbarian', 'Super Barbarian XVI'],
      ['addon_latam', 'Addon Latam'],
      ['giant', 'Giant XI'],
      ['royal_champion', 'Royal Champion I'],
    ].map(([id, name]) => ({ id, name, category: 'movie_tv', status: 'available' }));
    const expected = [
      'latinobrid',
      'aiostreams',
      'royal_champion',
      'addon_latam',
      'movy',
      'giant',
      'super_barbarian',
      'dragon_rider',
      'super_pekka',
      'ice_wizard',
    ];
    assert.deepEqual(sources.setProviders(inventory), expected);
    assert.deepEqual(
      sources.providerInfo().map(({ id }) => id),
      expected,
    );
    assert.deepEqual(
      sources.setProviders(inventory.filter(({ id }) => id !== 'nuve' && id !== 'addon_latam')),
      expected.filter((id) => id !== 'nuve' && id !== 'addon_latam'),
    );
  });

  it('FGX-076 mantiene seleccionables los proveedores con fallas reportadas', () => {
    const sources = createSources({});
    const ids = sources.setProviders([
      { id: 'barbarian', category: 'movie_tv', status: 'unknown' },
      { id: 'electro_dragon', category: 'movie_tv', status: 'down' },
      { id: 'druid', category: 'movie_tv', status: 'unavailable' },
    ]);
    assert.deepEqual(ids, ['barbarian', 'electro_dragon']);
    assert.equal(sources.providerInfo().find((p) => p.id === 'electro_dragon').status, 'down');
  });

  it('conserva los casos de regresión existentes', async () => {
    const calls = [],
      querySamples = [];
    const context = {
      window: {},
      location: { href: 'https://frangaflix.test/' },
      URL,
      URLSearchParams,
      AbortSignal,
      fetch: async (address) => {
        calls.push(String(address));
        return new Response(
          JSON.stringify({
            success: true,
            sources: [
              {
                url: 'https://media.test/russian.m3u8',
                type: 'hls',
                language: 'ru',
                quality: '2160p',
              },
              {
                url: 'https://media.test/english.m3u8',
                type: 'hls',
                language: 'en',
                quality: '1080p',
              },
            ],
            subtitles: [],
          }),
        );
      },
      FxSourceHealth: {
        order: (list) => list,
        record() {},
        recordQuery(provider, sample) {
          querySamples.push({ provider, ...sample });
        },
      },
    };
    context.window = context;
    context.NativeSources = createSources(
      {
        get sourceHealth() {
          return context.FxSourceHealth;
        },
        get extractors() {
          return context.FxProviderExtractors;
        },
        get servers() {
          return context.FxServerMenu;
        },
      },
      context,
    );
    const result = await context.NativeSources.resolve(
      { id: '969681', type: 'movie', title: 'Test' },
      { season: 1, episode: 1 },
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    assert.match(calls[0], /^\/api\/frame\/api\/stream\?/);
    assert.match(calls[0], /provider=barbarian/);
    assert.equal(result.provider, 'barbarian');
    assert.equal(result.sources[0].language, 'en');
    assert.equal(result.sources[0].quality, '1080p');
    assert.deepEqual(context.NativeSources.providerList().slice(0, 2), ['royal_champion', 'movy']);
    assert.deepEqual(querySamples[0], {
      provider: 'barbarian',
      elapsedMs: result.diagnostics.at(-1).elapsedMs,
      sourceCount: 2,
    });
    assert.ok(context.NativeSources.providerList().length === 8);
    calls.length = 0;
    context.fetch = async (address) => {
      calls.push(String(address));
      return new Response(JSON.stringify({ success: false, error: 'Sin fuentes' }));
    };
    await assert.rejects(
      context.NativeSources.resolve(
        { id: '969681', type: 'movie', title: 'Test' },
        { season: 1, episode: 1 },
        '',
        new AbortController().signal,
        () => {},
      ),
    );
    assert.ok(
      !calls.some((address) => /[?&]provider=bowler(?:&|$)/.test(address)),
      'Bowler must never run in Automatic',
    );
    calls.length = 0;
    await assert.rejects(
      context.NativeSources.resolve(
        { id: '969681', type: 'movie', title: 'Test' },
        { season: 1, episode: 1 },
        'bowler',
        new AbortController().signal,
        () => {},
      ),
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0], /[?&]provider=bowler(?:&|$)/);
    const ids = context.NativeSources.setProviders([
      { id: 'giant', name: 'Giant XI', category: 'movie_tv', status: 'available' },
      { id: 'new_source', name: 'New', category: 'movie_tv', status: 'available' },
      { id: 'offline', name: 'Offline', category: 'movie_tv', status: 'unavailable' },
    ]);
    assert.deepEqual(Array.from(ids), ['giant', 'new_source']);
    console.log(
      'Passed: same-origin FrameX route, base provider priority, English/quality ranking, Bowler manual-only and dynamic providers.',
    );

    // A nominal extractor success must not hide usable API fallback sources.
    context.FxProviderExtractors = {
      resolve: async () => ({ success: true, sources: [null, {}, { url: 'javascript:bad' }] }),
    };
    let attempts = 0;
    context.fetch = async () => {
      attempts++;
      if (attempts === 1) return new Response('Unavailable', { status: 503 });
      return Response.json({
        success: true,
        sources: [
          null,
          {},
          { url: 'https://media.test/fallback.mp4' },
          { url: 'https://media.test/fallback.mp4' },
        ],
      });
    };
    const fallback = await context.NativeSources.resolve(
      { id: '1', type: 'movie' },
      { season: 1, episode: 1 },
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    assert.equal(attempts, 2, 'transient API failure is retried once');
    assert.equal(
      fallback.sources.length,
      1,
      'malformed and duplicate entries do not break fallback',
    );
    assert.equal(fallback.sources[0].url, 'https://media.test/fallback.mp4');

    context.FxProviderExtractors.resolve = async () => null;
    context.NativeSources.setProviders([
      { id: 'barbarian', category: 'movie_tv', status: 'available' },
      { id: 'giant', category: 'movie_tv', status: 'available' },
      { id: 'super_pekka', category: 'movie_tv', status: 'available' },
    ]);
    context.fetch = async (address) =>
      Response.json({
        success: true,
        sources: String(address).includes('provider=giant')
          ? [{ url: 'https://media.test/working.m3u8' }]
          : [],
      });
    const recovered = await context.NativeSources.resolve(
      { id: '1', type: 'movie' },
      { season: 1, episode: 1 },
      '',
      new AbortController().signal,
      () => {},
    );
    // Las consultas son paralelas: el reproductor usa estos intentos como conjunto.
    assert.deepEqual(
      new Set(recovered.attemptedProviders),
      new Set(['barbarian', 'super_pekka', 'giant']),
      'failed attempts travel with the result for playback recovery',
    );
    const excluded = new Set(recovered.attemptedProviders);
    let repeated = 0;
    context.fetch = async () => {
      repeated++;
      throw Error('must not repeat');
    };
    await assert.rejects(
      context.NativeSources.resolve(
        { id: '1', type: 'movie' },
        { season: 1, episode: 1 },
        '',
        new AbortController().signal,
        () => {},
        excluded,
      ),
    );
    assert.equal(repeated, 0, 'exhausted providers are not queried again');
    const controller = new AbortController();
    let extractorAfterCancel = 0;
    context.FxProviderExtractors.resolve = async () => {
      extractorAfterCancel++;
      return { success: true, sources: [{ url: 'https://media.test/stale.mp4' }] };
    };
    context.fetch = async () => {
      controller.abort();
      throw Error('Consulta cancelada');
    };
    await assert.rejects(
      context.NativeSources.resolve(
        { id: '1', type: 'movie' },
        { season: 1, episode: 1 },
        'barbarian',
        controller.signal,
        () => {},
      ),
    );
    assert.equal(extractorAfterCancel, 0, 'cancellation never starts the extractor fallback');

    // Automático usa un único plazo para todos los proveedores. Uno bloqueado debe liberar el
    // reproductor, sin consumir en cadena el timeout individual de cada proveedor.
    let abortedRequests = 0;
    context.FxProviderExtractors.resolve = async () => null;
    context.fetch = async (_address, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            abortedRequests++;
            reject(signal.reason);
          },
          { once: true },
        );
      });
    const expiringSources = createSources(
      {
        automaticTimeout: 1,
        get extractors() {
          return context.FxProviderExtractors;
        },
        get servers() {
          return context.FxServerMenu;
        },
        get sourceHealth() {
          return context.FxSourceHealth;
        },
      },
      context,
    );
    await assert.rejects(
      expiringSources.resolve(
        { id: '1', type: 'movie' },
        { season: 1, episode: 1 },
        '',
        new AbortController().signal,
        () => {},
      ),
      /tardaron demasiado/,
    );
    // Tres proveedores habilitados se consultan a la vez; el plazo cancela las tres consultas.
    assert.equal(abortedRequests, 3, 'the deadline aborts every in-flight request');
    console.log(
      'Passed: empty extractor fallback, bounded transient retry, malformed sources, deduplication, exhausted providers, cancellation and automatic deadline.',
    );

    // Las consultas canceladas por el plazo anterior terminan de informar antes de medir esta.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const providerEvents = [];
    context.FxServerMenu = { providerState: (id, state) => providerEvents.push([id, state]) };
    context.FxProviderExtractors.resolve = async () => null;
    context.fetch = async (address) =>
      Response.json({
        success: true,
        sources: String(address).includes('provider=giant')
          ? [{ url: 'https://media.test/working.m3u8' }]
          : [],
      });
    await context.NativeSources.resolve(
      { id: '10', type: 'movie' },
      { season: 1, episode: 1 },
      '',
      new AbortController().signal,
      () => {},
    );
    // Las tres consultas arrancan juntas, en orden de prioridad; cada una informa su resultado.
    assert.deepEqual(providerEvents.slice(0, 3), [
      ['barbarian', 'loading'],
      ['super_pekka', 'loading'],
      ['giant', 'loading'],
    ]);
    const statesOf = (provider) =>
      providerEvents.filter(([name]) => name === provider).map(([, state]) => state);
    assert.deepEqual(statesOf('barbarian'), ['loading', 'failed']);
    assert.deepEqual(statesOf('super_pekka'), ['loading', 'failed']);
    assert.deepEqual(statesOf('giant'), ['loading', 'ready']);
    context.NativeSources.setProviders([
      {
        id: 'barbarian',
        name: 'Barbarian I',
        category: 'movie_tv',
        status: 'available',
        tagline: '4K',
      },
      { id: 'offline', name: 'Sin servicio', category: 'movie_tv', status: 'unavailable' },
    ]);
    assert.equal(context.NativeSources.providerInfo()[1].status, 'unavailable');
    assert.equal(context.NativeSources.providerName('barbarian'), 'Barbarian I');
    console.log(
      'Passed provider menu data: real resolver states, disabled catalog entries and provider labels without extra probing.',
    );

    // Bowler labels often carry the audio language in `quality`, not `language`.
    context.fetch = async () =>
      Response.json({
        success: true,
        sources: [
          { url: 'https://media.test/hindi.m3u8', quality: '2160p | Hindi' },
          { url: 'https://media.test/english.m3u8', quality: '720p | English' },
          { url: 'https://media.test/spanish.m3u8', quality: '1080p | Español latino' },
          { url: 'https://media.test/coded.m3u8', language: 'es-419', quality: '480p' },
          { url: 'https://media.test/unknown.m3u8', quality: '1080p' },
          {
            url: 'https://media.test/conflicting.m3u8',
            language: 'hi',
            quality: '1080p | English',
          },
        ],
      });
    const bowler = await context.NativeSources.resolve(
      { id: '671', type: 'movie' },
      { season: 1, episode: 1 },
      'bowler',
      new AbortController().signal,
      () => {},
    );
    assert.deepEqual(
      Array.from(bowler.sources, (s) => s.language),
      ['en', 'es', 'es'],
    );
    assert.deepEqual(
      Array.from(bowler.sources, (s) => s.url),
      [
        'https://media.test/english.m3u8',
        'https://media.test/spanish.m3u8',
        'https://media.test/coded.m3u8',
      ],
    );
    context.fetch = async () =>
      Response.json({
        success: true,
        sources: [{ url: 'https://media.test/hindi.m3u8', quality: '1080p | Hindi' }],
      });
    await assert.rejects(
      context.NativeSources.resolve(
        { id: '603', type: 'movie' },
        { season: 1, episode: 1 },
        'bowler',
        new AbortController().signal,
        () => {},
      ),
      /inglés o español/,
    );
    const other = await context.NativeSources.resolve(
      { id: '603', type: 'movie' },
      { season: 1, episode: 1 },
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    assert.equal(
      other.sources.length,
      1,
      'other providers retain their existing language behavior',
    );
    console.log(
      'Passed Bowler language restriction: quality labels, explicit language codes, English priority, unknown/other-language exclusion and clear empty result.',
    );

    const inventory = context.NativeSources.setProviders([
      { id: 'barbarian', category: 'movie_tv', status: 'available' },
      { id: 'new_provider', category: 'movie_tv', status: 'available' },
      { id: 'disabled', category: 'movie_tv', status: 'maintenance' },
      { id: 'anime', category: 'anime', status: 'available' },
      { id: 'bad/id', category: 'movie_tv', status: 'available' },
    ]);
    assert.deepEqual(
      Array.from(inventory),
      ['barbarian', 'new_provider'],
      'CLEAN-H02: solo proveedores disponibles válidos',
    );
    const metadataCalls = [];
    context.fetch = async (address) => {
      const url = new URL(address, 'https://frangaflix.test');
      metadataCalls.push(url);
      assert.equal(
        url.pathname,
        '/api/frame/api/stream',
        'CLEAN-S01: ningún prefetch de listas o segmentos',
      );
      assert.equal(url.searchParams.get('title'), 'Toy Story 5');
      assert.equal(url.searchParams.get('year'), '2026');
      return Response.json({
        success: true,
        sources: Array.from({ length: 8 }, (_, index) => ({
          url: 'https://media.test/variant-' + index + '.m3u8',
          type: 'hls',
          headers: {},
          language: index === 7 ? 'en' : 'hi',
          quality: index === 7 ? '720p' : '1080p',
        })),
      });
    };
    const variants = await context.NativeSources.resolve(
      { id: '1084244', type: 'movie', title: 'Toy Story 5', year: '2026' },
      { season: 1, episode: 1 },
      'new_provider',
      new AbortController().signal,
      () => {},
    );
    assert.equal(
      variants.sources.length,
      8,
      'CLEAN-H03: no truncar variantes ni descartar por headers vacíos',
    );
    assert.equal(
      variants.sources[0].url,
      'https://media.test/variant-7.m3u8',
      'inglés posterior a la sexta fuente sigue primero',
    );
    assert.equal(metadataCalls.length, 1);
    assert.equal(metadataCalls[0].searchParams.get('provider'), 'new_provider');
    console.log(
      'Pasaron casos heredados: inventario válido, proveedor nuevo, metadatos, ocho variantes y ausencia de prefetch.',
    );
  });

  it('prioriza la API de Pages y usa el extractor cuando no hay fuentes', async () => {
    const calls = [];
    let apiSources = [{ url: 'https://cdn.test/ready.mp4', language: 'en' }];
    const host = {
      location: { href: 'https://frangaflix.test/' },
      URL,
      URLSearchParams,
      AbortSignal,
      fetch: async (address) => {
        calls.push(['api', String(address)]);
        return Response.json({ success: true, sources: apiSources });
      },
    };
    const sources = createSources(
      {
        extractors: {
          resolve: async () => {
            calls.push(['extractor']);
            return {
              success: true,
              sources: [
                {
                  url: 'https://api.framextv.tech/api/proxy?url=https%3A%2F%2Fmedia.test%2Fvideo.m3u8&ref=https%3A%2F%2Fmedia.test%2F',
                },
              ],
            };
          },
        },
      },
      host,
    );
    const media = { id: '1', type: 'movie' };
    const episode = { season: 1, episode: 1 };
    const first = await sources.resolve(
      media,
      episode,
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    assert.equal(first.sources[0].url, 'https://cdn.test/ready.mp4');
    assert.deepEqual(
      first.diagnostics.map(({ provider, sourceCount }) => ({ provider, sourceCount })),
      [{ provider: 'barbarian', sourceCount: 1 }],
    );
    assert.ok(first.diagnostics[0].elapsedMs >= 0);
    assert.deepEqual(
      calls.map(([name]) => name),
      ['api'],
    );

    calls.length = 0;
    apiSources = [];
    const fallback = await sources.resolve(
      media,
      episode,
      'barbarian',
      new AbortController().signal,
      () => {},
    );
    assert.deepEqual(
      calls.map(([name]) => name),
      ['api', 'extractor'],
    );
    const local = new URL(fallback.sources[0].url);
    assert.equal(local.origin, 'https://frangaflix.test');
    assert.equal(local.pathname, '/api/frame/media');
    assert.equal(
      new URL(local.searchParams.get('path'), 'https://api.framextv.tech').searchParams.get('url'),
      'https://media.test/video.m3u8',
    );
    assert.equal(sources.normalizeUrl('javascript:alert(1)'), '');
  });

  it('usa el extractor mientras la API tarda y conserva sus fuentes posteriores', async () => {
    let apiSignal, resolveApi;
    const host = {
      location: { href: 'https://frangaflix.test/' },
      URL,
      URLSearchParams,
      AbortSignal,
      setTimeout(fn) {
        queueMicrotask(fn);
        return 1;
      },
      clearTimeout() {},
      fetch: async (_address, { signal }) => {
        apiSignal = signal;
        return new Promise((resolve, reject) => {
          resolveApi = () =>
            resolve(
              Response.json({
                success: true,
                sources: [{ url: 'https://media.test/later.mp4', quality: '1080p' }],
              }),
            );
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      },
    };
    const sources = createSources(
      {
        extractors: {
          resolve: async () => ({
            success: true,
            sources: [
              {
                url: 'https://api.framextv.tech/api/proxy?url=https%3A%2F%2Fmedia.test%2Fepisode.m3u8',
              },
            ],
          }),
        },
      },
      host,
    );
    const controller = new AbortController(),
      result = await sources.resolve(
        { id: '46260', type: 'tv' },
        { season: 1, episode: 1 },
        'giant',
        controller.signal,
        () => {},
      );
    assert.equal(result.sources.length, 1);
    assert.equal(new URL(result.sources[0].url).pathname, '/api/frame/media');
    assert.equal(apiSignal.aborted, false);
    resolveApi();
    const additional = await result.additional;
    assert.deepEqual(
      additional.map((source) => source.url),
      ['https://media.test/later.mp4'],
    );
    controller.abort();
  });
});
