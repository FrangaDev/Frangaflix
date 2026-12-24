// @ts-check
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
        image.src = person.image;
        image.alt = '';
        image.loading = 'lazy';
        image.onerror = () => image.remove();
        portrait.append(image);
      }
      const name = environment.document.createElement('strong'),
        character = environment.document.createElement('span');
      name.textContent = person.name;
      character.textContent = person.character;
      item.append(portrait, name, character);
      root.append(item);
    }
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
    current = media;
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
    const extraPromise = (
      dependencies.metadata.extras
        ? dependencies.metadata.extras(media, signal).catch(() => null)
        : Promise.resolve(null)
    ).then((extra) => {
      if (signal.aborted || current !== media) return null;
      // La información ya recibida no espera a identificar todas las temporadas.
      if (extra?.cast?.length) renderCast(extra.cast);
      if (extra?.suggestions?.length) renderRelated(media, extra.suggestions);
      return extra;
    });
    try {
      const data = await dependencies.metadata.load(media, signal);
      if (signal.aborted || current !== media) return;
      details = data;
      media.imdb = data.imdb;
      const heading = el('detail-info')?.querySelector('h2');
      if (heading && /^tt\d{6,12}$/.test(data.imdb)) {
        const logo = environment.document.createElement('img');
        logo.className = 'title-logo';
        logo.alt = '';
        logo.hidden = true;
        logo.onload = () => {
          logo.hidden = false;
          heading.classList.add('with-logo');
        };
        logo.onerror = () => logo.remove();
        heading.before(logo);
        logo.src = 'https://images.metahub.space/logo/medium/' + data.imdb + '/img';
      }
      el('extended-info').replaceChildren();
      const info = environment.document.createElement('p');
      info.className = 'fine';
      info.textContent = [data.runtime, ...data.genres.map(dependencies.metadata.genreName)]
        .filter(Boolean)
        .join(' · ');
      el('extended-info').append(info);
      if (data.trailers[0]) {
        const trailer = environment.document.createElement('a');
        trailer.className = 'trailer-link';
        trailer.href = 'https://www.youtube.com/watch?v=' + data.trailers[0];
        trailer.target = '_blank';
        trailer.rel = 'noopener noreferrer';
        trailer.textContent = '▶ Ver tráiler ↗';
        el('extended-info').append(trailer);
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
          option.textContent =
            'Temporada ' +
            season.number +
            ' · ' +
            season.listed +
            ' episodios' +
            (season.announced > season.listed ? ' (' + season.announced + ' anunciados)' : '');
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
    if (!extra?.cast?.length) renderCast(details?.cast || []);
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
  const getNext = (season = Number(el('season').value), episode = Number(el('episode').value)) => {
    if (!details?.episodes.length) return undefined;
    return dependencies.metadata.next(details.episodes, season, episode);
  };
  el('cinema-mode').onclick = () => {
    const active = el('detail').classList.toggle('cinema');
    el('cinema-mode').textContent = active ? '▣ Salir de modo cine' : '▣ Modo cine';
    el('player-shell').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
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
    const local = el('player').querySelector('video'),
      v = dependencies.cast?.target?.(local) || local;
    if (!v || el('player-shell').classList.contains('controls-locked')) return;
    const action = {
      ' ': () => (v.paused ? v.play().catch(() => {}) : v.pause()),
      ArrowLeft: () => el('seek-back').click(),
      ArrowRight: () => el('seek-forward').click(),
      f: () => el('player-fullscreen').click(),
      c: () => el('cinema-mode').click(),
      m: () => {
        v.muted = !v.muted;
      },
      '[': () => el('caption-earlier').click(),
      ']': () => el('caption-later').click(),
    }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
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
  let installEvent = null;
  environment.window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    el('install-app').hidden = false;
  });
  el('install-app').onclick = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    el('install-app').hidden = true;
  };
  environment.window.addEventListener('appinstalled', () => {
    el('install-app').hidden = true;
  });
  if ('serviceWorker' in environment.navigator)
    environment.navigator.serviceWorker.register('/sw.js').catch(() => {});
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
