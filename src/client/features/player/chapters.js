export function skipAt(video, episode, time, duration) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return;
  const chapters = Array.isArray(episode?.chapters) ? episode.chapters.slice(0, 100) : [];
  const candidates = [
    ...chapters,
    ...['intro', 'recap', 'credits'].map((type) => {
      const range = episode?.[type];
      return Array.isArray(range)
        ? { start: range[0], end: range[1], type }
        : { ...range, type, title: type };
    }),
  ];
  for (const track of Array.from(video.textTracks || [])) {
    if (track.kind !== 'chapters') continue;
    if (track.mode === 'disabled') track.mode = 'hidden';
    for (const cue of Array.from(track.activeCues || []))
      candidates.push({ title: cue.text, start: cue.startTime, end: cue.endTime });
  }
  for (const span of candidates) {
    const label = String(span?.title || span?.name || span?.type || '').trim();
    const start = span?.start ?? span?.startTime,
      end = span?.end ?? span?.endTime;
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end > duration ||
      time < start ||
      time >= end
    )
      continue;
    if (
      /^(credits|end credits|closing credits|outro|cr[eé]ditos( finales)?|ending|end titles|closing titles|cr[eé]ditos de cierre|cr[eé]ditos de fin)$/i.test(
        label,
      )
    )
      return { end, label: 'Saltar créditos' };
    if (
      /^(intro|opening theme|secuencia de apertura|introducci[oó]n|opening(?: credits)?|op|cr[eé]ditos iniciales|opening titles|main titles|cabecera|t[ií]tulos de apertura)$/i.test(
        label,
      )
    )
      return { end, label: 'Saltar intro' };
    if (
      /^(recap|previously on|previously|resumen(?: anterior)?|anteriormente|en el episodio anterior)$/i.test(
        label,
      )
    )
      return { end, label: 'Saltar resumen' };
  }
}

export function snapshotMarks(row) {
  const marks = {};
  if (!Array.isArray(row)) return marks;
  for (const [i, type] of ['recap', 'intro', 'credits'].entries()) {
    if (!Array.isArray(row[i])) continue;
    const [start, stop] = row[i];
    const scene = row[3]?.[0];
    const end = i === 2 && scene >= start && scene < stop ? scene : stop;
    if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start < end)
      marks[type] = { start: start / 1000, end: end / 1000 };
  }
  return marks;
}
// Solo datos auxiliares. La carga de video nunca depende de esta consulta.
export function createChapterLookup(env) {
  const cache = new Map();
  let lastShow;
  return async function lookup(imdb, season, episode, signal) {
    if (
      !env.fetch ||
      !/^tt\d{5,12}$/.test(imdb || '') ||
      ![season, episode].every((n) => Number.isInteger(n) && n > 0 && n <= 10000)
    )
      return;
    const url = '/api/frame/chapters?imdb=' + imdb + '&season=' + season + '&episode=' + episode;
    const entry = cache.get(url);
    if (entry?.until > env.Date.now()) return entry.marks;
    let local = {};
    try {
      if (lastShow?.id !== imdb) {
        const result = await env.fetch('/chapters/' + (Number(imdb.slice(2)) % 64) + '.json', {
          signal,
          credentials: 'omit',
        });
        if (result.ok) {
          const data = await result.json();
          if (signal.aborted) return;
          lastShow = { id: imdb, rows: data?.[imdb] };
        }
      }
      if (lastShow?.id === imdb) local = snapshotMarks(lastShow.rows?.[season + ':' + episode]);
    } catch {
      /* La API sigue disponible cuando falta el archivo local. */
    }
    if (signal.aborted) return;
    if (Object.keys(local).length) return local;
    try {
      const res = await env.fetch(url, { signal, credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json();
      if (signal.aborted) return;
      const marks = {};
      for (const type of ['intro', 'recap', 'credits']) {
        const span = data?.[type];
        if (
          Number.isFinite(span?.start) &&
          Number.isFinite(span.end) &&
          span.start >= 0 &&
          span.start < span.end
        )
          marks[type] = span;
      }
      cache.set(url, {
        marks,
        until: env.Date.now() + (Object.keys(marks).length ? 3600000 : 300000),
      });
      if (cache.size > 40) cache.delete(cache.keys().next().value);
      return marks;
    } catch {
      return;
    }
  };
}
