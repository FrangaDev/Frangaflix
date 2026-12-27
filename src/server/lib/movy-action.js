import { MOVY_SITE } from '../../shared/movy-site.js';
// Script fijo: observa únicamente la consulta de Miami realizada por la página original.
export const MOVY_BROWSER_SCRIPT = `(() => {
  const meta = document.createElement('meta');
  meta.name = 'fgx-movy-source';
  meta.content = encodeURIComponent(JSON.stringify({ state: 'pending' }));
  document.head.appendChild(meta);
  const put = value => {
    meta.content = encodeURIComponent(JSON.stringify(value));
    meta.dataset.ready = 'true';
  };
  (async () => {
    const seen = new Set();
    const deadline = Date.now() + 15000;
    let lastHttp = 0;
    for (let attempt = 0; attempt < 75 && Date.now() < deadline; attempt++) {
      const entry = performance.getEntriesByType('resource').slice().reverse().find(item => {
        try {
          const url = new URL(item.name);
          return !seen.has(url.href) && url.origin === 'https://api.wecollege.net' && url.pathname === '/miami/sources';
        } catch { return false; }
      });
      if (entry) {
        const url = new URL(entry.name);
        seen.add(url.href);
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) {
          await response.body?.cancel();
          if (response.status === 401) { lastHttp = 401; continue; }
          put({ http: response.status });
          return;
        }
        const body = await response.text();
        if (body.length > 1000000) { put({ state: 'oversize' }); return; }
        put({ body, seed: url.searchParams.get('seed'), id: url.searchParams.get('tmdbId') });
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    put(lastHttp ? { http: lastHttp } : { state: 'missing' });
  })().catch(() => put({ state: 'failed' }));
})();`;

export function movieOptions(id) {
  return {
    url: MOVY_SITE + '/movie/' + id + '?play=true',
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 12000 },
    addScriptTag: [{ content: MOVY_BROWSER_SCRIPT }],
    waitForSelector: {
      selector: 'meta[name="fgx-movy-source"][data-ready="true"]',
      timeout: 22000,
    },
  };
}
