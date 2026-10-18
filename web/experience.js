'use strict';
window.FxExperience = (() => {
  const el = (id) => document.getElementById(id);
  let current = null,
    details = null,
    controller = null,
    displayLimit = 24,
    displaySeason = null,
    detailFailed = false;
  function renderSeasonTabs(seasons) {
    const root = el('season-tabs');
    if (!root) return;
    const selectedSeason = Number(el('season').value);
    root.replaceChildren();
    for (const season of seasons || []) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'season-tab' + (season.number === selectedSeason ? ' active' : '');
      button.textContent = 'Temporada ' + season.number + ' (' + season.listed + ')';
      button.setAttribute('aria-pressed', String(season.number === selectedSeason));
      button.onclick = () => {
        el('season').value = season.number;
        const first = details?.episodes.find((episode) => episode.season === season.number);
        if (first) el('episode').value = first.episode;
        renderEpisodes();
        window.renderEpisodes();
      };
      root.append(button);
    }
  }
  function renderEpisodes() {
    if (!current || current.type !== 'tv' || !details) return;
    const season = Number(el('season').value),
      episode = Number(el('episode').value);
    if (displaySeason !== season) {
      displaySeason = season;
      displayLimit = 24;
    }
    el('season-picker').value = String(season);
    renderSeasonTabs(details.seasons);
    el('episode-list').replaceChildren();
    const list = details.episodes.filter((e) => e.season === season);
    const chosen = list.find((e) => e.episode === episode);
    const futureChosen = chosen?.released && Date.parse(chosen.released) > Date.now();
    el('play').disabled = !chosen || !!futureChosen;
    el('play').textContent = futureChosen ? 'Próximamente' : '▶ Reproducir';
    el('play').removeAttribute('aria-busy');
    el('apply').disabled = !chosen || !!futureChosen;
    el('next').disabled = !FxMetadata.next(details.episodes, season, episode);
    window.updatePlayAction?.();
    for (const item of list.slice(0, displayLimit)) {
      const future = item.released && Date.parse(item.released) > Date.now(),
        seen = !!watched[episodeKey(current, item)];
      const row = document.createElement('div');
      row.className = 'episode-row';
      const button = document.createElement('button');
      button.className =
        'episode-card' + (episode === item.episode ? ' current' : '') + (seen ? ' seen' : '');
      button.disabled = !!future;
      button.setAttribute(
        'aria-label',
        'Temporada ' +
          season +
          ', episodio ' +
          item.episode +
          ': ' +
          item.title +
          (seen ? ' · visto' : '') +
          (future ? ' · próximamente' : ''),
      );
      const thumbnail = document.createElement('span');
      thumbnail.className = 'episode-thumb';
      const placeholder = document.createElement('span');
      placeholder.className = 'episode-placeholder';
      placeholder.textContent = 'E' + item.episode;
      thumbnail.append(placeholder);
      if (item.image) {
        const image = document.createElement('img');
        image.src = item.image;
        image.loading = 'lazy';
        image.alt = '';
        image.onerror = () => image.remove();
        thumbnail.append(image);
      }
      if (seen) {
        const badge = document.createElement('span');
        badge.className = 'episode-seen-badge';
        badge.textContent = '✓';
        badge.setAttribute('aria-label', 'Visto');
        thumbnail.append(badge);
      }
      button.append(thumbnail);
      const text = document.createElement('div'),
        title = document.createElement('strong'),
        meta = document.createElement('span'),
        description = document.createElement('p');
      title.textContent = 'E' + item.episode + ' · ' + (item.title || 'Episodio ' + item.episode);
      meta.textContent = [
        seen ? '✓ Visto' : '',
        item.runtime ? item.runtime + (item.runtimeExact ? '' : ' · duración general') : '',
        future ? 'Próximamente' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      description.textContent = item.overview;
      text.append(title, meta, description);
      button.append(text);
      button.onclick = () => {
        el('season').value = item.season;
        el('episode').value = item.episode;
        window.renderEpisodes();
        play();
        el('player-shell').scrollIntoView({ block: 'start', behavior: 'smooth' });
      };
      row.append(button);
      const seenButton = document.createElement('button');
      seenButton.type = 'button';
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
        !!future || (!!window.FxAccount && !['account', 'local'].includes(window.FxAccount.mode));
      seenButton.onclick = () => toggleWatched(current, item);
      row.append(seenButton);
      el('episode-list').append(row);
    }
    const summary = details.seasons?.find((s) => s.number === season);
    el('episode-browser-status').textContent =
      'Temporada ' +
      season +
      ' · ' +
      list.length +
      ' episodios registrados' +
      (summary?.announced && summary.announced > list.length
        ? ' · ' + summary.announced + ' anunciados'
        : '') +
      ' · seleccionado: E' +
      episode +
      (list.length > displayLimit ? ' · mostrando ' + displayLimit : '') +
      '. La ficha no confirma disponibilidad de video.';
    el('episode-more').hidden = list.length <= displayLimit;
  }
  function renderCast(items) {
    const root = el('cast-members');
    root.replaceChildren();
    const members = window.FxMetadata.castMembers
      ? FxMetadata.castMembers(items)
      : (items || []).map((name) => ({ name, character: '', image: '' }));
    for (const person of members) {
      const item = document.createElement('div');
      item.className = 'cast-member';
      item.setAttribute('role', 'listitem');
      const portrait = document.createElement('div');
      portrait.className = 'cast-portrait';
      const placeholder = document.createElement('span');
      placeholder.textContent = person.name
        .split(/\s+/)
        .map((n) => n[0])
        .slice(0, 2)
        .join('');
      placeholder.setAttribute('aria-hidden', 'true');
      portrait.append(placeholder);
      if (person.image) {
        const image = document.createElement('img');
        image.src = person.image;
        image.alt = '';
        image.loading = 'lazy';
        image.onerror = () => image.remove();
        portrait.append(image);
      }
      const name = document.createElement('strong'),
        character = document.createElement('span');
      name.textContent = person.name;
      character.textContent = person.character;
      item.append(portrait, name, character);
      root.append(item);
    }
    el('cast-section').hidden = !members.length;
    el('cast-count').textContent =
      members.length + (members.length === 1 ? ' integrante' : ' integrantes');
  }
  async function loadDetail(media, onReady) {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    current = media;
    details = null;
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
    window.updatePlayAction?.();
    const extraPromise = window.FxMetadata.extras
      ? FxMetadata.extras(media, signal).catch(() => null)
      : Promise.resolve(null);
    try {
      const data = await FxMetadata.load(media, signal);
      if (signal.aborted || current !== media) return;
      details = data;
      media.imdb = data.imdb;
      el('extended-info').replaceChildren();
      const info = document.createElement('p');
      info.className = 'fine';
      info.textContent = [data.runtime, ...data.genres.map(FxMetadata.genreName)]
        .filter(Boolean)
        .join(' · ');
      el('extended-info').append(info);
      if (data.trailers[0]) {
        const trailer = document.createElement('a');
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
          const option = document.createElement('option');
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
        if (!existing || (existing.released && Date.parse(existing.released) > Date.now())) {
          const first =
            data.episodes.find(
              (e) =>
                e.season === Number(el('season').value) &&
                (!e.released || Date.parse(e.released) <= Date.now()),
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
        displaySeason = null;
        window.renderEpisodes();
      } else if (media.type === 'tv') {
        throw Error('No hay una lista confirmada de episodios para esta serie.');
      }

      render();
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
          const option = document.createElement('option');
          option.value = c.id;
          option.textContent = c.title + (c.year ? ' (' + c.year + ')' : '');
          el('series-match').append(option);
        }
        el('series-match').hidden = !candidates.length;
        el('series-match-confirm').hidden = !candidates.length;
      }
    }
    window.updatePlayAction?.();
    const extra = await extraPromise;
    if (signal.aborted || current !== media) return;
    renderCast(extra?.cast?.length ? extra.cast : details?.cast || []);
    let related = extra?.suggestions || [];
    if (!related.length && details) {
      const local = allCatalogItems()
        .filter(
          (m) =>
            key(m) !== key(media) &&
            m.type === media.type &&
            (FxMetadata.get(m)?.genres || m.genres || []).some((g) => details.genres.includes(g)),
        )
        .slice(0, 12);
      related = local;
      if (related.length < 3) {
        try {
          related = [...local, ...(await FxMetadata.related(media, signal))];
        } catch {
          // Conservar las recomendaciones locales si falla el servicio externo.
        }
      }
    }
    if (signal.aborted || current !== media) return;
    related = related
      .filter((m, i, a) => key(m) !== key(media) && a.findIndex((n) => key(n) === key(m)) === i)
      .slice(0, 12);
    el('related-titles').replaceChildren();
    for (const m of related) card(m, el('related-titles'));
    el('related-section').hidden = !related.length;
    el('related-count').textContent =
      related.length + (related.length === 1 ? ' título' : ' títulos');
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
  el('episode-more').onclick = () => {
    displayLimit += 24;
    renderEpisodes();
  };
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
    el('season').value = el('season-picker').value;
    const first = details?.episodes.find((e) => e.season === Number(el('season').value));
    if (first) el('episode').value = first.episode;
    renderEpisodes();
    window.renderEpisodes();
  };
  window.FxGetNext = () => {
    if (!details?.episodes.length) return undefined;
    return FxMetadata.next(
      details.episodes,
      Number(el('season').value),
      Number(el('episode').value),
    );
  };
  el('cinema-mode').onclick = () => {
    const active = el('detail').classList.toggle('cinema');
    el('cinema-mode').textContent = active ? '▣ Salir de modo cine' : '▣ Modo cine';
    el('player-shell').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  document.addEventListener('keydown', (e) => {
    if (
      !el('detail').open ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.repeat ||
      ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY', 'A'].includes(e.target.tagName) ||
      e.target.isContentEditable
    )
      return;
    const local = el('player').querySelector('video'),
      v = window.FxCast?.target?.(local) || local;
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
      const fit = FxTiming.fit(...fields.map((id) => el(id).value));
      el('subtitle-rate').value = (fit.rate * 100).toFixed(4);
      el('subtitle-offset').value = fit.offset.toFixed(4);
      el('subtitle-rate').dispatchEvent(new Event('input'));
      el('subtitle-offset').dispatchEvent(new Event('input'));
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
    el('subtitle-rate').dispatchEvent(new Event('input'));
  };
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => {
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
  window.addEventListener('appinstalled', () => {
    el('install-app').hidden = true;
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  return {
    playState: () =>
      detailFailed ? 'retry' : current?.type === 'tv' && !details ? 'loading' : 'ready',
    loadDetail,
    renderEpisodes,
    close,
    retryDetail,
  };
})();
