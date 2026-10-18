import { subtitleCatRoute } from '../../../server/subtitlecat.js';

export function onRequest({ request }) {
  return subtitleCatRoute(request);
}
