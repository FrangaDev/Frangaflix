const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pageSize = 25;
export async function viewingPage(request, db, owner, reply, search = '') {
  const query = search.trim();
  if (query.length > 120) return reply({ error: 'Búsqueda demasiado larga.' }, 400);
  const cursor = new URL(request.url).searchParams.get('before');
  const [time, id, ...extra] = (cursor ?? '').split('.');
  if (cursor !== null && (!/^\d{1,14}$/.test(time) || !sessionPattern.test(id) || extra.length))
    return reply({ error: 'Página no válida.' }, 400);
  const { results } = await db
    .prepare(
      `SELECT session_id AS session, started_at AS started, media_type AS type, title, season, episode, completed
      FROM viewing_sessions WHERE user_id=? AND (started_at,session_id)<(?,?) ${query ? 'AND instr(lower(title), lower(?))>0' : ''}
      ORDER BY started_at DESC,session_id DESC LIMIT ?`,
    )
    .bind(owner, cursor ? Number(time) : 1e14, id || '', ...(query ? [query] : []), pageSize + 1)
    .all();
  const items = results.slice(0, pageSize);
  if (items.length) {
    const usage = await db
      .prepare(
        'SELECT session_id,provider,seconds,bytes FROM viewing_usage WHERE user_id=? AND session_id IN (' +
          items.map(() => '?').join(',') +
          ')',
      )
      .bind(owner, ...items.map((x) => x.session))
      .all();
    for (const row of usage.results) {
      const item = items.find((x) => x.session === row.session_id);
      (item.usage ??= []).push({ provider: row.provider, seconds: row.seconds, bytes: row.bytes });
    }
  }
  const last = items.at(-1);
  return reply({
    owner,
    items,
    next: results.length > pageSize ? last.started + '.' + last.session : null,
  });
}
export async function viewingSessions(request, db, user, readBody, reply) {
  if (request.method === 'GET') {
    return viewingPage(request, db, user.id, reply);
  }
  if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
    return reply({ error: 'Se requiere JSON.' }, 415);
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(await readBody(request, 4096)));
  } catch {
    return reply({ error: 'Registro no válido.' }, 400);
  }
  if (data?.owner !== user.id) return reply({ error: 'La sesión cambió.' }, 403);
  const { session, started, type, id, title, season, episode, completed } = data;
  const tv = type === 'tv';
  if (
    typeof session !== 'string' ||
    !sessionPattern.test(session) ||
    !Number.isSafeInteger(started) ||
    started <= 0 ||
    started > Date.now() + 300000 ||
    (!tv && type !== 'movie') ||
    typeof id !== 'string' ||
    !/^\d{1,12}$/.test(id) ||
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 300 ||
    (tv &&
      (!Number.isInteger(season) ||
        season < 1 ||
        season > 1000 ||
        !Number.isInteger(episode) ||
        episode < 1 ||
        episode > 10000)) ||
    typeof completed !== 'boolean'
  )
    return reply({ error: 'Reproducción no válida.' }, 400);
  await db
    .prepare(
      `INSERT INTO viewing_sessions(user_id,session_id,started_at,media_type,media_id,title,season,episode,completed)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,session_id) DO UPDATE SET completed=1 WHERE excluded.completed=1`,
    )
    .bind(
      user.id,
      session,
      started,
      type,
      id,
      title.trim(),
      tv ? season : null,
      tv ? episode : null,
      Number(completed),
    )
    .run();
  return reply({ ok: true });
}

// Compartir solo identificadores de catálogo, nunca sesiones ni recuentos individuales.
const weeklyCache = new WeakMap();
export async function weeklyTrends(db) {
  const now = Date.now();
  const cached = weeklyCache.get(db);
  if (cached?.until > now) return cached.items;
  const { results } = await db
    .prepare(
      `
 SELECT v.media_type AS type, v.media_id AS id
 FROM accounts a CROSS JOIN viewing_sessions v
 WHERE v.user_id=a.id AND v.started_at BETWEEN ? AND ?
 GROUP BY v.media_type,v.media_id
 HAVING COUNT(DISTINCT v.user_id)>=3
 ORDER BY COUNT(DISTINCT v.user_id) DESC, v.media_type,v.media_id LIMIT 60`,
    )
    .bind(now - 7 * 86400000, now)
    .all();
  weeklyCache.set(db, { items: results, until: now + 15 * 60000 });
  return results;
}
