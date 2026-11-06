// @ts-check
const methods = new Set([
  'fetch',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
  'atob',
  'btoa',
]);
const names = [
  'document',
  'navigator',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
  'fetch',
  'AbortController',
  'XMLHttpRequest',
  'AbortSignal',
  'Event',
  'CustomEvent',
  'URL',
  'URLSearchParams',
  'VTTCue',
  'Hls',
  'chrome',
  'ResizeObserver',
  'MutationObserver',
  'IntersectionObserver',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
  'innerHeight',
  'innerWidth',
  'Date',
  'crypto',
  'TextEncoder',
  'TextDecoder',
  'Blob',
  'FileReader',
  'atob',
  'btoa',
  'performance',
];

/**
 * Expone APIs del host sin capturar fetch, tamaños ni almacenamiento antes de usarlos.
 * Los accesos a localStorage siguen ocurriendo dentro del try/catch del consumidor.
 * @param {object} host Navegador o entorno independiente suministrado por una prueba.
 * @returns {any} Adaptador de APIs del navegador, sin servicios de la aplicación.
 */
export function browserEnvironment(host = globalThis) {
  const environment = {};
  Object.defineProperty(environment, 'window', { get: () => host.window || host });
  for (const name of names) {
    Object.defineProperty(environment, name, {
      get() {
        const owner = name in host ? host : name in (host.window || {}) ? host.window : globalThis;
        const value = owner[name];
        return methods.has(name) && typeof value === 'function' ? value.bind(owner) : value;
      },
    });
  }
  return environment;
}
