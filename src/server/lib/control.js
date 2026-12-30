import { viewingPage } from './viewing-sessions.js';
import { usesTorBoxTransport } from '../../shared/personal-addons.js';
import { quotaProviders } from '../../shared/quotas.js';
import { ownedGrants } from './addon-shares.js';
import { audit, activity } from './activity.js';
import { hash, sessionToken, randomHex } from './auth.js';
const token = (request) => hash(sessionToken(request));
export async function device(request, db, session) {
  const agent = request.headers.get('User-Agent') || '';
  const os =
    /Android|iPhone|iPad|Windows|Macintosh|Linux/i.exec(agent)?.[0] || 'Sistema desconocido';
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Firefox|Chrome|Safari/i.exec(agent)?.[0] || 'Navegador';
  await db
    .prepare(
      'INSERT INTO session_devices VALUES(?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET seen=excluded.seen,label=excluded.label',
    )
    .bind(session ?? (await token(request)), randomHex(16), os + ' · ' + browser, Date.now())
    .run();
}
export async function announcement(db) {
  const row = await db
    .prepare(
      'SELECT setting_value AS message, updated_at AS revision FROM app_settings WHERE setting_key=?',
    )
    .bind('announcement')
    .first();
  return row?.message ? { message: row.message, revision: row.revision } : null;
}
export async function control(request, env, user, bodyJSON, reply) {
  const db = env.DB;
  if (!user.isAdmin) return reply({ error: 'Solo administradores.' }, 403);
  if (request.method === 'GET') {
    const now = Date.now();
    if (new URL(request.url).searchParams.has('announcement'))
      return reply({ announcement: await announcement(db) });
    const local = new Date(now - 10800000);
    const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) / 86400000;
    const today = Math.floor(local.getTime() / 86400000);
    const params = new URL(request.url).searchParams;
    const viewer = params.get('viewings');
    if (viewer !== null) {
      if (!viewer || viewer.length > 128) return reply({ error: 'Cuenta no válida.' }, 400);
      return viewingPage(request, db, viewer, reply, params.get('q') || '');
    }
    const member = params.get('activity');
    if (member !== null) {
      if (!member || member.length > 128) return reply({ error: 'Cuenta no válida.' }, 400);
      const { results } = await db
        .prepare(
          `SELECT day,SUM(seconds) AS seconds,SUM(estimated_bytes) AS bytes,SUM(failures) AS failures
        FROM playback_usage WHERE user_id=? AND day BETWEEN ? AND ? GROUP BY day ORDER BY day`,
        )
        .bind(member, today - 92, today)
        .all();
      return reply({ day: today, series: results });
    }
    const users = (
      await db
        .prepare(
          `SELECT a.id,a.username,q.setting_value AS quotas,COALESCE(u.seconds30,0) AS seconds30,COALESCE(u.errors30,0) AS errors30,COALESCE(u.days30,0) AS days30,COALESCE(u.today,0) AS today,COALESCE(u.baseline,0) AS baseline,COALESCE(u.activeDays,0) AS activeDays,COALESCE(u.latinobrid,0) AS latinobrid,COALESCE(u.aiostreams,0) AS aiostreams,COALESCE(u.used,0) AS used,COALESCE(u.bytes,0) AS bytes,COALESCE(l.simultaneous,0) AS simultaneous,COALESCE(l.monthly,0) AS monthly
          FROM accounts a LEFT JOIN app_settings q ON q.setting_key='quota:'||a.id LEFT JOIN user_limits l ON l.user_id=a.id LEFT JOIN (
            SELECT user_id,
 SUM(CASE WHEN day>=? THEN seconds ELSE 0 END) AS seconds30,
 SUM(CASE WHEN day>=? THEN failures ELSE 0 END) AS errors30,
 COUNT(DISTINCT CASE WHEN day>=? AND seconds>0 THEN day END) AS days30,
 SUM(CASE WHEN day=? THEN estimated_bytes ELSE 0 END) AS today,
 SUM(CASE WHEN day BETWEEN ? AND ? THEN estimated_bytes ELSE 0 END) AS baseline,
 COUNT(DISTINCT CASE WHEN day BETWEEN ? AND ? AND estimated_bytes>0 THEN day END) AS activeDays,
 SUM(CASE WHEN day>=? AND provider='latinobrid' THEN estimated_bytes ELSE 0 END) AS latinobrid,
 SUM(CASE WHEN day>=? AND provider='aiostreams' THEN estimated_bytes ELSE 0 END) AS aiostreams,
 SUM(CASE WHEN day>=? THEN estimated_bytes ELSE 0 END) AS used,SUM(CASE WHEN day>=? THEN estimated_bytes ELSE 0 END) AS bytes FROM playback_usage WHERE day>=? GROUP BY user_id
          ) u ON u.user_id=a.id ORDER BY username`,
        )
        .bind(
          today - 29,
          today - 29,
          today - 29,
          today,
          today - 7,
          today - 1,
          today - 7,
          today - 1,
          day,
          day,
          day,
          today - 29,
          Math.min(day, today - 29),
        )
        .all()
    ).results;
    for (const u of users) {
      u.quotas = JSON.parse(u.quotas || '{}');
      u.torboxUsed = u.latinobrid + u.aiostreams;
    }
    const devices = (
      await db
        .prepare(
          'SELECT s.user_id AS id,d.device_id AS device,d.label,d.seen,s.token_hash=? AS current FROM account_sessions s LEFT JOIN session_devices d ON s.token_hash=d.token_hash WHERE s.expires_at>? ORDER BY d.seen DESC',
        )
        .bind(await token(request), now)
        .all()
    ).results;
    const globalGB =
      Number(
        (
          await db
            .prepare("SELECT setting_value FROM app_settings WHERE setting_key='global-torbox'")
            .first()
        )?.setting_value,
      ) || 0;
    if (new URL(request.url).searchParams.get('devices') === '1')
      return reply({ users, devices, globalGB });
    const top = (
      await db
        .prepare(
          'SELECT * FROM (SELECT media_type AS type,MAX(title) AS title, COUNT(*) AS views,ROW_NUMBER() OVER(PARTITION BY media_type ORDER BY COUNT(*) DESC) AS pos FROM viewing_sessions WHERE started_at>=? GROUP BY media_type,media_id) WHERE pos<=10 ORDER BY pos',
        )
        .bind(now - 30 * 86400000)
        .all()
    ).results;
    const [stats, shares, breakdown] = await Promise.all([
      activity(db, now),
      ownedGrants(env, user),
      db
        .prepare(
          `SELECT a.username,u.provider,SUM(u.estimated_bytes) AS bytes,SUM(u.seconds) AS seconds,SUM(u.failures) AS failures,MAX(u.last_error) AS lastError FROM playback_usage u JOIN accounts a ON a.id=u.user_id WHERE u.day>=? GROUP BY u.user_id,u.provider ORDER BY bytes DESC`,
        )
        .bind(today - 29)
        .all(),
    ]);
    return reply({
      users,
      devices,
      globalGB,
      top,
      breakdown: breakdown.results,
      ...stats,
      shares,
      queryMs: Date.now() - now,
    });
  }
  if (request.method !== 'PUT' || request.headers.get('Origin') !== new URL(request.url).origin)
    return reply({ error: 'Operación no permitida.' }, 403);
  const data = await bodyJSON(request).catch(() => null);
  if (data?.action === 'global-torbox' || data?.action === 'stop-player') {
    const stop = data.action === 'stop-player';
    if (stop) {
      if (
        typeof data.id !== 'string' ||
        typeof data.player !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(data.player) ||
        !(await db
          .prepare('SELECT 1 FROM active_players WHERE user_id=? AND player=? AND expires>?')
          .bind(data.id, data.player, Date.now())
          .first())
      )
        return reply({ error: 'La reproducción ya no está activa.' }, 409);
    } else if (!Number.isInteger(data.gb) || data.gb < 0 || data.gb > 1000000)
      return reply({ error: 'Tope no válido.' }, 400);
    await db
      .prepare(
        'INSERT OR REPLACE INTO app_settings(setting_key,setting_value,updated_at,updated_by) VALUES(?,?,?,?)',
      )
      .bind(
        stop ? 'stop:' + data.player : 'global-torbox',
        stop ? data.id : String(data.gb),
        Date.now(),
        user.username,
      )
      .run();
    await audit(
      db,
      user,
      stop ? 'Detuvo una reproducción' : 'Actualizó la cuota global de TorBox',
      stop ? data.id : null,
    );
    return reply({ ok: true });
  }
  if (data?.action === 'announcement') {
    if (typeof data.message !== 'string' || data.message.length > 280)
      return reply({ error: 'El anuncio admite hasta 280 caracteres.' }, 400);
    const message = data.message.trim(),
      now = Date.now();
    await db.batch([
      db
        .prepare(
          `INSERT INTO app_settings(setting_key,setting_value,updated_at,updated_by) VALUES(?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value, updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
        )
        .bind('announcement', message, now, user.username),
      db
        .prepare('INSERT INTO admin_events(actor,action,created) VALUES(?,?,?)')
        .bind(user.username, message ? 'Publicó un anuncio' : 'Retiró el anuncio', now),
    ]);
    return reply({ ok: true });
  }
  if (!data || typeof data.id !== 'string') return reply({ error: 'Cuenta no válida.' }, 400);
  const { id, action, simultaneous, monthly } = data;
  if (
    action === 'limits' &&
    Number.isInteger(simultaneous) &&
    simultaneous >= 0 &&
    simultaneous <= 100 &&
    Number.isInteger(monthly) &&
    monthly >= 0 &&
    monthly <= 100000
  ) {
    const writes = [
      db
        .prepare(
          'INSERT INTO user_limits VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET simultaneous=excluded.simultaneous,monthly=excluded.monthly',
        )
        .bind(id, simultaneous, monthly),
    ];
    if (data.quotas !== undefined) {
      const q = data.quotas;
      if (
        !q ||
        typeof q !== 'object' ||
        Array.isArray(q) ||
        Object.entries(q).some(([key, value]) =>
          key === 'blocked'
            ? !Array.isArray(value) ||
              value.length > 4 ||
              value.some((x) => typeof x !== 'string' || !Object.hasOwn(quotaProviders, x))
            : (key !== 'torbox' && !Object.hasOwn(quotaProviders, key)) ||
              !Number.isInteger(value) ||
              value < 0 ||
              value > 100000,
        )
      )
        return reply({ error: 'Límite por proveedor no válido.' }, 400);
      writes.push(
        db
          .prepare(
            `INSERT INTO app_settings(setting_key,setting_value,updated_at,updated_by) VALUES(?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
          )
          .bind('quota:' + id, JSON.stringify(q), Date.now(), user.username),
      );
    }
    await db.batch(writes);
  } else if (
    action === 'logout' &&
    (data.device === null || (typeof data.device === 'string' && data.device))
  ) {
    await db
      .prepare(
        'DELETE FROM account_sessions WHERE user_id=? AND token_hash<>? AND (? IS NULL OR token_hash IN (SELECT token_hash FROM session_devices WHERE device_id=?))',
      )
      .bind(id, await token(request), data.device, data.device)
      .run();
  } else return reply({ error: 'Revisá los límites o el dispositivo.' }, 400);
  await audit(db, user, action === 'limits' ? 'Actualizó límites' : 'Cerró sesiones', id);
  return reply({ ok: true });
}

async function providerQuota(db, limit, id, provider, day) {
  if (!Object.hasOwn(quotaProviders, provider)) return;
  const quotas = JSON.parse(limit?.quotas || '{}');
  if (quotas.blocked?.includes(provider))
    return {
      remaining: 0,
      message: 'El administrador desactivó ' + quotaProviders[provider] + ' para tu cuenta.',
    };
  let global;
  if (usesTorBoxTransport(provider)) {
    const row = await db
      .prepare(
        "SELECT CAST(setting_value AS INTEGER)*1000000000-COALESCE((SELECT SUM(estimated_bytes) FROM playback_usage WHERE day>=? AND provider IN ('latinobrid','aiostreams')),0) AS remaining FROM app_settings WHERE setting_key='global-torbox' AND setting_value<>'0'",
      )
      .bind(day)
      .first();
    if (row)
      global = {
        remaining: row.remaining,
        message: 'Se alcanzó la cuota mensual global de TorBox.',
      };
  }
  const shared = usesTorBoxTransport(provider) && quotas.torbox > 0;
  const gb = shared ? quotas.torbox : quotas[provider];
  if (!gb) return global;
  const query = shared
    ? db
        .prepare(
          "SELECT SUM(estimated_bytes) AS used FROM playback_usage WHERE user_id=? AND provider IN ('aiostreams','latinobrid') AND day>=?",
        )
        .bind(id, day)
    : db
        .prepare(
          'SELECT SUM(estimated_bytes) AS used FROM playback_usage WHERE user_id=? AND provider=? AND day>=?',
        )
        .bind(id, provider, day);
  const row = await query.first();
  if (global && global.remaining <= gb * 1e9 - (row.used || 0)) return global;
  return {
    remaining: gb * 1e9 - (row.used || 0),
    message:
      'Alcanzaste el límite mensual de ' +
      (shared ? 'LatinoBrid y AIOStreams en conjunto' : quotaProviders[provider]) +
      '.',
  };
}
export async function checkPlayer(request, db, user, data, reply, settlement = {}) {
  const player = data.player ?? '00000000-0000-0000-0000-000000000000';
  if (typeof player !== 'string' || !/^[a-f0-9-]{36}$/i.test(player))
    return reply({ error: 'Reproductor no válido.' }, 400);
  const key = await token(request);
  const now = Date.now(),
    local = new Date(now - 10800000);
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) / 86400000;
  if (!data.playing) {
    await db
      .prepare('DELETE FROM active_players WHERE token_hash=? AND player=?')
      .bind(key, player)
      .run();
    return;
  }
  const limit = await db
    .prepare(
      `SELECT l.monthly,l.simultaneous,q.setting_value AS quotas,
    EXISTS(SELECT 1 FROM app_settings WHERE setting_key=? AND setting_value=? AND updated_at>?) AS halted
    FROM (SELECT ? AS id) a LEFT JOIN user_limits l ON l.user_id=a.id LEFT JOIN app_settings q ON q.setting_key='quota:'||a.id`,
    )
    .bind('stop:' + player, user.id, now - 180000, user.id)
    .first();
  if (limit?.halted) {
    await db
      .prepare('DELETE FROM app_settings WHERE setting_key=? AND setting_value=?')
      .bind('stop:' + player, user.id)
      .run();
    settlement.stop = 'El administrador detuvo esta reproducción.';
  }
  const quota = await providerQuota(db, limit, user.id, data.provider, day);
  if (quota?.remaining <= 0) return reply({ error: quota.message }, 429);
  // Registrar el último tramo antes de pausar al alcanzar el tope.
  if (quota && data.bytes >= quota.remaining) settlement.stop = quota.message;
  if (limit?.monthly) {
    const usage = await db
      .prepare(
        'SELECT SUM(estimated_bytes) AS bytes FROM playback_usage WHERE user_id=? AND day>=?',
      )
      .bind(user.id, day)
      .first();
    if (usage.bytes >= limit.monthly * 1e9)
      return reply({ error: 'Alcanzaste el límite mensual de datos.' }, 429);
  }
  if (data.seconds === 0)
    await db.prepare('DELETE FROM active_players WHERE expires<=?').bind(now).run();
  const count = limit?.simultaneous || 0;
  const result = await db
    .prepare(
      `INSERT INTO active_players SELECT ?,?,?,?
 WHERE ?=0 OR (SELECT COUNT(*) FROM active_players WHERE user_id=? AND expires>? AND NOT(token_hash=? AND player=?))<?
 ON CONFLICT(token_hash,player) DO UPDATE SET expires=excluded.expires`,
    )
    .bind(key, player, user.id, now + 75000, count, user.id, now, key, player, count)
    .run();
  if (!result.meta.changes)
    return reply({ error: 'Alcanzaste el límite de reproducciones simultáneas.' }, 429);
  if (typeof data.title === 'string' && data.title.trim() && data.seconds === 0) {
    await db
      .prepare(
        'INSERT OR REPLACE INTO live_titles(token_hash,player,title,provider) SELECT token_hash,player,?,? FROM active_players WHERE token_hash=? AND player=?',
      )
      .bind(data.title.trim().slice(0, 150), data.provider, key, player)
      .run();
  }
}

export async function playbackBlock(request, env, user, provider) {
  if (!user?.id || !env.DB) return;
  const now = Date.now(),
    local = new Date(now - 10800000);
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) / 86400000;
  const limits = await env.DB.prepare(
    `SELECT l.monthly,l.simultaneous,q.setting_value AS quotas,
 (SELECT SUM(estimated_bytes) FROM playback_usage WHERE user_id=l.user_id AND day>=?) AS used,
 (SELECT COUNT(*) FROM active_players WHERE user_id=l.user_id AND expires>? AND token_hash<>?) AS others
 FROM user_limits l LEFT JOIN app_settings q ON q.setting_key='quota:'||l.user_id WHERE l.user_id=?`,
  )
    .bind(day, now, await token(request), user.id)
    .first();
  const quota = await providerQuota(env.DB, limits, user.id, provider, day);
  if (quota?.remaining <= 0) return quota.message;
  if (limits?.monthly && limits.used >= limits.monthly * 1e9)
    return 'Alcanzaste el límite mensual de datos.';
  if (limits?.simultaneous && limits.others >= limits.simultaneous)
    return 'Alcanzaste el límite de reproducciones simultáneas.';
}
