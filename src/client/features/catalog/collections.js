import { collectionSync } from './collection-sync.js';
// Los fondos identifican las colecciones. Cada ficha conserva su propia portada.
const covers = {
  infinity: 'mDfJG3LC3Dqb67AZ52x3Z0jU0uB',
  'harry-potter': 'hziiv14OpD73u9gAak4XDDfBKa2',
  lotr: 'vRQnzOn4HjIMX4LBq9nHhFXbsSu',
  'star-wars': 'zqkmTXzjkAgXmEWLRsY4UpTWCeo',
  matrix: 'fNG7i7RqMErkcqhohV2a6cV1Ehy',
  'john-wick': 'ziEuG1essDuWuC5lpWUaw1uXY2O',
  hobbit: null,
  pirates: null,
  'back-to-the-future': null,
};

export function createCollections(deps, env) {
  const doc = env.document;
  const check = collectionSync(deps, doc);
  let previousFilter = '';
  let directory = false,
    query = '',
    category = '',
    chronological = false,
    returnY = 0;
  const fold = (value) =>
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]/g, '');
  let active = '',
    offset = 0;
  function element(tag, cls, text = '') {
    const node = doc.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }
  function button(text, label, action) {
    const b = element('button', '', text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.onclick = action;
    return b;
  }
  function render(genres = new Set()) {
    const groups = deps.sagas?.groups;
    if (!groups || doc.body.classList.contains('tv-mode')) return false;
    const filterKey = [...genres].sort().join(',');
    if (filterKey !== previousFilter) {
      previousFilter = filterKey;
      active = query = category = '';
      chronological = directory = false;
      offset = 0;
    }
    check(active);
    const section = element('section', 'movie-collections');
    section.setAttribute('aria-label', 'Colecciones');
    const heading = element('div', 'discovery-heading');
    const track = element('div', 'discovery-track');
    const arrows = element('div', 'discovery-arrows');
    for (const direction of [-1, 1])
      arrows.append(
        button(
          direction === 1 ? '›' : '‹',
          direction === 1 ? 'Colecciones siguientes' : 'Colecciones anteriores',
          () =>
            track.scrollBy({
              left: track.clientWidth * 0.85 * direction,
              behavior:
                doc.body.dataset.motion === 'off' ||
                env.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
                  ? 'instant'
                  : 'smooth',
            }),
        ),
      );
    const watched = (m) =>
      !!(
        deps.store.watched?.['movie:' + m.id] ||
        deps.store.playbackHistory?.['movie:' + m.id]?.completed
      );
    const library = groups.filter(
      (g) =>
        g.id &&
        g.category &&
        (!genres.size || g.items.some((m) => [...genres].every((tag) => m.genres?.includes(tag)))),
    );
    if (!library.length) return false;
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = (m) => m.date > today;
    const group = library.find((g) => g.id === active);
    const featured = [
      'infinity',
      'multi',
      'spidey',
      'xmen',
      'harry-potter',
      'lotr',
      'star-wars',
      'nolan',
      'fast',
      'warren',
      'pixar',
      'dbz',
      'matrix',
      'john-wick',
      'hobbit',
      'pirates',
      'back-to-the-future',
    ];
    function refresh() {
      deps.catalog.render();
      doc.querySelector('.movie-collections')?.scrollIntoView?.({ block: 'start' });
    }
    function choose(id) {
      if (!directory) offset = track.scrollLeft;
      if (directory && !active) returnY = env.window.scrollY;
      active = active === id ? '' : id;
      chronological = false;
      refresh();
      if (!active && directory) env.window.scrollTo?.(0, returnY);
      doc.querySelector('[data-collection="' + id + '"]')?.focus({ preventScroll: true });
    }
    const toggle = button(
      directory ? 'Volver a películas' : 'Ver todas',
      directory ? 'Volver a películas' : 'Ver todas las colecciones',
      () => {
        directory = !directory;
        active = '';
        chronological = false;
        refresh();
      },
    );
    toggle.className = 'collection-toggle';
    heading.append(
      element(
        'h3',
        '',
        directory
          ? 'Todas las colecciones'
          : genres.size
            ? 'Colecciones por género'
            : 'Colecciones',
      ),
      toggle,
    );
    if (!directory) heading.append(arrows);
    if (!directory || !group) section.append(heading);
    deps.dom.$('content').append(section);
    function tile(entry) {
      const { id, name, items } = entry;
      const card = button('', name, () => choose(id));
      card.className = 'genre-tile collection-tile';
      card.dataset.collection = id;
      card.setAttribute('aria-expanded', String(active === id));
      const img = element('img', '');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      const film = items[id === 'mcu' || id === 'spidey' ? items.length - 1 : 0];
      const fallback =
        film.backdrop ||
        (film.imdb
          ? 'https://images.metahub.space/background/medium/' + film.imdb + '/img'
          : film.poster);
      img.onerror = () => {
        if (!film.poster) {
          img.remove();
          return;
        }
        if (img.src === film.poster) img.remove();
        else img.src = img.src === fallback ? film.poster : fallback;
      };
      img.src = covers[id] ? 'https://image.tmdb.org/t/p/w500/' + covers[id] + '.jpg' : fallback;
      const label = element('span', '', name);
      const seen = items.filter(watched).length;
      label.append(
        element(
          'small',
          '',
          seen === items.length
            ? '✓ Completada'
            : seen
              ? seen + ' de ' + items.length + ' vistas'
              : items.length + ' películas',
        ),
      );
      card.append(img, label);
      if (seen) {
        const progress = element('progress', '');
        progress.max = items.length;
        progress.value = seen;
        card.append(progress);
      }
      return card;
    }
    if (directory && !group) {
      const tools = element('div', 'collection-tools');
      const input = element('input', '');
      input.type = 'search';
      input.placeholder = 'Buscar una saga o película';
      input.setAttribute('aria-label', input.placeholder);
      input.value = query;
      const select = element('select', '');
      select.setAttribute('aria-label', 'Género o universo');
      for (const key of ['', ...new Set(library.map((g) => g.category))]) {
        const option = element('option', '', key || 'Todos los géneros y universos');
        option.value = key;
        select.append(option);
      }
      select.value = category;
      const count = element('small', '');
      count.setAttribute('role', 'status');
      tools.append(input, select, count);
      const grid = element('div', 'collection-directory');
      section.append(tools, grid);
      function filter() {
        query = input.value;
        category = select.value;
        const q = fold(query);
        const matches = library.filter(
          (g) =>
            (!category || category === g.category) &&
            (!q ||
              fold(g.name).includes(q) ||
              fold(g.category).includes(q) ||
              g.items.some((m) => fold(m.title).includes(q))),
        );
        matches.sort(
          (a, b) =>
            Number(fold(b.name).includes(q)) - Number(fold(a.name).includes(q)) ||
            a.name.localeCompare(b.name, 'es'),
        );
        count.textContent = matches.length === 1 ? '1 colección' : matches.length + ' colecciones';
        grid.replaceChildren(...matches.map(tile));
        if (!matches.length)
          grid.append(
            element('p', 'empty', 'No hay coincidencias. Probá con otra saga o categoría.'),
          );
      }
      input.oninput = select.onchange = filter;
      filter();
      return true;
    }
    if (!directory) {
      section.append(track);
      const picks = genres.size
        ? library
        : featured.map((id) => library.find((g) => g.id === id)).filter(Boolean);
      for (const item of picks.length ? picks : library.slice(0, 17)) track.append(tile(item));
      track.scrollLeft = offset;
      track.onscroll = () => {
        if (track.isConnected) offset = track.scrollLeft;
      };
    }
    if (!group) return false;
    const bar = element('div', 'collection-title');
    const title = element('h3', '', group.name);
    const ordered =
      chronological && group.chronology ? group.chronology.map((i) => group.items[i]) : group.items;
    const total = group.items.filter(watched).length;
    title.append(
      element(
        'small',
        '',
        (chronological ? 'Orden cronológico · ' : 'Orden de estreno · ') +
          total +
          ' de ' +
          group.items.length +
          ' vistas',
      ),
    );
    bar.append(
      title,
      button(directory ? '‹ Volver a colecciones' : 'Cerrar colección', 'Cerrar colección', () =>
        choose(group.id),
      ),
    );
    section.append(bar);
    const known = new Map(
      deps.catalog
        .allCatalogItems()
        .filter((m) => m.type === 'movie')
        .map((m) => [m.id, m]),
    );
    const tools = element('div', 'collection-tools');
    if (group.chronology) {
      const order = button(
        chronological ? 'Orden de estreno' : 'Orden cronológico',
        'Cambiar orden de la colección',
        () => {
          chronological = !chronological;
          deps.catalog.render();
          doc.querySelector('.collection-order')?.focus({ preventScroll: true });
        },
      );
      order.className = 'collection-order';
      tools.append(order);
    }
    const next = ordered.find((m) => !watched(m) && !upcoming(m));
    if (next) {
      const play = button(
        '▶ ' + (total ? 'Continuar' : 'Empezar') + ' · ' + next.title,
        'Reproducir ' + next.title,
        () => deps.catalog.watchEpisode(next, { season: 1, episode: 1 }),
      );
      play.className = 'collection-play';
      tools.append(play);
    } else
      tools.append(
        element(
          'strong',
          '',
          total === ordered.length
            ? '✓ Colección completada'
            : 'Al día · Próximos estrenos pendientes',
        ),
      );
    section.append(tools);
    const phases = (!chronological && group.phases) || [0];
    phases.forEach((start, index) => {
      const films = ordered.slice(start, phases[index + 1]);
      if (!chronological && group.phases)
        section.append(
          element(
            'h4',
            '',
            'Fase ' +
              (index + (group.firstPhase || 1)) +
              ' · ' +
              films[0].year +
              '–' +
              films.at(-1).year,
          ),
        );
      const grid = element('div', 'grid');
      for (const [i, film] of films.entries()) {
        const stored = known.get(film.id);
        const media = {
          ...stored,
          ...film,
          title: stored?.title || film.title,
          poster: stored?.poster || film.poster,
        };
        deps.catalog.card(media, grid);
        const label = grid.lastElementChild.querySelector('.card-meta');
        if (upcoming(film)) {
          label.textContent = 'Estreno · ' + film.date.split('-').reverse().join('/');
          grid.lastElementChild.classList.add('collection-upcoming');
          continue;
        }
        label.textContent = start + i + 1 + ' · ' + film.year + (watched(film) ? ' · ✓ Vista' : '');
      }
      section.append(grid);
    });
    return true;
  }
  return { render };
}
