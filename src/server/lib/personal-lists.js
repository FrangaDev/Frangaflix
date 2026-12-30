// Only catalog metadata crosses accounts. No playback, links to providers or progress.
function title(m) {
  if (
    !['movie', 'tv', 'anime'].includes(m?.type) ||
    !/^\d{1,12}$/.test(m.id) ||
    typeof m.title !== 'string' ||
    !m.title.trim()
  )
    return null;
  const poster =
    typeof m.poster === 'string' &&
    /^https:\/\/(image\.tmdb\.org\/t\/p|images\.metahub\.space\/poster)\/[\w./-]{1,250}$/.test(
      m.poster,
    )
      ? m.poster
      : '';
  return {
    id: String(m.id),
    type: m.type,
    title: m.title.trim().slice(0, 180),
    poster,
    year: /^\d{4}$/.test(m.year) ? String(m.year) : '',
    date: typeof m.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(m.date) ? m.date : '',
    runtime: typeof m.runtime === 'string' ? m.runtime.slice(0, 30) : '',
    rating: Number(m.rating) > 0 && Number(m.rating) <= 10 ? Number(m.rating) : '',
  };
}
export async function personalLists(request, db, user, readBody, reply) {
  if (request.method === 'GET') {
    const rows = await db
      .prepare(
        `SELECT p.id,p.name,p.revision,p.titles,a.username,p.owner=? AS mine,
 CASE WHEN p.owner=? THEN (SELECT json_group_array(username) FROM accounts WHERE id IN (SELECT value FROM json_each(p.readers))) ELSE '[]' END AS readers
 FROM personal_lists p JOIN accounts a ON a.id=p.owner WHERE a.active=1 AND (p.owner=? OR ? IN (SELECT value FROM json_each(p.readers))) ORDER BY mine DESC,p.updated DESC LIMIT 60`,
      )
      .bind(user.id, user.id, user.id, user.id)
      .all();
    return reply({
      lists: rows.results.map((r) => ({
        ...r,
        titles: JSON.parse(r.titles),
        readers: JSON.parse(r.readers),
      })),
    });
  }
  if (request.method !== 'PUT') return reply({ error: 'Método no permitido.' }, 405);
  if (
    request.headers.get('Origin') !== new URL(request.url).origin ||
    !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')
  )
    return reply({ error: 'Solicitud no permitida.' }, 403);
  const bad = () => reply({ error: 'Revisá el nombre, los títulos y los destinatarios.' }, 400);
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(await readBody(request, 100000)));
  } catch {
    return bad();
  }
  if (!data || typeof data !== 'object') return bad();
  const { id, revision } = data;
  if (
    id !== undefined &&
    (typeof id !== 'string' || !/^[-a-f0-9]{36}$/i.test(id) || !Number.isSafeInteger(revision))
  )
    return bad();
  const conflict = () =>
    reply({ error: 'La lista cambió. Actualizá Mi lista antes de volver a guardar.' }, 409);
  if (data.remove && id) {
    const result = await db
      .prepare('DELETE FROM personal_lists WHERE id=? AND owner=? AND revision=?')
      .bind(id, user.id, revision)
      .run();
    return result.meta.changes ? reply({ ok: true }) : conflict();
  }
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (
    !name ||
    name.length > 60 ||
    !Array.isArray(data.titles) ||
    data.titles.length > 100 ||
    !Array.isArray(data.readers) ||
    data.readers.length > 10
  )
    return bad();
  const items = data.titles.map(title);
  if (items.includes(null) || new Set(items.map((m) => m.type + ':' + m.id)).size !== items.length)
    return bad();
  if (data.readers.some((n) => typeof n !== 'string' || !n.trim() || n.length > 64)) return bad();
  const names = [...new Set(data.readers.map((n) => n.trim().toLowerCase()))];
  const readers = names.length
    ? (
        await db
          .prepare(
            'SELECT id FROM accounts WHERE active=1 AND id<>? AND lower(username) IN (SELECT value FROM json_each(?))',
          )
          .bind(user.id, JSON.stringify(names))
          .all()
      ).results.map((r) => r.id)
    : [];
  if (names.length !== readers.length)
    return reply(
      { error: 'Algún destinatario no está disponible. Revisá los nombres de usuario.' },
      400,
    );
  const values = [name, JSON.stringify(items), JSON.stringify(readers), Date.now()];
  const key = id || crypto.randomUUID();
  const result = id
    ? await db
        .prepare(
          'UPDATE personal_lists SET name=?,titles=?,readers=?,updated=?,revision=revision+1 WHERE id=? AND owner=? AND revision=?',
        )
        .bind(...values, id, user.id, revision)
        .run()
    : await db
        .prepare(
          'INSERT INTO personal_lists(name,titles,readers,updated,id,owner) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM personal_lists WHERE owner=?)<20',
        )
        .bind(...values, key, user.id, user.id)
        .run();
  if (!result.meta.changes)
    return id ? conflict() : reply({ error: 'Podés crear hasta 20 listas.' }, 409);
  return reply({ id: key });
}
