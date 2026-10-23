// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Búsqueda desplegable del header; conserva el formulario y las sugerencias existentes.
 * @param {{suggestions?: {close: Function}}} dependencies Puerto de sugerencias.
 * @param {object} host APIs del navegador.
 * @returns {{close: Function}} Cierre para navegación desde sugerencias.
 */
export function createHeader(dependencies = {}, host = globalThis) {
  const environment = browserEnvironment(host),
    document = environment.document,
    form = document.getElementById('search-form'),
    toggle = document.getElementById('search-toggle'),
    input = document.getElementById('query'),
    dismiss = document.getElementById('search-close');
  function close(restoreFocus = false) {
    if (form.hidden) return;
    dependencies.suggestions?.close();
    form.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => {
    if (!form.hidden) return close(true);
    form.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    input.focus({ preventScroll: true });
  });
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
      if (event.defaultPrevented || form.hidden) return;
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
  return { close };
}
