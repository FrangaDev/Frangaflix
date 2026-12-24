// Una serie puede tener capítulos vistos sin estar terminada.
export function libraryState(media, store, key, episodes) {
  const entry = store.playbackHistory[key];
  if (media.type === 'movie' && (store.watched?.[key] || entry?.completed)) return 'finished';
  if (entry?.upNext || (entry?.time > 0 && !entry.completed)) return 'watching';
  if (
    episodes?.length &&
    episodes.every((e) => store.watched?.[key + ':' + e.season + ':' + e.episode])
  )
    return 'finished';
  if (entry?.completed) return 'watching';
  if (media.type === 'tv' && Object.keys(store.watched || {}).some((k) => k.startsWith(key + ':')))
    return 'watching';
  return 'pending';
}

export function progressBar(parent, saved) {
  if (!saved || saved.completed || saved.upNext || !(saved.time > 0 && saved.duration > 0)) return;
  const bar = parent.ownerDocument.createElement('progress');
  bar.max = saved.duration;
  bar.value = saved.time;
  bar.className = 'title-progress';
  bar.setAttribute('aria-label', 'Progreso de reproducción');
  parent.append(bar);
}
