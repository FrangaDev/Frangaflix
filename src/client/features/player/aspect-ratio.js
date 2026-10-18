// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de AspectRatio.
 * @param {{preferences: any, settings: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createAspectRatio(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const options = [
    ['auto', 'Auto (original)', 0],
    ['16:9', '16:9 (panorámico)', 16 / 9],
    ['4:3', '4:3 (estándar)', 4 / 3],
    ['21:9', '21:9 (ultrapanorámico)', 21 / 9],
    ['1:1', '1:1 (cuadrado)', 1],
  ];
  let video = null,
    observer = null;
  const value = () =>
    options.some(([id]) => id === dependencies.preferences.get('aspectRatio'))
      ? dependencies.preferences.get('aspectRatio')
      : 'auto';
  function dimensions(width, height, ratio) {
    if (!(width > 0 && height > 0 && ratio > 0)) return null;
    const w = Math.min(width, height * ratio);
    return { width: w, height: w / ratio };
  }
  function apply() {
    if (!video) return;
    const ratio = options.find(([id]) => id === value())[2],
      size = dimensions(video.parentElement?.clientWidth, video.parentElement?.clientHeight, ratio);
    if (!size) {
      for (const property of [
        'width',
        'height',
        'position',
        'left',
        'top',
        'transform',
        'object-fit',
      ])
        video.style.removeProperty(property);
      return;
    }
    Object.assign(video.style, {
      width: size.width + 'px',
      height: size.height + 'px',
      position: 'absolute',
      left: '50%',
      top: '50%',
      transform: 'translate(-50%, -50%)',
      objectFit: 'fill',
    });
  }
  function detach() {
    observer?.disconnect();
    observer = null;
    video = null;
  }
  function attach(target) {
    detach();
    video = target;
    if (environment.window.ResizeObserver) {
      observer = new environment.ResizeObserver(apply);
      observer.observe(target.parentElement);
    }
    apply();
  }
  function set(next) {
    dependencies.preferences.set(
      'aspectRatio',
      options.some(([id]) => id === next) ? next : 'auto',
    );
    apply();
    dependencies.settings?.refresh();
  }
  function render(container) {
    const current = value();
    container.replaceChildren();
    for (const [id, label] of options) {
      const button = environment.document.createElement('button');
      button.type = 'button';
      button.className = 'aspect-choice';
      button.setAttribute('role', 'menuitemradio');
      button.setAttribute('aria-checked', String(id === current));
      const text = environment.document.createElement('span');
      text.textContent = label;
      const check = environment.document.createElement('span');
      check.textContent = id === current ? '✓' : '';
      check.setAttribute('aria-hidden', 'true');
      button.append(text, check);
      button.onclick = () => {
        set(id);
        container.querySelector('[data-aspect=\"' + id + '\"]')?.focus();
      };
      button.dataset.aspect = id;
      container.append(button);
    }
    const hint = environment.document.createElement('p');
    hint.className = 'quality-hint';
    hint.textContent =
      'Auto conserva las proporciones del video. Las otras opciones ajustan la imagen al formato elegido. Se aplica en este dispositivo; la TV administra el formato al transmitir.';
    container.append(hint);
  }
  return {
    attach,
    detach,
    set,
    value,
    render,
    dimensions,
    label: () => options.find(([id]) => id === value())[1],
  };
}
