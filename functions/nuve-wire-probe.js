// @ts-check
import { nuveMediaBody } from '../src/server/lib/nuve-media-body.js';

const variants = new Set(['plain', 'partial', 'relay', 'identity', 'mkv']);

// Prueba temporal de la rama experimental: sólo bytes sintéticos, sin proveedor ni sesión.
export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const variant = incoming.searchParams.get('variant');
  if (variant === null)
    return new Response(
      `<!doctype html><html><body><script>
      (async () => {
        const results = [];
        for (const variant of ['plain', 'partial', 'relay', 'identity', 'mkv']) {
          try {
            const response = await fetch('?variant=' + variant, {
              headers: {Range: 'bytes=0-4095'}, credentials: 'omit', cache: 'no-store',
              signal: AbortSignal.timeout(10000)
            });
            const bytes = new Uint8Array(await response.arrayBuffer());
            results.push({variant, http: response.status, ok: response.ok, type: response.type,
              bytes: bytes.length, length: response.headers.get('Content-Length'),
              encoding: response.headers.get('Content-Encoding'),
              delivery: response.headers.get('X-Frangaflix-Media'),
              confirmed: response.headers.get('X-Frangaflix-Bytes-Read'),
              mkvPrefix: bytes[0] === 26 && bytes[1] === 69 && bytes[2] === 223 && bytes[3] === 163});
          } catch { results.push({variant, failed: true}); }
        }
        const report = document.createElement('pre');
        report.id = 'probe-result'; report.textContent = JSON.stringify(results);
        document.body.replaceChildren(report);
      })();
      </script></body></html>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
    );
  if (!variants.has(variant)) return new Response(null, { status: 400 });
  const bytes = new Uint8Array(4096).fill(97);
  bytes.set([26, 69, 223, 163]);
  const headers = new Headers({
    'Content-Type': variant === 'mkv' ? 'video/x-matroska' : 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': '4096',
    'Accept-Ranges': 'bytes',
  });
  const status = variant === 'plain' ? 200 : 206;
  if (status === 206) headers.set('Content-Range', 'bytes 0-4095/689852085');
  if (variant === 'identity') headers.set('Content-Encoding', 'identity');
  const response = new Response(bytes, { status, headers });
  return ['relay', 'identity', 'mkv'].includes(variant)
    ? nuveMediaBody(response, new Headers(headers))
    : response;
}
