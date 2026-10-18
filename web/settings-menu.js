'use strict';
window.FxSettingsMenu = (() => {
  const el = (id) => document.getElementById(id),
    panel = el('player-settings-panel');
  if (!panel) return { showHub() {}, showPane() {}, refresh() {} };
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
  const downloads = document.createElement('div'),
    aspectChoices = document.createElement('div');
  aspectChoices.setAttribute('role', 'menu');
  aspectChoices.setAttribute('aria-label', 'Relación de aspecto');
  const definitions = [
    {
      id: 'source',
      icon: '⌁',
      title: 'Fuente',
      summary: () => selectedText('control-provider-select'),
      nodes: [providerLabel, sourceLabel, streamInfo],
    },
    {
      id: 'quality',
      icon: '☷',
      title: 'Calidad',
      summary: () =>
        window.FxCast?.isRemote?.() ? 'Automática · TV' : selectedText('quality-select'),
      nodes: [qualityLabel, profileLabel],
    },
    {
      id: 'speed',
      icon: '▷',
      title: 'Velocidad',
      summary: () => selectedText('playback-speed'),
      nodes: [speedLabel],
    },
    {
      id: 'audio',
      icon: '◉',
      title: 'Audio',
      summary: () => selectedText('audio-select'),
      nodes: [audioLabel],
    },
    {
      id: 'subtitles',
      icon: '▤',
      title: 'Subtítulos',
      summary: subtitleSummary,
      nodes: [
        subtitleTools.querySelector('.caption-timing'),
        el('subtitle-active'),
        subtitleLabel,
        el('subtitle-language-filter'),
        subtitleTools.querySelector('.subtitle-unified-search'),
        el('subtitle-advanced'),
        subtitleStatus,
      ],
    },
    {
      id: 'subtitle-style',
      icon: 'Aa',
      title: 'Estilo de subtítulos',
      summary: styleSummary,
      nodes: [appearance],
    },
    {
      id: 'aspect-ratio',
      icon: '▭',
      title: 'Relación de aspecto',
      summary: () => window.FxAspectRatio?.label() || 'Auto (original)',
      nodes: [aspectChoices],
    },
    {
      id: 'download',
      icon: '↓',
      title: 'Descargar',
      summary: () =>
        window.FxDownloads?.choices(window.DirectPlayer?.getDownloadState?.()).length
          ? 'MP4'
          : 'No disponible',
      nodes: [downloads],
    },
  ];
  const hub = document.createElement('div');
  hub.className = 'settings-hub';
  hub.setAttribute('aria-label', 'Categorías de ajustes');
  const panes = new Map(),
    summaryNodes = new Map();
  let activePane = null;
  const qualityChoices = document.createElement('div');
  qualityChoices.className = 'quality-choices';
  qualityChoices.setAttribute('role', 'group');
  qualityChoices.setAttribute('aria-label', 'Calidad del video');
  const qualitySelect = el('quality-select');
  let qualitySignature = '';
  for (const definition of definitions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-category';
    button.dataset.settingsCategory = definition.id;
    button.innerHTML = `<span class="settings-category-icon" aria-hidden="true">${definition.icon}</span><strong>${definition.title}</strong><span class="settings-category-value"></span><span aria-hidden="true">›</span>`;
    button.onclick = () => showPane(definition.id);
    hub.append(button);
    summaryNodes.set(definition.id, button.querySelector('.settings-category-value'));
    const pane = document.createElement('section');
    pane.className = 'settings-pane';
    pane.dataset.settingsPane = definition.id;
    pane.hidden = true;
    const header = document.createElement('div');
    header.className = 'settings-pane-head';
    const back = document.createElement('button');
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
      const hint = document.createElement('p');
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
    const row = document.createElement('label');
    row.className = 'settings-autoplay';
    const title = document.createElement('span');
    title.textContent = 'Siguiente episodio';
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'settings-autoplay-toggle';
    toggle.checked = next.checked;
    toggle.setAttribute('role', 'switch');
    toggle.onchange = () => {
      next.checked = toggle.checked;
      next.dispatchEvent(new Event('change', { bubbles: true }));
    };
    row.append(title, toggle);
    hub.append(row);
    next.addEventListener('change', () => {
      toggle.checked = next.checked;
    });
  }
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
    const value = window.CaptionSettings?.getAppearance?.() || {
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
        const label = document.createElement('label');
        label.className = 'quality-choice';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'player-quality';
        radio.value = option.value;
        radio.disabled = qualitySelect.disabled;
        const text = document.createElement('span');
        text.textContent = option.textContent;
        radio.onchange = () => {
          if (!radio.checked) return;
          qualitySelect.value = radio.value;
          qualitySelect.dispatchEvent(new Event('change', { bubbles: true }));
          refresh();
        };
        label.append(text, radio);
        qualityChoices.append(label);
      }
    }
    for (const radio of qualityChoices.querySelectorAll('input'))
      radio.checked = radio.value === qualitySelect.value;
  }
  function refresh() {
    window.FxAspectRatio?.render(aspectChoices);
    window.FxDownloads?.render(downloads, window.DirectPlayer?.getDownloadState?.());
    refreshQuality();
    for (const definition of definitions) {
      const node = summaryNodes.get(definition.id);
      if (node) node.textContent = definition.summary();
    }
  }
  function showHub() {
    activePane = null;
    for (const pane of panes.values()) pane.hidden = true;
    hub.hidden = false;
    panel.scrollTop = 0;
    refresh();
  }
  function showPane(id) {
    if (!panes.has(id)) return;
    activePane = id;
    hub.hidden = true;
    for (const [name, pane] of panes) pane.hidden = name !== id;
    panel.scrollTop = 0;
    refresh();
    panes.get(id).querySelector('.settings-back')?.focus();
  }
  refresh();
  showHub();
  if (window.MutationObserver)
    new MutationObserver(refresh).observe(qualitySelect, {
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
})();
