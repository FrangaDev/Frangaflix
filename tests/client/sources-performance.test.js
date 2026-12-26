import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createExtractors } from '../../src/client/features/player/extractors.js';
import { createSources } from '../../src/client/features/player/sources.js';
import { createSourceHealth } from '../../src/client/features/player/health.js';

// Casos de docs/test-specs/fuentes-rendimiento.md con reloj virtual: sin hora real ni red.

const PROVIDERS = [
  'barbarian',
  'super_pekka',
  'royal_champion',
  'giant',
  'super_barbarian',
  'goblin',
  'dragon_rider',
];
const MEDIA = { id: '27205', type: 'movie', title: 'Prueba', year: '2010' };
const EPISODE = { season: 1, episode: 1 };
const TIMEOUT_MESSAGE =
  'Las fuentes tardaron demasiado en responder. Elegí otro servidor o reintentá.';

/** Reloj virtual: los plazos de sources.js se resuelven sin depender de la hora real. */
function virtualClock() {
  let now = 0,
    id = 0;
  const timers = new Map();
  const setTimeout = (fn, ms) => {
    timers.set(++id, { at: now + Math.max(0, Number(ms) || 0), fn });
    return id;
  };
  const clearTimeout = (timer) => timers.delete(timer);
  const flush = async () => {
    for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  async function advance(ms) {
    const end = now + ms;
    for (;;) {
      const next = [...timers.entries()]
        .filter(([, timer]) => timer.at <= end)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].fn();
      await flush();
    }
    now = end;
    await flush();
  }
  const VirtualAbortSignal = {
    any: (signals) => AbortSignal.any(signals),
    timeout(ms) {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Tiempo agotado', 'TimeoutError')), ms);
      return controller.signal;
    },
  };
  return { setTimeout, clearTimeout, AbortSignal: VirtualAbortSignal, advance, now: () => now };
}

/**
 * Proveedores simulados con latencia virtual. `plan[provider]` es `'hang'` o
 * `{ after, sources }`; `sources` vacío equivale a una respuesta sin fuentes.
 */
function harness(plan, { extractor = async () => null } = {}) {
  const clock = virtualClock(),
    calls = [],
    inFlight = new Set();
  let peak = 0;
  const fetch = (address, { signal }) => {
    const provider = new URL(address, 'https://frangaflix.test/').searchParams.get('provider');
    calls.push(provider);
    inFlight.add(provider);
    peak = Math.max(peak, inFlight.size);
    return new Promise((resolve, reject) => {
      const done = () => inFlight.delete(provider);
      signal.addEventListener(
        'abort',
        () => {
          done();
          reject(signal.reason);
        },
        { once: true },
      );
      const step = plan[provider] || { after: 10, sources: [] };
      if (step === 'hang') return;
      clock.setTimeout(() => {
        done();
        resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: step.sources.length > 0, sources: step.sources }),
        });
      }, step.after);
    });
  };
  const host = {
    location: new URL('https://frangaflix.test/'),
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal: clock.AbortSignal,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    fetch,
  };
  const extractorCalls = [];
  const sources = createSources(
    {
      extractors: {
        resolve: (...args) => {
          extractorCalls.push(args[0]);
          return extractor(...args);
        },
      },
    },
    host,
  );
  sources.setProviders(PROVIDERS.map((id) => ({ id, category: 'movie_tv', status: 'available' })));
  return {
    sources,
    clock,
    calls,
    peak: () => peak,
    inFlight: () => inFlight.size,
    extractorCalls: (provider) => extractorCalls.filter((name) => name === provider).length,
  };
}

/** Inicia resolve y expone su estado sin esperar a que termine. */
function track(promise) {
  const state = { settled: false, value: undefined, error: undefined };
  promise.then(
    (value) => Object.assign(state, { settled: true, value }),
    (error) => Object.assign(state, { settled: true, error }),
  );
  return state;
}

const hls = (name) => [{ url: 'https://media.test/' + name + '.m3u8', type: 'hls' }];
const hangUntilAbort = (_provider, _media, _episode, signal) =>
  new Promise((_resolve, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );

describe('rendimiento de fuentes', () => {
  it('PERF-H01 arranca con la API rápida sin esperar la cobertura de 800 ms', async () => {
    const { sources, clock, extractorCalls } = harness({
      barbarian: { after: 100, sources: hls('barbarian') },
    });
    const result = track(
      sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}),
    );
    await clock.advance(99);
    assert.equal(result.settled, false);
    await clock.advance(1);
    assert.equal(result.value?.provider, 'barbarian');
    assert.equal(
      extractorCalls('barbarian'),
      0,
      'el extractor no se inicia si la API respondió antes',
    );
  });

  it('REC-H01 cancela proveedores pendientes sin darlos por agotados', async () => {
    const { sources, clock, inFlight } = harness({
      barbarian: 'hang',
      super_pekka: { after: 200, sources: hls('fast') },
      royal_champion: 'hang',
    });
    const result = track(
      sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}),
    );
    await clock.advance(200);
    assert.equal(result.value.provider, 'super_pekka');
    assert.deepEqual(result.value.exhaustedProviders, ['super_pekka']);
    assert.equal(inFlight(), 0);
  });

  it('REC-S01 permite reconsultar los proveedores cancelados tras fallar el elegido', async () => {
    const { sources, clock, calls } = harness({
      barbarian: 'hang',
      super_pekka: { after: 100, sources: hls('first') },
      royal_champion: 'hang',
    });
    const first = track(
      sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}),
    );
    await clock.advance(100);
    assert.ok(first.value.exhaustedProviders);
    const controller = new AbortController();
    track(
      sources.resolve(
        MEDIA,
        EPISODE,
        '',
        controller.signal,
        () => {},
        new Set(first.value.exhaustedProviders),
      ),
    );
    await clock.advance(1);
    assert.equal(calls.filter((name) => name === 'barbarian').length, 2);
    controller.abort();
  });

  it('REC-H05 publica alternativas del extractor aunque la API siga pendiente', async () => {
    let finish;
    const more = new Promise((resolve) => {
      finish = resolve;
    });
    const { sources, clock } = harness(
      { royal_champion: 'hang' },
      { extractor: async () => ({ success: true, sources: hls('early'), additional: more }) },
    );
    const controller = new AbortController();
    const result = track(
      sources.resolve(MEDIA, EPISODE, 'royal_champion', controller.signal, () => {}),
    );
    await clock.advance(800);
    assert.equal(result.settled, true);
    const received = [],
      captions = [];
    result.value.subscribeAdditional((items, subtitles) => {
      received.push(...items);
      captions.push(...subtitles);
    });
    finish([
      {
        sources: hls('late-uhd'),
        subtitles: [{ url: 'https://media.test/es.vtt', language: 'es' }],
      },
    ]);
    await clock.advance(1);
    assert.deepEqual(
      received.map((source) => source.url),
      ['https://media.test/late-uhd.m3u8'],
    );
    assert.equal(captions[0].url, 'https://media.test/es.vtt');
    controller.abort();
  });

  it('PERF-B01 no inicia el extractor a los 799 ms y lo inicia a los 800 ms', async () => {
    const { sources, clock, extractorCalls } = harness({ royal_champion: 'hang' });
    track(
      sources.resolve(MEDIA, EPISODE, 'royal_champion', new AbortController().signal, () => {}),
    );
    await clock.advance(799);
    assert.equal(extractorCalls('royal_champion'), 0);
    await clock.advance(1);
    assert.equal(extractorCalls('royal_champion'), 1);
  });

  it('PERF-B02 Automático sigue buscando a los 59.999 ms y corta a los 60.000 ms', async () => {
    const { sources, clock } = harness(Object.fromEntries(PROVIDERS.map((id) => [id, 'hang'])));
    const result = track(
      sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}),
    );
    await clock.advance(59999);
    assert.equal(result.settled, false, 'no corta antes del plazo total');
    await clock.advance(1);
    assert.equal(result.error?.message, TIMEOUT_MESSAGE);
  });

  it('PERF-N01 no consulta dos veces el mismo proveedor cuando todos fallan', async () => {
    const { sources, clock, calls } = harness({});
    const result = track(
      sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}),
    );
    await clock.advance(60000);
    assert.ok(result.error, 'termina con error cuando nadie tiene fuentes');
    for (const provider of PROVIDERS)
      assert.equal(calls.filter((name) => name === provider).length, 1, provider);
  });

  it('PERF-S01 un proveedor colgado no retrasa a los siguientes', async () => {
    const { sources, clock } = harness({
      barbarian: 'hang',
      super_pekka: { after: 200, sources: hls('super_pekka') },
    });
    const result = track(
      sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}),
    );
    await clock.advance(1000);
    assert.equal(result.value?.provider, 'super_pekka', 'la primera fuente llega antes de 1 s');
  });

  it('PERF-B03 consulta hasta 3 proveedores a la vez, nunca más', async () => {
    const { sources, clock, peak, inFlight } = harness(
      Object.fromEntries(PROVIDERS.map((id) => [id, 'hang'])),
    );
    track(sources.resolve(MEDIA, EPISODE, '', new AbortController().signal, () => {}));
    await clock.advance(1);
    assert.equal(inFlight(), 3, 'arranca con tres consultas simultáneas');
    await clock.advance(59000);
    assert.equal(peak(), 3, 'el máximo simultáneo nunca supera tres');
  });

  it('PERF-N02 la selección manual nunca queda cargando más de 60 s', async () => {
    const { sources, clock } = harness({ barbarian: 'hang' }, { extractor: hangUntilAbort });
    const result = track(
      sources.resolve(MEDIA, EPISODE, 'barbarian', new AbortController().signal, () => {}),
    );
    await clock.advance(60000);
    assert.equal(result.settled, true, 'termina con una causa en lugar de quedar cargando');
    assert.ok(result.error, 'informa el fallo');
  });

  it('PERF-S02 cancelar la carga aborta todas las consultas en curso', async () => {
    const { sources, clock, inFlight } = harness({ barbarian: 'hang' });
    const controller = new AbortController();
    const result = track(sources.resolve(MEDIA, EPISODE, '', controller.signal, () => {}));
    await clock.advance(10);
    controller.abort(new DOMException('Cambio de título', 'AbortError'));
    await clock.advance(1);
    assert.equal(result.error?.name, 'AbortError');
    assert.equal(inFlight(), 0, 'no quedan consultas vivas tras cambiar de título');
  });
});

describe('medición de calidad por fuente', () => {
  function storage() {
    const data = new Map();
    return {
      getItem: (key) => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => data.set(key, String(value)),
      dump: () => [...data.values()].join('\n'),
    };
  }

  it('PERF-H02 guarda tiempos sin conservar la ruta ni la consulta de la URL', () => {
    const localStorage = storage();
    const health = createSourceHealth({ localStorage, URL, Date });
    health.recordSource(
      'miner',
      { url: 'https://cdn.test/hls/token-secreto/index.m3u8?sign=abc', server: 'Miner · Miami' },
      { ok: true, startupMs: 1800, rebufferCount: 0, rebufferMs: 0, playMs: 60000 },
    );
    const saved = localStorage.dump();
    assert.match(saved, /"startupMs":1800/);
    assert.doesNotMatch(saved, /token-secreto|sign=abc|index\.m3u8/);
  });

  it('PERF-E01 distingue el servidor real de una fuente que pasa por el proxy', () => {
    const health = createSourceHealth({ localStorage: storage(), URL, Date });
    const proxied =
      'https://frangaflix.test/api/frame/media?path=' +
      encodeURIComponent('/api/proxy?url=' + encodeURIComponent('https://cdn-a.test/x.m3u8'));
    assert.equal(
      health.sourceKey('miner', { url: proxied, server: 'Miner' }).split('|')[1],
      'cdn-a.test',
    );
  });
});

describe('entrega incremental de ciudades del extractor', () => {
  it('REC-H04 entrega la primera ciudad sin esperar otra colgada y conserva las alternativas', async () => {
    let finishBoise;
    const gate = new Promise((resolve) => {
      finishBoise = resolve;
    });
    const extractor = createExtractors({
      fetch: async (address, options) => {
        const u = new URL(address);
        if (u.pathname === '/seed') return Response.json({ seed: 'test-seed' });
        if (u.pathname === '/boise/sources') {
          await gate;
          return new Response('boise');
        }
        if (u.pathname === '/miami/sources') return new Response('miami');
        const { text } = JSON.parse(options.body);
        return Response.json({
          status: 200,
          result: { playlist: 'https://video.test/' + text + '.m3u8' },
        });
      },
    });
    const state = track(
      extractor.resolve('valkyrie', MEDIA, EPISODE, new AbortController().signal),
    );
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
    const early = state.settled;
    finishBoise();
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(early, true, 'la ciudad con fuentes no espera a la más lenta');
    assert.match(state.value.sources[0].server, /Miami/);
    const additions = await state.value.additional;
    assert.ok(
      additions.flatMap((item) => item.sources).some((source) => /Boise/.test(source.server)),
    );
  });
});

describe('resolución por el mismo origen', () => {
  it('SRV-H03 Barbarian espera Pages y no inicia consultas externas en paralelo', async () => {
    const { sources, clock, extractorCalls } = harness({
      barbarian: {
        after: 1800,
        sources: [
          { url: 'https://media.test/video.m3u8', signedUrl: '/api/frame/direct?t=test&u=video' },
        ],
      },
    });
    const result = track(
      sources.resolve(MEDIA, EPISODE, 'barbarian', new AbortController().signal, () => {}),
    );
    await clock.advance(800);
    expectNoExternal();
    await clock.advance(1000);
    expectNoExternal();
    assert.equal(result.settled, true);
    assert.ok(result.value.sources[0].transports.some((layer) => layer.kind === 'signed'));
    function expectNoExternal() {
      assert.equal(extractorCalls('barbarian'), 0);
    }
  });
});
