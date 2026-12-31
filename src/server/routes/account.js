import { liveTV } from '../lib/live-tv.js';
import { personalLists } from '../lib/personal-lists.js';
import { editCollections } from '../lib/collection-updates.js';
import { control, device, announcement } from '../lib/control.js';
import { playbackUsage } from '../lib/playback-usage.js';
import { viewingSessions, weeklyTrends } from '../lib/viewing-sessions.js';
import { sanitizePlaybackState } from '../lib/resume-state.js';
import { editCatalog } from '../lib/catalog-addons.js';
import { hash, authenticate, login, logout, changePassword } from '../lib/auth.js';
import { bodyJSON, adminRoute, adminSettingsRoute } from '../lib/account-admin.js';
import { readSettings } from '../lib/settings.js';
import { addonsEnabled, addonStatus, saveAddon } from '../lib/account-addons.js';
import { validateAddon } from '../lib/addon-streams.js';
import { isPersonalAddon } from '../../shared/personal-addons.js';
const collections = new Set(['favorites', 'history', 'watched']);
const plain = (value) => value && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit = 300) => (typeof value === 'string' ? value.slice(0, limit) : '');
const number = (value, max = 604800) =>
  Number.isFinite(Number(value)) ? Math.max(0, Math.min(max, Number(value))) : 0;
function image(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === 'image.tmdb.org' &&
      !url.username &&
      !url.password
      ? url.href
      : '';
  } catch {
    return '';
  }
}
export function sanitizeOperation(operation) {
  if (
    !plain(operation) ||
    !collections.has(operation.collection) ||
    !Number.isSafeInteger(operation.baseVersion) ||
    operation.baseVersion < 0
  )
    throw Error('Cambio no válido.');
  const pattern =
    operation.collection === 'watched'
      ? /^(movie|tv):\d{1,12}(?::\d{1,4}:\d{1,5})?$/
      : /^(movie|tv):\d{1,12}$/;
  if (typeof operation.key !== 'string' || !pattern.test(operation.key))
    throw Error('Identificador no válido.');
  let value = operation.value;
  if (value !== null) {
    if (!plain(value) || JSON.stringify(value).length > 16000) throw Error('Registro no válido.');
    if (operation.collection === 'watched') {
      value = {
        season: Math.max(1, Math.floor(number(value.season, 1000))),
        episode: Math.max(1, Math.floor(number(value.episode, 10000))),
        updated: number(value.updated, 1e14),
      };
    } else {
      if (
        !['movie', 'tv'].includes(value.type) ||
        !/^\d{1,12}$/.test(String(value.id)) ||
        operation.key !== value.type + ':' + value.id
      )
        throw Error('Título no válido.');
      value = {
        id: String(value.id),
        type: value.type,
        title: text(value.title),
        year: text(String(value.year || ''), 4),
        ...(operation.collection === 'favorites' && /^\d{4}-\d\d-\d\d$/.test(value.date)
          ? { date: value.date }
          : {}),
        ...(operation.collection === 'favorites' && value.runtime
          ? { runtime: text(value.runtime, 30) }
          : {}),
        rating: number(value.rating, 10),
        poster: image(value.poster),
        backdrop: image(value.backdrop),
        overview: text(value.overview, 6000),
        imdb: /^tt\d+$/.test(value.imdb || '') ? value.imdb : '',
        genres: Array.isArray(value.genres)
          ? value.genres
              .filter((g) => typeof g === 'string')
              .slice(0, 15)
              .map((g) => g.slice(0, 60))
          : [],
        language: text(value.language, 30),
        ...(operation.collection === 'history'
          ? {
              season: Math.max(1, Math.floor(number(value.season, 1000))),
              episode: Math.max(1, Math.floor(number(value.episode, 10000))),
              time: number(value.time),
              duration: number(value.duration),
              updated: number(value.updated, 1e14),
              completed: value.completed === true,
              upNext: value.type === 'tv' && value.upNext === true,
              dismissed: value.dismissed === true,
              playback: sanitizePlaybackState(value.playback),
            }
          : {}),
      };
    }
  }
  return {
    collection: operation.collection,
    key: operation.key,
    baseVersion: operation.baseVersion,
    value,
  };
}
const reply = (data, status = 200, extraHeaders = {}) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
async function records(db, user) {
  const { results } = await db
    .prepare(
      'SELECT collection, record_key AS key, value_json, version, deleted, updated_at AS updatedAt FROM library_records WHERE user_id = ? ORDER BY collection, record_key LIMIT 15001',
    )
    .bind(user.id)
    .all();
  if (results.length > 15000) throw Error('La biblioteca superó el límite de sincronización.');
  return results.map(({ value_json, deleted, ...row }) => ({
    ...row,
    value: deleted ? null : JSON.parse(value_json),
  }));
}
async function readBody(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) throw Error('Body required');
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) throw Error('Body too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export async function accountRoute(request, env, options) {
  try {
    const url = new URL(request.url),
      route = url.pathname;
    if (
      ![
        '/api/account/session',
        '/api/account/tv',
        '/api/account/viewings',
        '/api/account/trends',
        '/api/account/usage',
        '/api/account/lists',
        '/api/account/admin/control',
        '/api/account/library',
        '/api/account/login',
        '/api/account/logout',
        '/api/account/password',
        '/api/account/addons',
        '/api/account/admin/users',
        '/api/account/admin/settings',
        '/api/account/admin/catalog',
        '/api/account/admin/collections',
      ].includes(route)
    )
      return reply({ error: 'Ruta no encontrada.' }, 404);
    if (request.headers.get('Origin') && request.headers.get('Origin') !== url.origin)
      return reply({ error: 'Origen no permitido.' }, 403);
    if (request.headers.get('Sec-Fetch-Site') === 'cross-site')
      return reply({ error: 'Origen no permitido.' }, 403);
    if (route === '/api/account/login' || route === '/api/account/logout') {
      if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
      if (route.endsWith('/logout'))
        return reply({ ok: true }, 200, { 'Set-Cookie': await logout(request, env) });
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
        return reply({ error: 'Se requiere JSON.' }, 415);
      let credentials;
      try {
        const bytes = await readBody(request, 2048);
        credentials = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        return reply({ error: 'Solicitud no válida.' }, 400);
      }
      const result = await login(request, env, credentials, options);
      await device(request, env.DB, await hash(result.cookie.split(';')[0].split('=')[1])).catch(
        () => {},
      );
      return reply({ user: result.user }, 200, { 'Set-Cookie': result.cookie });
    }
    if (route === '/api/account/tv')
      return await liveTV(request, env, await authenticate(request, env, options), reply);
    if (route === '/api/account/password') {
      if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
      if (request.headers.get('Origin') !== url.origin)
        return reply({ error: 'Origen no permitido.' }, 403);
      const user = await authenticate(request, env, options);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
        return reply({ error: 'Se requiere JSON.' }, 415);
      let body;
      try {
        body = JSON.parse(new TextDecoder().decode(await readBody(request, 4096)));
      } catch {
        return reply({ error: 'Solicitud no válida.' }, 400);
      }
      return reply({ ok: true, signedOut: true }, 200, {
        'Set-Cookie': await changePassword(request, env, user, body, options),
      });
    }
    if (route === '/api/account/admin/users')
      return await adminRoute(request, env, await authenticate(request, env, options));
    if (route === '/api/account/admin/collections')
      return await editCollections(request, env, await authenticate(request, env, options));
    if (route === '/api/account/admin/catalog')
      return await editCatalog(request, env, await authenticate(request, env, options));
    if (route === '/api/account/admin/settings')
      return await adminSettingsRoute(request, env, await authenticate(request, env, options));
    if (route === '/api/account/addons') {
      const user = await authenticate(request, env, options);
      if (!addonsEnabled(env))
        return reply({ error: 'Los complementos están pendientes de configuración.' }, 503);
      if (request.method === 'GET') return reply(await addonStatus(env, user));
      if (request.method !== 'PUT') return reply({ error: 'Método no permitido.' }, 405);
      if (request.headers.get('Origin') !== url.origin)
        return reply({ error: 'Origen no permitido.' }, 403);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
        return reply({ error: 'Se requiere JSON.' }, 415);
      let input;
      try {
        input = JSON.parse(new TextDecoder().decode(await readBody(request, 4096)));
      } catch {
        return reply({ error: 'Solicitud no válida.' }, 400);
      }
      if (
        !isPersonalAddon(input?.provider) ||
        !(input.url === null || typeof input.url === 'string')
      )
        return reply({ error: 'Complemento o enlace no válido.' }, 400);
      const config =
        input.url === null
          ? null
          : await validateAddon(input.provider, input.url, request.signal, env.AIOSTREAMS_HOSTS);
      request.signal.throwIfAborted();
      await saveAddon(env, user, input.provider, config);
      return reply(await addonStatus(env, user));
    }
    if (route === '/api/account/admin/control')
      return await control(
        request,
        env,
        await authenticate(request, env, options),
        bodyJSON,
        reply,
      );
    if (route === '/api/account/lists')
      return await personalLists(
        request,
        env.DB,
        await authenticate(request, env, options),
        readBody,
        reply,
      );
    if (route === '/api/account/usage')
      return await playbackUsage(
        request,
        env.DB,
        await authenticate(request, env, options),
        readBody,
        reply,
      );
    if (route === '/api/account/viewings') {
      const viewer = await authenticate(request, env, options);
      return await viewingSessions(request, env.DB, viewer, readBody, reply);
    }
    if (
      request.method !== 'GET' &&
      !(route === '/api/account/library' && request.method === 'PATCH')
    )
      return reply({ error: 'Método no permitido.' }, 405);
    const user = await authenticate(request, env, options);
    if (route === '/api/account/trends') return reply({ items: await weeklyTrends(env.DB) });
    if (route === '/api/account/session') {
      await device(request, env.DB).catch(() => {});
      const { frameProxy } = await readSettings(env);
      const notice = await announcement(env.DB).catch(() => null);
      return reply({ user, settings: { frameProxy, ...(notice ? { announcement: notice } : {}) } });
    }
    if (request.method === 'GET') {
      if (url.searchParams.get('presence') === '1') {
        const [list, notice] = await Promise.all([
          records(env.DB, user),
          announcement(env.DB).catch(() => undefined),
          device(request, env.DB).catch(() => {}),
        ]);
        return reply({ records: list, announcement: notice });
      }
      return reply({ records: await records(env.DB, user) });
    }
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
      return reply({ error: 'Se requiere JSON.' }, 415);
    let bytes;
    try {
      bytes = await readBody(request, 256000);
    } catch {
      return reply({ error: 'Demasiados datos o solicitud incompleta.' }, 413);
    }
    let operations;
    try {
      const body = JSON.parse(new TextDecoder().decode(bytes));
      if (!Array.isArray(body.operations) || !body.operations.length || body.operations.length > 50)
        throw Error('Lote no válido.');
      operations = body.operations.map(sanitizeOperation);
      if (new Set(operations.map((op) => op.collection + '|' + op.key)).size !== operations.length)
        throw Error('Cambios duplicados.');
    } catch (error) {
      return reply({ error: error.message || 'Cambios no válidos.' }, 400);
    }
    const now = Date.now();
    const statements = operations.map((op) =>
      env.DB.prepare(
        `
      INSERT INTO library_records (user_id, collection, record_key, value_json, version, deleted, updated_at)
      SELECT ?, ?, ?, ?, 1, ?, ? WHERE ? = 0 OR EXISTS (
        SELECT 1 FROM library_records WHERE user_id = ? AND collection = ? AND record_key = ? AND version = ?
      )
      ON CONFLICT(user_id, collection, record_key) DO UPDATE SET
        value_json = excluded.value_json, version = library_records.version + 1,
        deleted = excluded.deleted, updated_at = excluded.updated_at
      WHERE library_records.version = ?
    `,
      ).bind(
        user.id,
        op.collection,
        op.key,
        op.value === null ? null : JSON.stringify(op.value),
        op.value === null ? 1 : 0,
        now,
        op.baseVersion,
        user.id,
        op.collection,
        op.key,
        op.baseVersion,
        op.baseVersion,
      ),
    );
    const result = await env.DB.batch(statements);
    const conflicts = operations
      .filter((op, index) => !result[index].meta.changes)
      .map((op) => ({ collection: op.collection, key: op.key }));
    return reply({ records: await records(env.DB, user), conflicts });
  } catch (error) {
    return reply(
      {
        error: error.status ? error.message : 'No se pudo sincronizar la biblioteca.',
        ...(error.code ? { code: error.code } : {}),
      },
      error.status || 503,
    );
  }
}
