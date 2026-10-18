// @ts-check
import { URL as FileURL } from 'node:url';
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

describe('routes', () => {
  it('conserva los casos de regresión existentes', async () => {
    const [router, catalog, main, html, headers, config] = await Promise.all([
      readFile(new FileURL('../../src/client/core/router.js', import.meta.url), 'utf8'),
      readFile(new FileURL('../../src/client/features/catalog/index.js', import.meta.url), 'utf8'),
      readFile(new FileURL('../../src/client/main.js', import.meta.url), 'utf8'),
      readFile(new FileURL('../../src/client/index.html', import.meta.url), 'utf8'),
      readFile(new FileURL('../../public/_headers', import.meta.url), 'utf8'),
      readFile(new FileURL('../../wrangler.jsonc', import.meta.url), 'utf8'),
    ]);

    assert.match(router, /\/title\/['"]?\s*\+\s*media\.type\s*\+\s*['"]?\//);
    assert.match(router, /\/watch\/['"]?\s*\+\s*media\.id/);
    assert.match(catalog, /popstate/);
    assert.match(main, /import '.\/styles\/index\.css'/);
    assert.match(html, /type="module" src=".\/main\.js"/);
    assert.match(config, /"pages_build_output_dir":\s*"\.\/dist"/);
    // Pages aplica el fallback SPA si no hay un 404.html de nivel superior.
    await assert.rejects(access(new FileURL('../../public/404.html', import.meta.url)), {
      code: 'ENOENT',
    });
    assert.match(headers, /X-Content-Type-Options: nosniff/);
    assert.match(headers, /Referrer-Policy: strict-origin-when-cross-origin/);
    assert.match(headers, /\/sw\.js\s+Cache-Control: no-cache\s+Service-Worker-Allowed: \//);
    console.log('Pasaron rutas title/watch, configuración SPA de Pages y headers conservados.');
  });
});
