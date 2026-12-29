import { audit } from './activity.js';
import {
  catalogLists,
  defaultLists,
  validFeatured,
  validLists,
} from '../../shared/catalog-addons.js';
import { extractionText } from './extracted-sources.js';

const base = 'https://v3-cinemeta.strem.io';
const settingsKey = (env) =>
  'catalog_lists_' + (env.ADDONS_STORAGE_SCOPE === 'production' ? 'production' : 'preview');
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function catalogSettings(env) {
  return (await readSettings(env)).lists;
}
async function readSettings(env) {
  if (!env.DB) return { lists: defaultLists, featured: 'auto' };
  const row = await env.DB.prepare('SELECT setting_value FROM app_settings WHERE setting_key=?')
    .bind(settingsKey(env))
    .first();
  const saved = row ? JSON.parse(row.setting_value) : null;
  const raw = Array.isArray(saved) ? saved : saved?.lists;
  const lists = validLists(raw) ? raw : defaultLists;
  return { lists, featured: validFeatured(saved?.featured) ? saved.featured : 'auto' };
}

export async function editCatalog(request, env, user) {
  if (!user.isAdmin || request.headers.get('Origin') !== new URL(request.url).origin)
    return reply({ error: 'Solo para administración.' }, 403);
  if (request.method !== 'PUT') return reply({}, 405);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
    return reply({}, 415);
  const input = await extractionText(request, 1024)
    .then(JSON.parse)
    .catch(() => null);
  if (!validLists(input?.lists)) return reply({ error: 'Selección de catálogos inválida.' }, 400);
  const featured = input.featured === undefined ? 'auto' : input.featured;
  if (!validFeatured(featured)) return reply({ error: 'Lista de destacados inválida.' }, 400);
  const settings = { lists: input.lists, featured };
  await env.DB.prepare(
    `INSERT INTO app_settings (setting_key,setting_value,updated_at,updated_by) VALUES (?,?,?,?)
 ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
  )
    .bind(settingsKey(env), JSON.stringify(settings), Date.now(), user.username)
    .run();
  await audit(env.DB, user, 'Actualizó catálogos');
  return reply(settings);
}

async function read(path, signal) {
  const options = {
    signal,
    redirect: 'manual',
    headers: { Accept: 'application/json' },
    cf: { cacheTtlByStatus: { '200-299': 10800 } },
  };
  let response = await fetch(base + path, options);
  if ([301, 302, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    const next = new URL(response.headers.get('Location'), base);
    if (
      next.origin !== 'https://cinemeta-catalogs.strem.io' ||
      next.username ||
      next.password ||
      !path.startsWith('/catalog/')
    )
      throw Error('Redirección inválida');
    response = await fetch(next.href, options);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(Error('Cinemeta no disponible'), { status: response.status });
  }
  return JSON.parse(await extractionText(response, 3000000));
}

function normalize(meta, type, imdb) {
  const id = String(meta?.moviedb_id ?? '');
  if (
    !/^[1-9]\d{0,11}$/.test(id) ||
    meta.type !== type ||
    meta.id !== imdb ||
    typeof meta.name !== 'string' ||
    !meta.name.trim()
  )
    return null;
  const image = (value) =>
    typeof value === 'string' &&
    /^https:\/\/(images\.metahub\.space|image\.tmdb\.org|m\.media-amazon\.com)\//.test(value)
      ? value
      : '';
  return {
    id,
    imdb,
    type: type === 'series' ? 'tv' : 'movie',
    title: meta.name.slice(0, 220),
    year: String(meta.releaseInfo || meta.year || '').match(/^\d{4}/)?.[0] || '',
    rating: String(meta.imdbRating || '').slice(0, 5),
    ...(image(meta.logo) ? { logo: image(meta.logo) } : {}),
    poster: image(meta.poster),
    backdrop: image(meta.background),
    overview: typeof meta.description === 'string' ? meta.description.slice(0, 1600) : '',
    genres: Array.isArray(meta.genres)
      ? meta.genres.filter((g) => typeof g === 'string').slice(0, 12)
      : [],
  };
}

async function resolveList(key, q, signal) {
  const [type, id] = key.split('_');
  const extra = q ? '/search=' + encodeURIComponent(q) : '';
  const { metas } = await read('/catalog/' + type + '/' + id + extra + '.json', signal);
  if (!Array.isArray(metas)) throw Error('Catálogo inválido');
  const seen = new Set();
  const entries = metas
    .filter((m) => {
      if (m?.type !== type || !/^tt\d{5,12}$/.test(m.id) || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    })
    .slice(0, q ? 6 : 12);
  const results = [];
  let cursor = 0,
    throttled = false;
  async function worker() {
    while (!throttled && cursor < entries.length && !signal.aborted) {
      const index = cursor++,
        item = entries[index];
      try {
        const meta = item.moviedb_id
          ? item
          : (await read('/meta/' + type + '/' + item.id + '.json', signal)).meta;
        results[index] = normalize(meta, type, item.id);
      } catch (error) {
        if (error.status === 429 || error.status === 503) throttled = true;
        /* Una ficha incompleta no invalida el resto de la fila. */
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (throttled && !results.some(Boolean)) throw Error('Servicio ocupado');
  const unique = new Set();
  return results.filter((m) => m && !unique.has(m.id) && unique.add(m.id));
}

export async function catalogRoute(request, env) {
  const url = new URL(request.url);
  try {
    const settings = await readSettings(env);
    if (!url.search) return reply(settings);
    const { lists } = settings;
    const key = url.searchParams.get('list');
    const q = (url.searchParams.get('q') || '').trim();
    if (
      !Object.hasOwn(catalogLists, key) ||
      (!lists.includes(key) && (settings.featured !== key || q)) ||
      q.length > 120 ||
      [...url.searchParams.keys()].some((k) => !['list', 'q'].includes(k))
    )
      return reply({}, 400);
    const cache = globalThis.caches?.default;
    const cacheKey = new Request(url.origin + '/catalog-cache/v1/' + key);
    if (!q && cache) {
      const hit = await cache.match(cacheKey).catch(() => null);
      if (hit) return reply(await hit.json());
    }
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
    const results = await resolveList(key, q, signal);
    if (!results.length && !q) return reply({ error: 'Sin fichas disponibles' }, 502);
    if (!q && cache)
      await cache
        .put(
          cacheKey,
          Response.json(
            { results },
            {
              headers: {
                'Cache-Control':
                  results.length >= 6 ? 'public, max-age=10800' : 'public, max-age=300',
              },
            },
          ),
        )
        .catch(() => {});
    return reply({ results });
  } catch {
    return reply({ error: 'No se pudo cargar Cinemeta.' }, 502);
  }
}

export async function lookupCollectionMovie(imdb, signal) {
  const { meta } = await read('/meta/movie/' + imdb + '.json', signal);
  const film = normalize(meta, 'movie', imdb);
  if (!film || !film.year) return null;
  const { id, title, poster, year, genres } = film;
  const date = String(meta.released || '').slice(0, 10);
  return {
    id,
    imdb,
    type: 'movie',
    title,
    poster,
    year,
    genres,
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : year + '-12-31',
  };
}
