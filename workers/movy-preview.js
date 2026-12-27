/* global URL, Response */
import { movieOptions } from '../src/server/lib/movy-action.js';

export default {
  async fetch(request, env) {
    const match = new URL(request.url).pathname.match(/^\/movie\/(\d{1,12})$/);
    if (request.method !== 'POST' || !match) return new Response(null, { status: 404 });
    return env.BROWSER.quickAction('content', movieOptions(match[1]));
  },
};
