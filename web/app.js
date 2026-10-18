'use strict';
const API = '/api/frame',
  EMBED = 'https://framextv.xyz';
const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const key = (m) => `${m.type}:${m.id}`;
function read(name, fallback) {
  try {
    return window.FxAccount?.handles(name)
      ? window.FxAccount.read(name, fallback)
      : JSON.parse(localStorage.getItem(name)) || fallback;
  } catch {
    return fallback;
  }
}
let favorites = read('fran-cinema-favorites', {}),
  playbackHistory = read('fran-cinema-history', {}),
  view = 'home',
  catalog = null,
  selected = null,
  searchTerm = '',
  page = 1,
  totalPages = 1,
  request = 0,
  results = [],
  frame = null,
  timeout = null,
  lastSaved = 0,
  toastTimer,
  routeSync = false,
  routeGeneration = 0;
const ROUTE_MEDIA_KEY = 'frangaflix-route-media';
function routeMedia() {
  return read(ROUTE_MEDIA_KEY, {});
}
function rememberMedia(media) {
  const item = normalize(media),
    saved = routeMedia();
  saved[key(item)] = item;
  const trimmed = Object.fromEntries(Object.entries(saved).slice(-250));
  save(ROUTE_MEDIA_KEY, trimmed);
  return item;
}
function knownMedia(type, id) {
  const wanted = type + ':' + id,
    candidates = [
      ...Object.values(routeMedia()),
      ...Object.values(favorites),
      ...Object.values(playbackHistory),
      ...Object.values(catalog?.rails || {}).flatMap((rail) => rail.results || []),
      catalog?.hero,
    ]
      .filter(Boolean)
      .map(normalize);
  return candidates.find((item) => key(item) === wanted) || null;
}
function detailURL(media) {
  return '/title/' + media.type + '/' + media.id;
}
function watchURL(media, episode) {
  return (
    '/watch/' + media.id + (media.type === 'tv' ? '/' + episode.season + '/' + episode.episode : '')
  );
}
function setRoute(path, replace = false) {
  const method = replace ? 'replaceState' : 'pushState';
  try {
    window.history[method]({}, '', path);
  } catch (error) {
    // Some browser extensions replace the instance methods with a broken wrapper.
    const native = window.History?.prototype?.[method];
    if (
      error?.name !== 'TypeError' ||
      typeof native !== 'function' ||
      native === window.history[method]
    )
      throw error;
    native.call(window.history, {}, '', path);
  }
  routeGeneration++;
}
function routeState() {
  const parts = location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'title' && ['movie', 'tv'].includes(parts[1]) && /^\d+$/.test(parts[2] || ''))
    return { kind: 'detail', type: parts[1], id: parts[2] };
  if (parts[0] === 'watch' && /^\d+$/.test(parts[1] || ''))
    return {
      kind: 'watch',
      type: parts.length >= 4 ? 'tv' : 'movie',
      id: parts[1],
      season: Number(parts[2] || 1),
      episode: Number(parts[3] || 1),
    };
  return { kind: 'home' };
}
function routeClasses(kind) {
  document.body.classList.toggle('route-detail', kind === 'detail');
  document.body.classList.toggle('route-watch', kind === 'watch');
  if (typeof syncNewEpisodes === 'function') syncNewEpisodes();
}
function save(name, value) {
  try {
    if (window.FxAccount?.handles(name)) window.FxAccount.save(name, value);
    else localStorage.setItem(name, JSON.stringify(value));
  } catch (error) {
    toast(error.message || 'El navegador no permitió guardar los cambios.');
  }
}
function toast(message) {
  $('toast').textContent = message;
  $('toast').style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').style.display = 'none'), 3200);
}
function image(value) {
  try {
    new URL(value);
    return window.FxMetadata?.safeImage(value) || '';
  } catch {
    return '';
  }
}
function normalize(m) {
  return {
    id: String(m.id ?? ''),
    type: m.type === 'anime' ? 'anime' : m.type === 'tv' || m.media_type === 'tv' ? 'tv' : 'movie',
    title: m.title || m.name || 'Sin título',
    year: m.year || (m.release_date || m.first_air_date || '').slice(0, 4),
    rating: m.rating ?? m.vote_average ?? '',
    poster: image(
      m.poster ||
        m.image ||
        (m.poster_path ? 'https://image.tmdb.org/t/p/w500' + m.poster_path : ''),
    ),
    backdrop: image(
      m.backdrop || (m.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + m.backdrop_path : ''),
    ),
    overview: m.overview || '',
    imdb: m.imdb || m.imdb_id || '',
    genres: m.genres || [],
    language: m.original_language || m.language || '',
  };
}
async function api(path) {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const data = await response.json();
  if (data.success === false) throw Error(data.error || 'Sin respuesta');
  return data;
}
function notice(text, error = false) {
  $('notice').textContent = text;
  $('notice').classList.toggle('error', error);
}
let watched = read('frangaflix-watched', {});
function episodeKey(m, nums) {
  return key(m) + (m.type === 'tv' ? ':' + nums.season + ':' + nums.episode : '');
}
function resumeWatching(media) {
  const saved = playbackHistory[key(media)];
  if (!saved) return openDetail(media);
  const nums = { season: saved.season || 1, episode: saved.episode || 1 };
  $('playback-mode').value = 'direct';
  FxPreferences.set('mode', 'direct');
  setRoute(watchURL(media, nums));
  openDetail(media, { watch: true, route: false, ...nums });
  window.scrollTo(0, 0);
}
/* exported watchEpisode */
function watchEpisode(media, episode) {
  if (window.FxAccount && !['account', 'local'].includes(FxAccount.mode)) return;
  window.FxSearchSuggestions?.close();
  $('playback-mode').value = 'direct';
  FxPreferences.set('mode', 'direct');
  const nums = { season: episode.season, episode: episode.episode };
  setRoute(watchURL(media, nums));
  openDetail(media, { watch: true, route: false, ...nums });
  window.scrollTo(0, 0);
}
function syncNewEpisodes() {
  const allowed = !window.FxAccount || ['account', 'local'].includes(FxAccount.mode);
  window.FxNewEpisodes?.sync({
    favorites: allowed ? favorites : {},
    watched,
    history: playbackHistory,
    owner: allowed ? String(window.FxAccount?.user?.id || 'local') : '',
    visible:
      allowed &&
      routeState().kind === 'home' &&
      !searchTerm &&
      ['home', 'favorites'].includes(view),
  });
}
function card(m, container) {
  if (!/^\d+$/.test(m.id)) return;
  const b = document.createElement('button');
  b.className = 'card';
  b.title = m.title;
  const saved = playbackHistory[key(m)];
  b.innerHTML = `<span class="poster">${m.poster ? `<img src="${esc(m.poster)}" alt="" loading="lazy">` : '▶'}${m.rating ? `<span class="rating">★ ${esc(m.rating)}</span>` : ''}</span><span class="card-title">${esc(m.title)}</span><span class="card-meta">${esc(m.year)} · ${m.type === 'anime' ? 'Anime' : m.type === 'tv' ? 'Serie' : 'Película'}${saved?.time > 0 ? ' · ' + (m.type === 'tv' ? 'T' + saved.season + ' E' + saved.episode + ' · ' : '') + Math.floor(saved.time / 60) + ' min' : ''}</span>`;
  const img = b.querySelector('img');
  if (img) img.addEventListener('error', () => img.remove());
  b.onclick = () =>
    m.type === 'anime'
      ? openAnime(m)
      : container === $('resume')
        ? resumeWatching(m)
        : openDetail(m);
  const wrap = document.createElement('div');
  wrap.className = 'card-wrap';
  wrap.append(b);
  if (container === $('resume')) {
    b.setAttribute(
      'aria-label',
      'Continuar ' +
        m.title +
        (m.type === 'tv' ? ' · T' + saved.season + ' E' + saved.episode : ''),
    );
    const title = b.querySelector('.card-title'),
      meta = b.querySelector('.card-meta'),
      detail = document.createElement('button');
    detail.type = 'button';
    detail.className = 'card-title resume-detail';
    detail.textContent = m.title;
    detail.title = 'Ver ficha de ' + m.title;
    detail.setAttribute('aria-label', detail.title);
    detail.onclick = () => openDetail(m);
    title.remove();
    meta.remove();
    wrap.append(detail, meta);
    const remove = document.createElement('button');
    remove.className = 'remove-history';
    remove.textContent = '✕';
    remove.title = 'Quitar de Seguir viendo';
    remove.setAttribute('aria-label', 'Quitar ' + m.title + ' de Seguir viendo');
    remove.onclick = () => {
      if (playbackHistory[key(m)]) playbackHistory[key(m)].dismissed = true;
      save('fran-cinema-history', playbackHistory);
      render();
    };
    wrap.append(remove);
    if (saved?.duration > 0) {
      const bar = document.createElement('progress');
      bar.max = saved.duration;
      bar.value = saved.time;
      bar.className = 'watch-progress';
      bar.setAttribute('aria-label', 'Progreso de ' + m.title);
      wrap.append(bar);
    }
  }
  container.append(wrap);
}
// Anime catalog IDs belong to AniList; resolve a matching movie/series before opening.
async function openAnime(media) {
  const ticket = ++request;
  notice('Buscando la ficha de ' + media.title + '…');
  try {
    const data = await api(
      '/api/search?q=' + encodeURIComponent(media.title) + '&type=multi&page=1',
    );
    if (ticket !== request) return;
    const title = (s) =>
      String(s)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const matches = (data.results || [])
      .filter((m) => ['tv', 'movie'].includes(m.type || m.media_type))
      .map(normalize)
      .filter(
        (m) =>
          title(m.title) === title(media.title) &&
          (!media.year || String(m.year) === String(media.year)),
      );
    if (matches.length !== 1) {
      notice(
        'No pudimos confirmar una ficha única para este anime. Buscalo por nombre para elegir la versión.',
        true,
      );
      return;
    }
    openDetail(matches[0]);
    notice('La disponibilidad se comprueba al reproducir.');
  } catch {
    if (ticket === request) notice('No pudimos cargar la ficha del anime. Volvé a intentar.', true);
  }
}
function grid(items, title) {
  if (title) {
    const h = document.createElement('h3');
    h.textContent = title;
    $('content').append(h);
  }
  const el = document.createElement('div');
  el.className = 'grid';
  const filtered = FxFilters.apply(items);
  filtered.forEach((m) => card(m, el));
  if (!filtered.length && items.length) {
    const p = document.createElement('p');
    p.className = 'fine';
    p.textContent = 'No hay coincidencias con estos filtros en esta sección.';
    el.append(p);
  }
  $('content').append(el);
}
function searchCandidates() {
  const items =
    view === 'favorites'
      ? Object.values(favorites)
      : [
          ...Object.values(catalog?.rails || {})
            .flatMap((r) => r.results || [])
            .map(normalize),
          ...Object.values(favorites),
          ...Object.values(playbackHistory),
          ...results,
        ];
  return items
    .filter((m) => (view === 'movie' ? m.type === 'movie' : view === 'tv' ? m.type === 'tv' : true))
    .slice(0, 500);
}
function allCatalogItems() {
  const source = searchTerm
    ? results
    : view === 'favorites'
      ? Object.values(favorites)
      : Object.values(catalog?.rails || {}).flatMap((r) => (r.results || []).map(normalize));
  return [...new Map(source.map((m) => [key(m), m])).values()];
}
function render() {
  FxFilters.years(allCatalogItems());
  document.querySelectorAll('[data-view]').forEach((b) => {
    const active = b.dataset.view === view;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $('hero').hidden = view !== 'home' || !!searchTerm;
  $('heading').textContent = searchTerm
    ? `Resultados de “${searchTerm}”`
    : {
        home: 'Explorá el catálogo',
        movie: 'Películas',
        tv: 'Series',
        favorites: 'Mi lista',
        anime: 'Anime',
      }[view];
  $('content').replaceChildren();
  $('resume').replaceChildren();
  const recent = Object.values(playbackHistory)
    .filter((m) => m.time > 0 && !m.completed && !m.dismissed)
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 12);
  $('resume-section').hidden = view !== 'home' || !!searchTerm || !recent.length;
  if (!$('resume-section').hidden) recent.forEach((m) => card(m, $('resume')));
  $('more').hidden = true;
  syncNewEpisodes();
  if (searchTerm) {
    grid(results);
    $('more').hidden = page >= totalPages || view === 'favorites';
    if (!results.length)
      $('content').innerHTML =
        '<p class="empty">No encontramos resultados. Probá con otro nombre.</p>';
    return;
  }
  if (view === 'favorites') {
    const saved = Object.values(favorites);
    if (saved.length) grid(saved);
    else
      $('content').innerHTML =
        '<p class="empty">Tu lista está esperando una buena historia. Abrí una ficha y tocá “Mi lista”.</p>';
    return;
  }
  if (!catalog) return;
  const sections =
    view === 'anime'
      ? [
          ['popular_anime', 'Anime popular'],
          ['airing_anime', 'Anime en emisión'],
        ]
      : view === 'tv'
        ? [['popular_tv', 'Series populares']]
        : view === 'movie'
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
    const list = catalog.rails?.[name]?.results || [];
    if (list.length) grid(list.map(normalize), label);
  });
}
function setHero(m) {
  m = normalize(m);
  $('hero').style.backgroundImage = m.backdrop ? `url("${m.backdrop}")` : '';
  $('hero').querySelector('h1').textContent = m.title;
  $('hero-description').textContent = m.overview || 'Descubrí tu próxima historia.';
  $('hero-actions').replaceChildren();
  const b = document.createElement('button');
  b.className = 'primary';
  b.textContent = '▶ Ver ficha';
  b.onclick = () => openDetail(m);
  $('hero-actions').append(b);
}
async function init() {
  let fallback = null;
  try {
    fallback = await fetch('/catalog.json').then((r) => r.json());
    catalog = fallback;
    setHero(catalog.hero);
    render();
    notice('Actualizando catálogo…');
  } catch {
    // Continuar con el catálogo remoto si el respaldo local no está disponible.
  }
  try {
    catalog = await api('/api/home');
    setHero(catalog.hero);
    render();
    notice('Catálogo actualizado · La disponibilidad se comprueba al reproducir.');
  } catch {
    notice(
      fallback
        ? 'Mostrando el catálogo de la prueba. No pudimos actualizarlo; podés intentar reproducir o buscar.'
        : 'No pudimos cargar el catálogo. Recargá la página para reintentar.',
      true,
    );
  } finally {
    applyRoute(true);
  }
}
document.querySelectorAll('[data-view]').forEach(
  (b) =>
    (b.onclick = () => {
      request++;
      view = b.dataset.view;
      searchTerm = '';
      $('query').value = '';
      if ($('detail').open) {
        routeSync = true;
        $('detail').close();
        routeSync = false;
      }
      setRoute('/', location.pathname === '/');
      routeClasses('home');
      render();
      notice(
        view === 'favorites'
          ? 'Guardada en este navegador.'
          : 'La disponibilidad se comprueba al reproducir.',
      );
    }),
);
async function search(append = false) {
  const q = $('query').value.trim().slice(0, 120);
  window.FxSearchSuggestions?.submitted(q);
  if (!q) {
    request++;
    searchTerm = '';
    render();
    notice('');
    return;
  }
  if (!append && routeState().kind !== 'home') {
    setRoute('/');
    applyRoute();
    window.scrollTo(0, 0);
  }
  const ticket = ++request;
  searchTerm = q;
  if (!append) {
    page = 1;
    results = [];
  }
  const targetPage = append ? page + 1 : 1;
  notice('Buscando…');
  $('more').disabled = true;
  try {
    if (view === 'favorites') {
      results = window.FxSearchMatch
        ? FxSearchMatch.rank(q, Object.values(favorites))
        : Object.values(favorites).filter((m) =>
            m.title.toLocaleLowerCase().includes(q.toLocaleLowerCase()),
          );
      totalPages = 1;
    } else {
      const data = await api(
        `/api/search?q=${encodeURIComponent(q)}&type=${view === 'movie' ? 'movie' : view === 'tv' ? 'tv' : 'multi'}&page=${targetPage}`,
      );
      if (ticket !== request) return;
      let fresh = (data.results || [])
        .filter((m) => m.type !== 'anime' && m.media_type !== 'person')
        .map(normalize)
        .filter((m) => /^\d+$/.test(m.id));
      if (!append && !fresh.length && window.FxSearchMatch) {
        fresh = FxSearchMatch.rank(q, searchCandidates()).filter((m) => m.type !== 'anime');
        if (fresh.length) {
          results = fresh;
          page = 1;
          totalPages = 1;
          render();
          notice('Coincidencias con nombres similares del catálogo cargado.');
          return;
        }
      }
      results = append
        ? [...results, ...fresh.filter((m) => !results.some((old) => key(old) === key(m)))]
        : fresh;
      page = targetPage;
      totalPages = Number(data.totalPages || data.total_pages || 1);
    }
    if (ticket !== request) return;
    render();
    notice(`${results.length} títulos mostrados`);
  } catch {
    if (ticket !== request) return;
    notice('La búsqueda no respondió. Volvé a tocar Buscar para reintentar.', true);
    if (!append) {
      $('content').replaceChildren();
      $('heading').textContent = `Búsqueda: ${q}`;
    }
  } finally {
    $('more').disabled = false;
  }
}
$('search-form').onsubmit = (e) => {
  e.preventDefault();
  search();
};
$('more').onclick = () => search(true);
function favoriteLabel() {
  $('favorite').textContent = favorites[key(selected)] ? '✓ En mi lista' : '＋ Mi lista';
}
function openDetail(input, options = {}) {
  stop();
  const m = rememberMedia(input);
  selected = m;
  const old = playbackHistory[key(m)];
  $('detail-tag').textContent = m.type === 'tv' ? 'SERIE' : 'PELÍCULA';
  $('detail-info').innerHTML =
    `${m.poster ? `<img src="${esc(m.poster)}" alt="">` : ''}<div><h2>${esc(m.title)}</h2><p>${esc(m.year)}${m.rating ? ' · ★ ' + esc(m.rating) : ''}</p></div>`;
  $('detail-summary').classList.toggle('has-poster', !!m.poster);
  $('detail-overview').textContent = m.overview || 'Sin descripción disponible.';
  $('selected-episode-summary').hidden = m.type !== 'tv';
  $('mark-watched').hidden = m.type === 'tv';
  $('season').value = options.season || old?.season || 1;
  $('episode').value = options.episode || old?.episode || 1;
  $('episode-controls').hidden = m.type !== 'tv';
  $('player-status').textContent =
    old?.time > 0
      ? `Podés retomar desde el minuto ${Math.floor(old.time / 60)}.`
      : 'Tocá Reproducir para consultar los servidores de video.';
  favoriteLabel();
  if (!$('detail').open) $('detail').show();
  document.title = m.title + ' · Frangaflix';
  if (options.route !== false) {
    setRoute(detailURL(m));
    window.scrollTo(0, 0);
  }
  routeClasses(options.watch ? 'watch' : 'detail');
  $('close').textContent = '← Volver';
  const waitsForEpisodes = options.watch && m.type === 'tv' && !!window.FxExperience?.loadDetail;
  window.FxExperience?.loadDetail(
    m,
    waitsForEpisodes
      ? () => {
          if (
            selected === m &&
            routeState().kind === 'watch' &&
            window.FxExperience?.playState?.() === 'ready'
          ) {
            const nums = episodeNumbers();
            if (nums) {
              const path = watchURL(m, nums);
              if (location.pathname !== path) setRoute(path, true);
              play(false);
            }
          }
        }
      : undefined,
  );
  renderEpisodes();
  if (options.watch) window.FxSagas?.clear();
  else window.FxSagas?.load(m);
  if (options.watch && !waitsForEpisodes) play(false);
}
async function applyRoute(initial = false) {
  const generation = ++routeGeneration,
    route = routeState();
  if (route.kind === 'home') {
    routeClasses('home');
    document.title = 'Frangaflix · Tu próxima historia';
    if ($('detail').open) {
      routeSync = true;
      $('detail').close();
      routeSync = false;
    }
    return;
  }
  let media = knownMedia(route.type, route.id);
  if (!media)
    try {
      const data = await api(
        '/api/search?q=' + encodeURIComponent(route.id) + '&type=' + route.type + '&page=1',
      );
      media =
        (data.results || [])
          .map(normalize)
          .find((item) => item.type === route.type && item.id === route.id) || null;
    } catch {
      // Dejar que el flujo siguiente informe que no se encontró la ficha.
    }
  if (generation !== routeGeneration) return;
  if (!media) {
    routeClasses('home');
    notice('No encontramos esta ficha. Abrila desde Inicio o buscala por nombre.', true);
    if (!initial) setRoute('/', true);
    return;
  }
  openDetail(media, {
    route: false,
    watch: route.kind === 'watch',
    season: route.season,
    episode: route.episode,
  });
}
function stop() {
  window.DirectPlayer?.stop();
  $('player-shell').hidden = true;
  clearTimeout(timeout);
  frame = null;
  $('player').replaceChildren();
  $('player').hidden = true;
  $('player-options').hidden = true;
}
function episodeNumbers() {
  const s = Number($('season').value),
    e = Number($('episode').value);
  if (!Number.isInteger(s) || s < 1 || s > 1000 || !Number.isInteger(e) || e < 1 || e > 10000) {
    toast('Ingresá una temporada y un episodio válidos.');
    return null;
  }
  return { season: s, episode: e };
}
function playEmbed() {
  if (!selected) return;
  const nums = episodeNumbers();
  if (!nums) return;
  stop();
  const m = selected,
    old = playbackHistory[key(m)],
    same = m.type === 'movie' || (old?.season === nums.season && old?.episode === nums.episode);
  const start = same && !old?.completed ? Number(old?.time) || 0 : 0;
  const url = new URL(
    m.type === 'tv' ? `/embed/${m.id}/${nums.season}/${nums.episode}` : `/embed/${m.id}`,
    EMBED,
  );
  url.searchParams.set('autoplay', '1');
  if ($('provider-select').value) url.searchParams.set('provider', $('provider-select').value);
  if (start > 0) url.searchParams.set('t', Math.floor(start));
  $('external').href = url.href;
  const f = document.createElement('iframe');
  f.title = `Reproductor de ${m.title}`;
  f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
  f.allowFullscreen = true;
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.src = url.href;
  frame = f;
  $('player').append(f);
  $('player-shell').hidden = false;
  $('player').hidden = false;
  $('player-options').hidden = false;
  $('player-status').textContent =
    'Conectando al reproductor… Si no empieza, usá sus opciones de servidor.';
  playbackHistory[key(m)] = {
    ...m,
    ...nums,
    time: start,
    duration: same ? old?.duration || 0 : 0,
    completed: false,
    dismissed: false,
    updated: Date.now(),
    playback: same ? old?.playback || null : null,
  };
  save('fran-cinema-history', playbackHistory);
  timeout = setTimeout(() => {
    if (frame === f)
      $('player-status').textContent =
        'Si el video no comienza, cambiá el servidor dentro del reproductor o probá “Abrir en FrameXTV”.';
  }, 25000);
}
function recordProgress(m, nums, time, duration) {
  const entry = playbackHistory[key(m)];
  if (!entry) return;
  entry.time = time;
  entry.duration = Number.isFinite(duration) ? duration : entry.duration || 0;
  entry.updated = Date.now();
  entry.completed = entry.duration > 0 && time >= entry.duration - 30;
  entry.dismissed = false;
  if (entry.completed && !watched[episodeKey(m, nums)]) {
    watched[episodeKey(m, nums)] = {
      season: nums.season,
      episode: nums.episode,
      updated: Date.now(),
    };
    save('frangaflix-watched', watched);
    renderEpisodes();
  }
  if (Date.now() - lastSaved > 5000) {
    entry.playback = window.DirectPlayer?.getPlaybackState?.() || entry.playback;
    save('fran-cinema-history', playbackHistory);
    lastSaved = Date.now();
  }
}
function updatePlayAction() {
  if (!selected || !window.FxPlayAction) return;
  const button = $('play'),
    hint = $('play-resume-hint');
  const state = window.FxExperience?.playState?.() || 'ready';
  if (state !== 'ready' || button.disabled) {
    hint.textContent = '';
    hint.hidden = true;
    button.removeAttribute('aria-describedby');
    return;
  }
  const nums = episodeNumbers();
  if (!nums) return;
  const action = FxPlayAction.describe(selected, nums, playbackHistory[key(selected)]);
  button.textContent = action.label;
  hint.textContent = action.hint;
  hint.hidden = !action.hint;
  if (action.hint) button.setAttribute('aria-describedby', 'play-resume-hint');
  else button.removeAttribute('aria-describedby');
}
function renderEpisodes() {
  if (!selected || (selected.type === 'tv' && window.FxExperience?.playState?.() === 'loading'))
    return;
  updatePlayAction();
  window.FxSagas?.render();
  const nums = episodeNumbers();
  if (!nums) return;
  const isSeen = !!watched[episodeKey(selected, nums)];
  $('selected-episode-summary').textContent =
    'Temporada ' + nums.season + ' · Episodio ' + nums.episode;
  $('mark-watched').textContent = isSeen ? '✓ Visto · desmarcar' : 'Marcar como visto';
  const panel = $('episode-history');
  panel.replaceChildren();
  panel.hidden = selected.type !== 'tv';
  if (panel.hidden) return;
  window.FxExperience?.renderEpisodes();
  const list = Object.entries(watched)
    .filter(([k, v]) => k.startsWith(key(selected) + ':') && v.season === nums.season)
    .sort((a, b) => a[1].episode - b[1].episode);
  const label = document.createElement('span');
  label.textContent = list.length
    ? 'Vistos · temporada ' + nums.season + ':'
    : 'Todavía no marcaste episodios de esta temporada.';
  panel.append(label);
  for (const [, entry] of list) {
    const b = document.createElement('button');
    b.textContent = '✓ E' + entry.episode;
    b.onclick = () => {
      $('episode').value = entry.episode;
      renderEpisodes();
      play();
    };
    panel.append(b);
  }
}
$('season').addEventListener('change', renderEpisodes);
$('episode').addEventListener('change', renderEpisodes);
function toggleWatched(media, nums) {
  if (window.FxAccount && !['account', 'local'].includes(window.FxAccount.mode)) return;
  if (!media || !nums) return;
  const k = episodeKey(media, nums);
  if (watched[k]) delete watched[k];
  else watched[k] = { season: nums.season, episode: nums.episode, updated: Date.now() };
  save('frangaflix-watched', watched);
  if (
    playbackHistory[key(media)]?.season === nums.season &&
    playbackHistory[key(media)]?.episode === nums.episode
  ) {
    playbackHistory[key(media)].completed = !!watched[k];
    save('fran-cinema-history', playbackHistory);
  }
  renderEpisodes();
}
$('mark-watched').onclick = () => toggleWatched(selected, episodeNumbers());
function play(route = true) {
  if (window.FxAccount && !['account', 'local'].includes(window.FxAccount.mode)) {
    toast('Iniciá sesión para reproducir.');
    return;
  }
  if (!selected) return;
  if (selected.type === 'tv' && window.FxExperience?.playState?.() === 'loading') return;
  if (window.FxExperience?.retryDetail?.()) return;
  const nums = episodeNumbers();
  if (!nums) return;
  if (route) {
    setRoute(watchURL(selected, nums));
    routeClasses('watch');
    document.title = 'Ver ' + selected.title + ' · Frangaflix';
    window.scrollTo(0, 0);
  }
  if ($('playback-mode').value === 'direct') {
    stop();
    const m = selected,
      old = playbackHistory[key(m)],
      same = m.type === 'movie' || (old?.season === nums.season && old?.episode === nums.episode);
    const start = same && !old?.completed ? Number(old?.time) || 0 : 0;
    playbackHistory[key(m)] = {
      ...m,
      ...nums,
      time: start,
      duration: same ? old?.duration || 0 : 0,
      completed: false,
      dismissed: false,
      updated: Date.now(),
      playback: same ? old?.playback || null : null,
    };
    save('fran-cinema-history', playbackHistory);
    $('player-shell').hidden = false;
    $('player').hidden = false;
    renderEpisodes();
    window.DirectPlayer.play(
      m,
      nums,
      start,
      (time, duration) => recordProgress(m, nums, time, duration),
      {
        resume: same ? old?.playback : null,
        onSettings: (state) => {
          const entry = playbackHistory[key(m)];
          if (
            !entry ||
            (m.type === 'tv' && (entry.season !== nums.season || entry.episode !== nums.episode))
          )
            return;
          entry.playback = state;
          save('fran-cinema-history', playbackHistory);
        },
      },
    );
    return;
  }
  playEmbed();
}
$('playback-mode').value = FxPreferences.get('mode') === 'embed' ? 'embed' : 'direct';
$('playback-mode').onchange = () => {
  FxPreferences.set('mode', $('playback-mode').value);
  if (!$('player').hidden) play();
};
$('provider-select').onchange = () => {
  FxPreferences.set('provider', $('provider-select').value);
  if (!$('player').hidden && $('playback-mode').value === 'direct') play();
};
$('play').onclick = play;
$('apply').onclick = play;
$('retry').onclick = play;
$('next').onclick = () => {
  const nums = episodeNumbers();
  if (!nums) return;
  const next = window.FxGetNext?.();
  if (next === null) {
    toast('Llegaste al último episodio estrenado de la ficha.');
    return;
  }
  $('season').value = next?.season ?? nums.season;
  $('episode').value = next?.episode ?? nums.episode + 1;
  renderEpisodes();
  play();
};
$('favorite').onclick = () => {
  if (window.FxAccount && !['account', 'local'].includes(window.FxAccount.mode)) return;
  const k = key(selected);
  if (favorites[k]) delete favorites[k];
  else favorites[k] = selected;
  save('fran-cinema-favorites', favorites);
  favoriteLabel();
  render();
};
$('close').onclick = () => {
  setRoute('/');
  applyRoute();
};
$('detail').addEventListener('cancel', (e) => {
  e.preventDefault();
  setRoute('/');
  applyRoute();
});
$('detail').addEventListener('close', () => {
  stop();
  window.FxExperience?.close();
  window.FxSagas?.clear();
  selected = null;
  render();
  if (!routeSync && routeState().kind !== 'home') {
    setRoute('/');
    routeClasses('home');
  }
});
window.addEventListener('popstate', () => applyRoute());
window.addEventListener('message', (e) => {
  if (e.origin !== EMBED || !frame || e.source !== frame.contentWindow || !selected) return;
  const d = e.data;
  if (!d || d.event !== 'frameXTV:timeupdate') return;
  const t = Number(d.currentTime),
    duration = Number(d.duration);
  if (!Number.isFinite(t) || t < 0 || t > 604800) return;
  clearTimeout(timeout);
  $('player-status').textContent =
    `Reproduciendo · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${Number.isFinite(duration) && duration > 0 ? ' / ' + Math.floor(duration / 60) + ' min' : ''}`;
  const k = key(selected);
  if (playbackHistory[k]) recordProgress(selected, playbackHistory[k], t, duration);
});
window.addEventListener('pagehide', () => {
  save('fran-cinema-history', playbackHistory);
  window.FxAccount?.flush(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    save('fran-cinema-history', playbackHistory);
    window.FxAccount?.flush(true);
  }
});
document.addEventListener(
  'pause',
  () => {
    save('fran-cinema-history', playbackHistory);
    window.FxAccount?.flush();
  },
  true,
);
$('detail').addEventListener('close', () => save('fran-cinema-history', playbackHistory));
$('help').onclick = () => $('help-dialog').showModal();
$('help-close').onclick = () => $('help-dialog').close();
FxFilters.bind(render, allCatalogItems);
let libraryMode = window.FxAccount?.mode;
function refreshLibrary() {
  const activated = window.FxAccount?.mode === 'account' && libraryMode !== 'account';
  libraryMode = window.FxAccount?.mode;
  favorites = read('fran-cinema-favorites', {});
  playbackHistory = read('fran-cinema-history', {});
  watched = read('frangaflix-watched', {});
  render();
  if (selected) {
    favoriteLabel();
    renderEpisodes();
  }
  if (window.FxAccount?.mode === 'locked') {
    stop();
    $('play').disabled = true;
    $('apply').disabled = true;
    $('favorite').disabled = true;
    $('mark-watched').disabled = true;
  } else {
    $('favorite').disabled = false;
    $('mark-watched').disabled = false;
    if (selected?.type !== 'tv') {
      $('play').disabled = false;
      $('apply').disabled = false;
    }
  }
  if (activated && selected && routeState().kind === 'watch' && $('player-shell').hidden)
    play(false);
}
window.addEventListener('frangaflix:library-updated', refreshLibrary);
if (window.FxAccount)
  window.FxAccount.ready.then(() => {
    refreshLibrary();
    init();
  });
else init();
