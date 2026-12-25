// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de NewEpisodes.
 * @param {{catalog: any, metadata: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createNewEpisodes(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const DAYS = 30,
    TTL = 60 * 60 * 1000;
  function unseen(media, episodes, watched = {}, history = {}, now = environment.Date.now()) {
    const key = media.type + ':' + media.id,
      last = history[key],
      seen = new Set();
    return (episodes || [])
      .filter((e) => {
        const stamp = environment.Date.parse(e.released || ''),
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
  const root = environment.document.getElementById('new-episodes-section');
  if (!root) return { unseen };
  const list = environment.document.getElementById('new-episodes-list'),
    status = environment.document.getElementById('new-episodes-status'),
    retry = environment.document.getElementById('new-episodes-refresh'),
    restore = environment.document.getElementById('new-episodes-restore'),
    count = environment.document.getElementById('new-episodes-count'),
    more = environment.document.getElementById('new-episodes-more'),
    badge = environment.document.createElement('span');
  badge.className = 'nav-count';
  badge.hidden = true;
  badge.setAttribute('aria-label', 'Avisos de capítulos nuevos pendientes');
  environment.document.querySelector('[data-view="favorites"]')?.append(badge);
  let state = { favorites: {}, watched: {}, history: {}, visible: false, owner: '' },
    cache = new Map(),
    controller = null,
    busy = false,
    limit = 12,
    epoch = 0,
    signature = '';
  let dismissed = {};
  const dismissalKey = (owner) => 'frangaflix-new-episode-dismissals:' + encodeURIComponent(owner);
  const episodeKey = (media, episode) =>
    media.type + ':' + media.id + ':' + episode.season + ':' + episode.episode;
  function readDismissed(owner) {
    if (!owner) return {};
    try {
      const data = JSON.parse(environment.localStorage.getItem(dismissalKey(owner)) || '{}');
      return Object.fromEntries(
        Object.entries(data || {}).filter(
          ([key, stamp]) =>
            /^tv:\d+:\d+:\d+$/.test(key) &&
            Number.isFinite(stamp) &&
            stamp <= environment.Date.now() &&
            stamp >= environment.Date.now() - DAYS * 86400000,
        ),
      );
    } catch {
      // Los avisos siguen funcionando si el almacenamiento local está bloqueado.
      return {};
    }
  }
  function saveDismissed() {
    if (!state.owner) return;
    try {
      environment.localStorage.setItem(dismissalKey(state.owner), JSON.stringify(dismissed));
    } catch {
      // Conservar los descartes en memoria durante esta sesión si no se pueden guardar.
    }
  }
  const series = () => Object.values(state.favorites).filter((m) => m.type === 'tv');
  function episodeNumbers(episodes) {
    const ranges = [];
    let first = episodes[0].episode,
      last = first;
    for (const episode of episodes.slice(1)) {
      if (episode.episode === last + 1) last = episode.episode;
      else {
        ranges.push(first === last ? 'E' + first : 'E' + first + '–E' + last);
        first = last = episode.episode;
      }
    }
    ranges.push(first === last ? 'E' + first : 'E' + first + '–E' + last);
    return new Intl.ListFormat('es', { type: 'conjunction' }).format(ranges);
  }
  const calendar = environment.document.createElement('details');
  calendar.className = 'upcoming-shows';
  list.before(calendar);
  let agendaKey = '';
  function agenda(groups) {
    const now = environment.Date.now();
    const upcoming = groups
      .flatMap(({ media, record }) =>
        (record?.episodes || []).map((e) => ({
          media,
          e,
          time: environment.Date.parse(e.released),
        })),
      )
      .filter((x) => x.time > now && x.time <= now + 90 * 86400000)
      .sort((a, b) => a.time - b.time);
    const key = JSON.stringify(
      upcoming.map(({ media, e, time }) => [media.id, media.title, e.season, e.episode, time]),
    );
    if (key === agendaKey) return;
    agendaKey = key;
    calendar.hidden = !upcoming.length;
    const summary = environment.document.createElement('summary');
    summary.textContent = 'Calendario · próximos 90 días (' + upcoming.length + ')';
    calendar.replaceChildren(summary);
    let previous = '';
    for (const { media, e, time } of upcoming) {
      const month = new environment.Date(time).toLocaleDateString('es-AR', {
        month: 'long',
        year: 'numeric',
        timeZone: /^\d{4}-\d{2}-\d{2}$/.test(e.released) ? 'UTC' : undefined,
      });
      if (month !== previous) {
        const heading = environment.document.createElement('h4');
        heading.textContent = month;
        calendar.append(heading);
        previous = month;
      }
      const item = environment.document.createElement('button');
      item.type = 'button';
      const date = new environment.Date(time).toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'short',
        timeZone: /^\d{4}-\d{2}-\d{2}$/.test(e.released) ? 'UTC' : undefined,
      });
      item.textContent = date + ' · ' + media.title + ' · T' + e.season + ' E' + e.episode;
      item.onclick = () =>
        dependencies.catalog.openDetail(media, { season: e.season, episode: e.episode });
      calendar.append(item);
    }
  }
  function render() {
    const groups = series().map((media) => ({ media, record: cache.get(media.id) })),
      cards = groups
        .flatMap(({ media, record }) => {
          const seasons = new Map();
          for (const episode of unseen(media, record?.episodes, state.watched, state.history)) {
            if (dismissed[episodeKey(media, episode)]) continue;
            if (!seasons.has(episode.season)) seasons.set(episode.season, []);
            seasons.get(episode.season).push(episode);
          }
          return [...seasons.values()].map((episodes) => ({
            media,
            episodes,
            released: episodes.reduce(
              (latest, episode) => Math.max(latest, environment.Date.parse(episode.released)),
              0,
            ),
          }));
        })
        .sort(
          (a, b) =>
            b.released - a.released ||
            a.media.title.localeCompare(b.media.title, 'es') ||
            a.episodes[0].season - b.episodes[0].season,
        );
    const episodeCount = cards.reduce((total, card) => total + card.episodes.length, 0);
    const totals =
      cards.length +
      (cards.length === 1 ? ' aviso' : ' avisos') +
      ' · ' +
      episodeCount +
      (episodeCount === 1 ? ' capítulo' : ' capítulos');
    agenda(groups);
    badge.hidden = !cards.length;
    count.textContent = totals;
    restore.hidden = !Object.keys(dismissed).length;
    badge.textContent = cards.length > 99 ? '99+' : String(cards.length);
    badge.title = totals + ' · Estrenos de los últimos ' + DAYS + ' días';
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
            ? totals + ' · Estrenos de los últimos ' + DAYS + ' días.'
            : 'No hay avisos pendientes de los últimos ' + DAYS + ' días.';
    more.hidden = cards.length <= limit;
    const nextSignature = JSON.stringify(cards.slice(0, limit));
    if (nextSignature === signature) return;
    signature = nextSignature;
    list.replaceChildren();
    for (const { media, episodes, released } of cards.slice(0, limit)) {
      const owner = state.owner;
      const episode = episodes[0];
      const numbers = episodeNumbers(episodes);
      const description =
        episodes.length === 1
          ? 'Nuevo capítulo · ' + numbers
          : episodes.length + ' capítulos nuevos · ' + numbers;
      const row = environment.document.createElement('div');
      row.className = 'new-episode-notification';
      const button = environment.document.createElement('button');
      button.type = 'button';
      button.className = 'new-episode-card';
      button.setAttribute(
        'aria-label',
        'Ver ' +
          media.title +
          ' · Temporada ' +
          episode.season +
          ' · ' +
          description +
          '. Empezar por episodio ' +
          episode.episode,
      );
      const thumb = environment.document.createElement('span');
      thumb.className = 'new-episode-thumb';
      thumb.textContent =
        'T' +
        episode.season +
        ' · ' +
        episodes.length +
        (episodes.length === 1 ? ' nuevo' : ' nuevos');
      const url = dependencies.metadata?.safeImage?.(
        episode.image || media.backdrop || media.poster,
      );
      if (url) {
        const image = environment.document.createElement('img');
        image.src = url;
        image.alt = '';
        image.loading = 'lazy';
        image.onerror = () => image.remove();
        thumb.append(image);
      }
      const info = environment.document.createElement('span');
      info.className = 'new-episode-info';
      const name = environment.document.createElement('strong');
      name.textContent = media.title + ' · Temporada ' + episode.season;
      const number = environment.document.createElement('span');
      number.className = 'new-episode-numbers';
      number.textContent = description;
      const date = environment.document.createElement('small');
      date.textContent =
        (episodes.length === 1 ? 'Estreno: ' : 'Último estreno: ') +
        new Intl.DateTimeFormat('es-AR', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(released);
      const action = environment.document.createElement('span');
      action.className = 'new-episode-action';
      action.textContent =
        (episodes.length === 1 ? 'Ver E' : 'Ver desde E') + episode.episode + ' →';
      info.append(name, number, date, action);
      button.append(thumb, info);
      button.onclick = () => {
        if (state.owner === owner && state.favorites['tv:' + media.id])
          dependencies.catalog.watchEpisode(media, episode);
      };
      const dismiss = environment.document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'new-episode-dismiss';
      dismiss.textContent = '×';
      dismiss.title = 'Borrar notificación';
      dismiss.setAttribute(
        'aria-label',
        'Borrar notificación de ' +
          media.title +
          ' · Temporada ' +
          episode.season +
          ' · ' +
          description,
      );
      dismiss.onclick = () => {
        if (state.owner !== owner || !state.favorites['tv:' + media.id]) return;
        const position = [...list.children].indexOf(row);
        const stamp = environment.Date.now();
        for (const item of episodes) dismissed[episodeKey(media, item)] = stamp;
        saveDismissed();
        render();
        const next = list.children[Math.min(position, list.children.length - 1)];
        (next?.querySelector('.new-episode-dismiss') || restore).focus();
      };
      row.append(button, dismiss);
      list.append(row);
    }
    more.hidden = cards.length <= limit;
  }
  async function refresh(force = false) {
    if (!state.visible || !series().length) return;
    if (busy && !force) return;
    const pending = series().filter(
      (m) => force || !cache.has(m.id) || environment.Date.now() - cache.get(m.id).at >= TTL,
    );
    if (!pending.length) {
      render();
      return;
    }
    controller?.abort();
    const own = new environment.AbortController();
    controller = own;
    const ticket = ++epoch;
    busy = true;
    render();
    let index = 0;
    const worker = async () => {
      while (index < pending.length && !own.signal.aborted) {
        const media = pending[index++];
        try {
          const details = await dependencies.metadata.load(media, own.signal, true);
          if (ticket !== epoch || own.signal.aborted) return;
          cache.set(media.id, {
            episodes: details.episodes || [],
            at: environment.Date.now(),
            error: false,
          });
        } catch {
          if (ticket !== epoch || own.signal.aborted) return;
          cache.set(media.id, {
            episodes: cache.get(media.id)?.episodes || [],
            at: environment.Date.now(),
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
      dismissed = readDismissed(next.owner);
      calendar.open = false;
      agendaKey = '';
      root.open = false;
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
  restore.onclick = () => {
    dismissed = {};
    saveDismissed();
    render();
    root.querySelector('summary').focus();
  };
  more.onclick = () => {
    limit += 12;
    render();
  };
  environment.setInterval(
    () => {
      if (!environment.document.hidden) refresh();
    },
    15 * 60 * 1000,
  );
  environment.window.addEventListener('focus', () => refresh());
  environment.document.addEventListener('visibilitychange', () => {
    if (!environment.document.hidden) refresh();
  });
  environment.queueMicrotask(() => {
    if (typeof dependencies.catalog.syncNewEpisodes === 'function')
      dependencies.catalog.syncNewEpisodes();
  });
  return { unseen, sync, refresh };
}
