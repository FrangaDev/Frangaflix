import { checkPlayer, device } from './control.js';
const DAY = 86400000;
export async function playbackUsage(request, db, user, readBody, reply) {
  const now = Date.now();
  const day = Math.floor((now - 10800000) / DAY);
  if (request.method === 'GET') {
    const personal = await db
      .prepare(
        'SELECT SUM(CASE WHEN day>=? THEN seconds ELSE 0 END) AS week, SUM(seconds) AS month FROM playback_usage WHERE user_id=? AND day>=?',
      )
      .bind(day - 6, user.id, day - 29)
      .first();
    const result = { week: personal.week || 0, month: personal.month || 0 };
    if (user.isAdmin === true) {
      result.users = (
        await db
          .prepare(
            `SELECT a.username,SUM(u.estimated_bytes) AS bytes,MAX(CASE WHEN u.playing=1 AND u.updated>? THEN 1 ELSE 0 END) AS live FROM playback_usage u JOIN accounts a ON a.id=u.user_id WHERE u.day>=? GROUP BY a.id ORDER BY live DESC, bytes DESC`,
          )
          .bind(now - 75000, day - 29)
          .all()
      ).results;
      result.errors = (
        await db
          .prepare(
            `SELECT provider,day,SUM(failures) AS failures,MAX(last_error) AS lastError FROM playback_usage WHERE day>=? AND failures>0 GROUP BY day,provider ORDER BY lastError DESC LIMIT 60`,
          )
          .bind(day - 29)
          .all()
      ).results;
    }
    return reply(result);
  }
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin)
    return reply({ error: 'Origen no permitido.' }, 403);
  const invalid = () => reply({ error: 'Medición no válida.' }, 400);
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(await readBody(request, 1024)));
  } catch {
    return invalid();
  }
  if (data?.owner !== user.id) return reply({ error: 'La sesión cambió.' }, 403);
  const { provider, seconds, bytes, playing, failure } = data;
  if (
    typeof provider !== 'string' ||
    !/^[a-z0-9_]{1,50}$/.test(provider) ||
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > 90 ||
    !Number.isSafeInteger(bytes) ||
    bytes < 0 ||
    bytes > 5000000000 ||
    typeof playing !== 'boolean' ||
    typeof failure !== 'boolean'
  )
    return invalid();
  const settlement = {};
  const denied = await checkPlayer(request, db, user, data, reply, settlement);
  if (denied) return denied;
  if (playing && seconds === 0) await device(request, db);
  await db
    .prepare(
      `INSERT INTO playback_usage(user_id,day,provider,seconds,estimated_bytes,failures,last_error,updated,playing)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,day,provider) DO UPDATE SET seconds=seconds+excluded.seconds,estimated_bytes=estimated_bytes+excluded.estimated_bytes,failures=failures+excluded.failures,last_error=MAX(last_error,excluded.last_error),updated=excluded.updated,playing=excluded.playing`,
    )
    .bind(
      user.id,
      day,
      provider,
      seconds,
      bytes,
      Number(failure),
      failure ? now : 0,
      now,
      Number(playing),
    )
    .run();
  if (settlement.stop) return reply({ error: settlement.stop }, 429);
  return reply({ ok: true });
}
