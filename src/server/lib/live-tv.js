import { nautaCatalog, nautaStream } from './nauta-tv.js';
import { adminUsernames } from './auth.js';
import { bodyJSON } from './account-admin.js';
import { playbackBlock } from './control.js';
import { channel, webAddress } from '../../shared/live-tv.js';

const encoder = new TextEncoder();
async function seal(env, scope, data, read = false) {
  const secret = env.ADDONS_ENCRYPTION_KEY;
  if (!/^[a-f0-9]{64}$/i.test(secret))
    throw Object.assign(Error('Falta configurar el cifrado de TV.'), { status: 503 });
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(secret.match(/../g), (x) => parseInt(x, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
  const packed = read ? Uint8Array.from(atob(data), (x) => x.charCodeAt(0)) : null;
  const iv = read ? packed.slice(0, 12) : crypto.getRandomValues(new Uint8Array(12));
  const algo = { name: 'AES-GCM', iv, additionalData: encoder.encode(scope) };
  if (read)
    return JSON.parse(
      new TextDecoder().decode(await crypto.subtle.decrypt(algo, key, packed.slice(12))),
    );
  const bytes = new Uint8Array(
    await crypto.subtle.encrypt(algo, key, encoder.encode(JSON.stringify(data))),
  );
  let str = String.fromCharCode(...iv);
  for (let i = 0; i < bytes.length; i += 8192)
    str += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(str);
}
const listId = /^[a-f0-9]{24}$/;
const channelId = /^[a-f0-9]{24}:\d{1,5}$/;
export async function liveTV(request, env, user, reply) {
  const db = env.DB,
    prefix = env.ADDONS_STORAGE_SCOPE === 'production' ? 'tv:p:' : 'tv:v:';
  const read = async (key) =>
    JSON.parse(
      (
        await db
          .prepare('SELECT setting_value FROM app_settings WHERE setting_key=?')
          .bind(prefix + key)
          .first()
      )?.setting_value || 'null',
    );
  const save = (key, value) =>
    db
      .prepare(
        'INSERT OR REPLACE INTO app_settings(setting_key,setting_value,updated_at,updated_by) VALUES(?,?,?,?)',
      )
      .bind(prefix + key, JSON.stringify(value), Date.now(), user.id);
  const remove = (key) =>
    db.prepare('DELETE FROM app_settings WHERE setting_key=?').bind(prefix + key);
  const fail = (error = 'Datos de TV no válidos.', status = 400) => reply({ error }, status);
  const admin = user.isAdmin === true;
  if (!admin && !(await read('allow:' + user.id)))
    return fail('Tu cuenta todavía no tiene acceso a TV en vivo.', 403);
  const params = new URL(request.url).searchParams;
  const prefs = 'prefs:' + user.id;
  if (request.method === 'GET') {
    const id = params.get('play');
    if (id) {
      if (!channelId.test(id)) return fail();
      const [source, index] = id.split(':');
      const block = await playbackBlock(request, env, user, 'iptv');
      if (block) return fail(block, 403);
      if (params.get('dual') === '1') {
        const limit = await db
          .prepare('SELECT simultaneous FROM user_limits WHERE user_id=?')
          .bind(user.id)
          .first();
        if (limit?.simultaneous === 1) return fail('Tu cuenta está limitada a una pantalla.', 403);
      }
      const key = 'list:' + source,
        list = await read(key);
      if (!list?.channels[index]) return fail('Canal no disponible.', 404);
      const urls = await seal(env, prefix + key, list.sealed, true);
      if (list.kind === 'nauta')
        return reply({ url: await nautaStream(urls, index, request.signal) });
      return reply({ url: urls[index] });
    }
    if (params.has('guide')) {
      const key = params.get('guide');
      if (!listId.test(key)) return fail();
      return reply({ events: (await read('guide:' + key)) || [] });
    }
    const lists = (
      await db
        .prepare(
          'SELECT setting_key,setting_value FROM app_settings WHERE setting_key GLOB ? ORDER BY updated_at',
        )
        .bind(prefix + 'list:*')
        .all()
    ).results.map((row) => {
      const { name, channels, epg, programs } = JSON.parse(row.setting_value);
      return { id: row.setting_key.split(':').at(-1), name, channels, epg, programs };
    });
    const users = admin
      ? (
          await db
            .prepare(
              "SELECT a.id,a.username,coalesce(s.setting_value,'false') AS allowed FROM accounts a LEFT JOIN app_settings s ON s.setting_key=?||a.id WHERE a.active=1 ORDER BY a.username",
            )
            .bind(prefix + 'allow:')
            .all()
        ).results.map((a) => ({
          ...a,
          admin: adminUsernames(env).has(a.username),
          allowed: a.allowed === 'true',
        }))
      : undefined;
    return reply({ admin, username: user.username, lists, users, ...(await read(prefs)) });
  }
  if (request.method !== 'PUT') return fail('Método no permitido.', 405);
  const data = await bodyJSON(request, admin ? 1250000 : 18000).catch(() => null);
  if (!data) return fail('Datos inválidos o demasiado grandes. Dividí la lista o reducí la guía.');
  if (data.action === 'prefs') {
    const clean = (arr, n) =>
      Array.isArray(arr)
        ? [...new Set(arr.filter((x) => typeof x === 'string' && channelId.test(x)))].slice(0, n)
        : [];
    await save(prefs, {
      favorites: clean(data.favorites, 400),
      recent: clean(data.recent, 30),
    }).run();
  } else if (!admin) return fail('Solo administración.', 403);
  else if (data.action === 'nauta') {
    const catalog = await nautaCatalog(data.manifest, data.choice, request.signal, data.expected);
    if (catalog.catalogs) return reply(catalog);
    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 24),
      key = 'list:' + id;
    const sealed = await seal(env, prefix + key, {
      manifest: data.manifest.trim(),
      refs: catalog.refs,
    });
    const value = {
      kind: 'nauta',
      sealed,
      channels: catalog.channels,
      name: catalog.name,
      programs: 0,
      epg: '',
    };
    if (encoder.encode(JSON.stringify(value)).length > 1750000)
      return fail('El catálogo es demasiado grande. Elegí una categoría más chica.');
    await save(key, value).run();
    return reply({ success: true, count: catalog.channels.length });
  } else if (data.action === 'access') {
    const account = await db
      .prepare('SELECT id FROM accounts WHERE id=? AND active=1')
      .bind(String(data.id))
      .first();
    if (!account || typeof data.allowed !== 'boolean') return fail();
    await save('allow:' + account.id, data.allowed).run();
  } else if (data.action === 'delete' && listId.test(data.id)) {
    await db.batch([remove('list:' + data.id), remove('guide:' + data.id)]);
  } else if (data.action === 'guide' && listId.test(data.id)) {
    const events = validEvents(data);
    if (!events.length) return fail('Guía sin horarios válidos.');
    const key = 'list:' + data.id;
    const list = await read(key);
    if (!list) return fail('Lista no disponible.', 404);
    await db.batch([
      db
        .prepare(
          "UPDATE app_settings SET setting_value=json_set(setting_value,'$.epg','','$.programs',?),updated_at=?,updated_by=? WHERE setting_key=?",
        )
        .bind(events.length, Date.now(), user.id, prefix + key),
      save('guide:' + data.id, events),
    ]);
  } else if (data.action === 'import') {
    const name = String(data.name || '')
      .trim()
      .slice(0, 60);
    const items = Array.isArray(data.channels) ? data.channels.map(channel) : [];
    if (!name || !items.length || items.length > 5000 || items.some((x) => !x))
      return fail('Revisá el nombre, los canales HTTPS y el máximo de 5000 por lista.');
    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 24),
      key = 'list:' + id;
    const sealed = await seal(
      env,
      prefix + key,
      items.map((x) => x.url),
    );
    const channels = items.map((item) => {
      delete item.url;
      return item;
    });
    const events = validEvents(data);
    const writes = [
      save(key, { name, channels, sealed, epg: webAddress(data.epg), programs: events.length }),
    ];
    if (events.length) writes.push(save('guide:' + id, events));
    await db.batch(writes);
  } else return fail();
  return reply({ success: true });
}

function validEvents(data) {
  const events = Array.isArray(data.events)
    ? data.events.filter(
        (e) =>
          Array.isArray(e) &&
          e.length === 5 &&
          typeof e[0] === 'string' &&
          Number.isSafeInteger(e[1]) &&
          Number.isSafeInteger(e[2]) &&
          e[2] > e[1] &&
          typeof e[3] === 'string' &&
          typeof e[4] === 'string',
      )
    : [];
  return events;
}
