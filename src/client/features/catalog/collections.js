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
  function render() {
    const groups = deps.sagas?.groups;
    if (!groups || doc.body.classList.contains('tv-mode')) return false;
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
    heading.append(element('h3', '', 'Colecciones'), arrows);
    section.append(heading, track);
    deps.dom.$('content').append(section);
    function choose(id) {
      offset = track.scrollLeft;
      active = active === id ? '' : id;
      deps.catalog.render();
      doc.querySelector('[data-collection="' + id + '"]')?.focus({ preventScroll: true });
    }
    for (const [id, cover] of Object.entries(covers)) {
      const group = groups.find((g) => g.id === id);
      if (!group) continue;
      const card = button('', group.name, () => choose(id));
      card.className = 'genre-tile collection-tile';
      card.dataset.collection = id;
      card.setAttribute('aria-expanded', String(active === id));
      const img = element('img', '');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      const fallback =
        'https://images.metahub.space/background/medium/' + group.items[0].imdb + '/img';
      img.onerror = () => {
        if (img.src === fallback) img.remove();
        else img.src = fallback;
      };
      img.src = cover ? 'https://image.tmdb.org/t/p/w500/' + cover + '.jpg' : fallback;
      const label = element('span', '', group.name);
      label.append(element('small', '', group.items.length + ' películas'));
      card.append(img, label);
      track.append(card);
    }
    track.scrollLeft = offset;
    track.onscroll = () => {
      if (track.isConnected) offset = track.scrollLeft;
    };
    const group = groups.find((g) => g.id === active);
    if (!group) return false;
    const bar = element('div', 'collection-title');
    const title = element('h3', '', group.name);
    const watched = (m) =>
      !!(
        deps.store.watched?.['movie:' + m.id] ||
        deps.store.playbackHistory?.['movie:' + m.id]?.completed
      );
    const total = group.items.filter(watched).length;
    title.append(
      element('small', '', 'Orden de estreno · ' + total + ' de ' + group.items.length + ' vistas'),
    );
    bar.append(
      title,
      button('Ver todas las películas', 'Cerrar colección', () => choose(group.id)),
    );
    section.append(bar);
    const known = new Map(
      deps.catalog
        .allCatalogItems()
        .filter((m) => m.type === 'movie')
        .map((m) => [m.id, m]),
    );
    const phases = group.phases || [0];
    phases.forEach((start, index) => {
      const films = group.items.slice(start, phases[index + 1]);
      if (group.phases)
        section.append(
          element(
            'h4',
            '',
            'Fase ' + (index + 1) + ' · ' + films[0].year + '–' + films.at(-1).year,
          ),
        );
      const grid = element('div', 'grid');
      for (const [i, film] of films.entries()) {
        const stored = known.get(film.id);
        const media = { ...stored, ...film, poster: stored?.poster || film.poster };
        deps.catalog.card(media, grid);
        const label = grid.lastElementChild.querySelector('.card-meta');
        label.textContent = start + i + 1 + ' · ' + film.year + (watched(film) ? ' · ✓ Vista' : '');
      }
      section.append(grid);
    });
    return true;
  }
  return { render };
}
