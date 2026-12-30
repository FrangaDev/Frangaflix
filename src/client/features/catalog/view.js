import { personalLists } from './lists.js';
// @ts-check
import { libraryState, progressBar } from './library-view.js';
import { createPlayAction } from './play-action.js';
import { catalogSections } from './public-lists.js';
import { browserEnvironment } from '../../core/environment.js';
import { posterArtwork, resumeArtwork } from '../../core/artwork.js';

function resumeLabel(saved) {
  const episode = saved.type === 'tv' ? 'T' + saved.season + ' E' + saved.episode + ' · ' : '';
  if (saved.upNext) return episode + 'Siguiente episodio';
  if (saved.duration > saved.time) {
    const minutes = Math.ceil((saved.duration - saved.time) / 60);
    return episode + (minutes === 1 ? 'Queda 1 min' : 'Quedan ' + minutes + ' min');
  }
  return episode + 'Desde ' + resumeClock(saved.time);
}

const { clock: resumeClock } = createPlayAction();

function favoriteState(button, selected) {
  if (button.getAttribute('aria-pressed') === String(selected)) return;
  button.setAttribute('aria-pressed', String(selected));
  button.title =
    (selected ? 'Quitar de Mi lista: ' : 'Agregar a Mi lista: ') + button.dataset.favoriteTitle;
  button.setAttribute('aria-label', button.title);
}

/**
 * Construye la acción card con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createCard(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  // El navegador puede volver a insertar la misma imagen al ordenar o refrescar una fila.
  const revealed = new Set();
  function reveal(img, artwork) {
    img.classList.add('art-ready');
    if (revealed.has(artwork)) return;
    if (revealed.size >= 2048) revealed.delete(revealed.values().next().value);
    revealed.add(artwork);
    const body = environment.document.body;
    if (
      body.dataset.motion === 'off' ||
      body.classList.contains('tv-mode') ||
      environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    img.animate?.([{ opacity: 0.82 }, { opacity: 1 }], {
      duration: 150,
      easing: 'ease-out',
      id: 'poster-reveal',
    });
  }
  let hoverTimer,
    warming = false,
    lastWarm = 0;
  function card(m, container) {
    if (!/^\d+$/.test(m.id)) return;
    const b = environment.document.createElement('button');
    b.className = 'card';
    b.title = m.title;
    if (
      dependencies.metadata?.extras &&
      !environment.navigator?.connection?.saveData &&
      !environment.document.body.classList.contains('lite')
    ) {
      const warm = () => {
        environment.clearTimeout(hoverTimer);
        hoverTimer = environment.setTimeout(async () => {
          if (
            !b.isConnected ||
            warming ||
            environment.document.hidden ||
            Date.now() - lastWarm < 1800
          )
            return;
          warming = true;
          lastWarm = Date.now();
          try {
            await dependencies.metadata.extras(m, environment.AbortSignal.timeout(6000));
          } catch {
            /* La ficha reintenta al abrir. */
          } finally {
            warming = false;
          }
        }, 380);
      };
      b.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') warm();
      });
      b.addEventListener('focus', () => {
        if (b.matches(':focus-visible')) warm();
      });
      b.addEventListener('blur', () => environment.clearTimeout(hoverTimer));
      b.addEventListener('pointerleave', () => environment.clearTimeout(hoverTimer));
    }
    const saved = dependencies.store.playbackHistory[dependencies.media.key(m)];
    const resume =
      container === dependencies.dom.$('resume') &&
      !environment.document.body.classList.contains('tv-mode');
    let backdrop = m.backdrop;
    if (resume && !backdrop) {
      const key = dependencies.media.key(m);
      const matches = (item) => item && dependencies.media.key(item) === key && item.backdrop;
      const cached = [
        dependencies.store.favorites?.[key],
        dependencies.catalog.routeMedia?.()?.[key],
        catalogState.catalog?.hero,
      ];
      backdrop = cached.find(matches)?.backdrop;
      if (!backdrop) {
        for (const rail of Object.values({
          ...catalogState.catalog?.rails,
          ...catalogState.discoveryRails,
        })) {
          const item = rail.results?.find(
            (item) =>
              String(item.id) === String(m.id) && matches(dependencies.media.normalize(item)),
          );
          if (item) {
            backdrop = dependencies.media.normalize(item).backdrop;
            break;
          }
        }
      }
    }
    const episodeImage =
      resume &&
      m.type === 'tv' &&
      dependencies.metadata
        ?.get?.(m)
        ?.episodes?.find((e) => e.season === saved?.season && e.episode === saved?.episode)?.image;
    const wide = container.classList?.contains('phrase-grid');
    const artwork = (wide && m.backdrop) || (resume && (backdrop || episodeImage)) || m.poster;
    const progressLabel =
      saved?.upNext && m.type === 'tv'
        ? ` · T${saved.season} E${saved.episode} · Siguiente episodio`
        : saved?.time > 0
          ? ' · ' +
            (m.type === 'tv' ? 'T' + saved.season + ' E' + saved.episode + ' · ' : '') +
            Math.floor(saved.time / 60) +
            ' min'
          : '';
    b.innerHTML = `<span class="poster">${artwork ? `<img src="${dependencies.dom.esc(artwork)}" alt="" loading="lazy">` : resume ? '' : '▶'}${m.rating ? `<span class="rating">★ ${dependencies.dom.esc(m.rating)}</span>` : ''}</span><span class="card-title">${dependencies.dom.esc(m.title)}</span><span class="card-meta">${dependencies.dom.esc(m.year)} · ${m.type === 'anime' ? 'Anime' : m.type === 'tv' ? 'Serie' : 'Película'}${progressLabel}</span>`;
    const poster = b.querySelector('.poster');
    if (container !== dependencies.dom.$('resume')) progressBar(poster, saved);
    if (resume) {
      const title = environment.document.createElement('span');
      title.className = 'resume-placeholder';
      title.textContent = m.title;
      title.setAttribute('aria-hidden', 'true');
      poster.prepend(title);
    }
    const img = b.querySelector('img');
    if (img) {
      if ((resume || wide) && artwork !== m.poster) resumeArtwork(img, artwork);
      img.decoding = 'async';
      img.addEventListener('load', () => reveal(img, artwork), { once: true });
      const fallback = [
        ...new Set(resume ? [episodeImage, m.poster] : wide ? [m.poster] : []),
      ].filter((url) => url && url !== artwork);
      if (artwork === m.poster)
        posterArtwork(img, m.poster, '(max-width: 760px) 42vw, (max-width: 1100px) 22vw, 220px');
      let retried = false;
      img.addEventListener('error', () => {
        if (img.srcset) {
          const variant = img.currentSrc && img.currentSrc !== img.src;
          img.removeAttribute('srcset');
          if (variant) return;
        }
        if (fallback.length) img.src = fallback.shift();
        else if (resume && !retried) {
          retried = true;
          img.removeAttribute('src');
          environment.setTimeout(() => {
            if (img.isConnected) img.src = artwork;
          }, 1500);
        } else img.remove();
      });
    }
    if (m.quality && !resume) {
      const badge = environment.document.createElement('span');
      badge.className = 'cine-quality';
      badge.textContent = m.quality;
      poster.append(badge);
    }
    if (saved?.upNext && m.type === 'tv') {
      const badge = environment.document.createElement('span');
      badge.className = 'home-badge';
      badge.textContent = 'Siguiente episodio';
      poster.append(badge);
    }
    b.onclick = () =>
      m.type === 'anime'
        ? dependencies.catalog.openAnime(m)
        : container === dependencies.dom.$('resume')
          ? dependencies.catalog.resumeWatching(m)
          : openCard();
    function openCard() {
      const doc = environment.document;
      const from =
        doc.body.dataset.motion === 'normal' &&
        !doc.body.classList.contains('tv-mode') &&
        !environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? poster.getBoundingClientRect()
          : null;
      dependencies.catalog.openDetail(m);
      if (!from?.width) return;
      const cover = doc.querySelector('#detail-info img');
      if (!cover?.animate) return;
      const end = cover.getBoundingClientRect();
      if (!end.width || !end.height) return;
      cover.animate(
        [
          {
            transformOrigin: 'top left',
            transform:
              'translate(' +
              (from.left - end.left) +
              'px,' +
              (from.top - end.top) +
              'px) scale(' +
              from.width / end.width +
              ',' +
              from.height / end.height +
              ')',
          },
          { transformOrigin: 'top left', transform: 'none' },
        ],
        { duration: 340, easing: 'cubic-bezier(.2,.7,.25,1)' },
      );
    }
    const wrap = environment.document.createElement('div');
    wrap.className = 'card-wrap';
    wrap.append(b);
    if (container !== dependencies.dom.$('resume') && ['movie', 'tv'].includes(m.type)) {
      // Hermano de la tarjeta: el marcador no abre la ficha ni anida botones.
      const actions = environment.document.createElement('div');
      actions.className = 'card-poster-actions';
      const favorite = environment.document.createElement('button');
      const key = dependencies.media.key(m);
      const selected = !!dependencies.store.favorites?.[key];
      favorite.type = 'button';
      favorite.className = 'card-favorite';
      favorite.dataset.favoriteKey = key;
      favorite.dataset.favoriteTitle = m.title;
      favoriteState(favorite, selected);
      favorite.disabled =
        !!dependencies.account && !['account', 'local'].includes(dependencies.account.mode);
      favorite.innerHTML =
        '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z"/></svg>';
      favorite.onclick = (event) => {
        event.stopPropagation();
        const matches = () =>
          [...environment.document.querySelectorAll('.card-favorite')].filter(
            (node) => node.dataset.favoriteKey === key,
          );
        const position = matches().indexOf(favorite);
        const personalPosition = container.closest('.for-you-section')
          ? [...container.querySelectorAll('.card-favorite')].indexOf(favorite)
          : -1;
        if (dependencies.catalog.toggleFavorite(m)) {
          const updated = matches();
          const current = updated[position];
          if (
            current &&
            !environment.document.body.classList.contains('tv-mode') &&
            environment.document.body.dataset.motion === 'normal' &&
            !environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          )
            current.animate?.(
              [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
              { duration: 260 },
            );
          const personal =
            personalPosition >= 0
              ? [...environment.document.querySelectorAll('.for-you-section .card-favorite')]
              : [];
          const nearby =
            personal[personalPosition] ||
            personal.at(-1) ||
            (personalPosition >= 0
              ? environment.document.querySelector('.for-you-section h3')
              : null);
          (
            nearby ||
            updated[position] ||
            updated[0] ||
            dependencies.dom.$('favorites-type')
          )?.focus({
            preventScroll: true,
          });
        }
      };
      if (
        m.type === 'movie' &&
        catalogState.view === 'favorites' &&
        dependencies.catalog.toggleWatched
      ) {
        const quick = environment.document.createElement('button');
        const done = !!dependencies.store.watched?.[key];
        quick.type = 'button';
        quick.className = 'quick-watched';
        quick.disabled = favorite.disabled;
        quick.title = (done ? 'Desmarcar como vista' : 'Marcar como vista') + ' · ' + m.title;
        quick.setAttribute('aria-label', quick.title);
        quick.setAttribute('aria-pressed', String(done));
        quick.textContent = '✓';
        quick.onclick = () => {
          dependencies.catalog.toggleWatched(m, { season: 1, episode: 1 });
          dependencies.catalog.render();
          (
            environment.document.querySelectorAll('.quick-watched')[position] ||
            dependencies.dom.$('favorites-type')
          )?.focus({ preventScroll: true });
        };
        const position = container.querySelectorAll('.quick-watched').length;
        actions.append(quick);
      }
      actions.append(favorite);
      wrap.append(actions);
    }
    if (container === dependencies.dom.$('resume')) {
      const label = saved ? resumeLabel(saved) : '';
      const action = saved?.upNext
        ? 'Empezar siguiente episodio de ' + m.title + ' · T' + saved.season + ' E' + saved.episode
        : 'Continuar ' +
          m.title +
          (saved?.time > 0 ? ' desde ' + resumeClock(saved.time) : '') +
          (saved?.duration > saved?.time
            ? ' · ' + label
            : m.type === 'tv' && saved
              ? ' · T' + saved.season + ' E' + saved.episode
              : '');
      b.setAttribute('aria-label', action);
      b.title = action;
      const title = b.querySelector('.card-title'),
        meta = b.querySelector('.card-meta'),
        detail = environment.document.createElement('button');
      detail.type = 'button';
      detail.className = 'card-title resume-detail';
      detail.textContent = m.title;
      detail.title = 'Ver ficha de ' + m.title;
      detail.setAttribute('aria-label', detail.title);
      detail.onclick = () => dependencies.catalog.openDetail(m);
      title.remove();
      meta.remove();
      meta.textContent = label;
      wrap.append(detail, meta);
      const remove = environment.document.createElement('button');
      remove.className = 'remove-history';
      remove.textContent = '✕';
      remove.title = 'Quitar de Seguir viendo';
      remove.setAttribute('aria-label', 'Quitar ' + m.title + ' de Seguir viendo');
      remove.onclick = () => {
        if (dependencies.store.playbackHistory[dependencies.media.key(m)])
          dependencies.store.playbackHistory[dependencies.media.key(m)].dismissed = true;
        dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
        dependencies.catalog.render();
      };
      wrap.append(remove);
      if (saved?.duration > 0 && !saved?.upNext) {
        const bar = environment.document.createElement('progress');
        bar.max = saved.duration;
        bar.value = saved.time;
        bar.className = 'watch-progress';
        bar.setAttribute('aria-label', 'Progreso de ' + m.title);
        wrap.append(bar);
      }
    }
    container.append(wrap);
  }
  return card;
}

/**
 * Construye la acción grid con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createGrid(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function grid(items, title) {
    if (title) {
      const h = environment.document.createElement('h3');
      h.textContent = title;
      dependencies.dom.$('content').append(h);
    }
    const el = environment.document.createElement('div');
    el.className = 'grid';
    const filtered = environment.document.body.classList.contains('phrase-view')
      ? items
      : dependencies.filters.apply(items);
    filtered.forEach((m) => dependencies.catalog.card(m, el));
    if (!filtered.length && items.length) {
      const p = environment.document.createElement('p');
      p.className = 'fine';
      p.textContent = 'No hay coincidencias con estos filtros en esta sección.';
      el.append(p);
    }
    dependencies.dom.$('content').append(el);
  }
  return grid;
}

/**
 * Construye la acción render con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createRender(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  let libraryFilter = 'all';
  const personal = personalLists(dependencies, environment, render);
  let previousView;
  function renderResume() {
    dependencies.dom.$('resume').replaceChildren();
    const recent = Object.values(dependencies.store.playbackHistory)
      .filter(
        (m) =>
          !m.completed && !m.dismissed && (m.time > 0 || (m.type === 'tv' && m.upNext === true)),
      )
      .sort((a, b) => b.updated - a.updated);
    dependencies.dom.$('resume-section').hidden =
      catalogState.view !== 'home' || !!catalogState.searchTerm || !recent.length;
    if (!dependencies.dom.$('resume-section').hidden) {
      const rail = dependencies.dom.$('resume');
      function appendPage(start) {
        const more = environment.document.createElement('button');
        const page = recent.slice(start, start + 12);
        for (const item of page) dependencies.catalog.card(item, rail);
        const end = start + page.length;
        if (end < recent.length) {
          more.type = 'button';
          more.className = 'resume-more';
          more.textContent = 'Ver más (' + (recent.length - end) + ')';
          more.onclick = () => {
            more.remove();
            appendPage(end);
            rail.querySelectorAll('.card')[end]?.focus();
          };
          rail.append(more);
        }
      }
      appendPage(0);
    }
  }
  function render() {
    environment.document.body.classList.toggle(
      'discovery-home',
      catalogState.view === 'home' && !catalogState.searchTerm,
    );
    dependencies.dom.$('explore').hidden = catalogState.view === 'home';
    const favoriteType = dependencies.dom.$('favorites-type').value;
    dependencies.dom.$('favorites-type-label').hidden = catalogState.view !== 'favorites';
    const filterSaved = (items) =>
      catalogState.view === 'favorites' && ['movie', 'tv'].includes(favoriteType)
        ? items.filter((item) => item.type === favoriteType)
        : items;
    dependencies.filters.years(dependencies.catalog.allCatalogItems());
    environment.document.querySelectorAll('[data-view]').forEach((b) => {
      const active = b.dataset.view === catalogState.view;
      b.classList.toggle('active', active);
      if (active) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    dependencies.dom.$('hero').hidden = catalogState.view !== 'home' || !!catalogState.searchTerm;
    dependencies.dom.$('heading').textContent = catalogState.searchTerm
      ? `Resultados de “${catalogState.searchTerm}”`
      : {
          home: 'Explorá el catálogo',
          movie: 'Películas',
          tv: 'Series',
          favorites: 'Mi lista',
          anime: 'Anime',
        }[catalogState.view];
    dependencies.dom.$('content').replaceChildren();
    renderResume();
    dependencies.dom.$('more').hidden = true;
    dependencies.catalog.syncNewEpisodes();
    const content = dependencies.dom.$('content');
    const view = catalogState.searchTerm ? 'search' : catalogState.view;
    personal.reset();
    if (view !== 'favorites') personal.invalidate();
    if (previousView && previousView !== view && content.dataset)
      content.dataset.arrival = content.dataset.arrival === 'a' ? 'b' : 'a';
    previousView = view;
    if (dependencies.catalog.phrase?.render(view)) return;
    if (catalogState.searchTerm) {
      const results = filterSaved(catalogState.results);
      const groups = new Map();
      for (const m of results) {
        const label =
          m.isAnime || m.type === 'anime' ? 'Anime' : m.type === 'tv' ? 'Series' : 'Películas';
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(m);
      }
      if (catalogState.people?.length) {
        const rail = environment.document.createElement('div');
        rail.className = 'rail people-results';
        const heading = environment.document.createElement('h3');
        heading.textContent = 'Personas';
        for (const person of catalogState.people) {
          const button = environment.document.createElement('button');
          button.type = 'button';
          if (person.image) {
            const image = environment.document.createElement('img');
            image.alt = '';
            image.src = person.image;
            image.loading = 'lazy';
            button.append(image);
          }
          button.append(person.name, person.role === 'director' ? ' · Dirección' : ' · Reparto');
          button.onclick = () => {
            dependencies.dom.$('query').value = person.role + ': ' + person.name;
            dependencies.catalog.search();
          };
          rail.append(button);
        }
        content.append(heading, rail);
      }
      for (const [label, items] of groups) dependencies.catalog.grid(items, label);
      dependencies.dom.$('more').hidden =
        catalogState.page >= catalogState.totalPages || catalogState.view === 'favorites';
      if (!results.length && !catalogState.people?.length)
        dependencies.dom.$('content').innerHTML =
          '<p class="empty">No encontramos resultados. Probá con otro nombre.</p>';
      return;
    }
    if (catalogState.view === 'favorites') {
      const saved = Object.values(dependencies.store.favorites);
      const lists = personal.bar(content, saved);
      const titles = filterSaved(lists.items);
      const groups = titles.map((m) =>
        libraryState(
          m,
          dependencies.store,
          m.type + ':' + m.id,
          m.type === 'tv' ? dependencies.metadata?.get?.(m)?.episodes : null,
        ),
      );
      const tabs = environment.document.createElement('div');
      tabs.className = 'library-tabs';
      tabs.setAttribute('role', 'group');
      tabs.setAttribute('aria-label', 'Estado de reproducción');
      for (const [value, label] of Object.entries({
        all: 'Todo',
        pending: 'Pendientes',
        watching: 'Viendo',
        finished: 'Finalizados',
      })) {
        const tab = environment.document.createElement('button');
        tab.type = 'button';
        tab.dataset.library = value;
        tab.setAttribute('aria-pressed', String(value === libraryFilter));
        tab.textContent =
          label +
          ' · ' +
          (value === 'all' ? titles.length : groups.filter((g) => g === value).length);
        tab.onclick = () => {
          libraryFilter = value;
          render();
          content.querySelector('[data-library="' + value + '"]')?.focus({ preventScroll: true });
        };
        tabs.append(tab);
      }
      if (titles.length) content.append(tabs);
      const filtered = titles.filter(
        (_, i) => libraryFilter === 'all' || groups[i] === libraryFilter,
      );
      lists.summary(filtered);
      if (filtered.length) dependencies.catalog.grid(filtered);
      else if (titles.length) {
        const empty = environment.document.createElement('p');
        empty.className = 'empty';
        empty.textContent = 'Todavía no hay títulos en esta categoría.';
        content.append(empty);
      } else {
        const empty = environment.document.createElement('p');
        empty.className = 'empty';
        empty.textContent = lists.items.length
          ? 'No hay títulos de este tipo en la lista.'
          : 'Esta lista está vacía. Guardá títulos desde sus fichas y elegilos al editar la lista.';
        content.append(empty);
      }
      return;
    }
    if (catalogState.view === 'home' && dependencies.catalog.discovery) {
      dependencies.catalog.discovery.render();
      return;
    }
    if (catalogState.view === 'anime' && dependencies.catalog.anime) {
      dependencies.catalog.anime.render();
      return;
    }
    if (catalogState.view === 'movie' && dependencies.catalog.collections?.render()) return;
    for (const row of catalogSections(catalogState)) {
      const matches = row.results
        .map(dependencies.media.normalize)
        .filter((m) => m.type === catalogState.view);
      if (matches.length) dependencies.catalog.grid(matches, row.title + ' · Cinemeta');
    }
    if (!catalogState.catalog) return;
    const sections =
      catalogState.view === 'anime'
        ? [
            ['popular_anime', 'Anime popular'],
            ['airing_anime', 'Anime en emisión'],
          ]
        : catalogState.view === 'tv'
          ? [['popular_tv', 'Series populares']]
          : catalogState.view === 'movie'
            ? [
                ['trending_movies', 'Películas en tendencia'],
                ['popular_movies', 'Películas populares'],
              ]
            : [
                ['trending_movies', 'Películas en tendencia'],
                ['popular_tv', 'Series para descubrir'],
                ['popular_movies', 'Más películas'],
              ];
    sections.forEach(([name, label]) => {
      const list = catalogState.catalog.rails?.[name]?.results || [];
      if (list.length) dependencies.catalog.grid(list.map(dependencies.media.normalize), label);
    });
  }
  render.resume = renderResume;
  return render;
}

/**
 * Construye la acción setHero con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createSetHero(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function setHero(m) {
    if (dependencies.catalog.discovery) return dependencies.catalog.discovery.hero(m);
    m = dependencies.media.normalize(m);
    dependencies.dom.$('hero').style.backgroundImage = m.backdrop ? `url("${m.backdrop}")` : '';
    dependencies.dom.$('hero').querySelector('h1').textContent = m.title;
    dependencies.dom.$('hero-description').textContent =
      m.overview || 'Descubrí tu próxima historia.';
    dependencies.dom.$('hero-actions').replaceChildren();
    const b = environment.document.createElement('button');
    b.className = 'primary';
    b.textContent = '▶ Ver ficha';
    b.onclick = () => dependencies.catalog.openDetail(m);
    dependencies.dom.$('hero-actions').append(b);
  }
  return setHero;
}

/**
 * Construye la acción favoriteLabel con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createFavoriteLabel(dependencies, catalogState, host = globalThis) {
  const environment = browserEnvironment(host);
  function favoriteLabel() {
    if (catalogState.selected)
      dependencies.dom.$('favorite').textContent = dependencies.store.favorites[
        dependencies.media.key(catalogState.selected)
      ]
        ? '✓ En mi lista'
        : '＋ Mi lista';
    environment.document
      .querySelectorAll('.card-favorite')
      .forEach((button) =>
        favoriteState(button, !!dependencies.store.favorites[button.dataset.favoriteKey]),
      );
  }
  return favoriteLabel;
}

/**
 * Construye la acción updatePlayAction con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @param {object} host APIs del navegador.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createUpdatePlayAction(dependencies, catalogState) {
  function updatePlayAction() {
    if (!catalogState.selected || !dependencies.playAction) return;
    const button = dependencies.dom.$('play'),
      hint = dependencies.dom.$('play-resume-hint');
    const state = dependencies.details?.playState?.() || 'ready';
    if (state !== 'ready' || button.disabled) {
      hint.textContent = '';
      hint.hidden = true;
      button.removeAttribute('aria-describedby');
      return;
    }
    const nums = dependencies.catalog.episodeNumbers();
    if (!nums) return;
    const action = dependencies.playAction.describe(
      catalogState.selected,
      nums,
      dependencies.store.playbackHistory[dependencies.media.key(catalogState.selected)],
    );
    button.textContent = action.label;
    hint.textContent = action.hint;
    hint.hidden = !action.hint;
    if (action.hint) button.setAttribute('aria-describedby', 'play-resume-hint');
    else button.removeAttribute('aria-describedby');
  }
  return updatePlayAction;
}

/**
 * Construye la acción renderEpisodes con estado y contratos explícitos.
 * @param {object} dependencies Puertos de catálogo, datos, navegación y vista.
 * @param {object} catalogState Estado privado del catálogo.
 * @returns {Function} Acción de la funcionalidad.
 */
export function createRenderEpisodes(dependencies, catalogState) {
  function renderEpisodes() {
    if (
      !catalogState.selected ||
      (catalogState.selected.type === 'tv' && dependencies.details?.playState?.() === 'loading')
    )
      return;
    dependencies.catalog.updatePlayAction();
    dependencies.sagas?.render();
    const nums = dependencies.catalog.episodeNumbers();
    if (!nums) return;
    const isSeen =
      !!dependencies.store.watched[dependencies.media.episodeKey(catalogState.selected, nums)];
    dependencies.dom.$('selected-episode-summary').textContent =
      'Temporada ' + nums.season + ' · Episodio ' + nums.episode;
    dependencies.dom.$('mark-watched').textContent = isSeen
      ? '✓ Visto · desmarcar'
      : 'Marcar como visto';
    if (catalogState.selected.type === 'tv') dependencies.details?.renderEpisodes();
  }
  return renderEpisodes;
}
