export function skipAt(video, episode, time, duration) {
  const chapters = Array.isArray(episode?.chapters) ? episode.chapters.slice(0, 100) : [];
  const candidates = [
    ...chapters,
    ...['intro', 'recap'].map((type) => ({ ...episode?.[type], type })),
  ];
  for (const track of Array.from(video.textTracks || [])) {
    if (track.kind !== 'chapters') continue;
    if (track.mode === 'disabled') track.mode = 'hidden';
    for (const cue of Array.from(track.activeCues || []))
      candidates.push({ title: cue.text, start: cue.startTime, end: cue.endTime });
  }
  for (const span of candidates) {
    const label = String(span?.title || span?.type || '').trim();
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
    if (/^(intro|introducci[oó]n|opening(?: credits)?|op|cr[eé]ditos iniciales)$/i.test(label))
      return { end, label: 'Saltar intro' };
    if (/^(recap|previously on|resumen|anteriormente|en el episodio anterior)$/i.test(label))
      return { end, label: 'Saltar resumen' };
  }
}
