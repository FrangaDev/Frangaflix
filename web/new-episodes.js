'use strict';
window.FxNewEpisodes = (() => {
  const DAYS = 30,
    TTL = 60 * 60 * 1000;
  function unseen(media, episodes, watched = {}, history = {}, now = Date.now()) {
    const key = media.type + ':' + media.id,
      last = history[key],
      seen = new Set();
    return (episodes || [])
      .filter((e) => {
        const stamp = Date.parse(e.released || ''),
          id = e.season + ':' + e.episode;
        if (
          !Number.isInteger(e.season) ||
          e.season < 1 ||
          !Number.isInteger(e.episode) ||
          e.episode < 1 ||
          !Number.isFinite(stamp) ||
          stamp > now ||
          stamp < now - DAYS * 86400000 ||
          seen.has(id)
        )
          return false;
        seen.add(id);
        return (
          !watched[key + ':' + id] &&
          !(last?.completed && last.season === e.season && last.episode === e.episode)
        );
      })
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
  }
  const root = document.getElementById('new-episodes-section');
  if (!root) return { unseen };
  const list = document.getElementById('new-episodes-list'),
    status = document.getElementById('new-episodes-status'),
    retry = document.getElementById('new-episodes-refresh'),
    more = document.getElementById('new-episodes-more'),
    badge = document.createElement('span');
  badge.className = 'nav-count';
  badge.hidden = true;
  badge.setAttribute('aria-label', 'Capítulos nuevos pendientes');
  document.querySelector('[data-view="favorites"]')?.append(badge);
  let state = { favorites: {}, watched: {}, history: {}, visible: false, owner: '' },
    cache = new Map(),
    controller = null,
    busy = false,
    limit = 12,
    epoch = 0,
    signature = '';
  const series = () => Object.values(state.favorites).filter((m) => m.type === 'tv');
  function render() {
    const groups = series().map((media) => ({ media, record: cache.get(media.id) })),
      cards = groups
        .flatMap(({ media, record }) =>
          unseen(media, record?.episodes, state.watched, state.history).map((episode) => ({
            media,
            episode,
          })),
        )
        .sort(
          (a, b) =>
            Date.parse(b.episode.released) - Date.parse(a.episode.released) ||
            a.media.title.localeCompare(b.media.title, 'es') ||
            a.episode.season - b.episode.season ||
            a.episode.episode - b.episode.episode,
        );
    badge.hidden = !cards.length;
    badge.textContent = cards.length > 99 ? '99+' : String(cards.length);
    badge.title =
      cards.length +
      (cards.length === 1
        ? ' capítulo estrenado en los últimos '
        : ' capítulos estrenados en los últimos ') +
      DAYS +
      ' días pendientes de ver';
    root.hidden = !state.visible || !groups.length;
    if (!groups.length) {
      list.replaceChildren();
      signature = '';
    }
    if (root.hidden) return;
    const missing = groups.filter((g) => !g.record).length,
      failed = groups.filter((g) => g.record?.error).length;
    retry.disabled = busy;
    retry.textContent = busy ? 'Comprobando…' : 'Actualizar';
    status.textContent = busy
      ? 'Comprobando estrenos de tus series…'
      : failed
        ? 'No pudimos actualizar ' +
          failed +
          (failed === 1 ? ' serie.' : ' series.') +
          ' Podés reintentar; conservamos los datos anteriores.'
        : missing
          ? 'Todavía no comprobamos todas tus series.'
          : cards.length
            ? cards.length +
              (cards.length === 1
                ? ' capítulo pendiente · Estrenos de los últimos '
                : ' capítulos pendientes · Estrenos de los últimos ') +
              DAYS +
              ' días.'
            : 'No hay capítulos nuevos pendientes de los últimos ' + DAYS + ' días.';
    more.hidden = cards.length <= limit;
    const nextSignature = JSON.stringify(cards.slice(0, limit));
    if (nextSignature === signature) return;
    signature = nextSignature;
    list.replaceChildren();
    for (const { media, episode } of cards.slice(0, limit)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'new-episode-card';
      button.setAttribute(
        'aria-label',
        'Ver ' +
          media.title +
          ' · Temporada ' +
          episode.season +
          ', episodio ' +
          episode.episode +
          ': ' +
          (episode.title || ''),
      );
      const thumb = document.createElement('span');
      thumb.className = 'new-episode-thumb';
      thumb.textContent = 'T' + episode.season + ' · E' + episode.episode;
      const url = window.FxMetadata?.safeImage?.(episode.image || media.backdrop || media.poster);
      if (url) {
        const image = document.createElement('img');
        image.src = url;
        image.alt = '';
        image.loading = 'lazy';
        image.onerror = () => image.remove();
        thumb.append(image);
      }
      const info = document.createElement('span');
      info.className = 'new-episode-info';
      const name = document.createElement('strong');
      name.textContent = media.title;
      const number = document.createElement('span');
      number.textContent =
        'T' +
        episode.season +
        ' · E' +
        episode.episode +
        ' — ' +
        (episode.title || 'Episodio ' + episode.episode);
      const date = document.createElement('small');
      date.textContent =
        'Estreno: ' +
        new Intl.DateTimeFormat('es-AR', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(Date.parse(episode.released));
      const action = document.createElement('span');
      action.className = 'new-episode-action';
      action.textContent = 'Ver episodio →';
      info.append(name, number, date, action);
      button.append(thumb, info);
      button.onclick = () => {
        if (state.favorites['tv:' + media.id]) watchEpisode(media, episode);
      };
      list.append(button);
    }
    more.hidden = cards.length <= limit;
  }
  async function refresh(force = false) {
    if (!state.visible || !series().length) return;
    if (busy && !force) return;
    const pending = series().filter(
      (m) => force || !cache.has(m.id) || Date.now() - cache.get(m.id).at >= TTL,
    );
    if (!pending.length) {
      render();
      return;
    }
    controller?.abort();
    const own = new AbortController();
    controller = own;
    const ticket = ++epoch;
    busy = true;
    render();
    let index = 0;
    const worker = async () => {
      while (index < pending.length && !own.signal.aborted) {
        const media = pending[index++];
        try {
          const details = await window.FxMetadata.load(media, own.signal, true);
          if (ticket !== epoch || own.signal.aborted) return;
          cache.set(media.id, { episodes: details.episodes || [], at: Date.now(), error: false });
        } catch {
          if (ticket !== epoch || own.signal.aborted) return;
          cache.set(media.id, {
            episodes: cache.get(media.id)?.episodes || [],
            at: Date.now(),
            error: true,
          });
        }
        render();
      }
    };
    await Promise.allSettled(Array.from({ length: Math.min(2, pending.length) }, worker));
    if (ticket === epoch) {
      busy = false;
      render();
    }
  }
  function sync(next) {
    if (next.owner !== state.owner) {
      controller?.abort();
      epoch++;
      busy = false;
      cache.clear();
      limit = 12;
      signature = '';
      list.replaceChildren();
    }
    state = next;
    const ids = new Set(series().map((m) => m.id));
    for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id);
    if ((!state.visible || !ids.size) && busy) {
      controller?.abort();
      epoch++;
      busy = false;
    }
    render();
    if (state.visible) refresh();
  }
  retry.onclick = () => refresh(true);
  more.onclick = () => {
    limit += 12;
    render();
  };
  setInterval(
    () => {
      if (!document.hidden) refresh();
    },
    15 * 60 * 1000,
  );
  window.addEventListener('focus', () => refresh());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  queueMicrotask(() => {
    if (typeof syncNewEpisodes === 'function') syncNewEpisodes();
  });
  return { unseen, sync, refresh };
})();
