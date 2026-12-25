import { dayMs, releaseTime, civilDay, countdown } from '../../core/release-date.js';
const dateLabel = (time, options) => new Date(time).toLocaleDateString('es-AR', options);
export function upcomingEpisodes(groups, now) {
  const entries = new Map();
  for (const { media, record } of groups) {
    for (const episode of record?.episodes || []) {
      const time = releaseTime(episode.released);
      if (
        !(time > now && civilDay(time) - civilDay(now) <= 90) ||
        !Number.isInteger(episode.season) ||
        !Number.isInteger(episode.episode) ||
        episode.season < 1 ||
        episode.episode < 1
      )
        continue;
      const day = civilDay(time);
      const week = day - ((new Date(time).getDay() + 6) % 7);
      const key = [media.id, episode.season, episode.episode].join(':');
      if (!entries.has(key)) entries.set(key, { key, media, episode, time, day, week });
    }
  }
  return [...entries.values()].sort(
    (a, b) =>
      a.time - b.time ||
      a.episode.season - b.episode.season ||
      a.episode.episode - b.episode.episode,
  );
}

export function createAgenda(env, calendar, catalog) {
  const node = (tag, text = '') => {
    const n = env.document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const summary = node('summary'),
    select = node('select'),
    rows = node('div');
  select.setAttribute('aria-label', 'Semana de estreno');
  rows.className = 'release-days';
  calendar.replaceChildren(summary, select, rows);
  let entries = [],
    signature = '',
    week = '';
  function draw() {
    rows.replaceChildren();
    let last;
    for (const { media, episode, time, day, week: group } of entries) {
      if (week !== 'all' && week !== String(group)) continue;
      if (last !== day) {
        rows.append(
          node('h4', dateLabel(time, { weekday: 'long', day: 'numeric', month: 'long' })),
        );
        last = day;
      }
      const button = node('button');
      button.type = 'button';
      const label = node('span', media.title + ' · T' + episode.season + ' E' + episode.episode);
      const remaining = node('small');
      remaining.dataset.release = episode.released;
      if (episode.released.length > 10)
        label.append(
          node(
            'small',
            ' · ' +
              new Date(time).toLocaleTimeString('es-AR', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }),
          ),
        );
      button.append(label, remaining);
      button.onclick = () =>
        catalog.openDetail(media, { season: episode.season, episode: episode.episode });
      rows.append(button);
    }
    tick(true);
  }
  function tick(force = false) {
    const now = env.Date.now();
    if (force || calendar.open)
      for (const item of rows.querySelectorAll('[data-release]'))
        item.textContent = countdown(item.dataset.release, now);
    return entries.length > 0 && entries[0].time <= now;
  }
  select.onchange = () => {
    week = select.value;
    draw();
  };
  function update(groups) {
    const now = env.Date.now();
    const next = upcomingEpisodes(groups, now);
    const key = JSON.stringify(next.map((e) => [e.key, e.media.title, e.time]));
    if (key === signature) {
      tick();
      return;
    }
    signature = key;
    entries = next;
    calendar.hidden = !entries.length;
    summary.textContent =
      'Calendario semanal · ' +
      entries.length +
      (entries.length === 1 ? ' capítulo' : ' capítulos');
    select.replaceChildren();
    const weeks = [...new Set(entries.map((e) => e.week))];
    for (const monday of weeks) {
      const fmt = { day: 'numeric', month: 'short', timeZone: 'UTC' };
      const option = node(
        'option',
        dateLabel(monday * dayMs, fmt) + ' – ' + dateLabel((monday + 6) * dayMs, fmt),
      );
      option.value = String(monday);
      select.append(option);
    }
    const all = node('option', 'Próximos 90 días');
    all.value = 'all';
    select.append(all);
    if (week !== 'all' && !weeks.includes(Number(week))) week = String(weeks[0] ?? '');
    select.value = week;
    draw();
  }
  calendar.addEventListener('toggle', () => tick());
  return {
    update,
    tick,
    reset() {
      signature = '';
      week = '';
      entries = [];
      rows.replaceChildren();
      select.replaceChildren();
      calendar.open = false;
      calendar.hidden = true;
    },
  };
}
