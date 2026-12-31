import { webAddress } from '../../shared/live-tv.js';
import { extractionText } from './extracted-sources.js';

const host = 'https://nautatv.kozow.com';
function invalid(message, status = 422) {
  throw Object.assign(new Error(message), { status });
}
function connection(value, signal) {
  const match =
    typeof value === 'string' &&
    /^https:\/\/nautatv\.kozow\.com\/u\/([A-Za-z0-9_-]{8,512})\/manifest\.json$/.exec(value.trim());
  if (!match) invalid('Usá la URL HTTPS del manifiesto personal de NautaTV.', 400);
  const secret = match[1],
    base = host + '/u/' + secret + '/';
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(24000)]);
  async function read(path, stage) {
    let response;
    try {
      response = await fetch(base + path, {
        // Workers solo admite manual o follow. Nunca reenviar la ruta personal.
        redirect: 'manual',
        headers: { Accept: 'application/json' },
        signal: timeout,
      });
    } catch {
      if (timeout.aborted)
        invalid('Se agotó el tiempo de consulta de NautaTV en ' + stage + '.', 504);
      invalid('No se recibió una respuesta de red de NautaTV al consultar ' + stage + '.', 502);
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status >= 300 && response.status < 400)
        invalid(
          'NautaTV redirigió la consulta de ' +
            stage +
            ' (HTTP ' +
            response.status +
            '). Revisá que el manifiesto sea la dirección definitiva.',
          502,
        );
      invalid('NautaTV devolvió HTTP ' + response.status + ' al consultar ' + stage + '.', 502);
    }
    try {
      return JSON.parse(await extractionText(response, 3000000));
    } catch {
      invalid(
        'NautaTV no devolvió JSON válido dentro del límite de 3 MB al consultar ' + stage + '.',
        502,
      );
    }
  }
  const safe = (value) => {
    if (typeof value !== 'string' || value.includes(secret)) return '';
    return value.trim();
  };
  return { read, safe };
}
function part(value) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.length > 400 ||
    value === '.' ||
    value === '..' ||
    /[\x00-\x1f]/.test(value)
  )
    invalid('Identificador de NautaTV no válido.');
  return encodeURIComponent(value);
}
async function options(conn) {
  const data = await conn.read('manifest.json', 'el manifiesto');
  const options = [];
  for (const c of Array.isArray(data?.catalogs) ? data.catalogs : []) {
    if (!c?.id || !c.type || typeof c.id !== 'string' || typeof c.type !== 'string') continue;
    const extra = Array.isArray(c.extra) ? c.extra : [];
    if (extra.some((e) => e?.isRequired && e.name !== 'genre')) continue;
    const genre = extra.find((e) => e?.name === 'genre');
    const genres = Array.isArray(genre?.options)
      ? genre.options.filter((x) => typeof x === 'string' && conn.safe(x))
      : [];
    const label = conn.safe(c.name) || conn.safe(c.type) || 'Canales';
    const add = (group) =>
      options.push({
        name: (label + (group ? ' · ' + group : '')).slice(0, 90),
        type: c.type,
        id: c.id,
        group,
        skip: extra.some((e) => e?.name === 'skip'),
      });
    if (!genre?.isRequired) add('');
    for (const g of genres) add(g);
  }
  if (!options.length) invalid('El manifiesto no anuncia catálogos compatibles con TV.');
  return options;
}
export async function nautaCatalog(value, choice, signal, expected) {
  const conn = connection(value, signal),
    catalogs = await options(conn);
  if (choice === undefined) return { catalogs: catalogs.map((c) => c.name) };
  const selected = catalogs[choice];
  if (!Number.isInteger(choice) || !selected) invalid('Elegí un catálogo de NautaTV.');
  if (expected !== selected.name)
    invalid('El catálogo cambió. Consultá otra vez antes de publicar.', 409);
  const channels = [],
    refs = [],
    seen = new Set();
  let skip = 0;
  for (let page = 0; page < 20; page++) {
    const extras = new URLSearchParams();
    if (selected.group) extras.set('genre', selected.group);
    if (skip) extras.set('skip', skip);
    const path =
      'catalog/' +
      part(selected.type) +
      '/' +
      part(selected.id) +
      (extras.size ? '/' + extras.toString().replaceAll('+', '%20') : '') +
      '.json';
    const result = await conn.read(path, 'los canales');
    if (!Array.isArray(result?.metas))
      invalid('El catálogo de NautaTV no devolvió una lista de canales.');
    const before = channels.length;
    for (const item of result.metas) {
      const name = conn.safe(item?.name).slice(0, 120),
        type = item?.type || selected.type;
      if (!name || typeof item.id !== 'string' || typeof type !== 'string') continue;
      const ref = part(type) + '/' + part(item.id);
      if (seen.has(ref)) continue;
      seen.add(ref);
      const genre = Array.isArray(item.genres) ? item.genres[0] : item.genre;
      channels.push({
        name,
        group: (conn.safe(genre) || selected.group || selected.name).slice(0, 70),
        guide: conn.safe(item.tvgId || item['tvg-id']).slice(0, 150),
        language: conn.safe(item.language).slice(0, 45),
        logo: webAddress(conn.safe(item.logo || item.poster)),
      });
      refs.push(ref);
      if (channels.length > 5000) invalid('Elegí una categoría con hasta 5000 canales.');
    }
    skip += result.metas.length;
    if (!selected.skip || before === channels.length || channels.length >= 5000) break;
  }
  if (!channels.length) invalid('El catálogo elegido no tiene canales identificables.');
  return { name: 'NautaTV · ' + selected.name, channels, refs };
}
export async function nautaStream(config, index, signal) {
  const conn = connection(config.manifest, signal);
  const ref = config.refs[index];
  if (!ref) invalid('Canal de NautaTV no disponible.', 404);
  const result = await conn.read('stream/' + ref + '.json', 'la señal');
  const links = [];
  for (const item of Array.isArray(result?.streams) ? result.streams : []) {
    if (item?.behaviorHints?.proxyHeaders || item?.externalUrl || item?.infoHash) continue;
    const url = webAddress(conn.safe(item?.url));
    if (url && !/\.(?:html?|torrent|mkv|ts)(?:[?#]|$)/i.test(url)) links.push(url);
  }
  const url = links.find((x) => /\.m3u8(?:[?#]|$)/i.test(x)) || links[0];
  if (!url)
    invalid(
      'NautaTV no entregó una señal HTTPS directa compatible sin credenciales del manifiesto.',
    );
  return url;
}
