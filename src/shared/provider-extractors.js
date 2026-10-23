// @ts-check
import { decryptMovy } from './movy-codec.js';
import { requestSeed } from './seed-request.js';
import { resolveMovySources } from './movy-sources.js';

/**
 * Crea extractores sin dependencias de DOM, con APIs de red y criptografía suministradas.
 * @param {any} environment APIs del navegador, Worker o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createProviderExtractors(environment = globalThis) {
  const API = 'https://api.wecollege.net',
    DECRYPT = 'https://enc-dec.app/api/dec-videasy',
    PROXY = 'https://api.framextv.tech/api/proxy';
  const PLAYER = 'https://player.videasy.to',
    MOVY = 'https://www.movy.bz',
    CINE = 'https://cinejoy.pk',
    WING = 'https://api.wing.st',
    ENC = 'https://enc-dec.app/api';
  const seeds = new Map();
  function mediaURL(value, origin) {
    try {
      const target = new environment.URL(value);
      if (target.protocol !== 'https:') return '';
      return (
        PROXY +
        '?' +
        new environment.URLSearchParams({
          url: target.href,
          ref: origin + '/',
          referer: origin + '/',
          origin,
        })
      );
    } catch {
      return '';
    }
  }
  async function seed(id, signal, flavor) {
    const key = flavor + ':' + id,
      old = seeds.get(key),
      now = environment.Date.now();
    if (old && old.until > now) return old.value;
    const response = await requestSeed(
      () => environment.fetch(API + '/seed?mediaId=' + encodeURIComponent(id), { signal }),
      signal,
      environment,
    );
    if (!response.ok) throw Error('La clave temporal no respondió (' + response.status + ')');
    const data = await response.json();
    if (!data.seed) throw Error('La clave temporal es inválida');
    seeds.set(key, {
      value: data.seed,
      until: now + Math.max(15000, (Number(data.ttlMs) || 30000) - 5000),
    });
    return data.seed;
  }
  async function valkyrieCity(path, label, media, episode, key, signal) {
    const query = new environment.URLSearchParams({
      mediaType: media.type === 'tv' ? 'tv' : 'movie',
      tmdbId: String(media.id),
      enc: '2',
      seed: key,
    });
    if (media.title) query.set('title', encodeURIComponent(encodeURIComponent(media.title)));
    if (media.year) query.set('year', media.year);
    if (media.imdb) query.set('imdbId', media.imdb);
    if (media.type === 'tv') {
      query.set('seasonId', episode.season);
      query.set('episodeId', episode.episode);
    }
    const response = await environment.fetch(API + '/' + path + '/sources?' + query, { signal });
    if (!response.ok) return { sources: [], subtitles: [] };
    const text = await response.text();
    if (!text) return { sources: [], subtitles: [] };
    const decoded = await environment.fetch(DECRYPT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, id: String(media.id), seed: key }),
      signal,
    });
    if (!decoded.ok) return { sources: [], subtitles: [] };
    const data = await decoded.json(),
      result = data?.result;
    if (data?.status !== 200 || !result) return { sources: [], subtitles: [] };
    const sources = [];
    if (result.playlist) {
      const url = mediaURL(result.playlist, PLAYER);
      if (url)
        sources.push({
          url,
          quality: 'Auto · hasta 4K',
          type: 'hls',
          server: 'Valkyrie · ' + label,
          language: 'en',
        });
    }
    for (const item of Array.isArray(result.sources) ? result.sources : []) {
      const raw = item?.url || item?.file,
        url = mediaURL(raw, PLAYER);
      if (url)
        sources.push({
          url,
          quality: item.quality || 'Auto',
          type: String(raw).includes('.m3u8') ? 'hls' : 'mp4',
          server: 'Valkyrie · ' + label,
          language: 'en',
        });
    }
    const subtitles = (Array.isArray(result.subtitles) ? result.subtitles : [])
      .filter((item) => /^https:\/\//.test(item?.url || ''))
      .map((item) => ({
        url: item.url,
        label: item.language || item.lang || 'English',
        language: item.lang || item.language || 'en',
        source: 'native',
      }));
    return { sources, subtitles };
  }
  function bytes(encoded) {
    let value = encoded.replace(/-/g, '+').replace(/_/g, '/');
    while (value.length % 4) value += '=';
    const raw = environment.atob(value),
      out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function encoded(data) {
    let value = '';
    for (const byte of data) value += String.fromCharCode(byte);
    return environment.btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function minerCity(path, label, media, episode, key, signal) {
    const query = new environment.URLSearchParams({
      mediaType: media.type === 'tv' ? 'tv' : 'movie',
      tmdbId: String(media.id),
      enc: '2',
      seed: key,
    });
    if (media.title) query.set('title', media.title);
    if (media.year) query.set('year', media.year);
    if (media.type === 'tv') {
      query.set('seasonId', episode.season);
      query.set('episodeId', episode.episode);
    }
    const response = await environment.fetch(API + '/' + path + '/sources?' + query, { signal });
    if (!response.ok) return { sources: [], subtitles: [] };
    const text = (await response.text()).trim();
    if (text.length < 10) return { sources: [], subtitles: [] };
    const result = JSON.parse(decryptMovy(text, key, media.id)),
      sources = [],
      subtitles = [];
    for (const item of Array.isArray(result.sources) ? result.sources : []) {
      const raw = item?.url,
        url = mediaURL(raw, MOVY);
      if (url)
        sources.push({
          url,
          quality: item.quality && item.quality !== 'auto' ? item.quality : label,
          type: String(raw).split('?')[0].endsWith('.mp4') ? 'mp4' : 'hls',
          server: 'Miner · ' + label,
          language: 'en',
        });
    }
    for (const item of Array.isArray(result.subtitles) ? result.subtitles : [])
      if (/^https?:\/\//.test(item?.url || ''))
        subtitles.push({
          url: item.url,
          label: item.language || item.lang || 'English',
          language: item.lang || 'en',
          source: 'native',
        });
    return { sources, subtitles };
  }
  async function cineDecrypt(state, buffer, signal) {
    if (state?.responseKey && state?.aad && buffer.byteLength > 28)
      try {
        const raw = new Uint8Array(buffer),
          key = await environment.crypto.subtle.importKey(
            'raw',
            bytes(state.responseKey),
            { name: 'AES-GCM', length: 256 },
            false,
            ['decrypt'],
          ),
          plain = await environment.crypto.subtle.decrypt(
            {
              name: 'AES-GCM',
              iv: raw.slice(0, 12),
              additionalData: bytes(state.aad),
              tagLength: 128,
            },
            key,
            raw.slice(12),
          );
        return JSON.parse(new environment.TextDecoder().decode(plain));
      } catch {
        // Continuar con el descifrador alternativo cuando falla el local.
      }
    const response = await environment.fetch(ENC + '/dec-cinejoy', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: encoded(new Uint8Array(buffer)), state }),
      signal,
    });
    if (!response.ok) throw Error('No se pudo descifrar CineJoy');
    return (await response.json()).result;
  }
  async function cineServer(server, media, episode, signal) {
    const isTV = media.type === 'tv',
      target =
        WING +
        '/?' +
        new environment.URLSearchParams({
          title: 'movie',
          type: isTV ? 'series' : 'movie',
          year: '',
          imdb: '',
          tmdb: media.id,
          server,
          ...(isTV ? { season: episode.season, episode: episode.episode } : {}),
        }),
      encrypted = await environment.fetch(ENC + '/enc-cinejoy?url=' + encodeURIComponent(target), {
        signal,
      });
    if (!encrypted.ok) throw Error('CineJoy no preparó ' + server);
    const setup = await encrypted.json();
    if (setup.status !== 200 || !setup.result?.data) throw Error('Respuesta inválida de CineJoy');
    const gateway = await environment.fetch(WING + '/g', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: bytes(setup.result.data),
      signal,
    });
    if (!gateway.ok) throw Error('Servidor ' + server + ' no respondió');
    const result = await cineDecrypt(setup.result.state, await gateway.arrayBuffer(), signal),
      streams = result?.data?.stream || result?.stream,
      sources = [];
    for (const item of Array.isArray(streams) ? streams : []) {
      if (item?.type === 'hls' && /^https?:\/\//.test(item.playlist || '')) {
        const url = mediaURL(item.playlist, CINE);
        if (url)
          sources.push({
            url,
            quality: server === 'Lisbon' ? '4K / 1080p' : server === 'Nebula' ? '1080p' : 'Auto',
            type: 'hls',
            server: 'CineJoy · ' + server,
            language: 'en',
          });
      } else if (item?.type === 'file' && item.qualities)
        for (const [quality, entry] of Object.entries(item.qualities)) {
          const url = mediaURL(entry?.url, CINE);
          if (url)
            sources.push({
              url,
              quality,
              type: 'mp4',
              server: 'CineJoy · ' + server,
              language: 'en',
            });
        }
    }
    return { sources, subtitles: [] };
  }
  async function cineResolve(media, episode, parent) {
    const signal = environment.AbortSignal.any([parent, environment.AbortSignal.timeout(28000)]);
    for (const server of ['Lisbon', 'Nebula', 'Athens', 'Solara'])
      try {
        const result = await cineServer(server, media, episode, signal);
        if (result.sources.length) return { success: true, provider: 'super_barbarian', ...result };
      } catch {
        // Probar el siguiente servidor; el error final se informa al agotar las opciones.
      }
    throw Error('CineJoy no devolvió fuentes activas');
  }
  async function collect(provider, media, episode, parent) {
    const timeout = environment.AbortSignal.timeout(28000),
      signal = environment.AbortSignal.any([parent, timeout]),
      key = await seed(String(media.id), signal, provider);
    const config =
      provider === 'miner'
        ? [
            ['miami', 'Miami 4K'],
            ['atlanta', 'Atlanta 1080p'],
            ['dallas', 'Dallas 1080p'],
          ]
        : [
            ['miami', 'Miami 4K'],
            ['boise', 'Boise 4K'],
          ];
    const loader = provider === 'miner' ? minerCity : valkyrieCity;
    const batch = async (cities) => {
      const pending = cities.map(async ([path, label]) => {
        const result = await loader(path, label, media, episode, key, signal);
        if (!result.sources.length) throw Error('Sin fuentes');
        return result;
      });
      const settled = Promise.allSettled(pending);
      const first = await Promise.any(pending);
      return {
        success: true,
        provider,
        ...first,
        additional: settled.then((items) =>
          items.flatMap((item) =>
            item.status === 'fulfilled' && item.value !== first ? [item.value] : [],
          ),
        ),
      };
    };
    try {
      return await batch(config);
    } catch {
      if (signal.aborted) throw signal.reason;
      if (provider !== 'miner')
        return batch([
          ['atlanta', 'Atlanta 1080p'],
          ['phoenix', 'Phoenix 1080p'],
        ]);
      throw Error('Miner no devolvió fuentes activas');
    }
  }

  async function headhunter(media, episode, parent) {
    const origin = 'https://vidlink.pro',
      signal = environment.AbortSignal.any([parent, environment.AbortSignal.timeout(18000)]);
    const encrypted = await environment.fetch(
      ENC + '/enc-vidlink?' + new environment.URLSearchParams({ text: String(media.id) }),
      { signal },
    );
    if (!encrypted.ok) throw Error('Headhunter no preparó la consulta');
    const setup = await encrypted.json();
    if (
      setup.status !== 200 ||
      typeof setup.result !== 'string' ||
      !setup.result ||
      setup.result.length > 2000
    )
      throw Error('Identificador de Headhunter inválido');
    const path =
      '/api/b/' +
      (media.type === 'tv' ? 'tv/' : 'movie/') +
      encodeURIComponent(setup.result) +
      (media.type === 'tv' ? '/' + episode.season + '/' + episode.episode : '') +
      '?multiLang=0';
    const target = origin + path,
      response = await environment.fetch(
        PROXY +
          '?' +
          new environment.URLSearchParams({
            url: target,
            ref: origin + '/',
            referer: origin + '/',
            origin,
            xpe: 'hls',
          }),
        { signal },
      );
    if (!response.ok) throw Error('Headhunter no respondió');
    const data = await response.json(),
      stream = data?.stream,
      sources = [];
    if (stream?.playlist) {
      const url = mediaURL(stream.playlist, origin);
      if (url) sources.push({ url, quality: 'Auto', type: 'hls', server: 'Headhunter' });
    }
    for (const [quality, item] of Object.entries(stream?.qualities || {})) {
      const url = mediaURL(item?.url, origin);
      if (url)
        sources.push({
          url,
          quality,
          type: 'mp4',
          server: 'Headhunter',
          codec: item?.codecName || item?.codec || '',
        });
    }
    const subtitles = (Array.isArray(stream?.captions) ? stream.captions : [])
      .map((item) => ({
        url: mediaURL(item?.url, origin),
        label: item?.language || 'Subtítulos',
        language: item?.language || '',
        source: 'native',
      }))
      .filter((item) => item.url);
    if (!sources.length) throw Error('Headhunter no devolvió fuentes activas');
    return { success: true, provider: 'headhunter', sources, subtitles };
  }
  async function resolve(provider, media, episode, parent) {
    if (provider === 'movy')
      return resolveMovySources(
        new environment.URLSearchParams({
          id: String(media.id),
          type: media.type,
          title: media.title || '',
          year: String(media.year || ''),
          season: String(episode.season),
          episode: String(episode.episode),
        }),
        parent,
        environment,
        { Accept: '*/*' },
      );
    if (provider === 'headhunter') return headhunter(media, episode, parent);
    if (provider === 'barbarian') provider = 'valkyrie';
    if (provider === 'super_barbarian') return cineResolve(media, episode, parent);
    if (!['miner', 'valkyrie'].includes(provider)) return null;
    return collect(provider, media, episode, parent);
  }
  return { resolve, _decryptMovy: decryptMovy };
}
