const endpoint = 'https://api.introdb.app/segments';
function seconds(range, field) {
  const value = range?.[field + '_sec'],
    ms = range?.[field + '_ms'];
  if (Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^(?:\d{1,3}:)?(?:[0-5]?\d:)?\d+(?:\.\d+)?$/.test(value)) {
    const parts = value.split(':').map(Number);
    if (parts.slice(1).every((n) => n < 60)) return parts.reduce((a, b) => 60 * a + b, 0);
  }
  return Number.isFinite(ms) || (typeof ms === 'string' && /^\d+$/.test(ms))
    ? Number(ms) / 1000
    : NaN;
}
export function normalizeMarks(data, imdb, season, episode) {
  if (
    !data ||
    data.is_movie === true ||
    (data.imdb_id != null && data.imdb_id !== imdb) ||
    (data.season != null && Number(data.season) !== season) ||
    (data.episode != null && Number(data.episode) !== episode)
  )
    return {};
  const marks = {};
  for (const type of ['intro', 'recap', 'outro']) {
    const range = data[type];
    const start = seconds(range, 'start');
    let end = seconds(range, 'end');
    if (type === 'outro') {
      const scene = seconds(data.post_credits, 'start');
      if (scene >= start && scene < end) end = scene;
    }
    if (start >= 0 && end > start && end <= 86400)
      marks[type === 'outro' ? 'credits' : type] = { start, end };
  }
  return marks;
}
export async function episodeMarks(request) {
  const query = new URL(request.url).searchParams,
    imdb = query.get('imdb'),
    season = Number(query.get('season')),
    episode = Number(query.get('episode'));
  const reply = (data, status = 200) =>
    Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
  if (
    !/^tt\d{5,12}$/.test(imdb || '') ||
    ![season, episode].every((n) => Number.isInteger(n) && n > 0 && n <= 10000)
  )
    return reply({}, 400);
  const url =
    endpoint +
    '?' +
    new URLSearchParams({ imdb_id: imdb, season: String(season), episode: String(episode) });
  try {
    const result = await fetch(url, {
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
      cf: { cacheEverything: true, cacheTtlByStatus: { 200: 21600, 404: 900, '500-599': 0 } },
    });
    if (result.status === 404 || result.status === 204) return reply({});
    if (!result.ok) return reply({}, 502);
    return reply(normalizeMarks(await result.json(), imdb, season, episode));
  } catch {
    return reply({}, 502);
  }
}
