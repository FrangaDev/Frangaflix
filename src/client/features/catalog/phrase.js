import { genres, countries, orders, sections } from '../../../shared/catalog-phrase.js';

const list = new Intl.ListFormat('es', { type: 'conjunction' });
const region = new Intl.DisplayNames(['es-AR'], { type: 'region' });
const countryOptions = countries
  .map((code) => [code, region.of(code)])
  .sort((a, b) => a[1].localeCompare(b[1], 'es'));
const periodName = (value) => (value.endsWith('d') ? 'los años ' + value.slice(0, 4) : value);
const defaults = () => ({ genres: new Set(), period: new Set(), country: '', order: 'popular' });
const orderLabels = {
  popular: 'lo más popular primero',
  rating: 'lo mejor valorado primero',
  new: 'lo más reciente primero',
  old: 'lo más antiguo primero',
};

export function createPhrase(deps, state, env) {
  const doc = env.document,
    root = doc.getElementById('catalog-phrase');
  if (!root) return null;
  const content = doc.getElementById('content');
  const saved = new Map(),
    cache = new Map();
  let view,
    choice,
    available,
    active,
    trigger,
    timer,
    ticket = 0;
  const make = (tag, cls = '', text = '') => {
    const el = doc.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const button = (text, run, cls = '') => {
    const b = make('button', cls, text);
    b.type = 'button';
    b.onclick = run;
    return b;
  };
  const menu = make('div', 'phrase-menu');
  menu.id = 'phrase-menu';
  menu.hidden = true;
  menu.setAttribute('role', 'group');
  doc.body.append(menu);
  const words = {},
    line = make('h2', 'phrase-line'),
    chips = make('div', 'phrase-chips');
  const hint = make('p', 'phrase-hint', 'Tocá las palabras subrayadas para cambiar los filtros.');
  const clear = button(
    'Borrar frase',
    () => {
      choice = defaults();
      saved.set(view, choice);
      close();
      change();
      words.section.focus();
    },
    'phrase-clear',
  );
  const footer = make('div', 'phrase-summary');
  const count = make('span');
  count.setAttribute('role', 'status');
  footer.append(count, clear);
  function close(focus = false) {
    if (!trigger) return;
    trigger.setAttribute('aria-expanded', 'false');
    menu.hidden = true;
    if (focus) trigger.focus({ preventScroll: true });
    active = null;
    trigger = null;
  }
  function position() {
    if (!trigger) return;
    const rects = trigger.getClientRects(),
      r = rects[rects.length - 1] || trigger.getBoundingClientRect();
    const w = env.window.innerWidth,
      h = env.window.innerHeight;
    const below = h - r.bottom - 18,
      above = r.top - 18;
    const up = below < 220 && above > below;
    menu.style.maxHeight = Math.max(100, Math.min(420, up ? above : below)) + 'px';
    menu.style.left = Math.max(10, Math.min(r.left, w - menu.offsetWidth - 10)) + 'px';
    menu.style.top = Math.max(8, up ? r.top - menu.offsetHeight - 9 : r.bottom + 9) + 'px';
  }
  doc.addEventListener('pointerdown', (event) => {
    if (trigger && !menu.contains(event.target) && !trigger.contains(event.target)) close();
  });
  doc.addEventListener('focusin', (event) => {
    if (trigger && !menu.contains(event.target) && trigger !== event.target) close();
  });
  doc.addEventListener(
    'keydown',
    (event) => {
      if (trigger && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    },
    true,
  );
  env.window.addEventListener('resize', position);
  env.window.addEventListener('scroll', () => close(), { passive: true });
  function pick(field, value) {
    if (field === 'section') {
      close();
      doc.querySelector('[data-view="' + value + '"]')?.click();
      words.section.focus({ preventScroll: true });
      return;
    }
    const multiple = choice[field] instanceof Set;
    if (multiple) {
      const set = choice[field];
      if (!value) set.clear();
      else if (set.has(value)) set.delete(value);
      else {
        if (field === 'period') {
          for (const old of set)
            if (old.slice(0, 3) === value.slice(0, 3) && (old.endsWith('d') || value.endsWith('d')))
              set.delete(old);
        }
        set.add(value);
      }
    } else choice[field] = value;
    if (!multiple) close(true);
    change();
  }
  function open(field) {
    const toggle = active === field;
    close();
    if (toggle) return;
    trigger = words[field];
    active = field;
    trigger.setAttribute('aria-expanded', 'true');
    menu.dataset.field = field;
    menu.replaceChildren();
    menu.setAttribute('aria-label', trigger.textContent);
    const group = (options, title = '') => {
      if (title) menu.append(make('strong', '', title));
      const grid = make('div', 'phrase-options');
      for (const [id, label] of options) {
        const option = button(label, () => pick(field, id));
        option.dataset.value = id;
        grid.append(option);
      }
      menu.append(grid);
    };
    if (field === 'section') group(Object.entries(sections));
    if (field === 'order') group(Object.entries(orders));
    if (field === 'genres') {
      group([['', 'Todos los géneros']]);
      group(available);
    }
    if (field === 'country') {
      group([['', 'Cualquier país']]);
      group(countryOptions);
    }
    if (field === 'period') {
      const year = new Date().getFullYear(),
        decade = year - (year % 10);
      group([['', 'Cualquier año']]);
      group(
        Array.from({ length: (decade - 1950) / 10 + 1 }, (_, i) => [
          decade - i * 10 + 'd',
          'Años ' + (decade - i * 10),
        ]),
        'Décadas',
      );
      group(
        Array.from({ length: year - 1899 }, (_, i) => [String(year - i), String(year - i)]),
        'Años',
      );
    }
    menu.hidden = false;
    menu.scrollTop = 0;
    syncMenu();
    position();
    menu.querySelector('button')?.focus({ preventScroll: true });
  }
  function syncMenu() {
    if (!active) return;
    const value = active === 'section' ? view : choice[active];
    for (const option of menu.querySelectorAll('button')) {
      const id = option.dataset.value;
      option.setAttribute(
        'aria-pressed',
        String(value instanceof Set ? (id ? value.has(id) : !value.size) : value === id),
      );
    }
  }
  for (const [key, before] of [
    ['section', ''],
    ['genres', ' de '],
    ['period', ', de '],
    ['country', ', de '],
    ['order', ', '],
  ]) {
    const word = button('', () => open(key), 'phrase-word');
    word.setAttribute('aria-controls', menu.id);
    word.setAttribute('aria-expanded', 'false');
    words[key] = word;
    line.append(before, word);
  }
  root.append(line, hint, chips, footer);
  function update() {
    const { genres, period, country, order } = choice;
    words.section.textContent = sections[view];
    words.genres.textContent =
      list.format(
        available.filter(([id]) => genres.has(id)).map(([, label]) => label.toLowerCase()),
      ) || 'todos los géneros';
    words.period.textContent = list.format([...period].map(periodName)) || 'cualquier año';
    words.country.textContent = country ? region.of(country) : 'cualquier país';
    words.order.textContent = orderLabels[order];
    for (const key of Object.keys(words))
      words[key].classList.toggle(
        'chosen',
        key === 'section' ||
          (key === 'order'
            ? order !== 'popular'
            : key === 'country'
              ? !!country
              : choice[key].size > 0),
      );
    for (const chip of chips.children)
      chip.setAttribute(
        'aria-pressed',
        String(chip.dataset.key ? genres.has(chip.dataset.key) : !genres.size),
      );
    footer.hidden = !genres.size && !period.size && !country && order === 'popular';
    syncMenu();
    position();
  }
  function change() {
    update();
    if (footer.hidden) {
      deps.catalog.render();
      return;
    }
    schedule();
  }
  function schedule() {
    const id = ++ticket;
    env.clearTimeout(timer);
    count.textContent = 'Buscando títulos…';
    content.replaceChildren();
    if (view === 'movie' && choice.genres.size && deps.catalog.collections?.render(choice.genres)) {
      count.textContent = 'Colecciones';
      return;
    }
    timer = env.setTimeout(() => load(id), 250);
  }
  async function load(id) {
    const { genres, period, country, order } = choice;
    const types = view === 'anime' ? ['movie', 'tv'] : [view];
    const sources = [];
    for (const type of types) {
      if (type === 'tv' && available.some(([key, , , tv]) => genres.has(key) && !tv)) continue;
      for (const date of period.size ? period : ['']) {
        const params = new URLSearchParams({
          explore: 'phrase',
          section: view,
          type,
          genres: [...genres].join(','),
          country,
          order,
          period: date,
        });
        sources.push({ path: '/api/discovery?' + params, page: 1 });
      }
    }
    const found = new Map();
    const more = button('Cargar más', () => next(), 'phrase-more');
    const grid = make('div', 'grid phrase-grid');
    const status = make('p', 'fine');
    content.append(grid, status, more);
    async function next() {
      more.hidden = true;
      status.textContent = 'Cargando…';
      const queue = sources.some((s) => s.retry)
        ? sources.filter((s) => s.retry)
        : sources.filter((s) => s.page <= (s.pages ?? 1));
      let failed = false;
      async function worker() {
        while (id === ticket && queue.length) {
          const src = queue.shift(),
            path = src.path + '&page=' + src.page;
          try {
            let page = cache.get(path);
            if (!page) {
              page = await deps.api(path);
              if (!Array.isArray(page.results)) throw Error();
              if (cache.size >= 40) cache.delete(cache.keys().next().value);
              cache.set(path, page);
            }
            if (id !== ticket) return;
            for (const row of page.results) {
              const item = deps.media.normalize(row);
              found.set(deps.media.key(item), {
                item,
                popularity: row.popularity || 0,
                release: row.release || item.year,
              });
            }
            src.total = page.total ?? page.results.length;
            src.pages = page.pages || 1;
            src.retry = false;
            src.page++;
          } catch {
            src.retry = true;
            failed = true;
          }
        }
      }
      await Promise.all([worker(), worker()]);
      if (id !== ticket) return;
      const results = [...found.values()];
      if (failed && !results.length && !country) {
        const local =
          view === 'anime'
            ? ['anime_movies', 'anime_tv']
                .flatMap((key) => state.discoveryRails?.[key]?.results || [])
                .map(deps.media.normalize)
            : deps.catalog.allCatalogItems();
        for (const item of local) {
          if (view !== 'anime' && item.type !== view) continue;
          const tags = deps.metadata?.get?.(item)?.genres || item.genres || [];
          if (![...genres].every((g) => tags.includes(g))) continue;
          if (
            period.size &&
            ![...period].some((date) =>
              date.endsWith('d')
                ? String(item.year).startsWith(date.slice(0, 3))
                : String(item.year) === date,
            )
          )
            continue;
          results.push({ item, popularity: 0, release: item.year });
        }
      }
      results.sort((a, b) => {
        if (order === 'popular') return b.popularity - a.popularity;
        if (order === 'rating') return Number(b.item.rating || 0) - Number(a.item.rating || 0);
        if (!a.release || !b.release) return Number(!!b.release) - Number(!!a.release);
        return String(a.release).localeCompare(String(b.release)) * (order === 'old' ? 1 : -1);
      });
      const total = sources.reduce((n, s) => n + (s.total || 0), 0);
      const shown = failed ? results.length : total;
      count.textContent = shown.toLocaleString('es-AR') + (shown === 1 ? ' título' : ' títulos');
      grid.replaceChildren();
      for (const { item } of results) deps.catalog.card(item, grid);
      status.textContent = failed
        ? 'No se pudo cargar todo el catálogo.'
        : results.length
          ? ''
          : 'No hay títulos para esta combinación.';
      more.hidden = !sources.some((s) => s.page <= (s.pages ?? 1));
      more.textContent = failed ? 'Reintentar' : 'Cargar más';
    }
    await next();
  }
  function render(next) {
    ticket++;
    env.clearTimeout(timer);
    const enabled = Object.hasOwn(sections, next) && !doc.body.classList.contains('tv-mode');
    doc.body.classList.toggle('phrase-view', enabled);
    root.hidden = !enabled;
    if (!enabled) {
      close();
      view = null;
      return false;
    }
    if (view !== next) {
      close();
      view = next;
      if (!saved.has(view)) saved.set(view, defaults());
      choice = saved.get(view);
      available = genres.filter(([id, , , tv]) =>
        view === 'tv' ? tv : view !== 'anime' || id !== 'Animation',
      );
      chips.replaceChildren();
      for (const [id, label] of [['', 'Todos'], ...available]) {
        const chip = button(label, () => pick('genres', id));
        chip.dataset.key = id;
        chips.append(chip);
      }
    }
    update();
    if (!footer.hidden) schedule();
    return !footer.hidden;
  }
  return { render };
}
