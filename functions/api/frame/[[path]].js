import { frameRoute } from '../../../server/frame.js';

// Cloudflare Pages Functions: preserve both /api/frame/* route variants.
export function onRequest({ request }) {
  return frameRoute(request);
}
