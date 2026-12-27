// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { createSourceCards } from './source-cards.js';
import { playerIcon } from './player-icons.js';

/**
 * Crea una instancia aislada de Servers.
 * @param {{controls: any, player: any, sources: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createServers(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id),
    stage = el('player'),
    shell = el('player-shell');
  if (!stage || !shell) return {};
  let active = false,
    connecting = false,
    current = '',
    source = null,
    identity = '',
    detail = '',
    menuOpen = false;
  const states = new Map(),
    root = environment.document.createElement('div');
  root.id = 'server-ui';
  root.hidden = true;
  const trigger = environment.document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'server-toggle';
  trigger.className = 'server-toggle';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'server-popup');
  trigger.setAttribute('aria-expanded', 'false');
  const dot = environment.document.createElement('span');
  dot.className = 'server-dot';
  dot.setAttribute('aria-hidden', 'true');
  const label = environment.document.createElement('span');
  label.className = 'server-toggle-label';
  const icon = environment.document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.className = 'server-trigger-icon';
  icon.innerHTML = playerIcon('chevron');
  const symbol = environment.document.createElement('span');
  symbol.className = 'server-symbol';
  symbol.setAttribute('aria-hidden', 'true');
  symbol.innerHTML = playerIcon('servers');
  trigger.append(symbol, dot, label, icon);
  const card = environment.document.createElement('div');
  card.id = 'server-connection';
  card.className = 'server-connection';
  card.hidden = true;
  const mark = environment.document.createElement('span');
  mark.className = 'server-connection-mark';
  mark.textContent = 'fX';
  mark.setAttribute('aria-hidden', 'true');
  const title = environment.document.createElement('strong'),
    description = environment.document.createElement('p');
  description.setAttribute('role', 'status');
  description.setAttribute('aria-live', 'polite');
  card.append(mark, title, description);
  const popup = environment.document.createElement('div');
  popup.id = 'server-popup';
  popup.hidden = true;
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-labelledby', 'server-popup-title');
  if (popup.showPopover) popup.setAttribute('popover', 'auto');
  const head = environment.document.createElement('div');
  head.className = 'server-popup-head';
  const heading = environment.document.createElement('strong');
  heading.id = 'server-popup-title';
  heading.textContent = 'Elegir fuente';
  const close = environment.document.createElement('button');
  close.type = 'button';
  close.innerHTML = playerIcon('close');
  close.setAttribute('aria-label', 'Cerrar servidores');
  head.append(heading, close);
  const rows = environment.document.createElement('div');
  rows.className = 'server-options';
  const note = environment.document.createElement('p');
  note.className = 'server-popup-note';
  note.textContent = 'Al cambiar de fuente se conserva el minuto actual.';
  // Texto y acción de cada estado; el color sale de data-state en CSS.
  const BADGES = {
    connected: ['En uso', 'Se está reproduciendo desde este servidor'],
    loading: ['Probando…', 'Consultando este servidor'],
    ready: ['Con video', 'Tocá para usar este servidor'],
    failed: ['Sin video · reintentar', 'No entregó video; tocá para reintentar'],
    disabled: ['No disponible', 'El proveedor está deshabilitado'],
    manual: ['Solo manual', 'Tocá para usar este servidor'],
    available: ['Disponible', 'Tocá para usar este servidor'],
    down: ['Con fallas · reintentar', 'FrameXTV reporta fallas. Tocá para probar este título.'],
    unknown: ['Sin comprobar', 'Tocá para usar este servidor'],
  };
  popup.append(head, rows, note);
  const counts = new Map();
  const cards = createSourceCards(environment.document, rows, () => dependencies.player, closeMenu);
  root.append(trigger, card, popup);
  const providerName = (id) =>
    dependencies.sources?.providerName?.(id) ||
    [...el('provider-select').options].find((o) => o.value === id)?.textContent ||
    id ||
    'Automático';
  function attach() {
    root.hidden = !active;
    if (active && !stage.contains(root)) stage.append(root);
    shell.classList.toggle('server-connecting', active && connecting);
  }
  function place() {
    if (!menuOpen) return;
    popup.style.maxHeight = environment.innerHeight - 24 + 'px';
  }
  function closeMenu(restore = false) {
    if (!menuOpen) return;
    menuOpen = false;
    if (popup.hidePopover)
      try {
        popup.hidePopover();
      } catch {
        // El popover puede estar cerrado; ocultar igualmente el contenedor.
      }
    popup.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    dependencies.controls?.current?.show();
    if (restore) trigger.focus();
  }
  async function choose(id) {
    closeMenu();
    try {
      await dependencies.player?.selectProvider?.(id);
    } catch {
      message('No se pudo cambiar el servidor. Reintentá desde Ajustes.', true);
    }
  }
  function renderRows(open = false) {
    const count = cards.update(current, states.get(current) === 'connected', open);
    if (count) counts.set(current, count);
    const focused = environment.document.activeElement?.dataset?.providerId;
    rows.replaceChildren();
    const catalog =
      dependencies.sources?.providerInfo?.() ||
      [...el('provider-select').options]
        .filter((o) => o.value)
        .map((o) => ({ id: o.value, name: o.textContent, status: 'unknown' }));
    const automatic = environment.document.createElement('button');
    automatic.type = 'button';
    automatic.className = 'server-option';
    automatic.textContent = 'Automático · probar alternativas';
    automatic.onclick = () => choose('');
    rows.append(automatic);
    for (const provider of catalog) {
      const state = states.get(provider.id),
        selected = provider.id === current,
        disabled = !['available', 'unknown', 'down'].includes(provider.status);
      const row = environment.document.createElement('button');
      row.type = 'button';
      row.className = 'server-option';
      row.dataset.providerId = provider.id;
      row.disabled = disabled;
      row.setAttribute('aria-pressed', String(selected));
      const name = environment.document.createElement('strong');
      name.textContent = provider.name || providerName(provider.id);
      const avatar = environment.document.createElement('span');
      avatar.className = 'sc-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent =
        { latinobrid: 'LB', aiostreams: 'AI', royal_champion: 'RC' }[provider.id] ||
        name.textContent.slice(0, 2).toUpperCase();
      row.append(avatar, name);
      if (counts.has(provider.id)) {
        const count = environment.document.createElement('small');
        count.textContent =
          counts.get(provider.id) + ' ' + (counts.get(provider.id) === 1 ? 'fuente' : 'fuentes');
        name.append(count);
      }
      const actualQuality =
          selected && source?.quality && !/^(auto|unknown|default)$/i.test(String(source.quality)),
        quality = actualQuality
          ? String(source.quality)
          : /\b4k\b/i.test(provider.tagline || '')
            ? '4K'
            : '';
      if (quality) {
        const badge = environment.document.createElement('span');
        badge.className = 'server-quality';
        badge.textContent = quality;
        badge.title = actualQuality
          ? 'Calidad informada por la fuente'
          : 'Calidad máxima anunciada; depende del título';
        row.append(badge);
      }
      const badgeState = disabled
        ? 'disabled'
        : state || (provider.id === 'bowler' ? 'manual' : provider.status);
      const [badgeText, action] = BADGES[badgeState] || BADGES.unknown;
      const status = environment.document.createElement('span');
      status.className = 'server-option-status';
      status.dataset.state = badgeState;
      status.textContent = badgeText;
      row.dataset.state = badgeState;
      row.title = action;
      row.setAttribute(
        'aria-label',
        (provider.name || providerName(provider.id)) + ': ' + badgeText + '. ' + action,
      );
      row.append(status);
      row.onclick = () => choose(provider.id);
      rows.append(row);
    }
    if (focused && menuOpen)
      rows.querySelector('[data-provider-id="' + focused + '"]')?.focus({ preventScroll: true });
    place();
  }
  function refresh() {
    if (!active) return;
    attach();
    label.textContent = providerName(current);
    trigger.setAttribute('aria-label', `Elegir servidor. Ahora se usa ${label.textContent}.`);
    trigger.dataset.state = connecting ? 'loading' : states.get(current) || 'unknown';
    title.textContent = current
      ? 'Conectando con ' + providerName(current)
      : 'Buscando el mejor servidor';
    if (description.textContent !== detail) description.textContent = detail;
    card.hidden = !connecting;
    if (menuOpen) renderRows();
  }
  function begin(media, episode) {
    const key =
      media.type + ':' + media.id + ':' + (episode?.season || 1) + ':' + (episode?.episode || 1);
    if (key !== identity) {
      counts.clear();
      states.clear();
      identity = key;
    }
    active = true;
    connecting = true;
    current = el('provider-select').value || '';
    source = null;
    detail = 'Buscando una fuente de video…';
    refresh();
  }
  function providerState(id, state, count) {
    if (Number.isInteger(count)) counts.set(id, count);
    else if (state === 'loading' || state === 'failed') counts.delete(id);
    if (!active) return;
    // Una consulta cancelada porque ganó otro proveedor vuelve a su estado de catálogo.
    if (state === 'idle') states.delete(id);
    else states.set(id, state);
    // Con consultas en paralelo, el servidor en uso lo fija mount(), no la última consulta.
    if (state === 'loading') {
      connecting = true;
      source = null;
    }
    refresh();
  }
  function mount(id, next) {
    if (!active) return;
    current = id || current;
    source = next;
    connecting = true;
    states.set(current, 'loading');
    refresh();
  }
  function connected(id, next) {
    if (!active) return;
    const changed = connecting || states.get(id || current) !== 'connected';
    current = id || current;
    source = next || source;
    connecting = false;
    states.set(current, 'connected');
    if (changed) refresh();
    else attach();
  }
  function message(text, error = false) {
    if (!active) return;
    detail = text;
    if (error || /^Video listo|^Reproduciendo|^Terminaste/.test(text)) connecting = false;
    refresh();
  }
  function clear() {
    closeMenu();
    active = false;
    connecting = false;
    attach();
  }
  function openMenu() {
    if (!active) return;
    menuOpen = true;
    renderRows(true);
    popup.hidden = false;
    if (popup.showPopover) popup.showPopover();
    trigger.setAttribute('aria-expanded', 'true');
    dependencies.controls?.current?.show();
    place();
    (cards.panel.hidden ? rows.querySelector('button:not(:disabled)') : cards.files)?.focus();
  }
  trigger.onclick = () => (menuOpen ? closeMenu() : openMenu());
  close.onclick = () => closeMenu(true);
  popup.addEventListener('toggle', (event) => {
    if (event.newState === 'closed' && menuOpen && !popup.matches(':popover-open')) {
      menuOpen = false;
      popup.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    }
  });
  environment.document.addEventListener('pointerdown', (event) => {
    if (menuOpen && !popup.contains(event.target) && !trigger.contains(event.target)) closeMenu();
  });
  environment.document.addEventListener('focusin', (event) => {
    if (menuOpen && !popup.contains(event.target) && !trigger.contains(event.target)) closeMenu();
  });
  environment.document.addEventListener(
    'keydown',
    (event) => {
      if (
        (menuOpen && ['Escape', 'BrowserBack', 'GoBack'].includes(event.key)) ||
        (menuOpen && [4, 166, 461, 10009].includes(event.keyCode))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeMenu(true);
      } else if (event.target === trigger && event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopImmediatePropagation();
        openMenu();
      }
    },
    true,
  );
  popup.addEventListener('keydown', (event) => {
    if (
      event.target.tagName === 'SELECT' ||
      !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
    )
      return;
    const buttons = [
        ...popup.querySelectorAll('button:not(:disabled),select:not(:disabled)'),
      ].filter((n) => !n.closest('[hidden]')),
      index = buttons.indexOf(environment.document.activeElement),
      next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : Math.max(
                0,
                Math.min(buttons.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
              );
    event.preventDefault();
    buttons[next]?.focus();
  });
  environment.window.addEventListener('frangaflix:player-sources', () => {
    if (menuOpen) renderRows();
  });
  environment.window.addEventListener('resize', place);
  environment.window.addEventListener('scroll', place, true);
  return { begin, providerState, mount, connected, message, clear, refresh, closeMenu };
}
