// @ts-check
import { releaseTime, countdown } from '../../core/release-date.js';
import { progressBar } from './library-view.js';
import { browserEnvironment } from '../../core/environment.js';
import { selectEpisodeItems } from './episode-query.js';

/**
 * Presentación de episodios; los datos y la reproducción pertenecen a Details/Catalog.
 * @param {any} dependencies Puertos de datos confirmados, biblioteca y reproducción.
 * @param {object} host APIs del navegador.
 * @returns {object} Render y reinicio del explorador.
 */
export function createEpisodeBrowser(dependencies, host = globalThis) {
  const environment = browserEnvironment(host),
    el = (id) => environment.document.getElementById(id),
    viewport = el('episode-viewport'),
    root = el('episode-list');
  let displayLimit = 24,
    displaySeason = null,
    query = '',
    descending = false,
    view = 'list',
    resetScroll = false;
  function clearSearch() {
    query = '';
    el('episode-query').value = '';
    displayLimit = 24;
    resetScroll = true;
  }
  function reset() {
    if (el('season-seen')) {
      el('season-seen').hidden = true;
      el('series-progress').textContent = '';
      if (el('series-remaining')) el('series-remaining').textContent = '';
      el('season-state')?.replaceChildren();
    }
    clearSearch();
    displaySeason = null;
    el('episode-empty').hidden = true;
    el('episode-scroll-controls').hidden = true;
    for (const id of [
      'episode-search-toggle',
      'episode-order',
      'episode-view-list',
      'episode-view-grid',
    ])
      el(id).disabled = true;
    descending = false;
    el('episode-search-panel').hidden = true;
    el('episode-search-toggle').setAttribute('aria-expanded', 'false');
    updateOrder();
  }
  function updateOrder() {
    el('episode-order').setAttribute('aria-pressed', String(descending));
    el('episode-order').setAttribute(
      'aria-label',
      descending ? 'Mostrar más antiguos primero' : 'Mostrar más recientes primero',
    );
    el('episode-order').title = descending ? 'Más recientes primero' : 'Más antiguos primero';
    el('episode-order-label').textContent = descending ? 'Recientes primero' : 'Antiguos primero';
  }
  function updateScrollButtons() {
    el('episode-scroll-back').disabled = viewport.scrollLeft <= 1;
    el('episode-scroll-next').disabled =
      viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 1;
  }
  function renderSeasonTabs(seasons) {
    const root = el('season-tabs');
    if (!root) return;
    const { details } = dependencies.getState();
    const selectedSeason = Number(el('season').value);
    root.replaceChildren();
    for (const season of seasons || []) {
      const button = environment.document.createElement('button');
      button.type = 'button';
      button.className = 'season-tab' + (season.number === selectedSeason ? ' active' : '');
      button.textContent = 'Temporada ' + season.number + ' (' + season.listed + ')';
      button.setAttribute('aria-pressed', String(season.number === selectedSeason));
      button.onclick = () => {
        clearSearch();
        el('season').value = season.number;
        const first = details?.episodes.find((episode) => episode.season === season.number);
        if (first) el('episode').value = first.episode;
        renderEpisodes();
        dependencies.catalog.renderEpisodes();
      };
      root.append(button);
    }
  }
  function renderEpisodes() {
    const { current, details } = dependencies.getState();
    if (!current || current.type !== 'tv' || !details) return;
    for (const id of [
      'episode-search-toggle',
      'episode-order',
      'episode-view-list',
      'episode-view-grid',
    ])
      el(id).disabled = false;
    const season = Number(el('season').value),
      episode = Number(el('episode').value);
    if (displaySeason !== season || viewport.dataset.layout !== view)
      viewport.dataset.arrival = viewport.dataset.arrival === 'a' ? 'b' : 'a';
    if (displaySeason !== season) {
      displaySeason = season;
      displayLimit = 24;
      resetScroll = true;
    }
    const released = details.episodes.filter(
      (e) => !(releaseTime(e.released) > environment.Date.now()),
    );
    const pending = released.filter(
      (e) => !dependencies.store.watched[dependencies.media.episodeKey(current, e)],
    );
    const remaining = pending.filter((e) => e.season === season);
    const status = el('season-state');
    if (status) {
      const available = released.filter((e) => e.season === season).length;
      const total = details.episodes.filter((e) => e.season === season).length;
      const seen = available - remaining.length;
      const text = !available
        ? 'Próximamente'
        : !seen
          ? 'Pendiente'
          : seen === total
            ? 'Completa'
            : seen === available
              ? 'Al día'
              : 'En progreso';
      const bar = environment.document.createElement('progress');
      bar.max = total || 1;
      bar.value = seen;
      bar.setAttribute('aria-label', 'Temporada ' + season);
      status.replaceChildren('T' + season + ' · ' + text + ' · ' + seen + ' de ' + total, bar);
    }
    const mark = el('season-seen');
    if (mark) {
      mark.hidden = !remaining.length;
      mark.disabled =
        !!dependencies.account && !['account', 'local'].includes(dependencies.account.mode);
      mark.textContent = 'Marcar temporada ' + season + ' como vista';
      mark.onclick = () => {
        if (
          mark.disabled ||
          !environment.window.confirm(
            '¿Marcar ' +
              remaining.length +
              ' episodios de la temporada ' +
              season +
              ' como vistos?',
          )
        )
          return;
        for (const e of remaining)
          dependencies.store.watched[dependencies.media.episodeKey(current, e)] = {
            season: e.season,
            episode: e.episode,
            updated: environment.Date.now(),
          };
        dependencies.store.save('frangaflix-watched', dependencies.store.watched);
        const history = dependencies.store.playbackHistory;
        const saved = history?.[dependencies.media.key(current)];
        if (
          saved &&
          remaining.some((e) => saved.season === e.season && saved.episode === e.episode)
        ) {
          saved.completed = true;
          saved.upNext = false;
          dependencies.store.save('fran-cinema-history', history);
        }
        dependencies.catalog.renderEpisodes();
      };
      el('series-progress').textContent = released.length
        ? Math.floor((100 * (released.length - pending.length)) / released.length) +
          '% visto · ' +
          (released.length - pending.length) +
          ' de ' +
          released.length +
          ' episodios disponibles'
        : '';
    }
    const estimate = el('series-remaining');
    if (estimate) {
      const saved = dependencies.store.playbackHistory?.[dependencies.media.key(current)];
      const minutes = pending.map((e) => {
        const same = saved?.season === e.season && saved?.episode === e.episode;
        const raw = String(e.runtime || details.runtime || current.runtime || '');
        const duration = /^(\d+)\s*(?:min|m)?$/i.exec(raw)?.[1];
        const length = same && saved.duration > 0 ? saved.duration / 60 : Number(duration);
        return Math.max(0, length - (same ? saved.time / 60 || 0 : 0));
      });
      const left = Math.ceil(minutes.reduce((a, b) => a + b, 0));
      estimate.textContent = pending.length
        ? pending.length +
          ' pendientes' +
          (left ? ' · Aprox. ' + Math.floor(left / 60) + ' h ' + (left % 60) + ' min' : '')
        : 'Al día';
    }
    const nextRelease = details.episodes
      .filter((e) => e.season > 0 && releaseTime(e.released) > environment.Date.now())
      .sort((a, b) => releaseTime(a.released) - releaseTime(b.released))[0];
    if (nextRelease && el('series-progress')) {
      const summary = el('series-progress');
      summary.textContent = [
        summary.textContent,
        'Próximo estreno · T' +
          nextRelease.season +
          ' E' +
          nextRelease.episode +
          ' · ' +
          new environment.Date(releaseTime(nextRelease.released)).toLocaleDateString('es-AR', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }) +
          ' · ' +
          countdown(nextRelease.released, environment.Date.now()),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    el('season-picker').value = String(season);
    renderSeasonTabs(details.seasons);
    const focus = root.contains(environment.document.activeElement)
      ? environment.document.activeElement?.dataset.episodeFocus
      : null;
    const scroll = { top: viewport.scrollTop, left: viewport.scrollLeft };
    root.replaceChildren();
    viewport.dataset.layout = view;
    el('episode-view-list').setAttribute('aria-pressed', String(view === 'list'));
    el('episode-view-grid').setAttribute('aria-pressed', String(view === 'grid'));
    el('episode-scroll-controls').hidden = view !== 'grid';
    const list = selectEpisodeItems(details.episodes, { season, query, descending });
    const chosen = details.episodes.find((e) => e.season === season && e.episode === episode);
    const futureChosen = chosen?.released && releaseTime(chosen.released) > environment.Date.now();
    el('play').disabled = !chosen || !!futureChosen;
    el('play').textContent = futureChosen ? 'Próximamente' : '▶ Reproducir';
    el('play').removeAttribute('aria-busy');
    el('apply').disabled = !chosen || !!futureChosen;
    el('next').disabled = !dependencies.metadata.next(details.episodes, season, episode);
    dependencies.catalog.updatePlayAction?.();
    for (const item of list.slice(0, displayLimit)) {
      const future = item.released && releaseTime(item.released) > environment.Date.now(),
        seen = !!dependencies.store.watched[dependencies.media.episodeKey(current, item)];
      const row = environment.document.createElement('div');
      row.className = 'episode-row';
      const button = environment.document.createElement('button');
      button.className =
        'episode-card' +
        (season === item.season && episode === item.episode ? ' current' : '') +
        (seen ? ' seen' : '');
      button.disabled = !!future;
      button.dataset.episodeFocus = 'play:' + item.season + ':' + item.episode;
      button.setAttribute(
        'aria-label',
        'Temporada ' +
          item.season +
          ', episodio ' +
          item.episode +
          ': ' +
          item.title +
          (seen ? ' · visto' : '') +
          (future ? ' · próximamente' : ''),
      );
      const thumbnail = environment.document.createElement('span');
      thumbnail.className = 'episode-thumb';
      const placeholder = environment.document.createElement('span');
      placeholder.className = 'episode-placeholder';
      placeholder.textContent = 'E' + item.episode;
      thumbnail.append(placeholder);
      if (item.image) {
        const image = environment.document.createElement('img');
        image.src = item.image;
        image.loading = 'lazy';
        image.alt = '';
        image.onerror = () => image.remove();
        thumbnail.append(image);
      }
      const saved = dependencies.store.playbackHistory?.[dependencies.media.key?.(current)];
      if (!seen && saved?.season === item.season && saved.episode === item.episode)
        progressBar(thumbnail, saved);
      if (seen) {
        const badge = environment.document.createElement('span');
        badge.className = 'episode-seen-badge';
        badge.textContent = '✓';
        badge.setAttribute('aria-label', 'Visto');
        thumbnail.append(badge);
      }
      const number = environment.document.createElement('span');
      number.className = 'episode-number';
      number.setAttribute('aria-hidden', 'true');
      number.textContent = String(item.episode);
      button.append(thumbnail, number);
      const text = environment.document.createElement('div'),
        title = environment.document.createElement('strong'),
        meta = environment.document.createElement('span'),
        description = environment.document.createElement('p');
      const prefix = environment.document.createElement('span');
      prefix.className = query ? 'episode-code' : 'episode-prefix';
      prefix.textContent = (query ? 'T' + item.season + ' · ' : '') + 'E' + item.episode + ' · ';
      title.append(prefix, item.title || 'Episodio ' + item.episode);
      meta.className = 'episode-meta';
      meta.textContent = [
        seen ? '✓ Visto' : '',
        item.runtime ? item.runtime + (item.runtimeExact ? '' : ' · duración general') : '',
        Number.isFinite(releaseTime(item.released))
          ? new environment.Date(releaseTime(item.released)).toLocaleDateString('es-AR', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })
          : '',
        future ? 'Próximamente' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (Number.isFinite(item.rating) && item.rating > 0 && item.rating <= 10) {
        const score = environment.document.createElement('span');
        score.className = 'episode-rating';
        score.textContent = '★ ' + Number(item.rating.toFixed(1));
        meta.append(meta.textContent ? ' · ' : '', score);
      }
      description.textContent = item.overview || '';
      text.append(title, meta, description);
      button.append(text);
      button.onclick = () => {
        el('season').value = item.season;
        el('episode').value = item.episode;
        dependencies.catalog.renderEpisodes();
        dependencies.catalog.play();
        el('player-shell').scrollIntoView({ block: 'start', behavior: 'smooth' });
      };
      row.append(button);
      const seenButton = environment.document.createElement('button');
      seenButton.type = 'button';
      seenButton.dataset.episodeFocus = 'seen:' + item.season + ':' + item.episode;
      seenButton.className = 'episode-watched-toggle';
      seenButton.textContent = '✓';
      seenButton.title =
        (seen ? 'Desmarcar como visto' : 'Marcar como visto') +
        ' · T' +
        item.season +
        ' E' +
        item.episode;
      seenButton.setAttribute('aria-label', seenButton.title);
      seenButton.setAttribute('aria-pressed', String(seen));
      seenButton.disabled =
        !!future ||
        (!!dependencies.account && !['account', 'local'].includes(dependencies.account.mode));
      seenButton.onclick = () => dependencies.catalog.toggleWatched(current, item);
      row.append(seenButton);
      root.append(row);
    }
    const summary = details.seasons?.find((s) => s.number === season);
    const caption = el('season-caption');
    caption.textContent = 'Temporada ' + season;
    const count = environment.document.createElement('small');
    const total = summary?.listed ?? details.episodes.filter((e) => e.season === season).length;
    count.textContent = total === 1 ? '1 episodio' : total + ' episodios';
    caption.append(count);
    el('episode-browser-status').hidden =
      !query &&
      !(summary?.announced > list.length) &&
      list.length <= displayLimit &&
      !environment.document.body.classList.contains('tv-mode');
    el('episode-browser-status').textContent =
      (query
        ? 'Todas las temporadas · ' + list.length + ' resultados'
        : 'Temporada ' +
          season +
          ' · ' +
          list.length +
          ' episodios registrados' +
          (summary?.announced > list.length ? ' · ' + summary.announced + ' anunciados' : '')) +
      ' · ' +
      (descending ? 'más recientes primero' : 'más antiguos primero') +
      (list.length > displayLimit ? ' · mostrando ' + displayLimit : '');
    el('episode-more').hidden = list.length <= displayLimit;
    el('episode-empty').hidden = list.length > 0;
    el('episode-empty').textContent = query
      ? 'No encontramos episodios con esa búsqueda.'
      : 'Todavía no hay episodios registrados en esta temporada.';
    viewport.scrollTop = resetScroll ? 0 : scroll.top;
    viewport.scrollLeft = resetScroll ? 0 : scroll.left;
    resetScroll = false;
    if (focus)
      [...root.querySelectorAll('[data-episode-focus]')]
        .find((node) => node.dataset.episodeFocus === focus)
        ?.focus({ preventScroll: true });
    updateScrollButtons();
  }
  el('episode-more').onclick = () => {
    displayLimit += 24;
    renderEpisodes();
  };
  el('episode-order').onclick = () => {
    descending = !descending;
    updateOrder();
    displayLimit = 24;
    resetScroll = true;
    renderEpisodes();
  };
  for (const mode of ['list', 'grid'])
    el('episode-view-' + mode).onclick = () => {
      view = mode;
      resetScroll = true;
      renderEpisodes();
    };
  el('episode-search-toggle').onclick = () => {
    const panel = el('episode-search-panel');
    panel.hidden = !panel.hidden;
    el('episode-search-toggle').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) el('episode-query').focus({ preventScroll: true });
    else {
      clearSearch();
      renderEpisodes();
    }
  };
  function closeSearch() {
    clearSearch();
    el('episode-search-panel').hidden = true;
    el('episode-search-toggle').setAttribute('aria-expanded', 'false');
    renderEpisodes();
    el('episode-search-toggle').focus({ preventScroll: true });
  }
  el('episode-search-close').onclick = closeSearch;
  el('episode-query').addEventListener('input', () => {
    query = el('episode-query').value.trim().slice(0, 120);
    displayLimit = 24;
    resetScroll = true;
    renderEpisodes();
  });
  environment.document.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        !el('episode-search-panel').contains(event.target)
      )
        return;
      if (
        ['Escape', 'BrowserBack', 'Back'].includes(event.key) ||
        [4, 166, 461, 10009].includes(event.keyCode)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeSearch();
      }
    },
    true,
  );
  for (const [id, direction] of [
    ['back', -1],
    ['next', 1],
  ])
    el('episode-scroll-' + id).onclick = () => {
      viewport.scrollBy({
        left: direction * viewport.clientWidth * 0.85,
        behavior: environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
    };
  viewport.addEventListener('scroll', updateScrollButtons);
  environment.window.addEventListener('resize', updateScrollButtons);
  return { render: renderEpisodes, renderSeasonTabs, reset, clearSearch };
}
