// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de TVMode.
 * @param {{cast: any, catalog: any, controls: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createTVMode(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const storageKey = 'frangaflix-tv-mode',
    selector = 'button,a[href],input,select,textarea,summary,[tabindex]';
  const detected =
    /SmartTV|Smart-TV|Android[ /_-]?TV|GoogleTV|Tizen|Web0S|webOS|NetCast|HbbTV|Viera|BRAVIA|AFT\w*|MiBOX|Mi Box|MiTV|SHIELD|Nexus Player|Chromecast|ADT-\d/i.test(
      environment.navigator.userAgent || '',
    );
  let preference = 'auto';
  try {
    const saved = environment.localStorage.getItem(storageKey);
    if (['on', 'off'].includes(saved)) preference = saved;
  } catch {
    // Usar el modo automático si no se puede leer la preferencia local.
  }
  // El enlace TV permite entrar desde cualquier navegador, sin depender de su user-agent.
  const requested = new environment.URLSearchParams(environment.location.search).get('tv') === '1';
  if (requested) preference = 'on';
  let enabled = false,
    scheduled = false,
    previousScope = null;
  const rememberedFocus = new WeakMap();
  const button = environment.document.createElement('button');
  button.type = 'button';
  button.id = 'tv-mode-toggle';
  (
    environment.document.getElementById('account-dialog') ||
    environment.document.querySelector('footer') ||
    environment.document.body
  ).append(button);
  const launcher = environment.document.createElement('button');
  launcher.id = 'tv-mode-launcher';
  launcher.type = 'button';
  launcher.textContent = 'TV';
  launcher.setAttribute('aria-label', 'Activar modo TV');
  environment.document.querySelector('.header-controls')?.append(launcher);
  const guide = environment.document.createElement('div');
  guide.id = 'tv-remote-guide';
  guide.setAttribute('aria-label', 'Cómo usar el control remoto');
  guide.innerHTML =
    '<span><kbd>↑ ↓ ← →</kbd> Moverte</span><span><kbd>OK</kbd> Elegir</span><span><kbd>Atrás</kbd> Volver</span>';
  environment.document.body.append(guide);
  function visible(node) {
    if (
      !node?.isConnected ||
      node.disabled ||
      node.tabIndex < 0 ||
      node.closest('[hidden],[inert],[aria-hidden="true"],.header-controls.search-open nav')
    )
      return false;
    const style = environment.getComputedStyle(node);
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0' &&
      node.getClientRects().length > 0
    );
  }
  function scope() {
    const dialogs = [...environment.document.querySelectorAll('dialog[open]')].filter(
      (d) => d.id !== 'detail',
    );
    if (dialogs.length) return dialogs[dialogs.length - 1];
    const servers = environment.document.getElementById('server-popup');
    if (servers && !servers.hidden) return servers;
    const panel = environment.document.getElementById('player-settings-panel');
    if (panel && !panel.hidden && panel.getClientRects().length) return panel;
    const next = environment.document.getElementById('next-episode-prompt');
    if (next && !next.hidden) return next;
    if (environment.document.fullscreenElement) return environment.document.fullscreenElement;
    const detail = environment.document.getElementById('detail');
    return detail?.open ? detail : environment.document;
  }
  function candidates(root = scope()) {
    return [...root.querySelectorAll(selector)].filter(visible);
  }
  function focus(node) {
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    rememberedFocus.set(scope(), node);
  }
  // Prefer controls in the same row/column before considering a diagonal target.
  function nearest(rect, items, direction) {
    const horizontal = direction === 'ArrowLeft' || direction === 'ArrowRight',
      positive = direction === 'ArrowRight' || direction === 'ArrowDown';
    const primary = horizontal ? 'x' : 'y',
      cross = horizontal ? 'y' : 'x',
      size = horizontal ? 'width' : 'height',
      crossSize = horizontal ? 'height' : 'width';
    const center = rect[primary] + rect[size] / 2,
      crossCenter = rect[cross] + rect[crossSize] / 2;
    let best = null,
      score = Infinity;
    for (const item of items) {
      const r = item.rect,
        delta = (r[primary] + r[size] / 2 - center) * (positive ? 1 : -1);
      if (delta <= 1) continue;
      const distance = Math.abs(r[cross] + r[crossSize] / 2 - crossCenter),
        gap = Math.max(0, distance - (r[crossSize] + rect[crossSize]) / 2);
      const rank = delta + gap * 5 + distance * 0.25;
      if (rank < score) {
        score = rank;
        best = item.node;
      }
    }
    return best;
  }
  function repair() {
    scheduled = false;
    if (!enabled) return;
    const root = scope(),
      active = environment.document.activeElement;
    const changed = root !== previousScope;
    previousScope = root;
    if (changed && visible(rememberedFocus.get(root)) && root.contains(rememberedFocus.get(root))) {
      focus(rememberedFocus.get(root));
      return;
    }
    if (visible(active) && (root === environment.document || root.contains(active))) return;
    const preferred =
      root === environment.document
        ? environment.document.body.classList.contains('route-watch')
          ? environment.document.querySelector('.fx-main-play')
          : environment.document.body.classList.contains('route-detail')
            ? environment.document.getElementById('play')
            : environment.document.querySelector('header nav button.active')
        : root.id === 'detail'
          ? environment.document.body.classList.contains('route-watch')
            ? environment.document.querySelector('.fx-main-play')
            : environment.document.getElementById('play')
          : null;
    focus(visible(preferred) ? preferred : candidates(root)[0]);
  }
  function schedule() {
    if (enabled && !scheduled) {
      scheduled = true;
      environment.requestAnimationFrame(repair);
    }
  }
  function back() {
    const modal = [...environment.document.querySelectorAll('dialog[open]')]
      .filter((d) => d.id !== 'detail')
      .pop();
    if (modal) {
      const close = modal.querySelector(
        '[data-account-close],[data-admin-close],#data-close,#help-close',
      );
      if (close) close.click();
      else modal.close();
      schedule();
      return true;
    }
    const servers = environment.document.getElementById('server-popup');
    if (servers && !servers.hidden) {
      servers.querySelector('button[aria-label="Cerrar servidores"]')?.click();
      schedule();
      return true;
    }
    const panel = environment.document.getElementById('player-settings-panel');
    if (panel && !panel.hidden) {
      const pane = [...panel.querySelectorAll('.settings-pane')].find((p) => !p.hidden);
      const close =
        pane?.querySelector('.settings-back') ||
        environment.document.getElementById('player-panel-close');
      close?.click();
      schedule();
      return true;
    }
    const next = environment.document.getElementById('next-episode-prompt');
    if (next && !next.hidden) {
      environment.document.getElementById('next-episode-cancel')?.click();
      schedule();
      return true;
    }
    if (environment.document.fullscreenElement) {
      environment.document.exitFullscreen?.().catch(() => {});
      return true;
    }
    const search = environment.document.getElementById('search-form');
    if (search && !search.hidden) {
      environment.document.getElementById('search-close')?.click();
      schedule();
      return true;
    }
    const active = environment.document.activeElement;
    if (active?.matches('input,textarea,select')) {
      active.blur();
      schedule();
      return true;
    }
    if (
      environment.document.body.classList.contains('route-watch') &&
      typeof dependencies.catalog.selected !== 'undefined' &&
      dependencies.catalog.selected &&
      typeof dependencies.catalog.setRoute === 'function'
    ) {
      dependencies.catalog.setRoute(dependencies.catalog.detailURL(dependencies.catalog.selected));
      dependencies.catalog.applyRoute();
      schedule();
      return true;
    }
    if (environment.document.body.classList.contains('route-detail')) {
      environment.document.getElementById('close')?.click();
      schedule();
      return true;
    }
    return false;
  }
  function handle(event) {
    if (
      !enabled ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing
    )
      return;
    const key =
      {
        13: 'Enter',
        37: 'ArrowLeft',
        38: 'ArrowUp',
        39: 'ArrowRight',
        40: 'ArrowDown',
        19: 'ArrowUp',
        20: 'ArrowDown',
        21: 'ArrowLeft',
        22: 'ArrowRight',
        23: 'Enter',
        4: 'BrowserBack',
        166: 'BrowserBack',
        461: 'BrowserBack',
        10009: 'BrowserBack',
        179: 'MediaPlayPause',
        10252: 'MediaPlayPause',
        227: 'MediaRewind',
        228: 'MediaFastForward',
      }[event.keyCode] ||
      { Return: 'Enter', OK: 'Enter', Back: 'BrowserBack' }[event.key] ||
      event.key;
    if (
      event.target?.id === 'query' &&
      event.target.getAttribute('aria-expanded') === 'true' &&
      ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(key)
    )
      return;
    const control = dependencies.controls?.current,
      video = control ? dependencies.cast?.target?.(control.video) || control.video : null;
    if (['BrowserBack', 'GoBack', 'Escape'].includes(key)) {
      if (back()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    if (
      ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaRewind', 'MediaFastForward'].includes(
        key,
      ) &&
      control
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        if (key === 'MediaRewind') control.seek(-10);
        else if (key === 'MediaFastForward') control.seek(10);
        else if (
          key === 'MediaPlayPause' ||
          (key === 'MediaPlay' && video.paused) ||
          (key === 'MediaPause' && !video.paused)
        )
          control.toggle();
      }
      control.show();
      return;
    }
    const active = environment.document.activeElement;
    if (/^Arrow(Left|Right|Up|Down)$/.test(key)) {
      // Un rango nativo retiene el foco al subir: permitir salir con arriba/abajo.
      if (active?.matches('input[type="range"]') && ['ArrowLeft', 'ArrowRight'].includes(key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const step = Number(active.step) || 1;
        const minimum = active.min === '' ? 0 : Number(active.min);
        const maximum = active.max === '' ? 100 : Number(active.max);
        active.value = String(
          Math.max(
            minimum,
            Math.min(maximum, Number(active.value) + (key === 'ArrowRight' ? step : -step)),
          ),
        );
        active.dispatchEvent(new environment.Event('input', { bubbles: true }));
        active.dispatchEvent(new environment.Event('change', { bubbles: true }));
        control?.show();
        return;
      }
      // Preserve native text editing, selection lists and range sliders.
      if (
        active?.isContentEditable ||
        (active?.matches('textarea,input:not([type="checkbox"]):not([type="radio"])') &&
          ['ArrowLeft', 'ArrowRight'].includes(key)) ||
        (active?.matches('select') && ['ArrowUp', 'ArrowDown'].includes(key))
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      control?.focusRemote?.();
      control?.show();
      const items = candidates(),
        start = items.includes(active) ? active : null;
      if (!start) {
        repair();
        return;
      }
      const next = nearest(
        start.getBoundingClientRect(),
        items
          .filter((n) => n !== start)
          .map((node) => ({ node, rect: node.getBoundingClientRect() })),
        key,
      );
      focus(next);
      return;
    }
    if (
      key === 'Enter' &&
      active?.matches('button,a[href],summary,input[type="checkbox"],input[type="radio"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) active.click();
      schedule();
    }
  }
  function headerSize() {
    const header = environment.document.querySelector('header');
    if (header)
      environment.document.documentElement.style.setProperty(
        '--tv-header-height',
        Math.ceil(header.getBoundingClientRect().height) + 'px',
      );
  }
  function apply(value, persist = true) {
    preference = ['on', 'off'].includes(value) ? value : 'auto';
    enabled = preference === 'auto' ? detected : preference === 'on';
    if (persist)
      try {
        if (preference === 'auto') environment.localStorage.removeItem(storageKey);
        else environment.localStorage.setItem(storageKey, preference);
      } catch {
        // Aplicar el modo elegido aunque no se pueda guardar para otra sesión.
      }
    environment.document.body.classList.toggle('tv-mode', enabled);
    launcher.hidden = enabled;
    guide.hidden = !enabled;
    button.textContent = 'Modo TV: ' + (enabled ? 'activado' : 'desactivado');
    button.setAttribute('aria-pressed', String(enabled));
    headerSize();
    schedule();
  }
  button.onclick = () => apply(enabled ? 'off' : 'on');
  launcher.onclick = () => apply('on');
  environment.document.addEventListener('focusin', (event) => {
    if (enabled && visible(event.target)) rememberedFocus.set(scope(), event.target);
  });
  environment.document.addEventListener('keydown', handle, true);
  new environment.MutationObserver(schedule).observe(environment.document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden', 'open', 'class', 'disabled'],
  });
  environment.window.addEventListener('resize', () => {
    headerSize();
    schedule();
  });
  environment.window.addEventListener('popstate', schedule);
  apply(preference, requested);
  return {
    get enabled() {
      return enabled;
    },
    detected,
    setMode: apply,
    nearest,
  };
}
