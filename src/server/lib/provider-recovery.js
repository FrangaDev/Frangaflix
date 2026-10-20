// @ts-check
import { recoverExtractedSources } from './extracted-sources.js';
// Fixed-origin extraction fallback. Never accepts a URL supplied by the client.
const ENC = 'https://enc-dec.app/api';
const origins = {
  headhunter: 'https://vidlink.pro',
  hog_rider: 'https://vidup.to',
  lavahound: 'https://vidfast.vc',
};
export async function recoverProvider(params, parent) {
  if (['miner', 'valkyrie', 'barbarian'].includes(params.get('provider')))
    return recoverExtractedSources(params, parent);
  const provider = params.get('provider'),
    origin = origins[provider];
  if (!origin) return null;
  const id = params.get('id'),
    tv = params.get('type') === 'tv',
    season = params.get('season') || '1',
    episode = params.get('episode') || '1';
  if (
    !/^\d{1,12}$/.test(id || '') ||
    (tv && ![season, episode].every((n) => /^[1-9]\d{0,3}$/.test(n)))
  )
    return null;
  const signal = AbortSignal.any([parent, AbortSignal.timeout(18000)]);
  async function request(url, options = {}) {
    const target = new URL(url);
    if (
      ![origin, 'https://enc-dec.app'].includes(target.origin) ||
      target.username ||
      target.password
    )
      throw Error('Origen de extracción no permitido');
    const response = await fetch(target, {
      ...options,
      redirect: 'error',
      signal,
      headers: { Accept: '*/*', Referer: origin + '/', Origin: origin, ...options.headers },
    });
    if (!response.ok) throw Error('Extracción HTTP ' + response.status);
    const text = await response.text();
    if (text.length > 2000000) throw Error('Respuesta de extracción demasiado grande');
    return text;
  }
  async function codec(path, text, stage) {
    const value = path.startsWith('enc-')
      ? JSON.parse(
          await request(
            ENC + '/' + path + '?' + new URLSearchParams({ text, ...(stage ? { stage } : {}) }),
          ),
        )
      : JSON.parse(
          await request(ENC + '/' + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text }),
          }),
        );
    if (value.status !== 200 || value.result == null)
      throw Error('Respuesta de extracción inválida');
    return value.result;
  }
  function mediaURL(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      return (
        'https://api.framextv.tech/api/proxy?' +
        new URLSearchParams({ url: url.href, ref: origin + '/', origin })
      );
    } catch {
      return '';
    }
  }
  function normalize(data, label) {
    const sources = [],
      stream = data?.data?.stream || data?.stream || data?.data || data;
    const add = (raw, quality, type) => {
      const url = mediaURL(raw);
      if (url) sources.push({ url, quality: quality || 'Auto', type, server: label });
    };
    if (stream?.playlist) add(stream.playlist, 'Auto', 'hls');
    for (const [quality, item] of Object.entries(stream?.qualities || {}))
      add(item?.url, quality, 'mp4');
    for (const item of Array.isArray(stream)
      ? stream
      : Array.isArray(stream?.sources)
        ? stream.sources
        : [])
      add(
        item?.url || item?.file,
        item?.quality,
        /\.mp4(?:[?#]|$)/i.test(item?.url || item?.file || '') ? 'mp4' : 'hls',
      );
    const subtitles = (
      Array.isArray(stream?.captions)
        ? stream.captions
        : Array.isArray(data?.subtitles)
          ? data.subtitles
          : []
    )
      .map((item) => ({
        url: mediaURL(item?.url || item?.file),
        label: item?.language || item?.label || 'Subtítulos',
        language: item?.language || item?.lang || '',
        source: 'native',
      }))
      .filter((item) => item.url);
    return { sources, subtitles };
  }
  if (provider === 'headhunter') {
    const encrypted = await codec('enc-vidlink', id);
    if (typeof encrypted !== 'string' || encrypted.length > 2000)
      throw Error('Identificador cifrado inválido');
    const result = normalize(
      JSON.parse(
        await request(
          origin +
            '/api/b/' +
            (tv ? 'tv/' : 'movie/') +
            encodeURIComponent(encrypted) +
            (tv ? '/' + season + '/' + episode : '') +
            '?multiLang=0',
        ),
      ),
      'Headhunter',
    );
    return result.sources.length ? { success: true, provider, ...result } : null;
  }
  const name = provider === 'hog_rider' ? 'vidup' : 'vidfast',
    page = await request(
      origin + (tv ? '/tv/' : '/movie/') + id + (tv ? '/' + season + '/' + episode : '') + '/',
    );
  const match =
    page.match(/\\"(?:en|token)\\":\\"([^"\\]+)\\"/) ||
    page.match(/"(?:en|token)"\s*:\s*"([^"\\]+)"/);
  if (!match) return null;
  const first = await codec('enc-' + name, match[1], '1');
  const post = (url, token) =>
    request(url, {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': String(token || '') },
    });
  const second = await codec('enc-' + name, await post(first.stage1, first.token), '2');
  const servers = await codec('dec-' + name, await post(second.servers, second.token));
  if (!Array.isArray(servers)) return null;
  // Try alternate internal servers; no stream probes or video downloads.
  for (const server of servers.slice(0, 4)) {
    if (signal.aborted) throw signal.reason;
    if (typeof server?.data !== 'string' || server.data.length > 2000) continue;
    try {
      const data = await codec(
          'dec-' + name,
          await post(
            second.stream.replace(/\/$/, '') + '/' + encodeURIComponent(server.data),
            second.token,
          ),
        ),
        result = normalize(data, provider === 'hog_rider' ? 'Hog Rider' : 'Lava Hound');
      if (result.sources.length) return { success: true, provider, ...result };
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return null;
}
