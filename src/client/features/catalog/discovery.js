// @ts-check
import { popularGenres } from './genres.js';
import { featuredLists, PLATFORMS } from '../../../shared/catalog-addons.js';
import { countdown, releaseTime } from '../../core/release-date.js';
import { homeLayout } from './home-layout.js';
import { catalogSections, createPublicLists } from './public-lists.js';
import { browserEnvironment } from '../../core/environment.js';
import { rankForYou } from './for-you.js';
import { createHeroCarousel } from './hero-carousel.js';

/**
 * Portada y selecciones de descubrimiento; conserva las acciones nativas de las tarjetas.
 * @param {object} dependencies Contratos del catálogo.
 * @param {object} state Estado privado de navegación.
 * @param {object} host APIs del navegador.
 * @returns {object} Carga y presentación de la portada experimental.
 */
export function createDiscovery(dependencies, state, host = globalThis) {
  const environment = browserEnvironment(host);
  const document = environment.document;
  const el = dependencies.dom.$;
  const scrollPositions = new Map();
  const layout = homeLayout(environment, dependencies);
  const railCache = new Map();
  let selectedPlatform = 'netflix';
  let pending = new Set();
  let failed = new Map();
  let generation = 0;
  let loadingHome = true;
  let hasRendered = false;
  state.discoveryRails = {};
  state.platforms = {};

  function node(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function button(label, action, className = '') {
    const element = node('button', className, label);
    element.type = 'button';
    element.onclick = action;
    return element;
  }
  function normalized(items) {
    return (items || []).map(dependencies.media.normalize);
  }
  function items(key, fallback) {
    return normalized(
      state.discoveryRails[key]?.results || state.catalog?.rails?.[fallback]?.results,
    );
  }
  const heroCarousel = createHeroCarousel(
    Object.create(dependencies, {
      isHome: { value: () => state.view === 'home' && !state.searchTerm },
    }),
    host,
  );
  function hero(fallback) {
    const eligible = (item) => item.backdrop && layout.visible(item);
    const source = state.featured;
    const automatic = source === undefined || source === 'auto';
    const collection = automatic ? 'En el foco' : featuredLists[source];
    const choices =
      source === null
        ? []
        : automatic
          ? items('discovery_trending', 'trending_movies').filter(eligible).slice(0, 5)
          : state.homePending && !state.discoveryRails[source]
            ? []
            : items(source, source).filter(eligible).slice(0, 10);
    if (automatic && !choices.length && fallback) {
      const item = dependencies.media.normalize(fallback);
      if (layout.visible(item)) choices.push(item);
    }
    const publicItems = catalogSections(state).flatMap((row) => row.results);
    heroCarousel.render(
      choices.map((item) => {
        if (item.logo || !publicItems.length) return item;
        const match = publicItems.find(
          (candidate) => candidate.type === item.type && String(candidate.id) === String(item.id),
        );
        if (!match) return item;
        const extra = dependencies.media.normalize(match);
        return { ...item, logo: extra.logo, imdb: item.imdb || extra.imdb };
      }),
      collection,
    );
  }

  function rail(title, selection, options = {}) {
    const filtered = dependencies.filters.apply(selection).filter(layout.visible);
    // Cada fila pública conserva una sola versión. Para ti se calcula con la biblioteca actual.
    const reusable = !options.personal;
    const scope = JSON.stringify([
      dependencies.account?.user?.id,
      dependencies.account?.mode,
      options,
    ]);
    const cached = reusable && railCache.get(title);
    const cards = new Map();
    const previous = cached?.scope === scope ? cached.cards : null;
    function fill(track) {
      const ordered = [];
      for (const item of filtered) {
        const key = item.type + ':' + item.id;
        const saved = dependencies.store.playbackHistory?.[key];
        const signature = JSON.stringify([
          item.poster,
          item.quality,
          item.title,
          item.year,
          !!dependencies.store.favorites?.[key],
          saved?.season,
          saved?.episode,
          saved?.upNext,
          saved?.time,
          saved?.duration,
          saved?.completed,
        ]);
        const old = previous?.get(key);
        let entry;
        if (old && old.signature === signature && !cards.has(key)) {
          entry = old;
          // Las acciones de la tarjeta conservan esta referencia privada, no el objeto del catálogo.
          for (const field of Object.keys(entry.media))
            if (!(field in item)) delete entry.media[field];
          Object.assign(entry.media, item);
          const poster = entry.wrap.querySelector('.poster');
          let rating = poster?.querySelector('.rating');
          if (!item.rating) rating?.remove();
          else if (poster) {
            if (!rating) {
              rating = node('span', 'rating');
              poster.append(rating);
            }
            const value = '★ ' + item.rating;
            if (rating.textContent !== value) rating.textContent = value;
          }
        } else {
          const media = { ...item };
          const before = track.lastElementChild;
          dependencies.catalog.card(media, track);
          const wrap = track.lastElementChild;
          if (!wrap || wrap === before) continue;
          entry = { media, signature, wrap };
          const prior = !cards.has(key) && old?.wrap.querySelector('.poster img.art-ready');
          const incoming = wrap.querySelector('.poster img');
          if (prior && incoming) {
            if (old.media.poster === item.poster && !prior.classList.contains('poster-previous'))
              incoming.replaceWith(prior);
            else {
              prior.classList.add('poster-previous');
              incoming.before(prior);
              incoming.addEventListener(
                'load',
                () => {
                  if (prior.nextElementSibling === incoming) prior.remove();
                },
                { once: true },
              );
            }
          }
          if (options.fresh)
            wrap.querySelector('.poster')?.append(node('span', 'home-badge', 'Recién añadido'));
          if (options.ranking) {
            const rank = node('span', 'discovery-rank');
            rank.setAttribute('aria-hidden', 'true');
            wrap.prepend(rank);
          }
          if (!document.body.classList.contains('tv-mode')) {
            const img = wrap.querySelector('.poster img');
            if (img) img.fetchPriority = 'low';
          }
        }
        if (options.ranking) {
          const rank = entry.wrap.querySelector('.discovery-rank');
          const position = selection.findIndex((m) => m.id === item.id && m.type === item.type) + 1;
          if (rank.textContent !== String(position)) rank.textContent = String(position);
        }
        if (!cards.has(key)) cards.set(key, entry);
        ordered.push(entry.wrap);
      }
      if (!ordered.length) ordered.push(node('p', 'empty', 'No hay títulos para estos filtros.'));
      for (const [i, wrap] of ordered.entries()) {
        if (track.children[i] !== wrap) track.insertBefore(wrap, track.children[i] || null);
      }
      while (track.children.length > ordered.length) track.lastElementChild.remove();
    }
    if (previous) {
      fill(cached.track);
      cached.cards = cards;
      cached.section.style.animation = 'none';
      restoreScroll(cached.track, title);
      return cached.section;
    }
    const { section, track } = railShell(title, options);
    fill(track);
    if (!document.body.classList.contains('tv-mode')) {
      const prepare = () => {
        if (environment.navigator?.connection?.saveData) return;
        const width = track.firstElementChild?.clientWidth;
        if (!width) return;
        const next = Math.ceil((track.scrollLeft + track.clientWidth) / width);
        for (let i = next; i < next + 2; i++) {
          const img = track.children[i]?.querySelector('.poster img');
          if (img) img.loading = 'eager';
        }
      };
      track.addEventListener('pointerenter', prepare, { once: true });
      track.addEventListener('focusin', prepare, { once: true });
    }
    if (reusable) {
      railCache.set(title, { scope, cards, section, track });
      if (railCache.size > 32) railCache.delete(railCache.keys().next().value);
    }
    restoreScroll(track, title);
    return section;
  }
  function railShell(title, options = {}) {
    const section = node(
      'section',
      `discovery-section${options.ranking ? ' discovery-ranking' : ''}`,
    );
    section.setAttribute('aria-label', title);
    if (hasRendered) section.style.animation = 'none';
    const head = node('div', 'discovery-heading');
    const titles = node('div', 'discovery-titles');
    if (options.eyebrow) titles.append(node('p', 'discovery-kicker', options.eyebrow));
    titles.append(node('h3', '', title));
    head.append(titles);
    const track = node('div', 'discovery-track');
    track.tabIndex = 0;
    track.setAttribute('role', 'region');
    track.setAttribute('aria-label', title);
    const move = (direction) =>
      track.scrollBy({
        left: direction * track.clientWidth * 0.85,
        behavior:
          document.body.dataset.motion === 'off' ||
          environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
      });
    const arrows = node('div', 'discovery-arrows');
    for (const [symbol, direction, label] of [
      ['‹', -1, 'Anterior'],
      ['›', 1, 'Siguiente'],
    ]) {
      const arrow = button(symbol, () => move(direction));
      arrow.setAttribute('aria-label', `${label}: ${title}`);
      arrows.append(arrow);
    }
    head.append(arrows);
    track.onscroll = () => scrollPositions.set(title, track.scrollLeft);
    track.onkeydown = (event) => {
      if (event.target !== track || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    };
    section.append(head, track);

    return { section, track };
  }

  const categoryGenres = {
    action_movies: 'Action',
    scifi_movies: 'Sci-Fi',
    thriller_movies: 'Thriller',
    comedy_movies: 'Comedy',
  };
  let selectedGenre = '';
  const genreLists = new Map();
  function genreSection() {
    const title = 'Géneros populares';
    const { section, track } = railShell(title);
    section.classList.add('popular-genres');
    const results = node('div', 'genre-results');
    results.id = 'genre-results';
    results.setAttribute('aria-live', 'polite');
    section.append(results);
    for (const [key, label, image] of popularGenres) {
      const tile = button(
        '',
        () => {
          selectedGenre = selectedGenre === key ? '' : key;
          update();
        },
        'genre-tile',
      );
      tile.dataset.genre = key;
      tile.setAttribute('aria-controls', results.id);
      const img = node('img', '');
      img.alt = '';
      img.onerror = () => img.remove();
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = 'https://image.tmdb.org/t/p/w500/' + image + '.jpg';
      tile.append(img, node('span', '', label));
      track.append(tile);
    }
    function update() {
      const key = selectedGenre;
      for (const tile of track.children)
        tile.setAttribute('aria-expanded', String(tile.dataset.genre === key));
      results.replaceChildren();
      if (!key) return;
      const label = popularGenres.find((row) => row[0] === key)[1];
      const local = (dependencies.catalog.allCatalogItems?.() || []).filter((item) =>
        (dependencies.metadata?.get?.(item)?.genres || item.genres || []).includes(key),
      );
      for (const [id, genre] of Object.entries(categoryGenres)) {
        if (genre === key) local.push(...items(id, id));
      }
      const draw = (selection) => {
        const unique = [
          ...new Map(selection.map((item) => [dependencies.media.key(item), item])).values(),
        ];
        results.replaceChildren(rail(label, unique, { personal: true }));
      };
      if (local.length) draw(local);
      else results.append(node('p', 'genre-status', 'Buscando títulos de ' + label + '…'));
      let loading = genreLists.get(key);
      if (!loading) {
        const modes = ['Horror', 'Romance', 'Thriller'].includes(key) ? ['movie'] : ['movie', 'tv'];
        loading = Promise.allSettled(
          modes.map((mode) =>
            dependencies.api(
              '/api/discovery?explore=' + mode + '&genre=' + encodeURIComponent(key),
            ),
          ),
        ).then((rows) => {
          const lists = rows.map((row) =>
            row.status === 'fulfilled' ? normalized(row.value?.results) : [],
          );
          const titles = [];
          for (let i = 0; i < Math.max(...lists.map((list) => list.length)); i++)
            for (const list of lists) if (list[i]) titles.push(list[i]);
          if (rows.some((row) => row.status === 'rejected') || !titles.length)
            genreLists.delete(key);
          return titles;
        });
        genreLists.set(key, loading);
      }
      loading.then((titles) => {
        if (!section.isConnected || selectedGenre !== key) return;
        if (titles.length) draw([...local, ...titles]);
        else if (!local.length)
          results.replaceChildren(
            node('p', 'genre-status', 'No se pudieron cargar los títulos.'),
            button('Reintentar', update),
          );
      });
    }
    update();
    restoreScroll(track, title);
    return section;
  }

  function restoreScroll(track, title) {
    track.scrollLeft = scrollPositions.get(title) || 0;
    // Restaurar tras insertar en el documento para conservar el desplazamiento al guardar.
    environment.queueMicrotask(() => {
      if (track.isConnected) track.scrollLeft = scrollPositions.get(title) || 0;
    });
  }

  function rememberInteraction(root) {
    const focused = document.activeElement;
    const inside = root.contains(focused);
    const key = inside
      ? focused.dataset.favoriteKey ||
        focused.closest('.card-wrap')?.querySelector('.card-favorite')?.dataset.favoriteKey
      : null;
    for (const track of root.querySelectorAll('.discovery-track')) {
      scrollPositions.set(track.getAttribute('aria-label'), track.scrollLeft);
    }
    return {
      inside,
      key,
      rail: inside && focused.closest('.discovery-track')?.getAttribute('aria-label'),
      favorite: inside && focused.classList.contains('card-favorite'),
      platform: inside && focused.dataset.platform,
      label: inside && focused.getAttribute('aria-label'),
      selectorScroll: root.querySelector('.platform-selector')?.scrollLeft || 0,
    };
  }
  function restoreInteraction(root, saved) {
    const selector = root.querySelector('.platform-selector');
    if (selector) selector.scrollLeft = saved.selectorScroll;
    if (!saved.inside) return;
    let target;
    if (saved.key) {
      const scope = saved.rail
        ? [...root.querySelectorAll('.discovery-track')].find(
            (track) => track.getAttribute('aria-label') === saved.rail,
          )
        : root;
      const favorite = [...(scope?.querySelectorAll('.card-favorite') || [])].find(
        (element) => element.dataset.favoriteKey === saved.key,
      );
      target = saved.favorite ? favorite : favorite?.closest('.card-wrap')?.querySelector('.card');
    } else if (saved.platform) {
      target = [...root.querySelectorAll('[data-platform]')].find(
        (element) => element.dataset.platform === saved.platform,
      );
    } else if (saved.label) {
      target = [...root.querySelectorAll('button, [tabindex]')].find(
        (element) => element.getAttribute('aria-label') === saved.label,
      );
    }
    (target || root.querySelector('h3[tabindex]'))?.focus({ preventScroll: true });
  }
  function refreshForYou() {
    const previous = el('content').querySelector('.for-you-section');
    if (!previous) return;
    const saved = rememberInteraction(previous);
    const next = renderForYou();
    if (next) {
      previous.replaceWith(next);
      restoreInteraction(next, saved);
    } else previous.remove();
  }
  function ensureFeaturedPlatform() {
    if (loadingHome) return;
    const name = PLATFORMS.find(([key]) => state.featured === 'platform_' + key)?.[0];
    if (name && !state.platforms[name]?.length && !failed.has(name)) void loadPlatform(name);
  }
  async function loadPlatform(name) {
    if (pending.has(name)) return;
    pending.add(name);
    failed.delete(name);
    if (name === selectedPlatform) renderPlatforms();
    let updated = false;
    try {
      const data = await dependencies.api('/api/discovery?exclusive=' + name);
      state.platforms[name] = normalized(data.results);
      state.discoveryRails['platform_' + name] = { results: state.platforms[name] };
      failed.delete(name);
      updated = true;
    } catch (error) {
      if (!state.platforms[name]?.length)
        failed.set(name, {
          code: error.code || 'DISCOVERY_NETWORK',
          status: error.status || 0,
          serverCode: error.serverCode || '',
          upstreamStatus: error.upstreamStatus || 0,
          browserCode: error.browserCode || '',
          browserStatus: error.browserStatus || 0,
        });
    } finally {
      pending.delete(name);
      if (updated && state.view === 'home' && !state.searchTerm) {
        dependencies.filters.years?.(dependencies.catalog.allCatalogItems?.() || []);
        refreshForYou();
        if (state.featured === 'platform_' + name) hero();
      }
      if (name === selectedPlatform) renderPlatforms();
    }
  }
  function renderPlatforms() {
    const root = el('content').querySelector('.discovery-platforms');
    if (!root) return;
    const saved = rememberInteraction(root);
    root.replaceChildren();
    const header = node('div', 'platform-header');
    const heading = node('div', 'discovery-titles');
    heading.append(node('h3', '', 'Explorá por plataforma'));
    header.append(heading);
    const selector = node('div', 'platform-selector');
    selector.setAttribute('role', 'group');
    selector.setAttribute('aria-label', 'Plataformas');
    PLATFORMS.forEach(([name, label]) => {
      const tile = button(
        label,
        () => {
          selectedPlatform = name;
          renderPlatforms();
          if (!state.platforms[name]) void loadPlatform(name);
        },
        'platform-tile',
      );
      tile.dataset.platform = name;
      tile.setAttribute('aria-label', label);
      tile.title = label;
      const logo = document.createElement('img');
      logo.src = `/platforms/${name}.png`;
      logo.alt = '';
      logo.width = 36;
      logo.height = 36;
      logo.loading = 'lazy';
      logo.decoding = 'async';
      const fallback = node('span', 'platform-fallback', label);
      fallback.hidden = true;
      logo.onerror = () => {
        logo.remove();
        fallback.hidden = false;
      };
      tile.replaceChildren(logo, fallback);
      tile.setAttribute('aria-pressed', String(selectedPlatform === name));
      selector.append(tile);
    });
    header.append(selector);
    root.append(header);
    selector.scrollLeft = saved.selectorScroll;
    const title = PLATFORMS.find(([name]) => name === selectedPlatform)[1];
    const status = node('div', 'platform-status');
    status.setAttribute('role', 'status');
    if (state.platforms[selectedPlatform]?.length) {
      root.append(
        rail(`Exclusivos de ${title}`, state.platforms[selectedPlatform], {
          eyebrow:
            selectedPlatform === 'hulu'
              ? 'SUSCRIPCIÓN · ESTADOS UNIDOS'
              : 'SUSCRIPCIÓN · ARGENTINA',
        }),
      );
    } else if (loadingHome && !state.platforms[selectedPlatform]) {
      status.textContent = 'Preparando las selecciones de plataformas…';
      status.classList.add('discovery-loading');
      root.append(status);
    } else if (pending.has(selectedPlatform)) {
      status.textContent = `Buscando exclusivos de ${title}…`;
      status.classList.add('discovery-loading');
      root.append(status);
    } else if (failed.has(selectedPlatform)) {
      status.append(
        node('p', '', `No pudimos cargar la selección de ${title}.`),
        button('Reintentar', () => void loadPlatform(selectedPlatform)),
        button('Copiar diagnóstico', async () => {
          const diagnostic = {
            version: 'FGX-046',
            platform: selectedPlatform,
            ...failed.get(selectedPlatform),
          };
          try {
            await environment.navigator.clipboard.writeText(JSON.stringify(diagnostic, null, 2));
            dependencies.dom.toast?.('Diagnóstico copiado.');
          } catch {
            // Si el navegador bloquea el portapapeles, dejar el diagnóstico seleccionable.
            const text = node('pre', 'discovery-diagnostic', JSON.stringify(diagnostic, null, 2));
            status.append(text);
          }
        }),
      );
      root.append(status);
    } else {
      status.textContent = 'No se encontraron exclusivos verificados para esta plataforma.';
      root.append(status);
    }
    restoreInteraction(root, saved);
  }
  let weekly = {};
  function currentTrends() {
    const account = dependencies.account;
    if (
      account?.mode !== 'account' ||
      !account.user?.id ||
      !account.trends ||
      document.body.classList.contains('tv-mode')
    )
      return [];
    if (weekly.owner !== account.user.id || weekly.until <= Date.now()) {
      const entry = { owner: account.user.id, until: Date.now() + 900000, items: [] };
      weekly = entry;
      void account
        .trends()
        .then((data) => {
          if (
            weekly !== entry ||
            dependencies.account?.user?.id !== entry.owner ||
            dependencies.account.mode !== 'account'
          )
            return;
          entry.items = Array.isArray(data.items) ? data.items : [];
          if (entry.items.length && state.view === 'home' && !state.searchTerm) refreshForYou();
        })
        .catch(() => {
          entry.until = Date.now() + 60000;
        });
    }
    return weekly.items;
  }
  function renderForYou() {
    if (dependencies.account && !['account', 'local'].includes(dependencies.account.mode))
      return null;
    const library = dependencies.store;
    const hasSignals = [library.favorites, library.playbackHistory, library.watched].some(
      (records) => records && Object.keys(records).length,
    );
    const trends = currentTrends();
    const candidates =
      !hasSignals && !trends.length
        ? []
        : Object.entries({ ...state.catalog?.rails, ...state.discoveryRails })
            .filter(([key]) => key !== 'discovery_upcoming')
            .flatMap(([key, group]) =>
              normalized(group?.results).map((item) =>
                categoryGenres[key]
                  ? { ...item, genres: [...(item.genres || []), categoryGenres[key]] }
                  : item,
              ),
            );
    const profile = rankForYou({
      favorites: library.favorites,
      history: library.playbackHistory,
      watched: library.watched,
      candidates,
      trends,
      metadata: dependencies.metadata,
    });
    const section = profile.results.length
      ? rail('Para ti', profile.results, { personal: true })
      : node('section', 'discovery-section');
    section.classList.add('for-you-section');
    section.setAttribute('aria-label', 'Para ti');
    if (!profile.results.length) {
      const heading = node('div', 'discovery-titles');
      heading.append(node('h3', '', 'Para ti'));
      section.append(heading);
    }
    const heading = section.querySelector('h3');
    heading.tabIndex = -1;
    const description =
      profile.hasFavorites && profile.hasHistory
        ? 'Basado en lo que viste y en Mi lista.'
        : profile.hasFavorites
          ? 'Basado en Mi lista.'
          : profile.hasHistory
            ? 'Basado en lo que viste.'
            : '';
    if (description) heading.after(node('p', 'for-you-description', description));
    if (!profile.results.length)
      section.append(
        node(
          'p',
          'for-you-description',
          profile.hasFavorites || profile.hasHistory
            ? 'Todavía no encontramos títulos nuevos para recomendarte. Las sugerencias se actualizan al cargar más catálogo.'
            : 'Guardá títulos en Mi lista o empezá a ver algo para recibir recomendaciones.',
        ),
      );
    if (profile.because && !document.body.classList.contains('tv-mode')) {
      const related = rail('Porque viste ' + profile.because.title, profile.because.items, {
        personal: true,
      });
      related.classList.add('because-row');
      if (related.querySelector('.card')) section.append(related);
    }
    if (profile.favoriteGenre && !document.body.classList.contains('tv-mode')) {
      const favorite = rail(profile.favoriteGenre.name + ' para vos', profile.favoriteGenre.items, {
        personal: true,
        eyebrow: 'SEGÚN TUS GUSTOS',
      });
      favorite.classList.add('because-row');
      if (favorite.querySelector('.card')) section.append(favorite);
    }
    const localTop = profile.community;
    if (localTop.length) {
      const community = rail('Top 10 de Frangaflix', localTop, {
        ranking: true,
        personal: true,
        eyebrow: 'ÚLTIMOS 7 DÍAS',
      });
      community.classList.add('because-row', 'community-row');
      if (community.querySelector('.card')) section.append(community);
    }
    return section;
  }

  let exploreTicket = 0,
    filmTicket = 0;
  const selections = new Map();
  async function explore(mode) {
    const films = mode === 'upcoming';
    const ticket = films ? ++filmTicket : ++exploreTicket,
      platform = mode === 'tv' || mode === 'movie',
      query = platform ? el('watch-provider').value : el('person-name').value.trim();
    const status = el(films ? 'film-premieres-status' : 'explore-status'),
      target = el(films ? 'film-premieres-list' : 'explore-results');
    target.replaceChildren();
    status.textContent = 'Consultando…';
    try {
      const params = new URLSearchParams({ explore: mode });
      if (mode !== 'upcoming') params.set('q', query);
      if (platform)
        for (const field of ['genre', 'year', 'rating']) {
          const value = el('filter-' + field)?.value;
          if (value) params.set(field, value);
        }
      const path = '/api/discovery?' + params;
      let entry = selections.get(path);
      if (!entry || entry.until < Date.now()) {
        entry = { until: Date.now() + 300000, loading: dependencies.api(path) };
        selections.set(path, entry);
        if (selections.size > 16) selections.delete(selections.keys().next().value);
      }
      const data = await entry.loading.catch((error) => {
        selections.delete(path);
        throw error;
      });
      if (ticket !== (films ? filmTicket : exploreTicket)) return;
      const matches = platform
        ? dependencies.filters.apply(data.results.map(dependencies.media.normalize))
        : films
          ? data.results
              .filter((item) => item.type === 'movie' && Number.isFinite(releaseTime(item.date)))
              .sort((a, b) => releaseTime(a.date) - releaseTime(b.date))
          : data.results;
      status.textContent =
        (mode === 'upcoming'
          ? 'Fechas de estreno estimadas'
          : platform
            ? el('watch-provider').selectedOptions[0].textContent + ' · Argentina'
            : data.name || query) +
        ' · ' +
        matches.length +
        ' títulos';
      for (const raw of matches) {
        const item = dependencies.media.normalize(raw);
        dependencies.catalog.card(item, target);
        if (mode === 'upcoming' && raw.date) {
          const meta = target.lastElementChild?.querySelector('.card-meta');
          if (meta)
            meta.textContent =
              new Date(releaseTime(raw.date)).toLocaleDateString('es-AR', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }) +
              ' · ' +
              countdown(raw.date, environment.Date.now());
        }
      }
    } catch {
      if (ticket === (films ? filmTicket : exploreTicket))
        status.textContent = 'No se pudo consultar el catálogo. Volvé a intentarlo.';
    }
  }
  if (el('person-form')) {
    el('platform-form').onsubmit = (event) => {
      event.preventDefault();
      void explore(el('watch-type').value);
    };
    el('person-form').onsubmit = (event) => {
      event.preventDefault();
      void explore(el('person-role').value);
    };
    el('upcoming-films').onclick = () => {
      void explore('upcoming');
      el('film-premieres').scrollIntoView?.({ block: 'nearest' });
    };
    el('explore').ontoggle = () => {
      if (el('explore').open) void explore('upcoming');
    };
  }
  function render() {
    const content = el('content');
    const personalized = renderForYou();
    if (personalized) content.append(personalized);
    const mixed = state.homeSnapshot ? [] : normalized(state.catalog?.rails?.trending_all?.results);
    const popular = items('discovery_weekly');
    const movy = popular.length ? popular : items('discovery_trending');
    const useMovy = !mixed.length || (mixed.length < 10 && movy.length >= 10);
    let top = (useMovy ? movy : mixed).slice(0, 10);
    let title = useMovy ? 'Top 10 de Movy' : 'Top 10 semanal';
    let source = useMovy ? 'MOVY' : 'TMDB';
    if (!top.length) {
      const movies = items('movie_top');
      const series = items('series_top');
      title = 'Top 10 de populares';
      source = 'CINEMETA';
      for (let i = 0; i < Math.max(movies.length, series.length) && top.length < 10; i++) {
        for (const item of [movies[i], series[i]]) {
          if (item && top.length < 10 && !top.some((m) => m.type === item.type && m.id === item.id))
            top.push(item);
        }
      }
    }
    if (top.length)
      content.append(
        rail(title, top, {
          ranking: true,
          eyebrow: 'PELÍCULAS Y SERIES · ' + source,
        }),
      );
    const watched = dependencies.store?.watched || {},
      history = dependencies.store?.playbackHistory || {};
    const completed = (item) =>
      !!(watched['movie:' + item.id] || history['movie:' + item.id]?.completed);
    const upcoming = new Map();
    for (const group of dependencies.sagas?.groups || []) {
      if (!group.items.some(completed)) continue;
      const next = group.items.find(
        (item) =>
          item.type === 'movie' && !completed(item) && !(releaseTime(item.date) > Date.now()),
      );
      if (next) upcoming.set(next.id, next);
    }
    if (upcoming.size)
      content.append(rail('Continuá esta saga', [...upcoming.values()].slice(0, 20)));
    for (const row of catalogSections(state))
      content.append(rail(row.title, normalized(row.results), { eyebrow: 'CINEMETA' }));
    content.append(genreSection());
    const fromMovy = !!state.discoveryRails.discovery_trending?.results?.length;
    const tv = fromMovy ? items('discovery_upcoming') : items('discovery_tv', 'popular_tv');
    if (tv.length)
      content.append(
        rail(fromMovy ? 'Series actuales y próximas' : 'Series que dan que hablar', tv),
      );
    const weekly = useMovy ? popular.slice(10) : popular;
    if (weekly.length) content.append(rail('Tendencias de la semana', weekly));
    const platforms = node('section', 'discovery-section discovery-platforms');
    if (hasRendered) platforms.style.animation = 'none';
    platforms.setAttribute('aria-label', 'Explorar por plataforma');
    content.append(platforms);
    renderPlatforms();
    const collections = fromMovy
      ? [
          ['discovery_recent', 'Recién añadidos'],
          ['discovery_rated', 'Mejor valorados'],
        ]
      : [
          ['popular_movies', 'Una noche de película'],
          ['new_releases', 'Recién llegadas'],
          ['action_movies', 'Que suba la adrenalina'],
          ['scifi_movies', 'Fuera de este mundo'],
        ];
    for (const [key, title] of collections) {
      const selection = items(key, key);
      if (selection.length)
        content.append(
          rail(title, selection, { fresh: key === 'discovery_recent' || key === 'new_releases' }),
        );
    }
    layout.arrange(content);
    hero(state.catalog?.hero);
    hasRendered = true;
  }
  async function load() {
    const ticket = ++generation;
    try {
      const data = await dependencies.api('/api/discovery');
      if (ticket !== generation) return;
      if (data.rails?.discovery_trending?.results?.length) el('catalog-loading')?.remove();
      state.discoveryRails = { ...state.discoveryRails, ...data.rails };
      for (const [name, selection] of Object.entries(data.platforms || {})) {
        if (selection.length) {
          failed.delete(name);
          state.platforms[name] = normalized(selection);
          state.discoveryRails['platform_' + name] = { results: state.platforms[name] };
        }
      }
      if (state.view === 'home' && !state.searchTerm) {
        const content = el('content');
        const saved = rememberInteraction(content);
        dependencies.catalog.render();
        restoreInteraction(content, saved);
        dependencies.dom.notice?.(
          'Catálogo actualizado · La disponibilidad se comprueba al reproducir.',
        );
      }
    } catch {
      // El catálogo habitual sigue disponible si cambia o falla la portada externa.
    }
    loadingHome = false;
    ensureFeaturedPlatform();
    renderPlatforms();
    if (!state.platforms[selectedPlatform]) void loadPlatform(selectedPlatform);
  }
  const loadPublic = createPublicLists(dependencies, state, () => {
    ensureFeaturedPlatform();
    if (state.searchTerm || !['home', 'movie', 'tv'].includes(state.view)) return;
    const content = el('content');
    const saved = rememberInteraction(content);
    dependencies.catalog.render();
    restoreInteraction(content, saved);
  });
  function refreshFavorite(key) {
    if (
      state.view !== 'home' ||
      state.searchTerm ||
      !el('content').querySelector('.for-you-section')
    )
      return false;
    // Las filas montadas cambian de estado sin reconstruirse. No reutilizar su firma anterior.
    for (const [title, entry] of railCache) {
      if (
        entry.section.isConnected &&
        entry.track.querySelector('[data-favorite-key="' + key + '"]')
      )
        railCache.delete(title);
    }
    refreshForYou();
    heroCarousel.refreshFavorite(key);
    return true;
  }
  return { load, render, hero, loadPublic, refreshFavorite };
}
