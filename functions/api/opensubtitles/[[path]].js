import { openSubtitlesRoute } from '../../../server/opensubtitles.js';
export function onRequest({ request }) {
  return openSubtitlesRoute(request);
}
