import { castRoute } from '../../../server/cast.js';
export function onRequest({ request, env }) {
  return castRoute(request, env);
}
