import { usesTorBoxTransport } from '../../../shared/personal-addons.js';
import {
  sourceTier,
  unknownQuality,
  audioLanguages,
  videoFormat,
  audioFormat,
} from '../../../shared/source-details.js';

const mime = {
  'H.264': 'avc1.640028',
  HEVC: 'hvc1.1.6.L120.90',
  AV1: 'av01.0.08M.08',
  VP9: 'vp09.00.41.08',
};
export function describeSources(list, provider, health, host) {
  const stats = health?.readSources?.() || {};
  const support = new Map();
  const cards = list.map((source, index) => {
    const info = source.details || {};
    const video = videoFormat(info.video || source.videoCodec || source.codec || source.quality);
    const audio = audioFormat(info.audio || source.audioCodec);
    const languages =
      Array.isArray(info.languages) && info.languages.length
        ? info.languages.filter((l) => ['Latino', 'Castellano', 'Español', 'Inglés'].includes(l))
        : audioLanguages(source.language || source.lang);
    const quality =
      String(source.quality || '').match(/\b(?:2160|1440|1080|720|480|360)p\b|\b4K\b/i)?.[0] ||
      (source.quality === unknownQuality ? unknownQuality : 'Auto');
    const format =
      source.mime === 'video/webm'
        ? 'WebM'
        : { mkv: 'MKV', mp4: 'MP4', hls: 'HLS', webm: 'WebM' }[source.type] || '';
    const history = stats[health?.sourceKey?.(provider, source)];
    const failed =
      history?.lastFailure > 0 &&
      history.lastFailure >= (history.lastSuccess || 0) &&
      host.Date.now() - history.lastFailure < 600000;
    const stable =
      history?.success > 0 && !failed && history.playMs >= 30000 && history.rebufferCount === 0;
    const fast =
      !failed && history?.success > 0 && history.startupMs > 0 && history.startupMs < 3000;
    const mse = host.window.MediaSource || host.window.ManagedMediaSource;
    if (video && !support.has(video) && mse?.isTypeSupported) {
      try {
        support.set(video, mse.isTypeSupported('video/mp4; codecs="' + mime[video] + '"'));
      } catch {
        /* Sin información del dispositivo. */
      }
    }
    const compatibility =
      info.conversion === true
        ? 'Conversión'
        : info.conversion === false
          ? 'Directa'
          : support.get(video) === false
            ? 'Posible conversión'
            : support.get(video) === true
              ? 'Video compatible'
              : '';
    const tier = usesTorBoxTransport(provider)
      ? sourceTier(quality, { video, languages, dual: info.dual }, support.get(video) !== false)
      : 0;
    const score =
      -100 * tier +
      (languages.includes('Latino') && languages.includes('Inglés') ? 16 : info.dual ? 6 : 0) +
      (info.bytes > 0 ? 5 / (1 + info.bytes / 5e9) : 0) +
      (failed ? (usesTorBoxTransport(provider) ? -1200 : -100) : 0) +
      (stable ? 30 : 0) +
      (fast ? 8 : 0) +
      (compatibility === 'Directa'
        ? 18
        : compatibility === 'Video compatible'
          ? 12
          : compatibility
            ? -10
            : 0);
    return {
      index,
      quality,
      format,
      video,
      audio,
      languages,
      dual: info.dual || languages.length > 1,
      subtitles: info.subtitles,
      bytes: Number.isSafeInteger(info.bytes) && info.bytes > 0 ? info.bytes : 0,
      release: ['WEB-DL', 'WEBRip', 'Blu-ray'].includes(info.release) ? info.release : '',
      torbox: info.torbox === true,
      compatibility,
      failed,
      fast,
      stable,
      score,
    };
  });
  const best = cards
    .filter((c) => !c.failed && c.quality !== unknownQuality)
    .sort((a, b) => b.score - a.score)[0];
  if (best) best.recommended = true;
  return cards;
}

export function createSourceCards(document, rows, player, close) {
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const button = (cls, label) => {
    const b = node('button', cls, label);
    b.type = 'button';
    return b;
  };
  const tabs = node('div', 'sc-tabs');
  const files = button('', 'Fuentes'),
    providers = button('', 'Proveedores');
  tabs.append(files, providers);
  const panel = node('div', 'sc-panel');
  const toolbar = node('div', 'sc-toolbar');
  const toggle = button('sc-filters-button', 'Filtros');
  const sort = node('select', 'sc-sort');
  sort.setAttribute('aria-label', 'Ordenar fuentes');
  function option(select, value, label) {
    const o = node('option', '', label);
    o.value = value;
    select.append(o);
  }
  option(sort, '', 'Recomendadas');
  option(sort, 'asc', 'Menor tamaño');
  option(sort, 'desc', 'Mayor tamaño');
  const total = node('span', 'sc-total');
  total.setAttribute('role', 'status');
  toolbar.append(toggle, sort, total);
  const filters = node('div', 'sc-filters');
  filters.hidden = true;
  const controls = {};
  for (const [key, label] of Object.entries({
    language: 'Idioma',
    quality: 'Calidad',
    video: 'Códec',
    compatibility: 'Compatibilidad',
  })) {
    const select = node('select', '');
    select.setAttribute('aria-label', label);
    controls[key] = select;
    filters.append(select);
    select.onchange = render;
  }
  const reset = button('sc-reset', 'Limpiar filtros');
  reset.onclick = () => {
    for (const select of Object.values(controls)) select.value = '';
    sort.value = '';
    render();
  };
  filters.append(reset);
  const list = node('div', 'sc-list');
  panel.append(toolbar, filters, list);
  rows.before(tabs, panel);
  let data = [],
    showFiles = true;
  function view(value) {
    showFiles = value;
    files.setAttribute('aria-pressed', String(value));
    providers.setAttribute('aria-pressed', String(!value));
    panel.hidden = !value;
    rows.hidden = value;
  }
  files.onclick = () => view(true);
  providers.onclick = () => view(false);
  sort.onchange = render;
  toggle.onclick = () => {
    filters.hidden = !filters.hidden;
    toggle.setAttribute('aria-expanded', String(!filters.hidden));
  };
  function render() {
    const focus = document.activeElement?.dataset.sourceIndex;
    const selected = Object.entries(controls).filter(([, s]) => s.value);
    const matches = data.filter((item) =>
      selected.every(([key, s]) =>
        key === 'language'
          ? s.value === 'Dual'
            ? item.dual
            : item.languages.includes(s.value)
          : item[key] === s.value,
      ),
    );
    if (sort.value)
      matches.sort((a, b) =>
        a.bytes && b.bytes
          ? (a.bytes - b.bytes) * (sort.value === 'asc' ? 1 : -1)
          : Number(!a.bytes) - Number(!b.bytes),
      );
    else matches.sort((a, b) => b.score - a.score);
    total.textContent = matches.length + ' de ' + data.length;
    toggle.textContent = 'Filtros' + (selected.length ? ' · ' + selected.length : '');
    list.replaceChildren();
    if (!matches.length) {
      const clear = button('sc-empty', 'Sin coincidencias · Ver todas');
      clear.onclick = reset.onclick;
      list.append(clear);
    }
    for (const item of matches) {
      const card = button('sc-item');
      card.dataset.sourceIndex = String(item.index);
      card.setAttribute('aria-pressed', String(item.active));
      const top = node('span', 'sc-line');
      top.append(
        node('span', 'sc-number', String(item.index + 1).padStart(2, '0')),
        node('strong', '', item.quality),
      );
      if (item.active)
        top.append(node('span', 'sc-current', item.playing ? 'En uso' : 'Seleccionada'));
      if (item.recommended) top.append(node('span', 'sc-best', 'Recomendada'));
      if (item.bytes > 0)
        top.append(
          node(
            'span',
            'sc-size',
            item.bytes >= 1e9
              ? (item.bytes / 1e9).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' GB'
              : Math.round(item.bytes / 1e6) + ' MB',
          ),
        );
      card.append(top);
      if (item.bytes > 0)
        card.append(
          node(
            'small',
            'sc-estimate',
            'Consumo estimado al ver todo · ' + (item.bytes / 1e9).toFixed(2) + ' GB',
          ),
        );
      const technical = [
        item.provider,
        item.torbox && 'TorBox',
        item.release,
        item.format,
        item.video,
        item.audio,
      ].filter(Boolean);
      if (technical.length) card.append(node('span', 'sc-tech', technical.join(' · ')));
      const tags = node('span', 'sc-tags');
      for (const label of [
        ...item.languages,
        item.dual && 'Dual',
        item.subtitles && 'Subtítulos integrados',
        item.compatibility,
        item.stable && 'Estable',
        item.fast && 'Inicio rápido',
        item.failed && 'Fallo reciente',
      ].filter(Boolean))
        tags.append(node('span', label === 'Fallo reciente' ? 'sc-failed' : '', label));
      if (tags.children.length) card.append(tags);
      card.onclick = () => {
        if ((item.active && item.playing) || player()?.selectSource?.(item.index)) close(true);
      };
      list.append(card);
    }
    if (focus)
      list.querySelector('[data-source-index="' + focus + '"]')?.focus({ preventScroll: true });
  }
  function update(current, connected, open = false) {
    const snapshot = player()?.sourceCards?.();
    data = snapshot?.provider === current ? snapshot.items : [];
    for (const item of data) {
      item.active = item.index === snapshot.selectedIndex;
      item.playing = connected;
      item.provider = snapshot.name || current;
    }
    files.textContent = 'Fuentes · ' + data.length;
    files.disabled = !data.length;
    if (open) {
      filters.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      sort.value = '';
      list.scrollTop = 0;
    }
    for (const [key, select] of Object.entries(controls)) {
      const old = select.value;
      select.replaceChildren();
      option(select, '', select.getAttribute('aria-label'));
      const values = new Set(
        data
          .flatMap((item) =>
            key === 'language' ? [...item.languages, ...(item.dual ? ['Dual'] : [])] : [item[key]],
          )
          .filter(Boolean),
      );
      for (const value of values) option(select, value, value);
      if (!open && values.has(old)) select.value = old;
      select.disabled = !values.size;
    }
    view(data.length > 0 && (open || showFiles));
    render();
    return data.length;
  }
  return { update, files, providers, panel };
}
