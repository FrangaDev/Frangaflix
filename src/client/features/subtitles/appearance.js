// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Captions.
 * @param {{controls: any, settings: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createCaptions(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id),
    STYLE_KEY = 'fran-cinema-caption-style',
    OFFSET_KEY = 'fran-cinema-caption-offsets';
  const positions = { bottom: 84, middle: 66, top: 16 },
    defaults = {
      size: 26,
      position: 'bottom',
      vertical: positions.bottom,
      color: '#ffffff',
      background: true,
      opacity: 65,
      shadow: true,
    };
  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  function sanitize(data = {}) {
    const position = ['bottom', 'middle', 'top', 'custom'].includes(data.position)
        ? data.position
        : defaults.position,
      vertical = clamp(data.vertical, 8, 88, positions[position] ?? defaults.vertical);
    return {
      size: Math.round(clamp(data.size, 14, 64, defaults.size)),
      position,
      vertical,
      color: /^#[0-9a-f]{6}$/i.test(data.color || '') ? data.color : defaults.color,
      background: typeof data.background === 'boolean' ? data.background : defaults.background,
      opacity: clamp(data.opacity, 0, 100, defaults.opacity),
      shadow: typeof data.shadow === 'boolean' ? data.shadow : defaults.shadow,
    };
  }
  function read(key) {
    try {
      return JSON.parse(environment.localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  }
  function save(key, value) {
    try {
      environment.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Mantener la apariencia en memoria si el almacenamiento está bloqueado.
    }
  }
  let appearance = sanitize(read(STYLE_KEY));
  const style = environment.document.createElement('style');
  style.id = 'native-caption-appearance';
  environment.document.head.append(style);
  const placement = environment.document.createElement('div');
  placement.className = 'caption-placement';
  placement.innerHTML =
    '<span>Ubicación</span><div role="group" aria-label="Ubicación de los subtítulos"><button type="button" data-caption-position="bottom">Abajo</button><button type="button" data-caption-position="middle">Centro</button><button type="button" data-caption-position="top">Arriba</button></div><label class="caption-vertical-label">Posición vertical personalizada <input id="caption-vertical" type="range" min="8" max="88" step="1"><output id="caption-vertical-value" for="caption-vertical"></output></label>';
  environment.document.querySelector('.caption-settings-grid')?.before(placement);
  function controls() {
    el('caption-size').value = appearance.size;
    el('caption-color').value = appearance.color;
    el('caption-background').checked = appearance.background;
    el('caption-opacity').value = appearance.opacity;
    el('caption-shadow').checked = appearance.shadow;
    el('caption-vertical').value = appearance.vertical;
    el('caption-vertical-value').textContent = appearance.vertical + '%';
    for (const button of placement.querySelectorAll('button')) {
      const active = button.dataset.captionPosition === appearance.position;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }
  function apply() {
    const background = appearance.background
        ? 'rgba(0,0,0,' + appearance.opacity / 100 + ')'
        : 'transparent',
      shadow = appearance.shadow
        ? '0 1px 2px #000, 1px 0 2px #000, -1px 0 2px #000, 0 -1px 2px #000'
        : 'none';
    style.textContent =
      '#player video::cue { font-size: ' +
      appearance.size +
      'px; font-size: clamp(14px, ' +
      (appearance.size / 9.6).toFixed(4) +
      'cqw, ' +
      Math.round(appearance.size * 1.5) +
      'px); color: ' +
      appearance.color +
      '; background-color: ' +
      background +
      '; text-shadow: ' +
      shadow +
      '; }';
    Object.assign(el('caption-preview-text').style, {
      fontSize: appearance.size + 'px',
      color: appearance.color,
      backgroundColor: background,
      textShadow: shadow,
      position: 'absolute',
      top: appearance.vertical + '%',
      transform: 'translateY(-50%)',
    });
    el('caption-size-value').textContent = appearance.size + ' px';
    el('caption-opacity-value').textContent = appearance.background
      ? appearance.opacity + '%'
      : 'Sin fondo';
    el('caption-opacity').disabled = !appearance.background;
    save(STYLE_KEY, appearance);
    dependencies.controls?.current?.layoutCaptions();
    dependencies.settings?.refresh();
  }
  function update() {
    appearance = sanitize({
      size: el('caption-size').value,
      position: appearance.position,
      vertical: appearance.vertical,
      color: el('caption-color').value,
      background: el('caption-background').checked,
      opacity: el('caption-opacity').value,
      shadow: el('caption-shadow').checked,
    });
    controls();
    apply();
  }
  for (const id of [
    'caption-size',
    'caption-color',
    'caption-background',
    'caption-opacity',
    'caption-shadow',
  ])
    el(id).addEventListener('input', update);
  for (const button of placement.querySelectorAll('button'))
    button.onclick = () => {
      const position = button.dataset.captionPosition;
      appearance = { ...appearance, position, vertical: positions[position] };
      controls();
      apply();
    };
  el('caption-vertical').addEventListener('input', () => {
    appearance = {
      ...appearance,
      position: 'custom',
      vertical: clamp(el('caption-vertical').value, 8, 88, defaults.vertical),
    };
    controls();
    apply();
  });
  el('caption-reset').onclick = () => {
    appearance = { ...defaults };
    controls();
    apply();
  };
  function offsetKey(media, episode) {
    if (!media) return '';
    return (
      media.type +
      ':' +
      media.id +
      (media.type === 'tv' ? ':' + episode.season + ':' + episode.episode : '')
    );
  }
  function getOffset(media, episode) {
    const key = offsetKey(media, episode);
    if (!key) return 0;
    return clamp(read(OFFSET_KEY)[key]?.seconds, -600, 600, 0);
  }
  function rememberOffset(media, episode, seconds) {
    const key = offsetKey(media, episode);
    if (!key) return;
    const stored = read(OFFSET_KEY);
    stored[key] = {
      ...stored[key],
      seconds: clamp(seconds, -600, 600, 0),
      updated: environment.Date.now(),
    };
    const items = Object.entries(stored)
      .sort((a, b) => (b[1]?.updated || 0) - (a[1]?.updated || 0))
      .slice(0, 100);
    save(OFFSET_KEY, Object.fromEntries(items));
  }
  function describeOffset() {
    const raw = el('subtitle-offset').value,
      seconds = clamp(raw, -600, 600, 0);
    el('caption-offset-value').textContent =
      seconds === 0
        ? 'Sin desfase'
        : seconds > 0
          ? 'Subtítulos retrasados ' + String(seconds).replace('.', ',') + ' s'
          : 'Subtítulos adelantados ' + String(Math.abs(seconds)).replace('.', ',') + ' s';
    return seconds;
  }
  function setOffset(value) {
    el('subtitle-offset').value = clamp(value, -600, 600, 0);
    describeOffset();
    el('subtitle-offset').dispatchEvent(new environment.Event('input', { bubbles: true }));
  }
  el('caption-earlier').onclick = () => setOffset(describeOffset() - 0.5);
  el('caption-later').onclick = () => setOffset(describeOffset() + 0.5);
  el('caption-offset-reset').onclick = () => setOffset(0);
  el('subtitle-offset').addEventListener('input', describeOffset);
  el('subtitle-offset').addEventListener('change', () => setOffset(describeOffset()));
  controls();
  apply();
  describeOffset();
  function getRate(media, episode) {
    return clamp(read(OFFSET_KEY)[offsetKey(media, episode)]?.rate, 0.85, 1.15, 1);
  }
  function rememberRate(media, episode, rate) {
    const key = offsetKey(media, episode);
    if (!key) return;
    const stored = read(OFFSET_KEY);
    stored[key] = {
      ...stored[key],
      rate: clamp(rate, 0.85, 1.15, 1),
      updated: environment.Date.now(),
    };
    save(
      OFFSET_KEY,
      Object.fromEntries(
        Object.entries(stored)
          .sort((a, b) => (b[1].updated || 0) - (a[1].updated || 0))
          .slice(0, 100),
      ),
    );
  }
  return {
    restore: (value) => {
      appearance = sanitize(value);
      controls();
      apply();
    },
    sanitize,
    getOffset,
    rememberOffset,
    describeOffset,
    getRate,
    rememberRate,
    getPosition: () => appearance.position,
    getVertical: () => appearance.vertical,
    getAppearance: () => ({ ...appearance }),
  };
}
