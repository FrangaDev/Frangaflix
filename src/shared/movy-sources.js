import { MOVY_SITE } from './movy-site.js';
// @ts-check
import { decryptMovy } from './movy-codec.js';
import { requestSeed } from './seed-request.js';
import { MOVY_ERRORS, movyHttpStatus } from './movy-status.js';

const SITE = MOVY_SITE;
const API = 'https://api.wecollege.net';
const EXTRACTION_TIMEOUT_MS = 40000;
const SERVER_TIMEOUT_MS = 7000;
const CONCURRENCY = 4;

/** Fallo controlado de Movy; no contiene URLs, tokens ni excepciones del proveedor. */
export class MovySourceError extends Error {
  constructor(code, upstreamStatus = 0) {
    super(MOVY_ERRORS[code]);
    this.code = code;
    this.upstreamStatus = movyHttpStatus(upstreamStatus);
  }
}
// Servidores publicados por Movy. No se aceptan nombres ni URLs del cliente.
// Alternar regiones desde el primer lote para conservar opciones si vence el plazo parcial.
const SERVERS = [
  ['miami', ''],
  ['vegas', ''],
  ['reno', ''],
  ['munich', 'de'],
  ['boise', ''],
  ['phoenix', ''],
  ['paris', 'fr'],
  ['oakland', ''],
  ['seattle', ''],
  ['atlanta', ''],
  ['portland', ''],
  ['austin', ''],
  ['dallas', ''],
  ['tampa', ''],
  ['orlando', ''],
  ['berlin', 'de'],
  ['delhi', 'hi'],
  ['cancun', 'es'],
];

function validMedia(value) {
  try {
    if (typeof value !== 'string' || value.length > 4096) return '';
    const target = new URL(value);
    if (
      target.protocol !== 'https:' ||
      target.username ||
      target.password ||
      !target.hostname.includes('.') ||
      target.hostname.startsWith('[') ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(target.hostname) ||
      target.hostname.endsWith('.localhost')
    )
      return '';
    if (target.port || target.hash || /\.(?:local|internal|test)$/.test(target.hostname)) return '';
    return target.href;
  } catch {
    return '';
  }
}

export function normalizeMovyData(data, city, language) {
  const sources = (Array.isArray(data.sources) ? data.sources : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const url = validMedia(item.url || item.file);
      return {
        url,
        provider: 'movy',
        quality: String(item.quality || item.resolution || 'Auto').slice(0, 120),
        language: String(item.language || item.lang || language).slice(0, 80),
        type: /\.mp4(?:[?]|$)/i.test(url) ? 'mp4' : 'hls',
        server: 'Movy · ' + city[0].toUpperCase() + city.slice(1),
        headers: { Referer: SITE + '/', Origin: SITE },
      };
    })
    .filter((item) => item.url);
  const subtitles = (Array.isArray(data.subtitles) ? data.subtitles : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      url: validMedia(item.url || item.file),
      label: String(item.label || item.language || item.lang || 'Subtítulos').slice(0, 120),
      language: String(item.lang || item.language || '').slice(0, 80),
      source: 'native',
    }))
    .filter((item) => item.url);
  return { sources, subtitles };
}

/**
 * Reúne los servidores de Movy para un TMDB ID, sin iframe ni dependencia de FrameXTV.
 * @param {URLSearchParams} params Título y episodio, nunca una URL externa.
 * @param {AbortSignal} parent Cancelación del request autenticado.
 * @param {any} [environment] Transporte del Worker o del navegador.
 * @param {object} [headers] Encabezados fijos del servidor; el navegador usa los propios.
 * @param {number} [timeout] Plazo para reunir las fuentes, conservando resultados parciales.
 * @returns {Promise<any>} Fuentes y subtítulos de todos los servidores que respondieron.
 */
export async function resolveMovySources(
  params,
  parent,
  environment = globalThis,
  headers = { Accept: '*/*', Origin: SITE, Referer: SITE + '/' },
  timeout = EXTRACTION_TIMEOUT_MS,
) {
  const read = async (url, signal, maximum = 2_000_000, isSeed = false) => {
    const request = () => environment.fetch(url, { redirect: 'manual', signal, headers });
    const response = isSeed ? await requestSeed(request, signal, environment) : await request();
    if (!response.ok) {
      await response.body?.cancel();
      const error = new Error('Movy no respondió');
      error.status = response.status;
      throw error;
    }
    if (Number(response.headers.get('Content-Length')) > maximum) {
      await response.body?.cancel();
      throw Error('Respuesta excesiva');
    }
    const reader = response.body?.getReader();
    if (!reader) return '';
    const decoder = new TextDecoder();
    let size = 0,
      text = '';
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maximum) throw Error('Respuesta excesiva');
        text += decoder.decode(part.value, { stream: true });
      }
      return text + decoder.decode();
    } finally {
      await reader.cancel();
    }
  };
  const id = params.get('id') || '',
    type = params.get('type'),
    season = params.get('season') || '1',
    episode = params.get('episode') || '1';
  if (
    !/^\d{1,12}$/.test(id) ||
    !['movie', 'tv'].includes(type) ||
    (type === 'tv' && ![season, episode].every((value) => /^[1-9]\d{0,3}$/.test(value)))
  )
    throw Error('Título o episodio no válido');
  parent.throwIfAborted();
  const signal = environment.AbortSignal.any([parent, environment.AbortSignal.timeout(timeout)]);
  let seedPromise;
  const seed = () => {
    seedPromise ??= (async () => {
      let text;
      try {
        text = await read(API + '/seed?mediaId=' + id, signal, 2_000_000, true);
      } catch (error) {
        parent.throwIfAborted();
        throw new MovySourceError(
          error.status === 429 ? 'MOVY_RATE_LIMITED' : 'MOVY_SEED_FAILED',
          error.status,
        );
      }
      try {
        const value = JSON.parse(text).seed;
        if (typeof value !== 'string' || !value || value.length > 4096) throw Error('seed');
        return value;
      } catch {
        throw new MovySourceError('MOVY_SEED_INVALID');
      }
    })();
    return seedPromise;
  };
  await seed();
  const results = [],
    failed = [];
  let next = 0;
  const load = async ([city, language]) => {
    const citySignal = environment.AbortSignal.any([
      signal,
      environment.AbortSignal.timeout(SERVER_TIMEOUT_MS),
    ]);
    citySignal.throwIfAborted();
    const query = new URLSearchParams({
      tmdbId: id,
      mediaType: type,
      // El ID identifica el título. Nombre/año son pistas opcionales, sin depender del HTML.
      title: encodeURIComponent((params.get('title') || '').slice(0, 300)),
      year: (params.get('year') || '').slice(0, 10),
      enc: '2',
    });
    if (type === 'tv') {
      query.set('seasonId', season);
      query.set('episodeId', episode);
    }
    if (city === 'munich') query.set('language', 'german');
    for (let attempt = 0; attempt < 2; attempt++) {
      const usedSeedPromise = seed();
      const currentSeed = await usedSeedPromise;
      citySignal.throwIfAborted();
      query.set('seed', currentSeed);
      try {
        const text = await read(API + '/' + city + '/sources?' + query, citySignal);
        return normalizeMovyData(JSON.parse(decryptMovy(text, currentSeed, id)), city, language);
      } catch (error) {
        if (attempt || error.status !== 401) throw error;
        // Un seed vencido se renueva una vez y se comparte entre consultas concurrentes.
        if (seedPromise === usedSeedPromise) seedPromise = undefined;
      }
    }
  };
  const worker = async () => {
    while (next < SERVERS.length && !signal.aborted) {
      const server = SERVERS[next++];
      try {
        results.push(await load(server));
      } catch (error) {
        // Un servidor caído no elimina las fuentes entregadas por los demás.
        failed.push(movyHttpStatus(error.status));
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  parent.throwIfAborted();
  const unique = (items) => [...new Map(items.map((item) => [item.url, item])).values()];
  const sources = unique(results.flatMap((result) => result.sources));
  if (!sources.length) {
    const statuses = [...new Set(failed)];
    throw new MovySourceError(
      failed.length ? 'MOVY_SOURCES_FAILED' : 'MOVY_NO_SOURCES',
      statuses.length === 1 ? statuses[0] : 0,
    );
  }
  return {
    success: true,
    provider: 'movy',
    sources,
    subtitles: unique(results.flatMap((result) => result.subtitles)),
    partial: failed.length > 0 || next < SERVERS.length,
  };
}
