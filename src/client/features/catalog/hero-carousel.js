// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { backdropArtwork } from '../../core/artwork.js';

import { titleLogo } from './title-logo.js';
const INTERVAL_MS = 7000;
const ARTWORK_MS = 620;
const CONTENT_MS = 360;
const SWIPE_MIN_PX = 45;
const SWIPE_AXIS_RATIO = 1.25;
const ICONS = {
  previous: '<path d="m14 6-6 6 6 6"/>',
  next: '<path d="m10 6 6 6-6 6"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="m9 5 10 7-10 7Z"/>',
};

/**
 * Destacado de ancho completo con navegación estable y movimiento interrumpible.
 * @param {object} dependencies Catálogo, acciones y condición de Inicio.
 * @param {object} host APIs del navegador.
 * @returns {object} Renderizador del carrusel de destacados.
 */
export function createHeroCarousel(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const document = environment.document;
  const root = dependencies.dom.$('hero');
  const reducedMotion = environment.window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const still = () =>
    reducedMotion?.matches ||
    (!document.body.classList.contains('tv-mode') && document.body.dataset.motion === 'off');
  let collection = 'En el foco';
  let choices = [];
  let index = 0;
  let timer;
  let progress;
  let paused = false;
  let hovered = false;
  let focused = false;
  let inView = !environment.IntersectionObserver;
  let gesture;
  let initialized = false;
  let currentKey;
  let currentImage;
  let preloadedBackdrop;
  let preview;
  let artwork;
  let outgoing;
  let animations = [];
  let pagination;
  let status;
  let pause;
  let dots = [];
  let signature = '';

  function iconButton(label, icon, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hero-control';
    button.setAttribute('aria-label', label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</svg>`;
    button.onclick = action;
    return button;
  }
  function trackAnimation(animation) {
    animation.finished.catch((error) => {
      // Una navegación rápida cancela deliberadamente la transición anterior.
      if (error.name !== 'AbortError') console.warn('[hero] Falló una transición.', error);
    });
    animations.push(animation);
  }
  function stopAnimation() {
    animations.forEach((animation) => animation.cancel());
    animations = [];
    outgoing?.remove();
    outgoing = null;
  }
  function schedule() {
    environment.clearTimeout(timer);
    progress?.remove();
    const running = choices.length > 1 && !paused && !still();
    if (pause) {
      const label = paused ? 'Reanudar destacados' : 'Pausar destacados';
      if (pause.getAttribute('aria-label') !== label) {
        pause.setAttribute('aria-label', label);
        pause.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[paused ? 'play' : 'pause']}</svg>`;
      }
      pause.hidden = !!still();
    }
    if (
      !running ||
      hovered ||
      focused ||
      gesture ||
      !inView ||
      root.hidden ||
      document.hidden ||
      !dependencies.isHome()
    )
      return;
    progress = document.createElement('span');
    progress.style.animationDuration = INTERVAL_MS + 'ms';
    dots[index].append(progress);
    timer = environment.setTimeout(() => {
      if (
        !root.hidden &&
        !document.hidden &&
        !still() &&
        dependencies.isHome() &&
        !document.querySelector('dialog[open]')
      )
        move(1, false);
      else schedule();
    }, INTERVAL_MS);
  }
  function refreshFavorite(key) {
    if (key !== currentKey) return;
    const saved = !!dependencies.store.favorites?.[key];
    const save = dependencies.dom.$('hero-actions').querySelector('.hero-save');
    if (!save) return;
    save.textContent = saved ? '✓ En mi lista' : '＋ Mi lista';
    save.setAttribute('aria-pressed', String(saved));
    save.setAttribute('aria-label', saved ? 'Quitar de Mi lista' : 'Agregar a Mi lista');
    save.disabled =
      !!dependencies.account && !['account', 'local'].includes(dependencies.account.mode);
  }
  function paint(direction = 0, announce = false) {
    const item = choices[index];
    if (!item) return;
    const key = dependencies.media.key(item);
    const changed = currentKey !== undefined && key !== currentKey;
    const animate = changed && direction && !still() && root.animate;
    stopAnimation();
    if (!artwork || currentImage !== item.backdrop) {
      const next = document.createElement('div');
      next.className = 'hero-artwork';
      next.setAttribute('aria-hidden', 'true');
      if (item.backdrop) {
        const image = document.createElement('img');
        image.alt = '';
        image.decoding = 'async';
        image.fetchPriority = artwork ? 'auto' : 'high';
        backdropArtwork(image, item.backdrop, environment);
        next.append(image);
      }
      root.prepend(next);
      if (artwork && animate) outgoing = artwork;
      else artwork?.remove();
      artwork = next;
      currentImage = item.backdrop;
      if (outgoing) {
        const old = outgoing;
        const reveal = () => {
          if (outgoing !== old || artwork !== next) return;
          const timing = {
            duration: document.body.dataset.motion === 'soft' ? 210 : ARTWORK_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          };
          const exit = old.animate([{ opacity: 1 }, { opacity: 0 }], timing);
          const enter = next.animate(
            [{ transform: 'scale(1.025)' }, { transform: 'scale(1)' }],
            timing,
          );
          exit.onfinish = () => {
            old.remove();
            if (outgoing === old) outgoing = null;
          };
          trackAnimation(exit);
          trackAnimation(enter);
        };
        const incoming = next.querySelector('img');
        if (incoming?.decode) incoming.decode().then(reveal, reveal);
        else reveal();
      }
    }
    currentKey = key;
    root.style.backgroundImage = 'none';
    const title = root.querySelector('h1');
    title.textContent = item.title;
    const previousLogo = root.querySelector('.featured-logo');
    if (!document.body.classList.contains('tv-mode')) {
      const url = titleLogo(item);
      const sameLogo = previousLogo?.getAttribute('src') === url;
      if (!sameLogo) previousLogo?.remove();
      if (url && !sameLogo) {
        const logo = document.createElement('img');
        logo.className = 'featured-logo';
        logo.alt = '';
        logo.hidden = true;
        logo.onload = () => {
          if (logo.naturalWidth > 1) logo.hidden = false;
        };
        logo.onerror = () => logo.remove();
        title.before(logo);
        logo.src = url;
      }
    }
    title.classList.toggle('long-title', item.title.length > 32);
    root.querySelector('.eyebrow').textContent =
      collection.toUpperCase() +
      ' · ' +
      String(index + 1).padStart(2, '0') +
      ' / ' +
      String(choices.length).padStart(2, '0');
    dependencies.dom.$('hero-description').textContent =
      item.overview || 'Encontrá tu próxima historia entre las tendencias de la semana.';
    let meta = root.querySelector('.hero-meta');
    if (!meta) {
      meta = document.createElement('p');
      meta.className = 'hero-meta';
      dependencies.dom.$('hero-description').before(meta);
    }
    meta.textContent = [
      item.type === 'tv' ? 'Serie' : 'Película',
      item.year,
      item.runtime,
      item.quality,
      ...(Array.isArray(item.genres)
        ? item.genres
            .slice(0, 2)
            .map((g) =>
              typeof g === 'string' ? dependencies.metadata?.genreName?.(g) || g : g?.name,
            )
        : []),
      item.rating ? `★ ${item.rating}` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    const actions = dependencies.dom.$('hero-actions');
    if (!actions.children.length) {
      const detail = document.createElement('button');
      detail.type = 'button';
      detail.className = 'primary';
      detail.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="m8 5 11 7-11 7Z"/></svg><span>Ver ficha</span>';
      detail.onclick = () => dependencies.catalog.openDetail(choices[index]);
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'hero-save';
      save.onclick = () => {
        if (dependencies.catalog.toggleFavorite(choices[index])) refreshFavorite(currentKey);
        save.focus({ preventScroll: true });
      };
      if (dependencies.catalog.watchEpisode && !document.body.classList.contains('tv-mode')) {
        const play = document.createElement('button');
        play.type = 'button';
        play.className = 'primary hero-play';
        play.innerHTML = detail.innerHTML;
        play.querySelector('span').textContent = 'Reproducir';
        play.onclick = () => {
          const media = choices[index];
          const saved = dependencies.store.playbackHistory?.[dependencies.media.key(media)];
          dependencies.catalog.watchEpisode(media, {
            season: saved?.season || 1,
            episode: saved?.episode || 1,
          });
        };
        detail.className = 'hero-info';
        detail.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v2"/></svg><span>Más información</span>';
        detail.setAttribute('aria-label', 'Más información');
        actions.append(play);
      }
      actions.append(detail, save);
    }
    refreshFavorite(key);
    dots.forEach((dot, i) => dot.setAttribute('aria-pressed', String(index === i)));
    if (announce) status.textContent = `${index + 1} de ${choices.length}: ${item.title}`;
    if (animate) {
      trackAnimation(
        root.querySelector('.hero-content').animate(
          [
            { opacity: 0.35, transform: 'translateX(' + (direction > 0 ? 12 : -12) + 'px)' },
            { opacity: 1, transform: 'translateX(0)' },
          ],
          {
            duration: document.body.dataset.motion === 'soft' ? 150 : CONTENT_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        ),
      );
    }
    // Precargar solo la próxima imagen; el navegador reutiliza su caché al avanzar.
    const upcoming = choices[(index + 1) % choices.length];
    const nextBackdrop = upcoming?.backdrop;
    preview.hidden =
      choices.length < 2 ||
      !nextBackdrop ||
      !!still() ||
      !!environment.navigator?.connection?.saveData ||
      document.body.classList.contains('lite');
    preview.querySelector('strong').textContent = upcoming.title;
    preview.querySelector('span').textContent =
      'A continuación · ' +
      String(((index + 1) % choices.length) + 1).padStart(2, '0') +
      ' / ' +
      String(choices.length).padStart(2, '0');
    if (!preview.hidden && preloadedBackdrop !== nextBackdrop) {
      preloadedBackdrop = nextBackdrop;
      const preload = document.createElement('img');
      preload.alt = '';
      preload.onerror = () => {
        if (preview.contains(preload)) preview.hidden = true;
      };
      preload.decoding = 'async';
      preload.fetchPriority = 'low';
      backdropArtwork(preload, nextBackdrop, environment);
      preview.querySelector('img')?.remove();
      preview.prepend(preload);
    }
    schedule();
  }
  function move(direction, announce = true) {
    if (choices.length < 2) return;
    index = (index + direction + choices.length) % choices.length;
    paint(direction, announce);
  }
  function init() {
    if (initialized) return;
    initialized = true;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-roledescription', 'carrusel');
    root.setAttribute('aria-label', 'Títulos destacados');
    pagination = document.createElement('div');
    pagination.className = 'hero-pagination';
    pagination.setAttribute('role', 'group');
    pagination.setAttribute('aria-label', 'Controles de destacados');
    status = document.createElement('p');
    status.className = 'sr-only';
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'featured-next';
    preview.innerHTML = '<span></span><strong></strong>';
    preview.onclick = () => move(1);
    root.append(pagination, status, preview);
    root.onpointerenter = (event) => {
      if (event.pointerType === 'mouse') {
        hovered = true;
        schedule();
      }
    };
    root.onpointerleave = () => {
      hovered = false;
      schedule();
    };
    root.onfocusin = () => {
      focused = true;
      schedule();
    };
    root.onfocusout = () =>
      environment.queueMicrotask(() => {
        focused = root.contains(document.activeElement);
        schedule();
      });
    root.onpointerdown = (event) => {
      if (
        !['touch', 'pen', 'mouse'].includes(event.pointerType) ||
        (event.pointerType === 'mouse' && event.button !== 0) ||
        event.isPrimary === false ||
        event.target.closest('button, a, input, select, textarea')
      )
        return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
      environment.clearTimeout(timer);
      progress?.remove();
      root.setPointerCapture?.(event.pointerId);
    };
    root.onpointercancel = () => {
      gesture = null;
      schedule();
    };
    root.onpointerup = (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x,
        dy = event.clientY - gesture.y;
      gesture = null;
      if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * SWIPE_AXIS_RATIO)
        move(dx < 0 ? 1 : -1);
      else schedule();
    };
    document.addEventListener('visibilitychange', schedule);
    const changeMotion = () => {
      stopAnimation();
      if (choices.length) paint();
      else schedule();
    };
    reducedMotion?.addEventListener('change', changeMotion);
    environment.window.addEventListener('frangaflix:appearance', changeMotion);
    if (environment.IntersectionObserver) {
      new environment.IntersectionObserver(
        ([entry]) => {
          inView = entry.isIntersecting;
          schedule();
        },
        { threshold: 0 },
      ).observe(root);
    }
    new environment.MutationObserver(schedule).observe(root, {
      attributes: true,
      attributeFilter: ['hidden'],
    });
  }
  function render(items, label = 'En el foco') {
    init();
    const focused = pagination.contains(document.activeElement) ? document.activeElement : null;
    const focusedLabel = focused?.getAttribute('aria-label');
    const focusedDot = dots.indexOf(focused);
    const focusedKey = focusedDot >= 0 && dependencies.media.key(choices[focusedDot]);
    const selectedKey =
      collection === label && choices[index] && dependencies.media.key(choices[index]);
    collection = label;
    choices = items;
    if (!choices.length) {
      root.hidden = true;
      schedule();
      return;
    }
    if (dependencies.isHome()) root.hidden = false;
    const selected = choices.findIndex((item) => dependencies.media.key(item) === selectedKey);
    index = selected >= 0 ? selected : 0;
    const nextSignature = JSON.stringify(
      choices.map((item) => [dependencies.media.key(item), item.title]),
    );
    if (signature !== nextSignature) {
      signature = nextSignature;
      dots = choices.map((item, i) => {
        const dot = document.createElement('button');
        dot.className = 'hero-dot';
        dot.type = 'button';
        dot.setAttribute('aria-label', `Destacado ${i + 1}: ${item.title}`);
        dot.onclick = () => {
          const direction = i >= index ? 1 : -1;
          index = i;
          paint(direction, true);
        };
        return dot;
      });
      pause = iconButton('Pausar destacados', 'pause', () => {
        paused = !paused;
        schedule();
      });
      pagination.replaceChildren(
        iconButton('Destacado anterior', 'previous', () => move(-1)),
        ...dots,
        iconButton('Siguiente destacado', 'next', () => move(1)),
        pause,
      );
    }
    pagination.hidden = choices.length < 2;
    paint();
    if (focused && !root.hidden) {
      const dotIndex = focusedKey
        ? choices.findIndex((item) => dependencies.media.key(item) === focusedKey)
        : -1;
      const target = pagination.hidden
        ? dependencies.dom.$('hero-actions').firstElementChild
        : focusedDot >= 0
          ? dots[dotIndex >= 0 ? dotIndex : Math.min(focusedDot, dots.length - 1)]
          : [...pagination.querySelectorAll('button')].find(
              (control) => control.getAttribute('aria-label') === focusedLabel,
            );
      target?.focus({ preventScroll: true });
    }
  }
  return { render, refreshFavorite };
}
