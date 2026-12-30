// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Suggestions.
 * @param {{account: any, catalog: any, media: any, searchMatch: any, onChoose?: Function}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSuggestions(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const input = environment.document.getElementById('query'),
    form = environment.document.getElementById('search-form');
  if (!input || !form) return {};
  const popup = environment.document.createElement('div');
  popup.id = 'search-suggestions';
  popup.hidden = true;
  if (popup.showPopover) popup.setAttribute('popover', 'manual');
  const heading = environment.document.createElement('div');
  heading.className = 'search-suggestions-heading';
  const title = environment.document.createElement('strong'),
    clear = environment.document.createElement('button');
  clear.type = 'button';
  clear.textContent = 'Borrar recientes';
  heading.append(title, clear);
  const list = environment.document.createElement('div');
  list.id = 'search-suggestion-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Sugerencias de búsqueda');
  const status = environment.document.createElement('p');
  status.className = 'search-suggestions-status';
  status.setAttribute('role', 'status');
  const scopes = environment.document.createElement('div');
  scopes.className = 'search-scopes';
  for (const [scope, label] of [
    ['actor', 'Actor o actriz'],
    ['director', 'Dirección'],
    ['saga', 'Saga'],
  ]) {
    const btn = environment.document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = () => {
      const name = input.value.replace(/^(actor|director|saga):\s*/i, '').trim();
      input.value = scope + ': ' + name;
      if (name.length >= 2) {
        close();
        dependencies.onChoose?.();
        dependencies.catalog.search();
      } else {
        input.focus();
        suggest();
      }
    };
    scopes.append(btn);
  }
  popup.append(heading, scopes, list, status);
  environment.document.body.append(popup);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('autocomplete', 'off');
  input.maxLength = 120;
  let timer = null,
    controller = null,
    epoch = 0,
    index = -1,
    rows = [],
    composing = false,
    owner = '';
  const cache = new Map();
  const allowed = () =>
    !dependencies.account || ['account', 'local'].includes(dependencies.account.mode);
  const storageKey = () => {
    if (!allowed()) return '';
    return 'frangaflix-search-recent:' + String(dependencies.account?.user?.id || 'local');
  };
  function recent() {
    try {
      const stored = JSON.parse(environment.localStorage.getItem(storageKey()) || '[]');
      return Array.isArray(stored)
        ? stored.filter((s) => typeof s === 'string' && s.trim() && s.length <= 120).slice(0, 8)
        : [];
    } catch {
      return [];
    }
  }
  function remember(query) {
    const q = String(query || '')
        .trim()
        .slice(0, 120),
      key = storageKey();
    if (!q || !key) return;
    try {
      environment.localStorage.setItem(
        key,
        JSON.stringify(
          [
            q,
            ...recent().filter(
              (s) => dependencies.searchMatch.clean(s) !== dependencies.searchMatch.clean(q),
            ),
          ].slice(0, 8),
        ),
      );
    } catch {
      // Las búsquedas recientes son opcionales si no hay almacenamiento disponible.
    }
  }
  function close() {
    epoch++;
    environment.clearTimeout(timer);
    controller?.abort();
    controller = null;
    if (popup.hidePopover)
      try {
        popup.hidePopover();
      } catch {
        // El popover puede estar cerrado; ocultar igualmente el contenedor.
      }
    popup.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    index = -1;
  }
  function place() {
    if (popup.hidden) return;
    const mobileDock =
      environment.document.defaultView
        .getComputedStyle(environment.document.body)
        .getPropertyValue('--mobile-dock-active')
        .trim() === '1';
    const r = form.getBoundingClientRect(),
      width = Math.min(mobileDock ? r.width : Math.max(320, r.width), environment.innerWidth - 24),
      viewport = environment.window.visualViewport,
      bottom = Math.min(
        environment.innerHeight,
        viewport ? viewport.height + viewport.offsetTop : environment.innerHeight,
      ),
      below = bottom - r.bottom - 20;
    popup.style.width = width + 'px';
    popup.style.left = Math.max(12, Math.min(r.left, environment.innerWidth - width - 12)) + 'px';
    if (mobileDock) {
      const topEdge = Math.max(8, (viewport?.offsetTop || 0) + 8);
      const height = Math.max(40, Math.min(360, r.top - topEdge - 8));
      popup.style.maxHeight = height + 'px';
      popup.style.top =
        Math.max(topEdge, r.top - Math.min(popup.getBoundingClientRect().height, height) - 8) +
        'px';
    } else if (below < 100 && r.top > 120) {
      const height = Math.min(360, r.top - 20);
      popup.style.maxHeight = height + 'px';
      popup.style.top = Math.max(8, r.top - Math.min(popup.scrollHeight, height) - 8) + 'px';
    } else {
      const top = Math.max(8, Math.min(r.bottom + 8, bottom - 80));
      popup.style.top = top + 'px';
      popup.style.maxHeight = Math.max(60, bottom - top - 12) + 'px';
    }
  }
  function open() {
    if (!allowed()) return;
    popup.hidden = false;
    if (popup.showPopover && !popup.matches(':popover-open')) popup.showPopover();
    input.setAttribute('aria-expanded', 'true');
    place();
  }
  function selected(next) {
    index = next;
    rows.forEach((row, i) => row.node.setAttribute('aria-selected', String(i === index)));
    if (index < 0) input.removeAttribute('aria-activedescendant');
    else {
      input.setAttribute('aria-activedescendant', rows[index].node.id);
      rows[index].node.scrollIntoView({ block: 'nearest' });
    }
  }
  function choose(row) {
    if (!row) return;
    if (row.item) {
      remember(input.value);
      close();
      input.blur();
      dependencies.onChoose?.();
      if (row.item.type === 'person') {
        input.value = row.item.role + ': ' + row.item.title;
        dependencies.catalog.search();
        return;
      }
      if (row.item.type === 'anime') dependencies.catalog.openAnime(row.item);
      else dependencies.catalog.openDetail(row.item);
    } else {
      input.value = row.query;
      close();
      dependencies.onChoose?.();
      dependencies.catalog.search();
    }
  }
  function render(items, kind, message = '') {
    title.textContent = kind === 'recent' ? 'Búsquedas recientes' : 'Sugerencias';
    clear.hidden = kind !== 'recent';
    list.replaceChildren();
    rows = [];
    selected(-1);
    const group = (m) =>
      m.type === 'person'
        ? 'Personas'
        : m.isAnime || m.type === 'anime'
          ? 'Anime'
          : m.type === 'tv'
            ? 'Series'
            : 'Películas';
    const visible = items.slice(0, 8);
    const groups = new Map();
    for (const item of visible) {
      const label = kind === 'recent' ? '' : group(item);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    }
    for (const [label, values] of groups) {
      if (label && groups.size > 1) {
        const heading = environment.document.createElement('div');
        heading.className = 'suggestion-group';
        heading.setAttribute('role', 'presentation');
        heading.textContent = label;
        list.append(heading);
      }
      for (const value of values) {
        const item = kind === 'recent' ? null : value,
          node = environment.document.createElement('button');
        node.type = 'button';
        node.id = 'search-option-' + rows.length;
        node.className = 'search-suggestion';
        node.setAttribute('role', 'option');
        node.setAttribute('aria-selected', 'false');
        node.tabIndex = -1;
        const text = environment.document.createElement('span'),
          name = environment.document.createElement('strong'),
          meta = environment.document.createElement('small');
        name.textContent = item ? item.title : value;
        meta.textContent = item
          ? [
              item.year,
              item.type === 'person'
                ? item.role === 'director'
                  ? 'Dirección'
                  : 'Actuación'
                : item.isAnime
                  ? 'Anime'
                  : item.type === 'tv'
                    ? 'Serie'
                    : item.type === 'anime'
                      ? 'Anime'
                      : 'Película',
            ]
              .filter(Boolean)
              .join(' · ')
          : 'Buscar de nuevo';
        text.append(name, meta);
        if (item?.poster) {
          const img = environment.document.createElement('img');
          img.src = item.poster;
          if (item.type === 'person') img.className = 'suggestion-face';
          img.alt = '';
          img.loading = 'lazy';
          img.onerror = () => img.remove();
          node.append(img);
        } else {
          const icon = environment.document.createElement('span');
          icon.className = 'search-suggestion-icon';
          icon.textContent = item ? '⌕' : '↶';
          icon.setAttribute('aria-hidden', 'true');
          node.append(icon);
        }
        node.append(text);
        const row = { node, item, query: item ? '' : value };
        node.onclick = () => choose(row);
        rows.push(row);
        list.append(node);
      }
    }
    status.textContent = message;
    status.hidden = !message;
    scopes.hidden =
      dependencies.catalog.view === 'favorites' || kind === 'recent' || !input.value.trim();
    if (items.length || message) open();
    else close();
  }
  const kind = () =>
    dependencies.catalog.view === 'movie'
      ? 'movie'
      : dependencies.catalog.view === 'tv'
        ? 'tv'
        : 'multi';
  function candidates() {
    return dependencies.catalog.searchCandidates();
  }
  async function suggest() {
    environment.clearTimeout(timer);
    controller?.abort();
    const ticket = ++epoch;
    if (!allowed()) {
      close();
      return;
    }
    const q = input.value.trim().slice(0, 120);
    if (!q) {
      render(recent(), 'recent');
      return;
    }
    if (dependencies.catalog.view !== 'favorites' && /^(actor|director|saga):/i.test(q)) {
      render([], 'results', 'Escribí el nombre y pulsá Buscar.');
      return;
    }
    const local = dependencies.searchMatch.rank(q, candidates());
    render(
      local,
      'results',
      q.length < 2 ? 'Escribí al menos 2 caracteres.' : 'Buscando sugerencias…',
    );
    if (q.length < 2) return;
    if (
      local.length >= 8 &&
      dependencies.searchMatch.clean(local[0].title).startsWith(dependencies.searchMatch.clean(q))
    ) {
      render(local, 'results');
      return;
    }
    if (dependencies.catalog.view === 'favorites') {
      status.textContent = local.length ? '' : 'No hay coincidencias en tu lista.';
      status.hidden = !!local.length;
      return;
    }
    const type = kind(),
      key = type + ':' + q.toLowerCase();
    timer = environment.setTimeout(async () => {
      controller = new environment.AbortController();
      const signal = controller.signal;
      try {
        let items = lookup(key)?.items;
        if (!items) {
          const response = await environment.fetch(
            '/api/frame/search?' + new environment.URLSearchParams({ q, type, page: '1' }),
            {
              signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(10000)]),
            },
          );
          if (!response.ok) throw Error('search');
          const data = await response.json();
          if (data.success === false) throw Error('search');
          items = (data.results || [])
            .filter((m) => m.type !== 'anime' && m.media_type !== 'person')
            .map(dependencies.media.normalize)
            .filter((m) => /^\d+$/.test(m.id));
          if (ticket !== epoch || signal.aborted) return;
          if (Array.isArray(data.people))
            items.splice(
              3,
              0,
              ...data.people.slice(0, 3).map((person) => ({
                ...person,
                type: 'person',
                title: person.name,
                poster: person.image,
              })),
            );
          cache.set(key, { items, data, until: Date.now() + 120000 });
          if (cache.size > 40) cache.delete(cache.keys().next().value);
        }
        if (ticket !== epoch || signal.aborted) return;
        const seen = new Set(),
          combined = [...items, ...local].filter((m) => {
            const k = m.type + ':' + m.id;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        render(
          combined,
          'results',
          !items.length && local.length
            ? '¿Quisiste decir «' + local[0].title + '»?'
            : combined.length
              ? ''
              : 'Sin sugerencias. Tocá Buscar para ver los resultados completos.',
        );
      } catch {
        if (ticket !== epoch || signal.aborted) return;
        render(
          local,
          'results',
          local.length
            ? 'Mostrando coincidencias del catálogo cargado.'
            : 'No pudimos cargar sugerencias. Podés reintentar con Buscar.',
        );
      }
    }, 300);
  }
  input.addEventListener('input', () => {
    if (!composing) suggest();
  });
  input.addEventListener('focus', suggest);
  input.addEventListener('compositionstart', () => {
    composing = true;
    close();
  });
  input.addEventListener('compositionend', () => {
    composing = false;
    suggest();
  });
  input.addEventListener('keydown', (event) => {
    if (composing || event.isComposing) return;
    if (event.key === 'Escape' && !popup.hidden) {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && !popup.hidden && rows.length) {
      event.preventDefault();
      event.stopImmediatePropagation();
      selected(
        index < 0
          ? event.key === 'ArrowDown'
            ? 0
            : rows.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length,
      );
    } else if (event.key === 'Enter' && !popup.hidden && index >= 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      choose(rows[index]);
    } else if (event.key === 'Tab') close();
  });
  clear.onclick = () => {
    try {
      environment.localStorage.removeItem(storageKey());
    } catch {
      // Actualizar la lista visible aunque el navegador impida borrar la copia local.
    }
    render([], 'recent', 'No hay búsquedas recientes.');
    input.focus();
  };
  environment.document.addEventListener('pointerdown', (event) => {
    if (!popup.contains(event.target) && event.target !== input) close();
  });
  environment.document.addEventListener('focusin', (event) => {
    if (event.target !== input && !popup.contains(event.target)) close();
  });
  environment.document
    .querySelectorAll('[data-view]')
    .forEach((button) => button.addEventListener('click', close));
  environment.window.visualViewport?.addEventListener('resize', place);
  environment.window.addEventListener('resize', place);
  environment.window.addEventListener('scroll', place, true);
  environment.window.addEventListener('popstate', close);
  environment.window.addEventListener('frangaflix:library-updated', () => {
    const next = storageKey();
    if (next !== owner) {
      owner = next;
      cache.clear();
      close();
    }
  });
  function lookup(key) {
    const entry = cache.get(key);
    if (entry && entry.until > Date.now()) return entry;
    cache.delete(key);
  }
  return {
    cached(query, type) {
      return allowed() ? lookup(type + ':' + query.toLowerCase())?.data : null;
    },
    submitted(query) {
      remember(query);
      close();
    },
    close,
    reposition: place,
  };
}
