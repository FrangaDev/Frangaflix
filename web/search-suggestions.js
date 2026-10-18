'use strict';
window.FxSearchSuggestions = (() => {
  const input = document.getElementById('query'),
    form = document.getElementById('search-form');
  if (!input || !form) return {};
  const popup = document.createElement('div');
  popup.id = 'search-suggestions';
  popup.hidden = true;
  if (popup.showPopover) popup.setAttribute('popover', 'manual');
  const heading = document.createElement('div');
  heading.className = 'search-suggestions-heading';
  const title = document.createElement('strong'),
    clear = document.createElement('button');
  clear.type = 'button';
  clear.textContent = 'Borrar recientes';
  heading.append(title, clear);
  const list = document.createElement('div');
  list.id = 'search-suggestion-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Sugerencias de búsqueda');
  const status = document.createElement('p');
  status.className = 'search-suggestions-status';
  status.setAttribute('role', 'status');
  popup.append(heading, list, status);
  document.body.append(popup);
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
  const allowed = () => !window.FxAccount || ['account', 'local'].includes(FxAccount.mode);
  const storageKey = () => {
    if (!allowed()) return '';
    return 'frangaflix-search-recent:' + String(window.FxAccount?.user?.id || 'local');
  };
  function recent() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey()) || '[]');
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
      localStorage.setItem(
        key,
        JSON.stringify(
          [q, ...recent().filter((s) => FxSearchMatch.clean(s) !== FxSearchMatch.clean(q))].slice(
            0,
            8,
          ),
        ),
      );
    } catch {
      // Las búsquedas recientes son opcionales si no hay almacenamiento disponible.
    }
  }
  function close() {
    epoch++;
    clearTimeout(timer);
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
    const r = form.getBoundingClientRect(),
      width = Math.min(440, innerWidth - 24),
      viewport = window.visualViewport,
      bottom = Math.min(innerHeight, viewport ? viewport.height + viewport.offsetTop : innerHeight),
      below = bottom - r.bottom - 20;
    popup.style.width = width + 'px';
    popup.style.left = Math.max(12, Math.min(r.left, innerWidth - width - 12)) + 'px';
    if (below < 100 && r.top > 120) {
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
      if (row.item.type === 'anime') openAnime(row.item);
      else openDetail(row.item);
    } else {
      input.value = row.query;
      close();
      search();
    }
  }
  function render(items, kind, message = '') {
    title.textContent = kind === 'recent' ? 'Búsquedas recientes' : 'Sugerencias';
    clear.hidden = kind !== 'recent';
    list.replaceChildren();
    rows = [];
    selected(-1);
    for (const value of items.slice(0, 8)) {
      const item = kind === 'recent' ? null : value,
        node = document.createElement('button');
      node.type = 'button';
      node.id = 'search-option-' + rows.length;
      node.className = 'search-suggestion';
      node.setAttribute('role', 'option');
      node.setAttribute('aria-selected', 'false');
      node.tabIndex = -1;
      const text = document.createElement('span'),
        name = document.createElement('strong'),
        meta = document.createElement('small');
      name.textContent = item ? item.title : value;
      meta.textContent = item
        ? [item.year, item.type === 'tv' ? 'Serie' : item.type === 'anime' ? 'Anime' : 'Película']
            .filter(Boolean)
            .join(' · ')
        : 'Buscar de nuevo';
      text.append(name, meta);
      if (item?.poster) {
        const img = document.createElement('img');
        img.src = item.poster;
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = () => img.remove();
        node.append(img);
      } else {
        const icon = document.createElement('span');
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
    status.textContent = message;
    status.hidden = !message;
    if (items.length || message) open();
    else close();
  }
  const kind = () => (view === 'movie' ? 'movie' : view === 'tv' ? 'tv' : 'multi');
  function candidates() {
    return searchCandidates();
  }
  async function suggest() {
    clearTimeout(timer);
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
    const local = FxSearchMatch.rank(q, candidates());
    render(
      local,
      'results',
      q.length < 2 ? 'Escribí al menos 2 caracteres.' : 'Buscando sugerencias…',
    );
    if (q.length < 2) return;
    if (view === 'favorites') {
      status.textContent = local.length ? '' : 'No hay coincidencias en tu lista.';
      status.hidden = !!local.length;
      return;
    }
    const type = kind(),
      key = type + ':' + q.toLowerCase();
    timer = setTimeout(async () => {
      controller = new AbortController();
      const signal = controller.signal;
      try {
        let items = cache.get(key);
        if (!items) {
          const response = await fetch(
            '/api/frame/search?' + new URLSearchParams({ q, type, page: '1' }),
            { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) },
          );
          if (!response.ok) throw Error('search');
          const data = await response.json();
          if (data.success === false) throw Error('search');
          items = (data.results || [])
            .filter((m) => m.type !== 'anime' && m.media_type !== 'person')
            .map(normalize)
            .filter((m) => /^\d+$/.test(m.id));
          if (ticket !== epoch || signal.aborted) return;
          cache.set(key, items);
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
            ? 'Coincidencias con nombres similares del catálogo cargado.'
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
      localStorage.removeItem(storageKey());
    } catch {
      // Actualizar la lista visible aunque el navegador impida borrar la copia local.
    }
    render([], 'recent', 'No hay búsquedas recientes.');
    input.focus();
  };
  document.addEventListener('pointerdown', (event) => {
    if (!popup.contains(event.target) && event.target !== input) close();
  });
  document.addEventListener('focusin', (event) => {
    if (event.target !== input && !popup.contains(event.target)) close();
  });
  document
    .querySelectorAll('[data-view]')
    .forEach((button) => button.addEventListener('click', close));
  window.visualViewport?.addEventListener('resize', place);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  window.addEventListener('popstate', close);
  window.addEventListener('frangaflix:library-updated', () => {
    const next = storageKey();
    if (next !== owner) {
      owner = next;
      cache.clear();
      close();
    }
  });
  return {
    submitted(query) {
      remember(query);
      close();
    },
    close,
  };
})();
