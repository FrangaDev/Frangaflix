// @ts-check
import { completeCast, commonsPhoto } from './movie-cast.js';
import { mountWatchTools } from './watch-tools.js';
import { showTitleLogo } from './title-logo.js';
import { browserEnvironment } from '../../core/environment.js';
import { createEpisodeBrowser } from './episode-browser.js';

/**
 * Crea una instancia aislada de Details.
 * @param {{account: any, cast: any, catalog: any, getNext: any, media: any, metadata: any, store: any, timing: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createDetails(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id);
  let current = null,
    details = null,
    controller = null,
    detailFailed = false;
  const episodeBrowser = createEpisodeBrowser(
    {
      get account() {
        return dependencies.account;
      },
      get catalog() {
        return dependencies.catalog;
      },
      get media() {
        return dependencies.media;
      },
      get metadata() {
        return dependencies.metadata;
      },
      get store() {
        return dependencies.store;
      },
      getState: () => ({ current, details }),
    },
    host,
  );
  const renderSeasonTabs = episodeBrowser.renderSeasonTabs;
  const renderEpisodes = episodeBrowser.render;
  const expand = el('cast-expand');
  function expandCast(open) {
    el('cast-members').classList.toggle('expanded', open);
    expand.setAttribute('aria-expanded', String(open));
    expand.textContent = open ? 'Ver menos' : 'Ver todo';
  }
  if (expand) expand.onclick = () => expandCast(expand.getAttribute('aria-expanded') !== 'true');
  const filmography = el('filmography');
  let actorTicket = 0;
  async function openActor(person, trigger) {
    const ticket = ++actorTicket;
    const list = el('actor-titles'),
      heading = el('actor-heading');
    filmography.hidden = false;
    heading.textContent = 'Filmografía de ' + person.name;
    list.textContent = 'Buscando títulos…';
    el('actor-close').onclick = () => {
      actorTicket++;
      filmography.hidden = true;
      list.replaceChildren();
      trigger.focus();
    };
    filmography.scrollIntoView({ block: 'nearest' });
    el('actor-close').focus({ preventScroll: true });
    try {
      const data = await dependencies.api(
        person.director
          ? '/api/discovery?explore=director&q=' + encodeURIComponent(person.name)
          : '/api/discovery?explore=filmography&q=' + person.tmdbPerson,
      );
      if (ticket !== actorTicket) return;
      list.replaceChildren();
      const seen = new Set();
      for (const raw of data.results) {
        const m = dependencies.media.normalize(raw),
          key = dependencies.media.key(m);
        if (!m.poster || seen.has(key) || key === dependencies.media.key(current)) continue;
        seen.add(key);
        dependencies.catalog.card(m, list);
      }
      if (!seen.size) list.textContent = 'No encontramos otros títulos.';
    } catch {
      if (ticket === actorTicket)
        list.textContent =
          'No se pudo cargar la filmografía. Volvé a seleccionar el nombre para reintentar.';
    }
  }
  function renderCast(items) {
    const root = el('cast-members');
    root.replaceChildren();
    const members = dependencies.metadata.castMembers
      ? dependencies.metadata.castMembers(items)
      : (items || []).map((name) => ({ name, character: '', image: '' }));
    for (const person of members) {
      const item = environment.document.createElement('div');
      item.className = 'cast-member';
      item.setAttribute('role', 'listitem');
      const portrait = environment.document.createElement('div');
      portrait.className = 'cast-portrait';
      const placeholder = environment.document.createElement('span');
      placeholder.textContent = person.name
        .split(/\s+/)
        .map((n) => n[0])
        .slice(0, 2)
        .join('');
      placeholder.setAttribute('aria-hidden', 'true');
      portrait.append(placeholder);
      if (person.image) {
        const image = environment.document.createElement('img');

        image.alt = '';
        image.loading = root.childElementCount < 6 ? 'eager' : 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.decoding = 'async';
        image.onerror = () => {
          if (image.src.startsWith('https://image.tmdb.org/t/p/w185/')) {
            image.src = image.src.replace('/w185/', '/original/');
          } else (image.closest('a') || image).remove();
        };
        image.src = person.image;
        if (commonsPhoto(person.image)) {
          const credit = environment.document.createElement('a');
          credit.href = person.image.replace('Special:FilePath/', 'File:').split('?')[0];
          credit.target = '_blank';
          credit.rel = 'noopener noreferrer';
          credit.title = 'Autor y licencia de la foto en Wikimedia Commons';
          credit.setAttribute(
            'aria-label',
            'Créditos de la foto de ' + person.name + ' en Wikimedia Commons',
          );
          credit.append(image);
          portrait.append(credit);
        } else portrait.append(image);
      }
      const name = environment.document.createElement('strong'),
        character = environment.document.createElement('span');
      if (/^[1-9]\d{0,11}$/.test(person.tmdbPerson)) {
        const link = environment.document.createElement('a');
        link.href = 'https://www.themoviedb.org/person/' + person.tmdbPerson;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = 'Ver filmografía · ' + person.name;
        link.onclick = (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          void openActor(person, link);
        };
        link.textContent = person.name;
        name.append(link);
      } else name.textContent = person.name;
      character.textContent = person.character;
      item.append(portrait, name, character);
      root.append(item);
    }
    if (expand) expand.hidden = members.length < 4;
    el('cast-section').hidden = !members.length;
    el('cast-count').textContent =
      members.length + (members.length === 1 ? ' integrante' : ' integrantes');
  }
  function renderRelated(media, items) {
    const related = items
      .filter(
        (m, i, a) =>
          dependencies.media.key(m) !== dependencies.media.key(media) &&
          a.findIndex((n) => dependencies.media.key(n) === dependencies.media.key(m)) === i,
      )
      .slice(0, 12);
    el('related-titles').replaceChildren();
    for (const m of related) dependencies.catalog.card(m, el('related-titles'));
    el('related-section').hidden = !related.length;
    el('related-count').textContent =
      related.length + (related.length === 1 ? ' título' : ' títulos');
  }
  async function loadDetail(media, onReady) {
    controller?.abort();
    controller = new environment.AbortController();
    const signal = controller.signal;
    actorTicket++;
    if (filmography) {
      filmography.hidden = true;
      el('actor-titles').replaceChildren();
    }
    current = media;
    const trailer = el('detail-trailer');
    trailer.hidden = true;
    trailer.removeAttribute('href');
    if (expand) expandCast(false);
    el('cast-members').scrollLeft = 0;
    const brand = el('detail-brand');
    brand?.replaceChildren();
    if (media.backdrop) showTitleLogo(brand, media);
    details = null;
    episodeBrowser.reset();
    detailFailed = false;
    el('play').disabled = media.type === 'tv';
    el('apply').disabled = media.type === 'tv';
    el('next').disabled = media.type === 'tv';
    el('play').textContent = media.type === 'tv' ? 'Cargando episodios…' : '▶ Reproducir';
    el('play').setAttribute('aria-busy', String(media.type === 'tv'));
    el('extended-info').textContent = 'Buscando duración, reparto y ficha de episodios…';
    el('episode-browser').hidden = media.type !== 'tv';
    el('season-picker-label').hidden = true;
    el('series-summary').textContent = 'Cargando temporadas y episodios…';
    el('series-recovery').hidden = true;
    el('episode-more').hidden = true;
    el('series-attribution').hidden = true;
    el('episode-list').replaceChildren();
    el('episode-browser-status').textContent = 'Buscando una ficha confirmada…';
    el('manual-episode-inputs').hidden = media.type === 'tv';
    el('related-section').hidden = true;
    el('related-titles').replaceChildren();
    el('cast-section').hidden = true;
    el('cast-members').replaceChildren();
    el('related-count').textContent = '';
    el('cast-count').textContent = '';
    dependencies.catalog.updatePlayAction?.();
    let movieCast = [],
      supplement = [],
      requested = false,
      castTimer;
    let lastCast = '';

    function updateMovieCast(rows = []) {
      if (signal.aborted || current !== media) return;
      if (rows.length) movieCast = rows;
      const base = completeCast(movieCast, dependencies.metadata.castMembers(details?.cast || []));
      const combined = completeCast(base, supplement);
      const signature = JSON.stringify(combined);
      if (combined.length && signature !== lastCast) {
        lastCast = signature;
        renderCast(combined);
      }
      if (
        requested ||
        !dependencies.metadata.moviePortraits ||
        base.filter((p) => p.image).length >= 5
      )
        return;
      requested = true;
      void dependencies.metadata
        .moviePortraits(media.id, signal)
        .then((people) => {
          if (signal.aborted || current !== media || !people.length) return;
          supplement = people;
          updateMovieCast();
        })
        .catch(() => {
          /* Conservamos el reparto ya disponible. */
        });
    }
    const enrich =
      media.type === 'movie' &&
      dependencies.metadata.castMembers &&
      dependencies.metadata.moviePortraits;
    if (enrich) {
      castTimer = environment.setTimeout(() => updateMovieCast(), 1800);
      signal.addEventListener('abort', () => environment.clearTimeout(castTimer), { once: true });
    }
    const extraPromise = (
      dependencies.metadata.extras
        ? dependencies.metadata.extras(media, signal).catch(() => null)
        : Promise.resolve(null)
    ).then((extra) => {
      if (signal.aborted || current !== media) return null;
      // La información ya recibida no espera a identificar todas las temporadas.
      if (enrich) {
        environment.clearTimeout(castTimer);
        updateMovieCast(dependencies.metadata.castMembers(extra?.cast || []));
      } else if (extra?.cast?.length) renderCast(extra.cast);
      if (extra?.suggestions?.length) renderRelated(media, extra.suggestions);
      return extra;
    });
    try {
      const data = await dependencies.metadata.load(media, signal);
      if (signal.aborted || current !== media) return;
      details = data;
      if (enrich) {
        if (requested || movieCast.length) updateMovieCast();
        else if (data.cast?.length) renderCast(data.cast);
      }
      media.imdb = data.imdb || media.imdb;
      if (media.backdrop) showTitleLogo(brand, media);
      el('extended-info').replaceChildren();
      const info = environment.document.createElement('p');
      info.className = 'fine';
      info.textContent = [data.runtime, ...data.genres.map(dependencies.metadata.genreName)]
        .filter(Boolean)
        .join(' · ');
      el('extended-info').append(info);
      for (const director of [data.director].flat().filter(Boolean).slice(0, 4)) {
        const name = typeof director === 'string' ? director : director.name;
        if (!name) continue;
        const link = environment.document.createElement('button');
        link.type = 'button';
        link.textContent = 'Dirección · ' + name;
        link.className = 'director-link';
        link.onclick = () => openActor({ name, director: true }, link);
        el('extended-info').append(link);
      }
      if (data.trailers?.[0]) {
        trailer.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(data.trailers[0]);
        trailer.hidden = false;
      }
      if (media.type === 'tv' && data.episodes.length) {
        el('episode-browser').hidden = false;
        el('season-picker-label').hidden = false;
        el('season-picker').replaceChildren();
        const seasons =
          data.seasons ||
          [...new Set(data.episodes.map((e) => e.season))].map((number) => ({
            number,
            listed: data.episodes.filter((e) => e.season === number).length,
          }));
        data.seasons = seasons;
        renderSeasonTabs(seasons);
        for (const season of seasons) {
          const option = environment.document.createElement('option');
          option.value = season.number;
          const divider = environment.document.createElement('span');
          divider.className = 'season-divider';
          divider.textContent = ' · ';
          const count = environment.document.createElement('span');
          count.className = 'season-count';
          count.textContent =
            (season.listed === 1 ? '1 episodio' : season.listed + ' episodios') +
            (season.announced > season.listed ? ' (' + season.announced + ' anunciados)' : '');
          option.append('Temporada ' + season.number, divider, count);
          el('season-picker').append(option);
        }
        const legacy = data.legacyEpisodeMap?.[el('season').value + ':' + el('episode').value];
        if (legacy) {
          el('season').value = legacy.season;
          el('episode').value = legacy.episode;
        }
        const numbers = seasons.map((s) => s.number);
        if (!numbers.includes(Number(el('season').value))) el('season').value = numbers[0];
        const existing = data.episodes.find(
          (e) =>
            e.season === Number(el('season').value) && e.episode === Number(el('episode').value),
        );
        if (
          !existing ||
          (existing.released && environment.Date.parse(existing.released) > environment.Date.now())
        ) {
          const first =
            data.episodes.find(
              (e) =>
                e.season === Number(el('season').value) &&
                (!e.released || environment.Date.parse(e.released) <= environment.Date.now()),
            ) || data.episodes.find((e) => e.season === Number(el('season').value));
          el('episode').value = first.episode;
        }
        el('series-summary').textContent =
          numbers.length +
          ' temporadas · ' +
          data.episodes.length +
          ' episodios numerados registrados';
        el('play').disabled = false;
        el('apply').disabled = false;
        el('next').disabled = false;
        if (data.seriesSource) {
          el('series-attribution').hidden = false;
          el('series-attribution').textContent =
            'Fichas y miniaturas: ' +
            data.seriesSource +
            (data.seriesSource === 'TVmaze' ? ' · CC BY-SA' : '');
          if (/^https:\/\/www\.tvmaze\.com\/shows\/\d+\//.test(data.seriesSourceURL || ''))
            el('series-attribution').href = data.seriesSourceURL;
          else el('series-attribution').removeAttribute('href');
        }
        dependencies.catalog.renderEpisodes();
      } else if (media.type === 'tv') {
        throw Error('No hay una lista confirmada de episodios para esta serie.');
      }

      dependencies.catalog.render();
      onReady?.();
    } catch (e) {
      if (signal.aborted) return;
      el('extended-info').textContent = e.message;
      if (media.type === 'tv') {
        if (!details?.episodes?.length) {
          detailFailed = true;
          el('play').disabled = false;
          el('play').textContent = '↻ Reintentar episodios';
          el('play').removeAttribute('aria-busy');
        }
        el('episode-browser').hidden = false;
        el('series-summary').textContent = 'No pudimos obtener el listado de esta serie.';
        el('episode-browser-status').textContent =
          'Reintentá o confirmá la ficha correcta para ver sus temporadas y episodios.';
        el('series-recovery').hidden = false;
        const candidates = e.candidates || [];
        el('series-match').replaceChildren();
        for (const c of candidates) {
          const option = environment.document.createElement('option');
          option.value = c.id;
          option.textContent = c.title + (c.year ? ' (' + c.year + ')' : '');
          el('series-match').append(option);
        }
        el('series-match').hidden = !candidates.length;
        el('series-match-confirm').hidden = !candidates.length;
      }
    }
    dependencies.catalog.updatePlayAction?.();
    const extra = await extraPromise;
    if (signal.aborted || current !== media) return;
    const hasPortraits = details?.cast?.some((person) => person.image);
    const hasExtraPortraits = extra?.cast?.some((person) => person.image);
    if (!enrich && (!extra?.cast?.length || (hasPortraits && !hasExtraPortraits)))
      renderCast(details?.cast || []);
    if (
      media.type === 'tv' &&
      (details?.mazeId || details?.imdb) &&
      !hasPortraits &&
      !hasExtraPortraits &&
      dependencies.metadata.seriesPortraits
    ) {
      const selected = details;
      void dependencies.metadata
        .seriesPortraits(selected.mazeId || selected.imdb, signal)
        .then((rows) => {
          if (
            signal.aborted ||
            current !== media ||
            selected !== details ||
            !rows.some((person) => person.image)
          )
            return;
          selected.cast = rows;
          renderCast(rows);
        })
        .catch(() => {
          /* Conservar los nombres disponibles. */
        });
    }
    if (extra?.suggestions?.length) return;
    let related = [];
    if (!related.length && details) {
      const local = dependencies.catalog
        .allCatalogItems()
        .filter(
          (m) =>
            dependencies.media.key(m) !== dependencies.media.key(media) &&
            m.type === media.type &&
            (dependencies.metadata.get(m)?.genres || m.genres || []).some((g) =>
              details.genres.includes(g),
            ),
        )
        .slice(0, 12);
      related = local;
      if (related.length < 3) {
        try {
          related = [...local, ...(await dependencies.metadata.related(media, signal))];
        } catch {
          // Conservar las recomendaciones locales si falla el servicio externo.
        }
      }
    }
    if (signal.aborted || current !== media) return;
    renderRelated(media, related);
  }
  function retryDetail() {
    if (!detailFailed || !current) return false;
    loadDetail(current);
    return true;
  }
  function close() {
    detailFailed = false;
    el('play').textContent = '▶ Reproducir';
    el('play').removeAttribute('aria-busy');
    el('play').disabled = false;
    el('apply').disabled = false;
    el('next').disabled = false;
    controller?.abort();
    actorTicket++;
    current = null;
    details = null;
    el('detail').classList.remove('cinema');
    el('cinema-mode').textContent = '▣ Modo cine';
  }
  el('series-retry').onclick = () => {
    if (current) loadDetail(current);
  };
  el('series-match-confirm').onclick = () => {
    if (current && /^tt\d+$/.test(el('series-match').value)) {
      current.imdb = el('series-match').value;
      loadDetail(current);
    }
  };
  el('season-picker').onchange = () => {
    episodeBrowser.clearSearch();
    el('season').value = el('season-picker').value;
    const first = details?.episodes.find((e) => e.season === Number(el('season').value));
    if (first) el('episode').value = first.episode;
    renderEpisodes();
    dependencies.catalog.renderEpisodes();
  };
  if (el('previous-episode'))
    el('previous-episode').onclick = () => {
      const list = details?.episodes || [];
      const at = list.findIndex(
        (x) => x.season === Number(el('season').value) && x.episode === Number(el('episode').value),
      );
      const prev = list[at - 1];
      if (!prev) return dependencies.dom?.toast?.('Estás en el primer episodio disponible.');
      el('season').value = String(prev.season);
      el('episode').value = String(prev.episode);
      dependencies.catalog.renderEpisodes();
      dependencies.catalog.play();
    };
  const getNext = (season = Number(el('season').value), episode = Number(el('episode').value)) => {
    if (!details?.episodes.length) return undefined;
    return dependencies.metadata.next(details.episodes, season, episode);
  };
  el('cinema-mode').onclick = () => {
    const active = el('detail').classList.toggle('cinema');
    el('cinema-mode').textContent = active ? '▣ Salir de modo cine' : '▣ Modo cine';
    el('player-shell').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const actionKey = mountWatchTools(
    environment.document,
    dependencies.preferences,
    () => (current?.type === 'tv' ? details?.episodes : []),
    (season, episode) => {
      if (!details?.episodes?.some((e) => e.season === season && e.episode === episode)) return;
      el('season').value = String(season);
      el('episode').value = String(episode);
      el('player-panel-close').click();
      dependencies.catalog.renderEpisodes();
      dependencies.catalog.play();
    },
  );
  environment.document.addEventListener('keydown', (e) => {
    if (
      !el('detail').open ||
      e.target.closest?.('#episode-browser') ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.repeat ||
      ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY', 'A'].includes(e.target.tagName) ||
      e.target.isContentEditable
    )
      return;
    const local =
        el('player').querySelector('video') ||
        environment.window.documentPictureInPicture?.window?.document.querySelector(
          '#player video',
        ),
      v = dependencies.cast?.target?.(local) || local;
    if (!v || el('player-shell').classList.contains('controls-locked')) return;
    const action = {
      ' ': () => (v.paused ? v.play().catch(() => {}) : v.pause()),
      ArrowLeft: () => el('seek-back').click(),
      ArrowRight: () => el('seek-forward').click(),
      f: () => el('player-fullscreen').click(),
      c: () => el('cinema-mode').click(),
      n: () => {
        if (!el('player-next').hidden) el('player-next').click();
      },
      p: () => el('player-shell').querySelector('.fx-pip:not([hidden])')?.click(),
      m: () => {
        v.muted = !v.muted;
      },
      '[': () => el('caption-earlier').click(),
      ']': () => el('caption-later').click(),
    }[actionKey(e.key.length === 1 ? e.key.toLowerCase() : e.key)];
    if (action) {
      e.preventDefault();
      action();
    }
  });
  el('sync-fit').onclick = () => {
    try {
      const fields = ['sync-sub-1', 'sync-video-1', 'sync-sub-2', 'sync-video-2'];
      if (fields.some((id) => !el(id).value.trim()))
        throw Error('Completá los cuatro tiempos, en segundos.');
      const fit = dependencies.timing.fit(...fields.map((id) => el(id).value));
      el('subtitle-rate').value = (fit.rate * 100).toFixed(4);
      el('subtitle-offset').value = fit.offset.toFixed(4);
      el('subtitle-rate').dispatchEvent(new environment.Event('input'));
      el('subtitle-offset').dispatchEvent(new environment.Event('input'));
      el('sync-fit-status').textContent =
        'Velocidad ' +
        (fit.rate * 100).toFixed(2) +
        '% · desfase ' +
        fit.offset.toFixed(2) +
        ' s. Guardado para este título o episodio.';
    } catch (e) {
      el('sync-fit-status').textContent = e.message;
    }
  };
  el('subtitle-rate-reset').onclick = () => {
    el('subtitle-rate').value = 100;
    el('subtitle-rate').dispatchEvent(new environment.Event('input'));
  };
  return {
    getNext,
    playState: () =>
      detailFailed ? 'retry' : current?.type === 'tv' && !details ? 'loading' : 'ready',
    loadDetail,
    renderEpisodes,
    close,
    retryDetail,
  };
}
