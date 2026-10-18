'use strict';
window.FxTV = (() => {
  const storageKey = 'frangaflix-tv-mode',
    selector = 'button,a[href],input,select,textarea,summary,[tabindex]';
  const detected =
    /SmartTV|Smart-TV|Android[ /_-]?TV|GoogleTV|Tizen|Web0S|webOS|NetCast|HbbTV|Viera|BRAVIA|AFT\w*|MiBOX|Mi Box|MiTV|SHIELD|Nexus Player|Chromecast|ADT-\d/i.test(
      navigator.userAgent || '',
    );
  let preference = 'auto';
  try {
    const saved = localStorage.getItem(storageKey);
    if (['on', 'off'].includes(saved)) preference = saved;
  } catch {
    // Usar el modo automático si no se puede leer la preferencia local.
  }
  let enabled = false,
    scheduled = false;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'tv-mode-toggle';
  (
    document.getElementById('account-dialog') ||
    document.querySelector('footer') ||
    document.body
  ).append(button);
  function visible(node) {
    if (
      !node?.isConnected ||
      node.disabled ||
      node.tabIndex < 0 ||
      node.closest('[hidden],[inert],[aria-hidden="true"]')
    )
      return false;
    const style = getComputedStyle(node);
    return (
      style.display !== 'none' && style.visibility !== 'hidden' && node.getClientRects().length > 0
    );
  }
  function scope() {
    const dialogs = [...document.querySelectorAll('dialog[open]')].filter((d) => d.id !== 'detail');
    if (dialogs.length) return dialogs[dialogs.length - 1];
    const servers = document.getElementById('server-popup');
    if (servers && !servers.hidden) return servers;
    const panel = document.getElementById('player-settings-panel');
    if (panel && !panel.hidden && panel.getClientRects().length) return panel;
    const next = document.getElementById('next-episode-prompt');
    if (next && !next.hidden) return next;
    return document.fullscreenElement || document;
  }
  function candidates(root = scope()) {
    return [...root.querySelectorAll(selector)].filter(visible);
  }
  function focus(node) {
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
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
      active = document.activeElement;
    if (visible(active) && (root === document || root.contains(active))) return;
    const preferred =
      root === document
        ? document.body.classList.contains('route-watch')
          ? document.querySelector('.fx-main-play')
          : document.body.classList.contains('route-detail')
            ? document.getElementById('play')
            : document.querySelector('header nav button.active')
        : null;
    focus(visible(preferred) ? preferred : candidates(root)[0]);
  }
  function schedule() {
    if (enabled && !scheduled) {
      scheduled = true;
      requestAnimationFrame(repair);
    }
  }
  function back() {
    const modal = [...document.querySelectorAll('dialog[open]')]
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
    const panel = document.getElementById('player-settings-panel');
    if (panel && !panel.hidden) {
      const pane = [...panel.querySelectorAll('.settings-pane')].find((p) => !p.hidden);
      const close =
        pane?.querySelector('.settings-back') || document.getElementById('player-panel-close');
      close?.click();
      schedule();
      return true;
    }
    const next = document.getElementById('next-episode-prompt');
    if (next && !next.hidden) {
      document.getElementById('next-episode-cancel')?.click();
      schedule();
      return true;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return true;
    }
    const active = document.activeElement;
    if (active?.matches('input,textarea,select')) {
      active.blur();
      schedule();
      return true;
    }
    if (
      document.body.classList.contains('route-watch') &&
      typeof selected !== 'undefined' &&
      selected &&
      typeof setRoute === 'function'
    ) {
      setRoute(detailURL(selected));
      applyRoute();
      schedule();
      return true;
    }
    if (document.body.classList.contains('route-detail')) {
      document.getElementById('close')?.click();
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
    const control = window.FxControls?.current,
      video = control ? window.FxCast?.target?.(control.video) || control.video : null;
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
    const active = document.activeElement;
    if (/^Arrow(Left|Right|Up|Down)$/.test(key)) {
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
    const header = document.querySelector('header');
    if (header)
      document.documentElement.style.setProperty(
        '--tv-header-height',
        Math.ceil(header.getBoundingClientRect().height) + 'px',
      );
  }
  function apply(value, persist = true) {
    preference = ['on', 'off'].includes(value) ? value : 'auto';
    enabled = preference === 'auto' ? detected : preference === 'on';
    if (persist)
      try {
        if (preference === 'auto') localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, preference);
      } catch {
        // Aplicar el modo elegido aunque no se pueda guardar para otra sesión.
      }
    document.body.classList.toggle('tv-mode', enabled);
    button.textContent = 'Modo TV: ' + (enabled ? 'activado' : 'desactivado');
    button.setAttribute('aria-pressed', String(enabled));
    headerSize();
    schedule();
  }
  button.onclick = () => apply(enabled ? 'off' : 'on');
  document.addEventListener('keydown', handle, true);
  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden', 'open', 'class', 'disabled'],
  });
  window.addEventListener('resize', () => {
    headerSize();
    schedule();
  });
  window.addEventListener('popstate', schedule);
  apply(preference, false);
  return {
    get enabled() {
      return enabled;
    },
    detected,
    setMode: apply,
    nearest,
  };
})();
