import './tv.css';
import { admin } from './admin.js';
import { hour, readText, xmlGuide } from './guide.js';
import { makePlayer } from './player.js';

const $ = (id) => document.getElementById(id);
function node(tag, cls, text) {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
async function api(body, suffix = '') {
  const response = await fetch('/api/account/tv' + suffix, {
    cache: 'no-store',
    ...(body
      ? {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(
      response.status === 401
        ? 'Iniciá sesión en Frangaflix para ver TV.'
        : data.error || 'No se pudo conectar.',
    );
  return data;
}
const clock = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const time = (n) => clock.format(n);
const norm = (v) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const half = hour / 2;
const floor = () => Math.floor(Date.now() / half) * half;
function demo() {
  const entries = [
    [
      'Horizonte HD',
      'Documentales',
      'Océanos del sur',
      'Un recorrido por los acantilados y la vida marina de la costa patagónica.',
      'Planeta azul',
      'Rutas de altura',
    ],
    [
      'Arena Sports',
      'Deportes',
      'Fútbol en vivo',
      'La previa y el partido de la fecha.',
      'Zona mixta',
      'Resumen deportivo',
    ],
    [
      'Pulso 24',
      'Noticias',
      'Ahora en el país',
      'Noticias de Argentina y del mundo.',
      'Actualidad',
      'Mercados',
    ],
    [
      'Cine Sur',
      'Cine',
      'La última estación',
      'Un viaje inesperado por las vías del sur.',
      'Cine de autor',
      'Tras la cámara',
    ],
    [
      'Órbita',
      'Entretenimiento',
      'Estudio central',
      'Entrevistas, música y actualidad.',
      'Sesiones',
      'Entre amigos',
    ],
    [
      'Cancha 2',
      'Deportes',
      'Tenis internacional',
      'La jornada desde la cancha central.',
      'Punto de oro',
      'Motor',
    ],
    ['Ritmo', 'Música', 'En concierto', 'Bandas en directo.', 'Clásicos', 'Sonido local'],
    [
      'Atlas',
      'Documentales',
      'Vida salvaje',
      'La naturaleza en primer plano.',
      'Bosques',
      'Ciudades del mundo',
    ],
  ];
  return [
    {
      name: 'Demo',
      id: 'demo',
      channels: entries.map(([name, group, title, desc, next, last], i) => {
        const start = floor() - ((i % 3) + 1) * 600000;
        return {
          name,
          group,
          events: [title, next, last].map((t, j) => [
            name,
            start + j * hour,
            start + (j + 1) * hour,
            t,
            j ? '' : desc,
          ]),
        };
      }),
    },
  ];
}
function show(data, example = false) {
  $('empty').hidden = true;
  $('live').hidden = false;
  $('exit-tour').hidden = !example;
  $('exit-tour').onclick = () => location.reload();
  function notice(text) {
    $('notice').hidden = !text;
    $('notice').textContent = text;
  }
  notice(example ? 'Guía de ejemplo · Horarios ficticios, sin transmisión.' : '');
  const lists = example ? demo() : data.lists;
  const all = lists.flatMap((list) =>
    list.channels.map((c, i) => ({
      ...c,
      id: list.id + ':' + i,
      source: list.id,
      events: c.events || [],
    })),
  );
  all.forEach((item, i) => (item.number = i + 1));
  const ids = new Map(all.map((c) => [c.id, c]));
  const groups = $('groups'),
    guide = $('guide');
  let favorites = new Set((data.favorites || []).filter((id) => ids.has(id))),
    recent = (data.recent || []).filter((id) => ids.has(id)),
    group = '',
    selected = ids.get(recent[0]) || all[0],
    chosen,
    playing,
    view = 'guide',
    offset = 0,
    visible = [],
    limit = 80;
  let saving = Promise.resolve();
  function save() {
    if (example) return;
    saving = saving
      .then(() => api({ action: 'prefs', favorites: [...favorites], recent }))
      .catch(() => notice('No se pudieron guardar tus preferencias.'));
  }
  function remember(item) {
    recent = [item.id, ...recent.filter((x) => x !== item.id)].slice(0, 30);
    save();
    render();
  }
  const player = makePlayer(
    api,
    (item) => {
      playing = item;
      $('dual').hidden = all.length < 2 || !$('dual-screen').hidden;
      remember(item);
    },
    '',
    () => {
      playing = null;
      $('dual').hidden = true;
    },
  );
  const other = makePlayer(api, remember, 'dual-');
  const side = $('dual-select');
  $('dual').onclick = () => {
    if (!playing) return;
    side.replaceChildren();
    for (const item of all) side.add(new Option(item.name, item.id));
    side.value = (selected !== playing ? selected : all.find((x) => x !== playing)).id;
    $('dual-screen').hidden = $('dual-bar').hidden = false;
    $('dual').hidden = true;
    $('dual-video').muted = true;
    other.play(ids.get(side.value));
  };
  side.onchange = () => other.play(ids.get(side.value));
  $('audio').onclick = () => {
    const a = $('video'),
      b = $('dual-video');
    const switchToSecond = b.muted;
    a.muted = switchToSecond;
    b.muted = !switchToSecond;
  };
  $('close-dual').onclick = () => {
    other.stop();
    $('dual-screen').hidden = $('dual-bar').hidden = true;
    $('dual').hidden = !playing;
    $('video').muted = false;
  };
  const languages = new Set(all.map((item) => item.language).filter(Boolean));
  for (const language of languages) $('language').add(new Option(language, language));
  $('language').hidden = !languages.size;
  for (const list of lists) $('source').add(new Option(list.name, list.id));
  $('source').hidden = lists.length < 2;
  const active = (item) => item.events.find((e) => e[1] <= Date.now() && e[2] > Date.now());
  function info() {
    const now = Date.now(),
      event = chosen || active(selected),
      future = event && event[1] > now,
      past = event && event[2] <= now;
    $('progress').hidden = !event || !!future || !!past;
    if (event && !future && !past) $('progress').value = (now - event[1]) / (event[2] - event[1]);
    $('station').textContent = selected.name;
    $('badge').textContent = future
      ? 'A continuación'
      : past
        ? 'Finalizado'
        : example
          ? 'Demo'
          : 'En vivo';
    $('program').textContent = event?.[3] || selected.name;
    $('timing').textContent = event
      ? time(event[1]) +
        ' – ' +
        time(event[2]) +
        '   ·   ' +
        (future || past ? selected.group : 'Quedan ' + Math.ceil((event[2] - now) / 60000) + ' min')
      : selected.group + '   ·   Sin programación';
    $('synopsis').textContent = event?.[4] || '';
    $('favorite').textContent = favorites.has(selected.id) ? '★ Favorito' : '☆ Favorito';
    $('favorite').setAttribute('aria-pressed', String(favorites.has(selected.id)));
    $('monogram').textContent = selected.name;
    $('watch').textContent = example
      ? 'Vista de ejemplo'
      : playing === selected
        ? 'Ampliar'
        : 'Ver en vivo';
    $('watch').disabled = $('start').disabled = example;
  }
  function choose(item, event) {
    selected = item;
    chosen = event;
    info();
    for (const row of guide.querySelectorAll('.row'))
      row.classList.toggle('selected', row.dataset.id === item.id);
    for (const pill of guide.querySelectorAll('.pick')) pill.classList.remove('pick');
  }
  function watch() {
    if (!example) {
      if (!$('dual-screen').hidden && side.value === selected.id) $('close-dual').click();
      player.play(selected);
    }
  }
  $('watch').onclick = $('start').onclick = watch;
  function star(item) {
    if (favorites.has(item.id)) favorites.delete(item.id);
    else if (favorites.size < 400) favorites.add(item.id);
    else return notice('Podés guardar hasta 400 favoritos.');
    save();
    render();
  }
  $('favorite').onclick = () => star(selected);
  function step(by, play) {
    if (!visible.length) return;
    const i = visible.indexOf(selected),
      idx = i === -1 ? 0 : (i + by + visible.length) % visible.length;
    choose(visible[idx]);
    if (idx >= limit) {
      limit = idx + 40;
      render();
    }
    guide
      .querySelector('[data-id="' + selected.id + '"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (play) watch();
  }
  $('previous').onclick = () => step(-1, true);
  $('next').onclick = () => step(1, true);
  function groupButton(value, label, count) {
    const b = node('button', 'group', label);
    b.append(node('span', '', count));
    b.setAttribute('aria-pressed', String(group === value));
    b.onclick = () => {
      group = value;
      reset();
    };
    groups.append(b);
  }
  function reset() {
    limit = 80;
    chosen = null;
    guide.scrollTop = 0;
    render();
  }
  function render() {
    const source = $('source').value,
      query = norm($('search').value.trim());
    const pool = all.filter(
      (c) =>
        (!source || c.source === source) &&
        (!$('language').value || c.language === $('language').value) &&
        (!$('listed').checked || c.events.length) &&
        (!query ||
          norm(c.name + ' ' + c.group + ' ' + (c.language || '')).includes(query) ||
          c.events.some((e) => norm(e[3]).includes(query))),
    );
    const counts = new Map();
    for (const c of pool) counts.set(c.group, (counts.get(c.group) || 0) + 1);
    groups.replaceChildren(node('small', '', 'Biblioteca'));
    groupButton('', 'Todos', pool.length);
    groupButton('*', '★  Favoritos', pool.filter((c) => favorites.has(c.id)).length);
    groupButton('~', 'Recientes', pool.filter((c) => recent.includes(c.id)).length);
    groups.append(node('small', '', 'Categorías'));
    for (const [label, count] of counts) groupButton('g:' + label, label, count);
    visible = pool.filter(
      (c) =>
        !group ||
        (group === '*'
          ? favorites.has(c.id)
          : group === '~'
            ? recent.includes(c.id)
            : group === 'g:' + c.group),
    );
    if (group === '~') visible.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
    if (visible.length && !visible.includes(selected)) {
      selected = visible[0];
      chosen = null;
    }
    $('count').textContent = visible.length + (visible.length === 1 ? ' canal' : ' canales');
    info();
    const start = floor() + offset * hour,
      end = start + hour * 3;
    const grid = node('div', 'grid ' + view);
    if (view === 'guide') {
      const head = node('div', 'row top');
      const stamp = new Date(start).toLocaleDateString('es-AR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      head.append(node('strong', 'station', stamp));
      const axis = node('div', 'axis');
      for (let i = 0; i < 6; i++) axis.append(node('span', '', time(start + i * half)));
      head.append(axis);
      grid.append(head);
      const position = (Date.now() - start) / (end - start);
      if (position >= 0 && position < 1) {
        const marker = node('i', 'marker');
        marker.style.left = 'calc(var(--channel) + (100% - var(--channel)) * ' + position + ')';
        grid.append(marker);
      }
    }
    for (const item of visible.slice(0, limit)) {
      const row = node('div', 'row' + (selected === item ? ' selected' : ''));
      row.dataset.id = item.id;
      const label = node('div', 'station'),
        button = node('button', 'identity');
      const logo = node('span', 'logo', item.name.slice(0, 2).toUpperCase());
      if (item.logo) {
        const image = node('img', '');
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.src = item.logo;
        image.onerror = () => image.remove();
        logo.append(image);
      }
      button.append(
        node('span', 'number', playing === item ? '●' : String(item.number).padStart(2, '0')),
        logo,
        node('strong', '', item.name),
      );
      button.onclick = () => {
        choose(item);
        watch();
      };
      const fav = node('button', 'star', favorites.has(item.id) ? '★' : '☆');
      fav.setAttribute('aria-label', 'Favorito · ' + item.name);
      fav.setAttribute('aria-pressed', String(favorites.has(item.id)));
      fav.onclick = () => star(item);
      label.append(button, fav);
      row.append(label);
      if (view === 'guide') {
        const track = node('div', 'track');
        for (const ev of item.events) {
          if (ev[2] <= start || ev[1] >= end) continue;
          const current = ev[1] <= Date.now() && ev[2] > Date.now();
          const b = node(
            'button',
            'event' + (current ? ' current' : '') + (chosen === ev ? ' pick' : ''),
          );
          b.style.left = (100 * (Math.max(start, ev[1]) - start)) / (end - start) + '%';
          b.style.width =
            'calc(' +
            (100 * (Math.min(end, ev[2]) - Math.max(start, ev[1]))) / (end - start) +
            '% - 3px)';
          b.title = time(ev[1]) + ' – ' + time(ev[2]) + ' · ' + ev[3];
          b.append(node('strong', '', ev[3]), node('span', '', time(ev[1]) + ' – ' + time(ev[2])));
          b.onclick = () => {
            choose(item, ev);
            b.classList.add('pick');
          };
          track.append(b);
        }
        if (!track.childElementCount) {
          const b = node('button', 'no-info', 'Sin programación');
          b.onclick = () => choose(item);
          track.append(b);
        }
        row.append(track);
      } else {
        const current = active(item),
          next = item.events.find((e) => e[1] > Date.now());
        const b = node('button', 'summary');
        b.append(
          node('strong', '', current?.[3] || item.group),
          node('span', '', next ? time(next[1]) + ' · ' + next[3] : 'Ver canal →'),
        );
        b.onclick = () => {
          choose(item);
          watch();
        };
        row.append(b);
      }
      grid.append(row);
    }
    if (!visible.length)
      grid.append(
        node(
          'p',
          'none',
          group === '*'
            ? 'Marcá la estrella de un canal para agregarlo.'
            : group === '~'
              ? 'Tus últimos canales aparecerán acá.'
              : 'Sin coincidencias. Probá con otro grupo o búsqueda.',
        ),
      );
    if (limit < visible.length) {
      const more = node('button', 'more', 'Mostrar más canales');
      more.onclick = () => {
        limit += 80;
        render();
      };
      grid.append(more);
    }
    const left = guide.scrollLeft,
      top = guide.scrollTop;
    guide.replaceChildren(grid);
    guide.scrollLeft = left;
    guide.scrollTop = top;
  }
  $('language').onchange =
    $('source').onchange =
    $('listed').onchange =
      () => {
        group = '';
        reset();
      };
  let timer;
  $('search').oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      group = '';
      reset();
    }, 140);
  };
  $('toggle').onclick = () => {
    groups.hidden = !groups.hidden;
    $('toggle').setAttribute('aria-expanded', String(!groups.hidden));
  };
  for (const b of document.querySelectorAll('[data-view]'))
    b.onclick = () => {
      view = b.dataset.view;
      for (const n of document.querySelectorAll('[data-view]'))
        n.setAttribute('aria-pressed', String(n === b));
      $('timeline').hidden = view !== 'guide';
      guide.scrollLeft = 0;
      render();
    };
  for (const [key, n] of [
    ['earlier', -1],
    ['now', 0],
    ['later', 1],
  ])
    $(key).onclick = () => {
      offset = n ? Math.min(23, Math.max(-2, offset + n)) : 0;
      guide.scrollLeft = 0;
      render();
    };
  document.addEventListener('keydown', (event) => {
    if (
      $('panel').open ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.target.closest('input,select,video')
    )
      return;
    const k = event.key;
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(k))
      step(k.endsWith('Up') ? -1 : 1, k.startsWith('Page'));
    else if (k === 'Enter' && !event.target.closest('button,a')) watch();
    else if (k.toLowerCase() === 'f') star(selected);
    else if (k === '/') $('search').focus();
    else return;
    event.preventDefault();
  });
  render();
  setInterval(() => {
    if (!document.hidden && !$('panel').open) {
      if (chosen && chosen[2] <= Date.now()) chosen = null;
      render();
    }
  }, 60000);
  for (const list of lists)
    if (list.epg || list.programs) {
      (async () => {
        const entries = list.epg
          ? xmlGuide(await readText(list.epg), list.channels)
          : (await api(null, '?guide=' + list.id)).events;
        const byId = new Map();
        for (const event of entries) {
          if (!byId.has(event[0])) byId.set(event[0], []);
          byId.get(event[0]).push(event);
        }
        for (const c of all) if (c.source === list.id) c.events = byId.get(c.guide || c.name) || [];
        render();
      })().catch(() =>
        notice(
          'No se pudo actualizar la guía de ' + list.name + '. Los canales siguen disponibles.',
        ),
      );
    }
}
async function init() {
  const tick = () => ($('clock').textContent = time(Date.now()));
  tick();
  setInterval(tick, 15000);
  try {
    const data = await api();
    if (data.admin) admin(data, api);
    if (data.lists.length) return show(data);
    $('empty').hidden = false;
    $('notice').hidden = true;
    $('tour').hidden = false;
    $('tour').onclick = () => show(data, true);
    if (data.admin)
      $('empty-text').textContent =
        'Importá tu lista de canales y elegí quién puede verlos. Podés explorar una guía de ejemplo antes de empezar.';
  } catch (e) {
    $('notice').hidden = true;
    $('empty').hidden = false;
    $('empty-title').textContent = 'TV en vivo';
    $('empty-text').textContent = e.message;
  }
}
init();
