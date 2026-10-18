// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * @param {object} host APIs del navegador.
 * @returns {object} Consultas DOM, escape y avisos de la página.
 */
export function createDom(host = globalThis) {
  const environment = browserEnvironment(host);
  const $ = (id) => environment.document.getElementById(id);
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  let toastTimer;
  function toast(message) {
    $('toast').textContent = message;
    $('toast').style.display = 'block';
    environment.clearTimeout(toastTimer);
    toastTimer = environment.setTimeout(() => ($('toast').style.display = 'none'), 3200);
  }
  function notice(text, error = false) {
    $('notice').textContent = text;
    $('notice').classList.toggle('error', error);
  }
  return { $, esc, toast, notice };
}
