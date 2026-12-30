import { releaseTime, dayMs } from '../../core/release-date.js';
export function premieres(favorites, cards, now) {
  const entries = [];
  for (const m of Object.values(favorites)) {
    if (m.type !== 'movie') continue;
    const at = releaseTime(m.date);
    if (at <= now && at >= now - 30 * dayMs)
      entries.push({
        key: 'movie:' + m.id,
        at,
        label: 'Estreno en Mi lista',
        text: m.title,
        media: m,
      });
  }
  for (const { media, episodes } of cards)
    for (const e of episodes) {
      const season = e.episode === 1 && e.season > 1;
      entries.push({
        key: ['tv', media.id, e.season, e.episode].join(':'),
        at: releaseTime(e.released),
        label: season ? 'Nueva temporada' : 'Nuevo capítulo',
        text: media.title + ' · T' + e.season + ' E' + e.episode,
        media,
      });
    }
  return entries;
}
export function createInbox(open) {
  const bell = document.getElementById('inbox-button'),
    badge = bell.querySelector('span'),
    dialog = document.getElementById('inbox-dialog'),
    list = dialog.querySelector('section'),
    mark = dialog.querySelector('[data-all]');
  let owner = '',
    entries = [],
    fingerprint = '';
  const storage = () => 'fgx-inbox:' + encodeURIComponent(owner);
  function save() {
    try {
      localStorage.setItem(storage(), JSON.stringify(entries));
    } catch {
      /* Mantener durante esta visita. */
    }
  }
  function draw() {
    const pending = entries.filter((e) => !e.read).length;
    badge.hidden = !pending;
    badge.textContent = String(pending);
    bell.setAttribute('aria-label', 'Notificaciones · ' + pending + ' sin leer');
    mark.disabled = !pending;
    if (!dialog.open) return;
    list.replaceChildren();
    for (const e of entries) {
      const row = document.createElement('button'),
        label = document.createElement('small'),
        title = document.createElement('strong'),
        time = document.createElement('time');
      row.className = e.read ? 'read' : 'unread';
      label.textContent = e.label;
      title.textContent = e.text;
      time.textContent = new Date(e.at).toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      row.append(label, title, time);
      row.onclick = () => {
        e.read = true;
        save();
        if (e.media) {
          dialog.close();
          open(e.media);
        }
        draw();
      };
      list.append(row);
    }
  }
  function add(next) {
    const ids = new Set(entries.map((e) => e.key));
    const fresh = next.filter((e) => !ids.has(e.key));
    if (!fresh.length) return;
    entries = [...fresh, ...entries].sort((a, b) => b.at - a.at).slice(0, 80);
    save();
    draw();
  }
  function switchTo(id) {
    if (owner === id) return;
    owner = id;
    bell.hidden = !id;
    dialog.close();
    list.replaceChildren();
    entries = [];
    fingerprint = '';
    if (id) {
      try {
        const data = JSON.parse(localStorage.getItem(storage()));
        if (Array.isArray(data))
          entries = data.filter((e) => e?.key && typeof e.text === 'string').slice(0, 80);
      } catch {
        /* Inicio vacío. */
      }
      if (!entries.length)
        add([
          {
            key: 'news-197',
            label: 'Novedades de Frangaflix',
            text: 'Ya podés crear listas y compartirlas desde Mi lista.',
            at: Date.now(),
          },
        ]);
    }
    draw();
  }
  bell.onclick = () => {
    dialog.showModal();
    draw();
  };
  mark.onclick = () => {
    for (const e of entries) e.read = true;
    save();
    draw();
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  return {
    notice(id, notice) {
      switchTo(id || '');
      if (id && notice?.message)
        add([
          {
            key: 'notice:' + notice.revision,
            label: 'Administración',
            text: notice.message,
            at: Date.now(),
          },
        ]);
    },
    sync(state, cards) {
      switchTo(state.owner);
      if (!owner || !state.visible) return;
      const next = premieres(state.favorites, cards, Date.now());
      const signature = next.map((e) => e.key).join('|');
      if (fingerprint === signature) return;
      fingerprint = signature;
      add(
        next.map((e) => ({
          ...e,
          media: {
            id: e.media.id,
            type: e.media.type,
            title: e.media.title,
            year: e.media.year,
            imdb: e.media.imdb,
          },
        })),
      );
    },
  };
}
