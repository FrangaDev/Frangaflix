import { accountRoute } from '../../../server/account.js';
export function onRequest({ request, env }) {
  return accountRoute(request, env);
}
