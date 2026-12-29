import { movieGroups } from '../../shared/movie-groups.js';
import { canSync, mergeCollections } from '../../shared/collection-updates.js';
import { discoveryTitles, readDiscoveryText } from '../../shared/discovery-catalog.js';
import { lookupCollectionMovie } from './catalog-addons.js';
import { extractionText } from './extracted-sources.js';
import { audit } from './activity.js';

const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error, status = 400) => reply({ error }, status);
const prefix = (env) =>
  'collections-' + (env.ADDONS_STORAGE_SCOPE === 'production' ? 'prod' : 'preview') + '-';
const day = 86400000;
let library;
function base() {
  return (library ??= movieGroups());
}
async function read(env, id) {
  const key = prefix(env) + id;
  const row = await env.DB.prepare('SELECT setting_value FROM app_settings WHERE setting_key=?')
    .bind(key)
    .first();
  return row?.setting_value || null;
}
async function save(env, patch, previous, author) {
  const key = prefix(env) + patch.id;
  const data = JSON.stringify(patch);
  if (data.length > 100000) return fail('La colección es demasiado grande.');
  const result = await env.DB.prepare(
    `INSERT INTO app_settings(setting_key,setting_value,updated_at,updated_by) VALUES(?,?,?,?)
 ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE app_settings.setting_value=?`,
  )
    .bind(key, data, Date.now(), author, previous)
    .run();
  if (!result.meta.changes) return fail('La colección se modificó. Volvé a cargarla.', 409);
  return reply({ patch });
}
export async function discoverSequels(group, signal) {
  const read = async (path) =>
    JSON.parse(
      await readDiscoveryText(
        await fetch('https://db.wecollege.net/3/' + path + '?language=es-ES', {
          signal,
          redirect: 'error',
          headers: { Accept: 'application/json' },
        }),
      ),
    );
  const last = group.items.at(-1);
  const seed = await read('movie/' + last.id);
  const id = seed.belongs_to_collection?.id;
  if (!Number.isSafeInteger(id) || id <= 0) return [];
  const collection = await read('collection/' + id);
  if (collection.id !== id || !Array.isArray(collection.parts)) throw Error('Colección inválida');
  const ids = new Set(collection.parts.map((p) => String(p.id)));
  if (!group.items.every((m) => ids.has(m.id))) return [];
  const candidates = collection.parts.filter(
    (p) =>
      p.release_date > last.date &&
      /^\d{4}-\d{2}-\d{2}$/.test(p.release_date) &&
      !group.items.some((m) => String(p.id) === m.id),
  );
  return discoveryTitles(candidates, 'movie').filter(
    (m) => m.type === 'movie' && m.date && m.title,
  );
}
async function sync(env, group, patch, previous, signal, force) {
  const now = Date.now();
  if (!force && (patch.checked > now - day || patch.retryAt > now)) return reply({ patch });
  try {
    const titles = await discoverSequels(
      group,
      AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    );
    const known = new Map((patch.automatic || []).map((m) => [m.id, m]));
    for (const title of titles) known.set(title.id, title);
    patch.automatic = [...known.values()];
    patch.checked = now;
    delete patch.retryAt;
  } catch {
    if (signal.aborted) return fail('Consulta cancelada.', 502);
    patch.retryAt = now + 900000;
    await save(env, patch, previous, 'catalog');
    return fail('No se pudo verificar la saga. Se conservan los títulos anteriores.', 502);
  }
  return save(env, patch, previous, 'catalog');
}
export async function collectionRoute(request, env) {
  if (!env.DB) return reply({ changes: [] });
  const id = new URL(request.url).searchParams.get('id');
  if (!id) {
    const { results } = await env.DB.prepare(
      'SELECT setting_value FROM app_settings WHERE setting_key LIKE ?',
    )
      .bind(prefix(env) + '%')
      .all();
    return reply({ changes: results.map((row) => JSON.parse(row.setting_value)) });
  }
  const group = base().find((g) => g.id === id);
  if (!canSync(group)) return fail('Colección manual.');
  const previous = await read(env, id);
  const patch = previous ? JSON.parse(previous) : { id };
  if (patch.hidden) return reply({ patch });
  return sync(env, group, patch, previous, request.signal, false);
}
export async function editCollections(request, env, user) {
  if (!user?.isAdmin || request.headers.get('Origin') !== new URL(request.url).origin)
    return fail('Acceso restringido.', 403);
  if (request.method !== 'PUT') return fail('Método no permitido.', 405);
  if (!request.headers.get('Content-Type')?.startsWith('application/json'))
    return fail('Se requiere JSON.', 415);
  const input = await extractionText(request, 4096)
    .then(JSON.parse)
    .catch(() => null);
  if (!input || typeof input.id !== 'string' || !/^[a-z0-9-]{1,60}$/.test(input.id))
    return fail('Identificador inválido.');
  const { id, action } = input;
  const original = base().find((g) => g.id === id);
  const previous = await read(env, id);
  const patch = previous ? JSON.parse(previous) : { id };
  if (!original && !previous && (!id.startsWith('custom-') || action !== 'save'))
    return fail('No existe la colección.');
  if (action === 'sync' && canSync(original))
    return sync(env, original, patch, previous, request.signal, true);
  if (action === 'hide') patch.hidden = true;
  else if (action === 'restore') patch.hidden = false;
  else if (action === 'save') {
    if (
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.length > 90 ||
      typeof input.category !== 'string' ||
      !input.category.trim() ||
      input.category.length > 48
    )
      return fail('Revisá el nombre y la categoría.');
    patch.name = input.name.trim();
    patch.category = input.category.trim();
    if (input.imdb) {
      if (!/^tt\d{7,9}$/.test(input.imdb)) return fail('El código IMDb comienza con tt.');
      let film = base()
        .flatMap((g) => g.items)
        .find((m) => m.imdb === input.imdb);
      if (!film)
        try {
          film = await lookupCollectionMovie(input.imdb, AbortSignal.timeout(8000));
        } catch {
          return fail('No se pudo consultar la película.', 502);
        }
      if (!film) return fail('No se encontró la película.');
      patch.removed = (patch.removed || []).filter((key) => key !== film.id);
      patch.added ??= [];
      if (!patch.added.some((m) => m.id === film.id)) patch.added.push(film);
    }
  } else if (action === 'remove' && /^\d{1,12}$/.test(input.film)) {
    patch.removed = [...new Set([...(patch.removed || []), input.film])];
  } else return fail('Acción no válida.');
  if (!patch.hidden && !mergeCollections(original ? [original] : [], [patch]).length)
    return fail('La colección debe contener al menos una película.');
  const response = await save(env, patch, previous, user.username);
  if (response.ok) await audit(env.DB, user, 'Actualizó colecciones');
  return response;
}
