// @ts-check
import { browserEnvironment } from '../../core/environment.js';

const OPEN_DURATION = 580,
  CLOSE_DURATION = 160;
const OPEN_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Búsqueda desplegable del header; conserva el formulario y las sugerencias existentes.
 * @param {{suggestions?: {close: Function, reposition?: Function}}} dependencies Puerto de sugerencias.
 * @param {object} host APIs del navegador.
 * @returns {{close: Function}} Cierre para navegación desde sugerencias.
 */
export function createHeader(dependencies = {}, host = globalThis) {
  const environment = browserEnvironment(host),
    document = environment.document,
    form = document.getElementById('search-form'),
    toggle = document.getElementById('search-toggle'),
    input = document.getElementById('query'),
    dismiss = document.getElementById('search-close'),
    controls = document.querySelector('.header-controls'),
    submit = form.querySelector('.search-submit'),
    inactive = [
      controls.querySelector('nav'),
      toggle,
      document.getElementById('account-button'),
    ].filter(Boolean),
    motionPreference = environment.window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let opened = false,
    generation = 0,
    animations = [];
  function cancelMotion() {
    for (const animation of animations) animation.cancel();
    animations = [];
  }
  function animate(node, keyframes, options) {
    const animation = node.animate(keyframes, { ...options, fill: 'both' });
    // La cancelación por otra apertura/cierre forma parte del funcionamiento normal.
    animation.finished.catch(() => undefined);
    animations.push(animation);
    return animation;
  }
  async function complete(animation, ticket, callback) {
    try {
      await animation.finished;
    } catch {
      // Una interacción nueva canceló esta transición.
      return;
    }
    if (ticket !== generation) return;
    cancelMotion();
    callback?.();
  }
  function canAnimate() {
    return !motionPreference?.matches && typeof form.animate === 'function';
  }
  function positionDock() {
    const mobile =
      environment.document.defaultView
        .getComputedStyle(document.body)
        .getPropertyValue('--mobile-dock-active')
        .trim() === '1';
    const viewport = environment.window.visualViewport;
    if (mobile && viewport) {
      const offset = Math.max(
        0,
        environment.window.innerHeight - viewport.height - viewport.offsetTop,
      );
      controls.style.setProperty('--mobile-keyboard-offset', offset + 'px');
    } else controls.style.removeProperty('--mobile-keyboard-offset');
    dependencies.suggestions?.reposition?.();
  }
  function open() {
    positionDock();
    const origin = toggle.getBoundingClientRect(),
      ticket = ++generation;
    cancelMotion();
    opened = true;
    form.hidden = false;
    form.removeAttribute('inert');
    controls.classList.add('search-open');
    toggle.setAttribute('aria-expanded', 'true');
    input.focus({ preventScroll: true });
    inactive.forEach((node) => node.setAttribute('inert', ''));
    if (!canAnimate()) return;
    const rect = form.getBoundingClientRect(),
      target = submit.querySelector('svg').getBoundingClientRect(),
      start = Math.max(0, Math.min(rect.width - 44, origin.left - rect.left));
    const expansion = animate(
      form,
      [
        { clipPath: `inset(0 0 0 ${start}px round 12px)` },
        { clipPath: 'inset(0 0 0 0 round 12px)' },
      ],
      { duration: OPEN_DURATION, easing: OPEN_EASING },
    );
    animate(
      submit.querySelector('svg'),
      [
        {
          transform: `translateX(${origin.left + origin.width / 2 - target.left - target.width / 2}px)`,
        },
        { transform: 'translateX(0)' },
      ],
      { duration: OPEN_DURATION, easing: OPEN_EASING },
    );
    animate(input, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 100 });
    animate(
      dismiss.querySelector('svg'),
      [
        { opacity: 0, transform: 'rotate(-90deg) scale(0.6)' },
        { opacity: 1, transform: 'rotate(0) scale(1)' },
      ],
      { duration: 300, easing: OPEN_EASING },
    );
    complete(expansion, ticket);
  }
  function close(restoreFocus = false) {
    if (!opened) return;
    const ticket = ++generation;
    cancelMotion();
    opened = false;
    dependencies.suggestions?.close();
    controls.classList.remove('search-open');
    inactive.forEach((node) => node.removeAttribute('inert'));
    form.setAttribute('inert', '');
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus({ preventScroll: true });
    if (!canAnimate()) {
      form.hidden = true;
      return;
    }
    const contraction = animate(
      form,
      [
        { opacity: 1, clipPath: 'inset(0 0 0 0 round 12px)' },
        { opacity: 0, clipPath: `inset(0 0 0 ${Math.max(0, form.offsetWidth - 44)}px round 12px)` },
      ],
      { duration: CLOSE_DURATION, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
    );
    complete(contraction, ticket, () => {
      form.hidden = true;
    });
  }
  toggle.addEventListener('click', () => (opened ? close(true) : open()));
  dismiss.addEventListener('click', () => close(true));
  form.addEventListener('submit', () => close(true));
  document.addEventListener('pointerdown', (event) => {
    if (
      !form.contains(event.target) &&
      !toggle.contains(event.target) &&
      !document.getElementById('search-suggestions')?.contains(event.target)
    )
      close();
  });
  document.addEventListener('focusin', (event) => {
    if (
      !form.contains(event.target) &&
      !toggle.contains(event.target) &&
      !document.getElementById('search-suggestions')?.contains(event.target)
    )
      close();
  });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented || event.isComposing || !opened) return;
      if (
        ['Escape', 'BrowserBack', 'Back'].includes(event.key) ||
        [4, 166, 461, 10009].includes(event.keyCode)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        close(true);
      }
    },
    true,
  );
  document
    .querySelectorAll('header [data-view], header .brand')
    .forEach((button) => button.addEventListener('click', () => close()));
  environment.window.addEventListener('popstate', () => close());
  environment.window.addEventListener('frangaflix:account-opened', () => close());
  function finishMotion() {
    generation++;
    cancelMotion();
    if (!opened) form.hidden = true;
    positionDock();
  }
  environment.window.addEventListener('resize', finishMotion);
  motionPreference?.addEventListener('change', finishMotion);
  environment.window.visualViewport?.addEventListener('resize', positionDock);
  environment.window.visualViewport?.addEventListener('scroll', positionDock);
  return { close };
}
