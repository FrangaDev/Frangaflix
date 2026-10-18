// @ts-check
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const [app, html, headers, config] = await Promise.all([
  readFile(new URL('../web/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../web/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../web/_headers', import.meta.url), 'utf8'),
  readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'),
]);

assert.match(app, /\/title\/['"]?\s*\+\s*media\.type\s*\+\s*['"]?\//);
assert.match(app, /\/watch\/['"]?\s*\+\s*media\.id/);
assert.match(app, /popstate/);
assert.match(html, /href="\/style\.css"/);
assert.match(html, /src="\/app\.js"/);
assert.match(config, /"pages_build_output_dir":\s*"\.\/dist"/);
// Pages aplica el fallback SPA si no hay un 404.html de nivel superior.
await assert.rejects(access(new URL('../web/404.html', import.meta.url)), { code: 'ENOENT' });
assert.match(headers, /X-Content-Type-Options: nosniff/);
assert.match(headers, /Referrer-Policy: strict-origin-when-cross-origin/);
assert.match(headers, /\/sw\.js\s+Cache-Control: no-cache\s+Service-Worker-Allowed: \//);
console.log('Pasaron rutas title/watch, configuración SPA de Pages y headers conservados.');
