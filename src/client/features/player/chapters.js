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
