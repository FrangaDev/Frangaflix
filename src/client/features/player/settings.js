// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { playerIcon } from './player-icons.js';

/**
 * Crea una instancia aislada de Settings.
 * @param {{aspectRatio: any, captions: any, cast: any, downloads: any, player: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSettings(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id),
    panel = el('player-settings-panel');
  if (!panel) return { showHub() {}, showPane() {}, refresh() {} };
  el('player-panel-close').innerHTML = playerIcon('close');
  const extras = panel.querySelector('.playback-extras'),
    direct = el('direct-controls'),
    subtitleTools = el('subtitle-tools');
  const extraLabels = [...extras.children].filter((node) => node.tagName === 'LABEL');
  const directLabels = [...direct.children].filter((node) => node.tagName === 'LABEL');
  const [providerLabel, speedLabel] = extraLabels,
    [sourceLabel, profileLabel, qualityLabel, audioLabel, subtitleLabel] = directLabels;
  const appearance = subtitleTools.querySelector('.caption-settings'),
    fileButton = subtitleTools.querySelector('.file-button'),
    subtitleStatus = el('subtitle-status'),
    streamInfo = el('stream-info');
  if (fileButton) el('subtitle-advanced')?.append(fileButton);
  if (appearance) appearance.open = true;
  const downloads = environment.document.createElement('div'),
    aspectChoices = environment.document.createElement('div');
  aspectChoices.setAttribute('role', 'menu');
  aspectChoices.setAttribute('aria-label', 'Relación de aspecto');
  const definitions = [
    {
      id: 'source',
      icon: 'servers',
      title: 'Fuente',
      summary: () => selectedText('control-provider-select'),
      nodes: [providerLabel, sourceLabel, streamInfo],
    },
    {
      id: 'quality',
      icon: 'quality',
      title: 'Calidad',
      summary: () =>
        dependencies.cast?.isRemote?.() ? 'Automática · TV' : selectedText('quality-select'),
      nodes: [qualityLabel, profileLabel],
    },
    {
      id: 'speed',
      icon: 'play',
      title: 'Velocidad',
      summary: () => selectedText('playback-speed'),
      nodes: [speedLabel],
    },
    {
      id: 'audio',
      icon: 'volume',
      title: 'Audio',
      summary: () => selectedText('audio-select'),
      nodes: [audioLabel],
    },
    {
      id: 'subtitles',
      icon: 'subtitles',
      title: 'Subtítulos',
      summary: subtitleSummary,
      nodes: [
        subtitleTools.querySelector('.caption-timing'),
        el('subtitle-active'),
        subtitleLabel,
        el('sync-warning'),
        el('sync-mark'),
        el('sync-result'),
        el('sync-apply'),
        el('subtitle-language-filter'),
        subtitleTools.querySelector('.subtitle-unified-search'),
        el('subtitle-advanced'),
        subtitleStatus,
      ],
    },
    {
      id: 'subtitle-style',
      icon: 'type',
      title: 'Estilo de subtítulos',
      summary: styleSummary,
      nodes: [appearance],
    },
    {
      id: 'aspect-ratio',
      icon: 'aspect',
      title: 'Relación de aspecto',
      summary: () => dependencies.aspectRatio?.label() || 'Auto (original)',
      nodes: [aspectChoices],
    },
    {
      id: 'download',
      icon: 'download',
      title: 'Descargar',
      summary: () => {
        const count =
          dependencies.downloads?.choices(dependencies.player?.getDownloadState?.()).length || 0;
        return count ? count + (count === 1 ? ' opción' : ' opciones') : 'No disponible';
      },
      nodes: [downloads],
    },
  ];
  const hub = environment.document.createElement('div');
  hub.className = 'settings-hub';
  hub.setAttribute('aria-label', 'Categorías de ajustes');
  const panes = new Map(),
    summaryNodes = new Map();
  let activePane = null;
  const qualityChoices = environment.document.createElement('div');
  qualityChoices.className = 'quality-choices';
  qualityChoices.setAttribute('role', 'group');
  qualityChoices.setAttribute('aria-label', 'Calidad del video');
  const qualitySelect = el('quality-select');
  let qualitySignature = '';
  for (const definition of definitions) {
    const button = environment.document.createElement('button');
    button.type = 'button';
    button.className = 'settings-category';
    button.dataset.settingsCategory = definition.id;
    button.innerHTML = `<span class="settings-category-icon" aria-hidden="true">${playerIcon(definition.icon)}</span><strong>${definition.title}</strong><span class="settings-category-value"></span><span class="settings-category-arrow">${playerIcon('chevron')}</span>`;
    button.onclick = () => showPane(definition.id);
    hub.append(button);
    summaryNodes.set(definition.id, button.querySelector('.settings-category-value'));
    const pane = environment.document.createElement('section');
    pane.className = 'settings-pane';
    pane.dataset.settingsPane = definition.id;
    pane.hidden = true;
    const header = environment.document.createElement('div');
    header.className = 'settings-pane-head';
    const back = environment.document.createElement('button');
    back.type = 'button';
    back.className = 'settings-back';
    back.textContent = '← ' + definition.title;
    back.onclick = showHub;
    header.append(back);
    pane.append(header);
    for (const node of definition.nodes) if (node) pane.append(node);
    if (definition.id === 'quality') {
      qualityLabel.hidden = true;
      header.after(qualityChoices);
      const hint = environment.document.createElement('p');
      hint.className = 'quality-hint';
      hint.textContent = 'Automática se adapta a tu conexión.';
      qualityChoices.after(hint);
    }
    if (definition.id === 'subtitles' && subtitleLabel)
      subtitleLabel.classList.add('settings-primary-control');
    panel.append(pane);
    panes.set(definition.id, pane);
  }
  extras.hidden = true;
  direct.hidden = true;
  panel.querySelector('.player-panel-head')?.after(hub);
  const next = el('auto-next');
  if (next) {
    const row = environment.document.createElement('label');
    row.className = 'settings-autoplay';
    const title = environment.document.createElement('span');
    title.textContent = 'Siguiente episodio';
    const toggle = environment.document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'settings-autoplay-toggle';
    toggle.checked = next.checked;
    toggle.setAttribute('role', 'switch');
    toggle.onchange = () => {
      next.checked = toggle.checked;
      next.dispatchEvent(new environment.Event('change', { bubbles: true }));
    };
    row.append(title, toggle);
    hub.append(row);
    next.addEventListener('change', () => {
      toggle.checked = next.checked;
    });
  }
  const sleep = environment.document.createElement('label');
  sleep.className = 'settings-autoplay';
  sleep.innerHTML =
    'Temporizador de pausa <select id="fx-sleep"><option value="0">Desactivado</option><option value="end">Al finalizar este video</option><option value="episodes2">Tras 2 episodios</option><option value="episodes3">Tras 3 episodios</option><option value="5">5 min</option><option value="10">10 min</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="90">90 min</option><option value="120">120 min</option></select>';
  const marathon = environment.document.createElement('label');
  marathon.className = 'settings-autoplay';
  marathon.innerHTML =
    'Modo maratón · siguiente en 3 s <input id="fx-marathon" class="settings-autoplay-toggle" type="checkbox" role="switch">';
  const marks = environment.document.createElement('details');
  marks.id = 'episode-marks';
  marks.hidden = true;
  marks.innerHTML =
    '<summary>Saltos del episodio</summary><p></p><a href="/chapters/README.txt" target="_blank" rel="noopener">Datos de IntroDB · ODbL</a>';
  hub.append(marathon, sleep, marks);
  panel.addEventListener('change', refresh);
  panel.addEventListener('input', (event) => {
    if (event.target.name !== 'player-quality') refresh();
  });
  function selectedText(id) {
    const select = el(id),
      option = select?.selectedOptions?.[0] || select?.options?.[select.selectedIndex];
    return option?.textContent?.trim() || 'Automático';
  }
  function subtitleSummary() {
    if (el('subtitle-select')?.value !== '') return selectedText('subtitle-select');
    return 'Desactivados';
  }
  function styleSummary() {
    const value = dependencies.captions?.getAppearance?.() || {
      position: 'bottom',
      vertical: 84,
      size: 26,
    };
    const label =
      { bottom: 'Abajo', middle: 'Intermedia', top: 'Arriba' }[value.position] ||
      value.vertical + '%';
    return label + ' · ' + value.size + ' px';
  }
  function refreshQuality() {
    const signature =
      JSON.stringify(
        [...qualitySelect.options].map((option) => [option.value, option.textContent]),
      ) + qualitySelect.disabled;
    if (signature !== qualitySignature) {
      qualitySignature = signature;
      qualityChoices.replaceChildren();
      for (const option of qualitySelect.options) {
        const label = environment.document.createElement('label');
        label.className = 'quality-choice';
        const radio = environment.document.createElement('input');
        radio.type = 'radio';
        radio.name = 'player-quality';
        radio.value = option.value;
        radio.disabled = qualitySelect.disabled;
        const text = environment.document.createElement('span');
        text.textContent = option.textContent;
        radio.onchange = () => {
          if (!radio.checked) return;
          qualitySelect.value = radio.value;
          qualitySelect.dispatchEvent(new environment.Event('change', { bubbles: true }));
          refresh();
        };
        label.append(text, radio);
        qualityChoices.append(label);
      }
    }
    for (const radio of qualityChoices.querySelectorAll('input'))
      radio.checked = radio.value === qualitySelect.value;
  }
  for (const id of ['audio-select', 'subtitle-select']) {
    const select = el(id);
    const tracks = environment.document.createElement('div');
    tracks.className = 'track-choices';
    tracks.setAttribute('role', 'group');
    tracks.setAttribute('aria-label', id === 'audio-select' ? 'Audio' : 'Subtítulos');
    select.parentElement.after(tracks);
    function renderTracks() {
      const options = [...select.options].filter(
        (o) => !o.hidden && !o.disabled && !o.closest('optgroup[disabled]'),
      );
      const visible = !select.disabled && options.length > 1 && options.length <= 8;
      tracks.hidden = !visible;
      select.classList.toggle('track-replaced', visible);
      const restore = tracks.contains(environment.document.activeElement);
      tracks.replaceChildren();
      if (!visible) return;
      for (const option of options) {
        const button = environment.document.createElement('button');
        button.type = 'button';
        button.textContent = option.label || option.textContent;
        button.setAttribute('aria-pressed', String(option.selected));
        button.onclick = () => {
          if (option.selected) return;
          select.selectedIndex = option.index;
          select.dispatchEvent(
            new environment.document.defaultView.Event('change', { bubbles: true }),
          );
        };
        tracks.append(button);
        if (restore && option.selected) button.focus({ preventScroll: true });
      }
    }
    select.addEventListener('change', renderTracks);
    if (environment.window.MutationObserver)
      new environment.window.MutationObserver(renderTracks).observe(select, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['disabled', 'hidden', 'selected', 'label'],
      });
    renderTracks();
    panes.get(id === 'audio-select' ? 'audio' : 'subtitles').refreshTracks = renderTracks;
  }
  function refresh() {
    dependencies.aspectRatio?.render(aspectChoices);
    dependencies.downloads?.render(downloads, dependencies.player?.getDownloadState?.());
    refreshQuality();
    for (const definition of definitions) {
      const node = summaryNodes.get(definition.id);
      if (node) node.textContent = definition.summary();
    }
  }
  function showHub() {
    hub.dispatchEvent(new environment.Event('watch-tools-open'));
    activePane = null;
    for (const pane of panes.values()) pane.hidden = true;
    hub.hidden = false;
    panel.scrollTop = 0;
    refresh();
  }
  function showPane(id) {
    if (!panes.has(id)) return;
    activePane = id;
    panes.get(id).refreshTracks?.();
    hub.hidden = true;
    for (const [name, pane] of panes) pane.hidden = name !== id;
    panel.scrollTop = 0;
    refresh();
    panes.get(id).querySelector('.settings-back')?.focus();
  }
  refresh();
  showHub();
  if (environment.window.MutationObserver)
    new environment.MutationObserver(refresh).observe(qualitySelect, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled'],
    });
  function reopen() {
    if (activePane) showPane(activePane);
    else showHub();
  }
  return { showHub, showPane, refresh, reopen };
}
