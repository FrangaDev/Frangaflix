// @ts-check
import { decryptMovy } from '../../shared/movy-codec.js';
import { extractionText } from './extracted-sources.js';
import { mediaTarget } from './media-pass.js';

const SITE = 'https://www.movy.sx';
const API = 'https://api.wecollege.net';
const EXTRACTION_TIMEOUT_MS = 40000;
const SERVER_TIMEOUT_MS = 7000;
const CONCURRENCY = 4;
// Servidores publicados por Movy. No se aceptan nombres ni URLs del cliente.
const SERVERS = [
  ['miami', ''],
  ['boise', ''],
  ['vegas', ''],
  ['reno', ''],
  ['oakland', ''],
  ['seattle', ''],
  ['phoenix', ''],
  ['atlanta', ''],
  ['portland', ''],
  ['austin', ''],
  ['dallas', ''],
  ['tampa', ''],
  ['orlando', ''],
  ['munich', 'de'],
  ['berlin', 'de'],
  ['paris', 'fr'],
  ['delhi', 'hi'],
  ['cancun', 'es'],
];

function validMedia(value) {
  try {
    const target = mediaTarget(value);
    if (target.port || target.hash || /\.(?:local|internal|test)$/.test(target.hostname)) return '';
    return target.href;
  } catch {
    return '';
  }
}

/** Consulta exclusivamente la página del título, seed y rutas conocidas de Movy. */
async function read(url, signal, maximum = 2_000_000) {
  const response = await fetch(url, {
    redirect: 'manual',
    signal,
    headers: { Accept: '*/*', Origin: SITE, Referer: SITE + '/' },
  });
  if (!response.ok) {
    await response.body?.cancel();
    const error = new Error('Movy no respondió');
    error.status = response.status;
    throw error;
  }
  return extractionText(response, maximum);
}

async function detailsFor(id, type, signal) {
  const html = await read(SITE + '/es/' + type + '/' + id, signal);
  const match = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  const details = match && JSON.parse(match[1])?.props?.pageProps?.details;
  if (!details || String(details.tmdbId) !== id || details.mediaType !== type)
    throw Error('Movy no identificó el título');
  return details;
}

function normalize(data, city, language) {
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
 * @returns {Promise<object>} Fuentes y subtítulos de todos los servidores que respondieron.
 */
export async function resolveMovySources(params, parent) {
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
  const signal = AbortSignal.any([parent, AbortSignal.timeout(EXTRACTION_TIMEOUT_MS)]);
  const details = await detailsFor(id, type, signal);
  let seedPromise;
  const seed = () => {
    seedPromise ??= read(API + '/seed?mediaId=' + id, signal).then((text) => {
      const value = JSON.parse(text).seed;
      if (typeof value !== 'string' || !value || value.length > 4096)
        throw Error('Clave temporal de Movy no válida');
      return value;
    });
    return seedPromise;
  };
  await seed();
  const results = [],
    failed = [];
  let next = 0;
  const load = async ([city, language]) => {
    const citySignal = AbortSignal.any([signal, AbortSignal.timeout(SERVER_TIMEOUT_MS)]);
    const query = new URLSearchParams({
      tmdbId: id,
      mediaType: type,
      title: encodeURIComponent(
        details.titleEnglish || details.titleOriginal || details.title || '',
      ),
      year: String(details.year || ''),
      enc: '2',
    });
    if (details.imdbId) query.set('imdbId', details.imdbId);
    if (type === 'tv') {
      query.set('seasonId', season);
      query.set('episodeId', episode);
      query.set('totalSeasons', String(details.seasons?.length || 0));
    }
    if (city === 'munich') query.set('language', 'german');
    if (city === 'berlin' && details.titleGerman)
      query.set('altTitle', encodeURIComponent(details.titleGerman));
    for (let attempt = 0; attempt < 2; attempt++) {
      const usedSeedPromise = seed();
      const currentSeed = await usedSeedPromise;
      query.set('seed', currentSeed);
      try {
        const text = await read(API + '/' + city + '/sources?' + query, citySignal);
        return normalize(JSON.parse(decryptMovy(text, currentSeed, id)), city, language);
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
      } catch {
        // Un servidor caído no elimina las fuentes entregadas por los demás.
        failed.push(server[0]);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  parent.throwIfAborted();
  const unique = (items) => [...new Map(items.map((item) => [item.url, item])).values()];
  const sources = unique(results.flatMap((result) => result.sources));
  if (!sources.length) throw Error('Movy no devolvió fuentes');
  return {
    success: true,
    provider: 'movy',
    sources,
    subtitles: unique(results.flatMap((result) => result.subtitles)),
    partial: failed.length > 0 || next < SERVERS.length,
  };
}
