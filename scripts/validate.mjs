// @ts-check
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateFrontend } from './build-contract.mjs';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const contract = await validateFrontend(new URL('src/client/', root), output, undefined, [
  'index.html',
  'laboratorio/index.html',
  'admin/index.html',
  'tv/index.html',
]);

for (const file of await readdir(new URL('assets/', output))) {
  if (!file.endsWith('.js')) continue;
  const result = spawnSync(process.execPath, [
    '--check',
    fileURLToPath(new URL('assets/' + file, output)),
  ]);
  assert.equal(result.status, 0, result.stderr?.toString());
}

const adapter = await import(new URL('functions/api/[[path]].js', root));
assert.equal(typeof adapter.onRequest, 'function');
assert.deepEqual(await readdir(new URL('functions/api/', root)), ['[[path]].js']);

const headers = await readFile(new URL('_headers', output), 'utf8');
assert.match(headers, /X-Content-Type-Options: nosniff/);
assert.match(headers, /Referrer-Policy: strict-origin-when-cross-origin/);
assert.match(headers, /\/sw\.js\s+Cache-Control: no-cache\s+Service-Worker-Allowed: \//);
console.log(
  `Validados: ${contract.scripts} páginas con entrada modular, ${contract.staticAssets} recursos preservados, referencias HTML/CSS y router de Cloudflare.`,
);
