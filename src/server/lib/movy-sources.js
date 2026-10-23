// @ts-check
import { resolveMovySources as resolveDirect } from '../../shared/movy-sources.js';
import { resolveMovyBrowser } from './movy-browser.js';
export { MovySourceError } from '../../shared/movy-sources.js';

export async function resolveMovySources(params, signal, env = {}) {
  if (env.MOVY_BROWSER_ENABLED === 'true' && params.get('type') === 'movie')
    return resolveMovyBrowser(params, signal, env);
  return resolveDirect(params, signal);
}
