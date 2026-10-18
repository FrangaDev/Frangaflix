// @ts-check
import { browserEnvironment } from './environment.js';

/**
 * @param {{account: object, dom: object, preferences: object}} dependencies Contratos de cuenta y avisos.
 * @param {object} host Almacenamiento del navegador.
 * @returns {object} Biblioteca canónica con las mismas claves y sincronización anteriores.
 */
export function createStore(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  function read(name, fallback) {
    try {
      return dependencies.account?.handles(name)
        ? dependencies.account.read(name, fallback)
        : JSON.parse(environment.localStorage.getItem(name)) || fallback;
    } catch {
      return fallback;
    }
  }
  function save(name, value) {
    try {
      if (dependencies.account?.handles(name)) dependencies.account.save(name, value);
      else environment.localStorage.setItem(name, JSON.stringify(value));
    } catch (error) {
      dependencies.dom.toast(error.message || 'El navegador no permitió guardar los cambios.');
    }
  }
  return {
    read,
    save,
    preferences: dependencies.preferences,
    favorites: read('fran-cinema-favorites', {}),
    playbackHistory: read('fran-cinema-history', {}),
    watched: read('frangaflix-watched', {}),
  };
}
